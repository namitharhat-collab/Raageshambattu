<?php
/**
 * Standalone PHP Public Resources API (/api/resources, submit, track-view, download)
 * Matches Node server/resources/resourcesHandler.js behavior for Apache/cPanel deployments.
 */

error_reporting(0);
ini_set('display_errors', '0');

$ROOT_DIR = dirname(__DIR__);
$DATA_DIR = $ROOT_DIR . '/server/data';
$RES_FILE = $DATA_DIR . '/resources.json';
$LEADS_FILE = $DATA_DIR . '/resource_leads.json';
$VIEWS_FILE = $DATA_DIR . '/resource_views.json';
$FILES_DIR = $DATA_DIR . '/resource_files';

function res_json($code, $payload) {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store, no-cache, must-revalidate');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function read_json_array($path) {
    if (!file_exists($path)) return [];
    $dec = json_decode((string) file_get_contents($path), true);
    return is_array($dec) ? $dec : [];
}

function find_resource($resources, $key) {
    $t = strtolower(trim((string) $key));
    if ($t === '') return null;
    foreach ($resources as $r) {
        if (strtolower((string) ($r['id'] ?? '')) === $t || strtolower((string) ($r['slug'] ?? '')) === $t) {
            return $r;
        }
    }
    return null;
}

function record_metric($viewsFile, $resourceId, $metric) {
    if (!$resourceId || !in_array($metric, ['views', 'submissions', 'downloads'], true)) return;
    $store = ['byResource' => [], 'daily' => []];
    if (file_exists($viewsFile)) {
        $dec = json_decode((string) file_get_contents($viewsFile), true);
        if (is_array($dec)) {
            $store['byResource'] = is_array($dec['byResource'] ?? null) ? $dec['byResource'] : [];
            $store['daily'] = is_array($dec['daily'] ?? null) ? $dec['daily'] : [];
        }
    }
    $now = gmdate('c');
    $day = substr($now, 0, 10);
    if (!isset($store['byResource'][$resourceId])) {
        $store['byResource'][$resourceId] = ['views' => 0, 'submissions' => 0, 'downloads' => 0, 'updatedAt' => $now];
    }
    $store['byResource'][$resourceId][$metric] = (int) ($store['byResource'][$resourceId][$metric] ?? 0) + 1;
    $store['byResource'][$resourceId]['updatedAt'] = $now;
    if (!isset($store['daily'][$day])) {
        $store['daily'][$day] = ['views' => 0, 'submissions' => 0, 'downloads' => 0];
    }
    $store['daily'][$day][$metric] = (int) ($store['daily'][$day][$metric] ?? 0) + 1;
    @file_put_contents($viewsFile, json_encode($store, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
}

$action = strtolower(trim((string) ($_GET['action'] ?? '')));
$resources = read_json_array($RES_FILE);

if ($action === 'track-view' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $body = json_decode((string) file_get_contents('php://input'), true) ?: [];
    $found = find_resource($resources, $body['slug'] ?? ($body['resourceId'] ?? ''));
    if ($found && ($found['status'] ?? '') === 'published') {
        record_metric($VIEWS_FILE, $found['id'], 'views');
    }
    res_json(200, ['success' => true]);
}

if ($action === 'download' && ($_SERVER['REQUEST_METHOD'] === 'GET' || $_SERVER['REQUEST_METHOD'] === 'HEAD')) {
    $slug = trim((string) ($_GET['slug'] ?? ''));
    $ref = trim((string) ($_GET['ref'] ?? ''));
    $res = find_resource($resources, $slug);
    if (!$res || ($res['status'] ?? '') !== 'published') {
        res_json(404, ['success' => false, 'error' => 'Resource not found or unavailable.']);
    }
    $stored = basename((string) ($res['downloadConfig']['storedFileName'] ?? ''));
    $fullPath = $stored ? ($FILES_DIR . '/' . $stored) : '';
    if (!$stored || !file_exists($fullPath) || !is_file($fullPath)) {
        res_json(404, ['success' => false, 'error' => 'The downloadable file for this resource is unavailable or missing.']);
    }

    record_metric($VIEWS_FILE, $res['id'], 'downloads');
    if ($ref !== '') {
        $leads = read_json_array($LEADS_FILE);
        $now = gmdate('c');
        foreach ($leads as &$l) {
            if ((($l['referenceId'] ?? '') === $ref || ($l['id'] ?? '') === $ref) && ($l['resourceId'] ?? '') === $res['id']) {
                $l['downloadedCount'] = (int) ($l['downloadedCount'] ?? 0) + 1;
                $l['lastDownloadedAt'] = $now;
                $l['updatedAt'] = $now;
                break;
            }
        }
        unset($l);
        @file_put_contents($LEADS_FILE, json_encode($leads, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
    }

    $display = preg_replace('/["\r\n\\\\\/]/', '_', (string) ($res['downloadConfig']['fileName'] ?? ($res['slug'] . '.pdf')));
    $mime = (string) ($res['downloadConfig']['fileMime'] ?? 'application/octet-stream');
    header('Content-Type: ' . $mime);
    header('Content-Length: ' . filesize($fullPath));
    header('Content-Disposition: attachment; filename="' . $display . '"');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store, no-cache, must-revalidate');
    if ($_SERVER['REQUEST_METHOD'] === 'HEAD') exit;
    readfile($fullPath);
    exit;
}

if ($action === 'submit' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $body = json_decode((string) file_get_contents('php://input'), true);
    if (!is_array($body)) res_json(400, ['success' => false, 'error' => 'Invalid JSON payload.']);
    if (!empty($body['website_url_check'])) res_json(400, ['success' => false, 'error' => 'Invalid submission.']);

    $res = find_resource($resources, $body['resourceId'] ?? ($body['resourceSlug'] ?? ''));
    if (!$res || ($res['status'] ?? '') !== 'published') {
        res_json(404, ['success' => false, 'error' => 'Requested resource is not available.']);
    }

    $clean = fn($v, $max = 200) => mb_substr(trim(str_replace(['<', '>'], '', (string) ($v ?? ''))), 0, $max);
    $fullName = $clean($body['fullName'] ?? ($body['name'] ?? ''), 120);
    $email = strtolower($clean($body['email'] ?? '', 160));
    $whatsapp = $clean($body['whatsapp'] ?? ($body['phone'] ?? ''), 40);
    $countryCode = $clean($body['countryCode'] ?? '+91', 15) ?: '+91';
    $location = $clean($body['location'] ?? ($body['city'] ?? ''), 120);

    $fCfg = $res['leadForm']['fields'] ?? [];
    $errors = [];
    if ((($fCfg['name']['required'] ?? true) !== false) && mb_strlen($fullName) < 2) {
        $errors['fullName'] = 'Please enter your full name.';
    }
    if ((($fCfg['email']['required'] ?? true) !== false || $email !== '') && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        $errors['email'] = 'Please enter a valid email address.';
    }
    $digits = preg_replace('/[^\d]/', '', $whatsapp);
    if (($fCfg['whatsapp']['enabled'] ?? true) !== false) {
        if ((($fCfg['whatsapp']['required'] ?? true) !== false) && (strlen($digits) < 6 || strlen($digits) > 15)) {
            $errors['whatsapp'] = 'Please enter a valid WhatsApp number.';
        }
    }
    if (($fCfg['location']['enabled'] ?? true) !== false && !empty($fCfg['location']['required']) && mb_strlen($location) < 2) {
        $errors['location'] = 'Please enter your location.';
    }
    if (!empty($errors)) {
        res_json(422, ['success' => false, 'error' => reset($errors), 'fields' => $errors]);
    }

    $leads = read_json_array($LEADS_FILE);
    $now = gmdate('c');
    $leadId = 'rlead-' . bin2hex(random_bytes(6));
    $refId = 'RES-' . strtoupper(base_convert((string) time(), 10, 36)) . '-' . strtoupper(bin2hex(random_bytes(2)));
    $lead = [
        'id' => $leadId,
        'leadType' => 'resource',
        'referenceId' => $refId,
        'resourceId' => $res['id'],
        'resourceSlug' => $res['slug'],
        'resourceTitle' => $res['title'],
        'resourceType' => $res['resourceType'] ?? 'eBook',
        'resourceCategory' => $res['category'] ?? '',
        'fullName' => $fullName,
        'email' => $email,
        'whatsapp' => $digits ? ($countryCode . $digits) : '',
        'countryCode' => $countryCode,
        'location' => $location,
        'customFields' => is_array($body['customFields'] ?? null) ? $body['customFields'] : [],
        'status' => 'New Lead',
        'source' => 'Resource Landing Page',
        'sourcePage' => $clean($body['sourcePage'] ?? ('/resources/' . $res['slug']), 160),
        'utm' => [
            'source' => $clean($body['utm_source'] ?? '', 100),
            'medium' => $clean($body['utm_medium'] ?? '', 100),
            'campaign' => $clean($body['utm_campaign'] ?? '', 120),
        ],
        'notes' => '',
        'downloadedCount' => 0,
        'lastDownloadedAt' => '',
        'submittedAt' => $now,
        'createdAt' => $now,
        'updatedAt' => $now,
    ];
    $leads[] = $lead;
    @file_put_contents($LEADS_FILE, json_encode($leads, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
    record_metric($VIEWS_FILE, $res['id'], 'submissions');

    res_json(201, [
        'success' => true,
        'leadId' => $leadId,
        'referenceId' => $refId,
        'resourceId' => $res['id'],
        'resourceSlug' => $res['slug'],
        'resourceTitle' => $res['title'],
        'thankYouUrl' => '/resources/' . $res['slug'] . '/thank-you?ref=' . urlencode($refId),
    ]);
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    res_json(405, ['success' => false, 'error' => 'Method not allowed.']);
}

function res_sanitize_public($r) {
    $dl = is_array($r['downloadConfig'] ?? null) ? $r['downloadConfig'] : [];
    return [
        'id' => $r['id'] ?? '',
        'slug' => $r['slug'] ?? '',
        'status' => strtolower((string) ($r['status'] ?? 'draft')),
        'featured' => !empty($r['featured']),
        'showOnListing' => !isset($r['showOnListing']) || (bool) $r['showOnListing'],
        'title' => $r['title'] ?? '',
        'shortTagline' => $r['shortTagline'] ?? '',
        'shortDescription' => $r['shortDescription'] ?? '',
        'fullDescription' => $r['fullDescription'] ?? '',
        'resourceType' => $r['resourceType'] ?? 'eBook',
        'category' => $r['category'] ?? '',
        'author' => $r['author'] ?? 'Raagesh Ambattu',
        'coverImage' => $r['coverImage'] ?? '/assets/Logo/raagesh-ambattu.png',
        'landingContent' => $r['landingContent'] ?? new stdClass(),
        'leadForm' => $r['leadForm'] ?? new stdClass(),
        'downloadConfig' => [
            'fileName' => $dl['fileName'] ?? '',
            'fileMime' => $dl['fileMime'] ?? '',
            'fileSizeBytes' => (int) ($dl['fileSizeBytes'] ?? 0),
            'downloadButtonText' => $dl['downloadButtonText'] ?? 'Download Now',
            'thankYouHeading' => $dl['thankYouHeading'] ?? 'Thank You! Your Resource Is Ready',
            'thankYouDescription' => $dl['thankYouDescription'] ?? '',
            'thankYouButtonText' => $dl['thankYouButtonText'] ?? 'Download Resource Now',
            'hasFile' => !empty($dl['storedFileName']),
        ],
        'url' => '/resources/' . ($r['slug'] ?? ''),
    ];
}

$published = array_values(array_filter($resources, fn($r) => strtolower((string) ($r['status'] ?? '')) === 'published'));
$slug = $_GET['slug'] ?? '';
if ($slug !== '') {
    $found = find_resource($published, $slug);
    if (!$found) res_json(404, ['success' => false, 'error' => 'Resource not found.']);
    res_json(200, ['success' => true, 'resource' => res_sanitize_public($found)]);
}
$listed = array_values(array_filter($published, fn($r) => !isset($r['showOnListing']) || (bool) $r['showOnListing']));
res_json(200, ['success' => true, 'resources' => array_map('res_sanitize_public', $listed)]);
