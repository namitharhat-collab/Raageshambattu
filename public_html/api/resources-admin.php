<?php
/**
 * Standalone PHP Resources Admin API (/api/resources-admin & /resources/preview/<slug>)
 * Full parity with server/resources/resourcesHandler.js and shares session auth with /api/events-admin.
 */

error_reporting(0);
ini_set('display_errors', '0');

require_once __DIR__ . '/resources-renderer.php';

$ROOT_DIR = dirname(__DIR__);
$DATA_DIR = $ROOT_DIR . '/server/data';
$RESOURCES_FILE = $DATA_DIR . '/resources.json';
$LEADS_FILE = $DATA_DIR . '/resource_leads.json';
$VIEWS_FILE = $DATA_DIR . '/resource_views.json';
$RES_BACKUP_DIR = $DATA_DIR . '/backups/resources';
$LEADS_BACKUP_DIR = $DATA_DIR . '/backups/resource_leads';
$FILES_DIR = $DATA_DIR . '/resource_files';
$IMG_UPLOADS_DIR = $ROOT_DIR . '/images/resources/uploads';
$COOKIE_NAME = 'ra_events_admin_session';

const RES_LEAD_STATUSES = ['New Lead', 'Contacted', 'Follow-up', 'Interested', 'Qualified', 'Converted', 'Not Interested', 'Lost', 'Invalid'];
const RES_RESERVED_SLUGS = ['admin', 'js', 'api', 'preview', 'uploads', 'assets'];
const RES_ALLOWED_TYPES = ['eBook', 'PDF Guide', 'Workbook', 'Checklist', 'Audio Practice', 'Video Training', 'Toolkit'];

function res_load_env($rootDir) {
    $map = [];
    $envPath = $rootDir . '/.env';
    if (file_exists($envPath)) {
        $lines = file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        foreach ($lines as $line) {
            $t = trim($line);
            if ($t === '' || substr($t, 0, 1) === '#' || strpos($t, '=') === false) continue;
            list($k, $v) = explode('=', $t, 2);
            $map[trim($k)] = trim($v);
        }
    }
    return $map;
}

$env = res_load_env($ROOT_DIR);
$ADMIN_USER = $env['EVENTS_ADMIN_USER'] ?? (getenv('EVENTS_ADMIN_USER') ?: 'admin');
$ADMIN_PASS = $env['EVENTS_ADMIN_PASSWORD'] ?? (getenv('EVENTS_ADMIN_PASSWORD') ?: '');
$ADMIN_SECRET = $env['EVENTS_ADMIN_SECRET'] ?? (getenv('EVENTS_ADMIN_SECRET') ?: hash('sha256', $ADMIN_USER . ':' . ($ADMIN_PASS ?: 'raagesh-events')));
$CONFIGURED = $ADMIN_PASS !== '';

function res_admin_json($code, $payload) {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store, no-cache, must-revalidate');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function res_b64url_decode($data) {
    $pad = strlen($data) % 4;
    if ($pad) $data .= str_repeat('=', 4 - $pad);
    return base64_decode(strtr($data, '-_', '+/'));
}

function res_verify_session($cookieName, $secret, $configured) {
    if (!$configured || empty($_COOKIE[$cookieName])) return null;
    $parts = explode('.', $_COOKIE[$cookieName]);
    if (count($parts) !== 2) return null;
    list($payload, $sig) = $parts;
    $expected = hash_hmac('sha256', $payload, $secret);
    if (!hash_equals($expected, $sig)) return null;
    $decoded = json_decode((string) res_b64url_decode($payload), true);
    if (!is_array($decoded) || empty($decoded['u']) || empty($decoded['exp'])) return null;
    if ((time() * 1000) > (float) $decoded['exp']) return null;
    return $decoded['u'];
}

function res_is_same_origin() {
    $host = strtolower((string) ($_SERVER['HTTP_HOST'] ?? ''));
    if ($host === '') return true;
    $check = $_SERVER['HTTP_ORIGIN'] ?? ($_SERVER['HTTP_REFERER'] ?? '');
    if ($check === '') return true;
    $parsed = parse_url($check);
    if (!is_array($parsed) || empty($parsed['host'])) return false;
    $pHost = strtolower($parsed['host'] . (isset($parsed['port']) ? ':' . $parsed['port'] : ''));
    return $pHost === $host;
}

function res_read_json_array($file) {
    if (!file_exists($file)) return [];
    $data = json_decode((string) file_get_contents($file), true);
    return is_array($data) ? $data : [];
}

function res_read_views($file) {
    if (!file_exists($file)) return ['byResource' => []];
    $data = json_decode((string) file_get_contents($file), true);
    if (!is_array($data) || !isset($data['byResource']) || !is_array($data['byResource'])) {
        return ['byResource' => []];
    }
    return $data;
}

function res_prune_backups($dir, $limit = 40) {
    if (!is_dir($dir)) return;
    $files = array_values(array_filter(scandir($dir) ?: [], fn($f) => substr($f, -5) === '.json'));
    sort($files);
    while (count($files) > $limit) {
        $oldest = array_shift($files);
        if ($oldest) @unlink($dir . '/' . $oldest);
    }
}

function res_write_resources($file, $backupDir, $resources, $reason = 'save') {
    if (!is_dir(dirname($file))) @mkdir(dirname($file), 0755, true);
    if (!is_dir($backupDir)) @mkdir($backupDir, 0755, true);
    if (file_exists($file)) {
        $stamp = gmdate('Y-m-d\TH-i-s\Z');
        $safe = substr(preg_replace('/[^a-zA-Z0-9_-]/', '_', $reason), 0, 40);
        @copy($file, $backupDir . '/resources-' . $stamp . '-' . $safe . '.json');
        res_prune_backups($backupDir);
    }
    @file_put_contents($file, json_encode(array_values($resources), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
}

function res_write_leads($file, $backupDir, $leads, $reason = 'save') {
    if (!is_dir(dirname($file))) @mkdir(dirname($file), 0755, true);
    if (!is_dir($backupDir)) @mkdir($backupDir, 0755, true);
    if (file_exists($file)) {
        $stamp = gmdate('Y-m-d\TH-i-s\Z');
        $safe = substr(preg_replace('/[^a-zA-Z0-9_-]/', '_', $reason), 0, 40);
        @copy($file, $backupDir . '/resource-leads-' . $stamp . '-' . $safe . '.json');
        res_prune_backups($backupDir);
    }
    @file_put_contents($file, json_encode(array_values($leads), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
}

function res_clean_text($v, $maxLen = 4000) {
    if (!is_string($v) && !is_numeric($v)) return '';
    return mb_substr(trim(strip_tags((string) $v)), 0, $maxLen);
}

function res_clean_url($v, $maxLen = 1000) {
    $s = trim((string) ($v ?? ''));
    if ($s === '') return '';
    if (preg_match('/^(javascript|data|vbscript):/i', $s)) return '';
    if (substr($s, 0, 1) === '/' || preg_match('/^https?:\/\//i', $s)) {
        return mb_substr($s, 0, $maxLen);
    }
    return '';
}

function res_slugify($text) {
    $s = strtolower(trim((string) $text));
    $s = preg_replace('/[^a-z0-9]+/', '-', $s);
    return trim((string) $s, '-');
}

function res_find_by_id_or_slug($resources, $idOrSlug) {
    $t = strtolower(trim((string) $idOrSlug));
    foreach ($resources as $i => $r) {
        if (strtolower((string) ($r['id'] ?? '')) === $t || strtolower((string) ($r['slug'] ?? '')) === $t) {
            return [$i, $r];
        }
    }
    return [-1, null];
}

function res_default_lead_form() {
    return [
        'heading' => 'Get Instant Free Access',
        'description' => 'Enter your details below to unlock your downloadable resource immediately.',
        'submitButtonText' => 'Download Resource Now',
        'subNote' => '100% Free Instant Access · Delivered securely on the next screen',
        'fields' => [
            'name' => ['enabled' => true, 'required' => true, 'label' => 'Full Name', 'placeholder' => 'Enter your full name'],
            'email' => ['enabled' => true, 'required' => true, 'label' => 'Email Address', 'placeholder' => 'you@example.com'],
            'whatsapp' => ['enabled' => true, 'required' => false, 'label' => 'WhatsApp Number', 'placeholder' => '9876543210'],
            'location' => ['enabled' => true, 'required' => false, 'label' => 'City / Location', 'placeholder' => 'Your City'],
        ],
        'customFields' => [],
        'targetSheet' => '',
        'webhookUrl' => '',
    ];
}

function res_sample_template() {
    $lf = res_default_lead_form();
    return [
        'slug' => 'subconscious-abundance-blueprint',
        'status' => 'draft',
        'featured' => false,
        'showOnListing' => true,
        'title' => 'The Subconscious Abundance Blueprint',
        'shortTagline' => 'Practical 7-Day Emotional Clearing & Inner Reprogramming Workbook',
        'shortDescription' => 'A concise, structured guide to identifying hidden inner blocks and practicing calm subconscious realignment in 10 minutes a day.',
        'fullDescription' => 'This workbook brings together foundational emotional awareness exercises, reflective prompts, and daily alignment rituals taught by Raagesh Ambattu.',
        'resourceType' => 'eBook',
        'category' => 'Abundance & Mindset',
        'author' => 'Raagesh Ambattu',
        'coverImage' => '/assets/Logo/raagesh-ambattu.png',
        'landingContent' => [
            'mainHeading' => 'The Subconscious Abundance Blueprint',
            'subheading' => 'Release unseen inner resistance and cultivate steady, grounded clarity.',
            'introduction' => 'Download this free step-by-step eBook to understand how subconscious habits shape everyday decisions, relationships, and abundance.',
            'aboutHeading' => 'About This Guide',
            'aboutContent' => '<p>Inside this practical guide, you will discover repeatable reflection prompts and gentle nervous-system reset exercises.</p><ul><li>Clarify emotional triggers cleanly</li><li>Replace overwhelm with deliberate intention</li></ul>',
            'benefitsHeading' => 'What You Will Gain',
            'benefitsDescription' => 'Designed to be read cleanly in one sitting and revisited daily.',
            'benefitsList' => [
                ['title' => 'Pattern Clarity', 'description' => 'Spot repetitive subconscious loops that quietly drain focus.'],
                ['title' => 'Emotional Reset Rituals', 'description' => 'Simple 5-minute clearing practices for stressful moments.'],
                ['title' => 'Daily Alignment Plan', 'description' => 'A structured 7-day integration checklist.'],
            ],
            'bottomCtaHeading' => 'Ready to Unlock Your Copy?',
            'bottomCtaDescription' => 'Fill out the quick form above to access the direct download right away.',
            'ctaButtonText' => 'Download Now',
        ],
        'downloadConfig' => [
            'storedFileName' => '',
            'fileName' => '',
            'fileMime' => '',
            'fileSizeBytes' => 0,
            'downloadButtonText' => 'Download Now',
            'thankYouHeading' => 'Your Copy Is Ready!',
            'thankYouDescription' => 'Thank you for connecting. Click below to download your resource immediately.',
            'thankYouButtonText' => 'Download Resource Now',
        ],
        'leadForm' => $lf,
        'seo' => [
            'seoTitle' => 'The Subconscious Abundance Blueprint — Free eBook | Raagesh Ambattu',
            'metaDescription' => 'Download the free 7-day subconscious clearing & abundance workbook by Raagesh Ambattu.',
            'ogImage' => '/assets/Logo/raagesh-ambattu.png',
        ],
    ];
}

function res_validate_and_normalize($raw, $existing, $editingId = null) {
    $errors = [];
    if (!is_array($raw)) return [false, ['_root' => 'Invalid resource payload.'], null];

    $title = res_clean_text($raw['title'] ?? '', 200);
    if (mb_strlen($title) < 2) $errors['title'] = 'Resource title must be at least 2 characters.';

    $slug = strtolower(trim((string) ($raw['slug'] ?? ($title ? res_slugify($title) : ''))));
    if (!$slug || !preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $slug)) {
        $errors['slug'] = 'Slug must use lowercase letters, numbers, and hyphens only (e.g., subconscious-clarity-guide).';
    } elseif (in_array($slug, RES_RESERVED_SLUGS, true)) {
        $errors['slug'] = 'Slug "' . $slug . '" is reserved by system routes.';
    } else {
        foreach ($existing as $r) {
            if (strtolower((string) ($r['slug'] ?? '')) === $slug && ($editingId === null || ($r['id'] ?? '') !== $editingId)) {
                $errors['slug'] = 'Duplicate resource slug "' . $slug . '". Slugs must be unique.';
                break;
            }
        }
    }

    $shortDescription = res_clean_text($raw['shortDescription'] ?? '', 600);
    if (mb_strlen($shortDescription) < 5) $errors['shortDescription'] = 'Short description must be at least 5 characters.';

    $statusRaw = strtolower(trim((string) ($raw['status'] ?? 'draft')));
    if (!in_array($statusRaw, ['draft', 'published', 'unpublished'], true)) {
        $errors['status'] = 'Status must be draft, published, or unpublished.';
        $statusRaw = 'draft';
    }

    $rawType = res_clean_text($raw['resourceType'] ?? 'eBook', 60) ?: 'eBook';
    $resourceType = $rawType;
    foreach (RES_ALLOWED_TYPES as $t) {
        if (strtolower($t) === strtolower($rawType)) { $resourceType = $t; break; }
    }
    $category = res_clean_text($raw['category'] ?? 'Inner Transformation', 100);
    $shortTagline = res_clean_text($raw['shortTagline'] ?? '', 240);
    $fullDescription = res_clean_text($raw['fullDescription'] ?? $shortDescription, 5000);
    $author = res_clean_text($raw['author'] ?? '', 120);
    $coverImage = res_clean_url($raw['coverImage'] ?? '/assets/Logo/raagesh-ambattu.png') ?: '/assets/Logo/raagesh-ambattu.png';

    $rawLc = is_array($raw['landingContent'] ?? null) ? $raw['landingContent'] : [];
    $aboutRaw = $rawLc['aboutContent'] ?? ($rawLc['aboutHtml'] ?? '');
    $aboutContent = res_sanitize_rich_html($aboutRaw, 15000);
    if ($aboutContent === '') {
        $aboutContent = '<p>' . res_h(res_clean_text($fullDescription ?: $shortDescription, 3000)) . '</p>';
    }

    $benefitsList = [];
    if (is_array($rawLc['benefitsList'] ?? null)) {
        foreach (array_slice($rawLc['benefitsList'], 0, 12) as $b) {
            if (!is_array($b)) continue;
            $bt = res_clean_text($b['title'] ?? '', 140);
            $bd = res_clean_text($b['description'] ?? '', 360);
            if ($bt !== '') $benefitsList[] = ['title' => $bt, 'description' => $bd];
        }
    }

    $landingContent = [
        'mainHeading' => res_clean_text($rawLc['mainHeading'] ?? $title, 240) ?: $title,
        'subheading' => res_clean_text($rawLc['subheading'] ?? $shortTagline, 300),
        'introduction' => res_clean_text($rawLc['introduction'] ?? $shortDescription, 1500),
        'aboutHeading' => res_clean_text($rawLc['aboutHeading'] ?? 'About the Resource', 160) ?: 'About the Resource',
        'aboutContent' => $aboutContent,
        'benefitsHeading' => res_clean_text($rawLc['benefitsHeading'] ?? 'Key Benefits & Takeaways', 160) ?: 'Key Benefits & Takeaways',
        'benefitsDescription' => res_clean_text($rawLc['benefitsDescription'] ?? '', 600),
        'benefitsList' => $benefitsList,
        'bottomCtaHeading' => res_clean_text($rawLc['bottomCtaHeading'] ?? ('Download ' . ($title ?: 'This Resource') . ' Free'), 220),
        'bottomCtaDescription' => res_clean_text($rawLc['bottomCtaDescription'] ?? 'Get instant digital access delivered straight to your screen.', 500),
        'ctaButtonText' => res_clean_text($rawLc['ctaButtonText'] ?? 'Download Now', 60) ?: 'Download Now',
    ];

    $rawDl = is_array($raw['downloadConfig'] ?? null) ? $raw['downloadConfig'] : [];
    $downloadConfig = [
        'storedFileName' => res_clean_text($rawDl['storedFileName'] ?? '', 180),
        'fileName' => res_clean_text($rawDl['fileName'] ?? '', 180),
        'fileMime' => res_clean_text($rawDl['fileMime'] ?? '', 120),
        'fileSizeBytes' => is_numeric($rawDl['fileSizeBytes'] ?? null) ? max(0, (int) round((float) $rawDl['fileSizeBytes'])) : 0,
        'downloadButtonText' => res_clean_text($rawDl['downloadButtonText'] ?? ($landingContent['ctaButtonText'] ?? 'Download Now'), 60) ?: 'Download Now',
        'thankYouHeading' => res_clean_text($rawDl['thankYouHeading'] ?? 'Thank You! Your Resource Is Ready', 200) ?: 'Thank You! Your Resource Is Ready',
        'thankYouDescription' => res_clean_text($rawDl['thankYouDescription'] ?? ('Thank you for downloading ' . ($title ?: 'this resource') . '. Click the button below to save your copy immediately.'), 1000),
        'thankYouButtonText' => res_clean_text($rawDl['thankYouButtonText'] ?? 'Download Resource Now', 70) ?: 'Download Resource Now',
    ];

    if ($statusRaw === 'published' && $downloadConfig['storedFileName'] === '') {
        $errors['downloadFile'] = 'Please upload a downloadable file (e.g., PDF or eBook) before publishing.';
    }

    $defs = res_default_lead_form();
    $rawLf = is_array($raw['leadForm'] ?? null) ? $raw['leadForm'] : [];
    $rawFields = is_array($rawLf['fields'] ?? null) ? $rawLf['fields'] : [];
    $normField = function ($cfg, $def, $forceEnabled = false) {
        $c = is_array($cfg) ? $cfg : [];
        return [
            'enabled' => $forceEnabled ? true : (!isset($c['enabled']) ? (bool) $def['enabled'] : (bool) $c['enabled']),
            'required' => $forceEnabled ? true : (isset($c['required']) ? (bool) $c['required'] : (bool) $def['required']),
            'label' => res_clean_text($c['label'] ?? $def['label'], 80) ?: $def['label'],
            'placeholder' => res_clean_text($c['placeholder'] ?? $def['placeholder'], 140),
        ];
    };
    $customFields = [];
    if (is_array($rawLf['customFields'] ?? null)) {
        foreach (array_slice($rawLf['customFields'], 0, 15) as $idx => $cf) {
            if (!is_array($cf)) continue;
            $label = res_clean_text($cf['label'] ?? '', 80);
            if ($label === '') continue;
            $fid = preg_replace('/[^a-z0-9_]/', '_', strtolower((string) ($cf['id'] ?? ($cf['name'] ?? $label))));
            $fid = trim((string) $fid, '_') ?: ('field_' . ($idx + 1));
            $ft = in_array($cf['type'] ?? '', ['text', 'textarea', 'select', 'number'], true) ? $cf['type'] : 'text';
            $opts = [];
            if (is_array($cf['options'] ?? null)) {
                $opts = array_values(array_filter(array_map(fn($o) => res_clean_text($o, 80), array_slice($cf['options'], 0, 20))));
            }
            $customFields[] = [
                'id' => $fid,
                'label' => $label,
                'type' => $ft,
                'required' => !empty($cf['required']),
                'placeholder' => res_clean_text($cf['placeholder'] ?? '', 120),
                'options' => $opts,
            ];
        }
    }

    $leadForm = [
        'heading' => res_clean_text($rawLf['heading'] ?? $defs['heading'], 160) ?: $defs['heading'],
        'description' => res_clean_text($rawLf['description'] ?? $defs['description'], 400),
        'submitButtonText' => res_clean_text($rawLf['submitButtonText'] ?? ($downloadConfig['downloadButtonText'] ?? $defs['submitButtonText']), 60) ?: $defs['submitButtonText'],
        'subNote' => res_clean_text($rawLf['subNote'] ?? $defs['subNote'], 200),
        'fields' => [
            'name' => $normField($rawFields['name'] ?? null, $defs['fields']['name'], true),
            'email' => $normField($rawFields['email'] ?? null, $defs['fields']['email'], true),
            'whatsapp' => $normField($rawFields['whatsapp'] ?? null, $defs['fields']['whatsapp'], false),
            'location' => $normField($rawFields['location'] ?? null, $defs['fields']['location'], false),
        ],
        'customFields' => $customFields,
        'targetSheet' => res_clean_text($rawLf['targetSheet'] ?? '', 120),
        'webhookUrl' => res_clean_url($rawLf['webhookUrl'] ?? ''),
    ];

    $rawSeo = is_array($raw['seo'] ?? null) ? $raw['seo'] : [];
    $seo = [
        'seoTitle' => res_clean_text($rawSeo['seoTitle'] ?? (($title ?: '') . ' | Resources — Raagesh Ambattu'), 180),
        'metaDescription' => res_clean_text($rawSeo['metaDescription'] ?? $shortDescription, 320),
        'ogImage' => res_clean_url($rawSeo['ogImage'] ?? $coverImage) ?: $coverImage,
    ];

    $norm = [
        'id' => res_clean_text($raw['id'] ?? '', 80) ?: null,
        'slug' => $slug,
        'status' => $statusRaw,
        'featured' => !empty($raw['featured']),
        'showOnListing' => !isset($raw['showOnListing']) || (bool) $raw['showOnListing'],
        'title' => $title,
        'shortTagline' => $shortTagline,
        'shortDescription' => $shortDescription,
        'fullDescription' => $fullDescription,
        'resourceType' => $resourceType,
        'category' => $category,
        'author' => $author,
        'coverImage' => $coverImage,
        'landingContent' => $landingContent,
        'downloadConfig' => $downloadConfig,
        'leadForm' => $leadForm,
        'seo' => $seo,
    ];

    return [empty($errors), $errors, $norm];
}

function res_compute_analytics($resourcesFile, $leadsFile, $viewsFile) {
    $resources = res_read_json_array($resourcesFile);
    $leads = res_read_json_array($leadsFile);
    $viewsStore = res_read_views($viewsFile);
    $viewsByRes = $viewsStore['byResource'];

    $publishedResources = 0;
    $draftResources = 0;
    $unpublishedResources = 0;
    foreach ($resources as $r) {
        $st = strtolower((string) ($r['status'] ?? 'draft'));
        if ($st === 'published') $publishedResources++;
        elseif ($st === 'unpublished') $unpublishedResources++;
        else $draftResources++;
    }

    $totalLeads = count($leads);
    $statusMap = array_fill_keys(RES_LEAD_STATUSES, 0);
    $leadsByRes = [];
    $dlByRes = [];
    $byDate = [];
    $byCategory = [];
    $byType = [];
    $convertedCount = 0;
    $totalLeadDownloads = 0;

    foreach ($leads as $l) {
        $st = in_array($l['status'] ?? '', RES_LEAD_STATUSES, true) ? $l['status'] : 'New Lead';
        $statusMap[$st] = ($statusMap[$st] ?? 0) + 1;
        if ($st === 'Converted') $convertedCount++;
        $dlCnt = (int) ($l['downloadedCount'] ?? 0);
        $totalLeadDownloads += $dlCnt;
        $rid = (string) ($l['resourceId'] ?? '');
        if ($rid !== '') {
            $leadsByRes[$rid] = ($leadsByRes[$rid] ?? 0) + 1;
            $dlByRes[$rid] = ($dlByRes[$rid] ?? 0) + $dlCnt;
        }
        $day = substr((string) ($l['submittedAt'] ?? ($l['createdAt'] ?? '')), 0, 10);
        if ($day !== '') $byDate[$day] = ($byDate[$day] ?? 0) + 1;
        $cat = trim((string) ($l['resourceCategory'] ?? '')) ?: 'General';
        $byCategory[$cat] = ($byCategory[$cat] ?? 0) + 1;
        $tp = trim((string) ($l['resourceType'] ?? '')) ?: 'eBook';
        $byType[$tp] = ($byType[$tp] ?? 0) + 1;
    }

    ksort($byDate);
    $timeline = [];
    foreach ($byDate as $d => $c) $timeline[] = ['date' => $d, 'leads' => $c];

    $byResource = [];
    $totalViews = 0;
    $totalMetricDownloads = 0;
    foreach ($resources as $r) {
        $rid = (string) ($r['id'] ?? '');
        $m = is_array($viewsByRes[$rid] ?? null) ? $viewsByRes[$rid] : ['views' => 0, 'downloads' => 0];
        $views = (int) ($m['views'] ?? 0);
        $resLeads = $leadsByRes[$rid] ?? 0;
        $downloads = max((int) ($m['downloads'] ?? 0), $dlByRes[$rid] ?? 0);
        $totalViews += $views;
        $totalMetricDownloads += $downloads;
        $conv = $views > 0 ? round(($resLeads / $views) * 100, 1) : 0;
        $byResource[] = [
            'resourceId' => $rid,
            'resourceSlug' => $r['slug'] ?? '',
            'title' => $r['title'] ?? '',
            'status' => strtolower((string) ($r['status'] ?? 'draft')),
            'resourceType' => $r['resourceType'] ?? 'eBook',
            'category' => $r['category'] ?? '',
            'totalLeads' => $resLeads,
            'views' => $views,
            'downloads' => $downloads,
            'conversionRate' => $conv,
        ];
    }

    $totalDownloads = max($totalLeadDownloads, $totalMetricDownloads);
    $overallConv = $totalViews > 0 ? round(($totalLeads / $totalViews) * 100, 1) : 0;
    $byStatus = [];
    foreach ($statusMap as $s => $c) $byStatus[] = ['status' => $s, 'count' => $c];
    $catArr = [];
    foreach ($byCategory as $k => $c) $catArr[] = ['name' => $k, 'count' => $c];
    usort($catArr, fn($a, $b) => $b['count'] <=> $a['count']);
    $typeArr = [];
    foreach ($byType as $k => $c) $typeArr[] = ['name' => $k, 'count' => $c];
    usort($typeArr, fn($a, $b) => $b['count'] <=> $a['count']);

    return [
        'totalResources' => count($resources),
        'publishedResources' => $publishedResources,
        'draftResources' => $draftResources,
        'unpublishedResources' => $unpublishedResources,
        'totalLeads' => $totalLeads,
        'totalViews' => $totalViews,
        'totalDownloads' => $totalDownloads,
        'convertedCount' => $convertedCount,
        'overallConversionRate' => $overallConv,
        'byStatus' => $byStatus,
        'byResource' => $byResource,
        'byCategory' => $catArr,
        'byType' => $typeArr,
        'timeline' => array_slice($timeline, -60),
    ];
}

function res_filter_leads($leadsFile) {
    $leads = res_read_json_array($leadsFile);
    $resourceId = trim((string) ($_GET['resourceId'] ?? ''));
    $status = trim((string) ($_GET['status'] ?? ''));
    $dateFrom = trim((string) ($_GET['dateFrom'] ?? ''));
    $dateTo = trim((string) ($_GET['dateTo'] ?? ''));
    $q = strtolower(trim((string) ($_GET['q'] ?? '')));
    $sort = trim((string) ($_GET['sort'] ?? 'newest'));

    $filtered = array_values(array_filter($leads, function ($l) use ($resourceId, $status, $dateFrom, $dateTo, $q) {
        if ($resourceId !== '' && ($l['resourceId'] ?? '') !== $resourceId && ($l['resourceSlug'] ?? '') !== $resourceId) return false;
        if ($status !== '' && ($l['status'] ?? '') !== $status) return false;
        $day = substr((string) ($l['submittedAt'] ?? ($l['createdAt'] ?? '')), 0, 10);
        if ($dateFrom !== '' && $day !== '' && $day < $dateFrom) return false;
        if ($dateTo !== '' && $day !== '' && $day > $dateTo) return false;
        if ($q !== '') {
            $hay = strtolower(implode(' ', [
                $l['fullName'] ?? '', $l['email'] ?? '', $l['whatsapp'] ?? '',
                $l['location'] ?? '', $l['resourceTitle'] ?? '', $l['referenceId'] ?? '',
            ]));
            if (strpos($hay, $q) === false) return false;
        }
        return true;
    }));

    usort($filtered, function ($a, $b) use ($sort) {
        $ta = strtotime((string) ($a['submittedAt'] ?? ($a['createdAt'] ?? ''))) ?: 0;
        $tb = strtotime((string) ($b['submittedAt'] ?? ($b['createdAt'] ?? ''))) ?: 0;
        return $sort === 'oldest' ? ($ta <=> $tb) : ($tb <=> $ta);
    });
    return $filtered;
}

function res_csv_escape($val) {
    $s = (string) ($val ?? '');
    if (preg_match('/^[=+\-@]/', $s)) $s = "'" . $s;
    return '"' . str_replace('"', '""', $s) . '"';
}

function res_stream_download($filesDir, $resource, $forceInline = true) {
    $dl = is_array($resource['downloadConfig'] ?? null) ? $resource['downloadConfig'] : [];
    $stored = (string) ($dl['storedFileName'] ?? '');
    if ($stored === '') {
        res_admin_json(404, ['success' => false, 'error' => 'No file is currently configured for this resource.']);
    }
    $resolved = realpath($filesDir . '/' . basename($stored));
    $baseReal = realpath($filesDir);
    if (!$resolved || !$baseReal || strpos($resolved, $baseReal . DIRECTORY_SEPARATOR) !== 0 || !is_file($resolved)) {
        res_admin_json(404, ['success' => false, 'error' => 'Downloadable file was not found on the server.']);
    }
    $dlName = preg_replace('/[^a-zA-Z0-9._-]/', '-', (string) ($dl['fileName'] ?? $stored));
    $mime = $dl['fileMime'] ?? 'application/octet-stream';
    header('Content-Type: ' . $mime);
    header('Content-Length: ' . filesize($resolved));
    header('Content-Disposition: attachment; filename="' . $dlName . '"');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: private, no-store');
    if ($_SERVER['REQUEST_METHOD'] === 'HEAD') exit;
    readfile($resolved);
    exit;
}

// Route resolution
$route = trim((string) ($_GET['route'] ?? ''), '/');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

// Preview route (/resources/preview/<slug>[/thank-you])
if ($route === 'preview') {
    $user = res_verify_session($COOKIE_NAME, $ADMIN_SECRET, $CONFIGURED);
    if (!$user) {
        http_response_code(401);
        header('Content-Type: text/html; charset=utf-8');
        echo '<h1>401 Unauthorized</h1><p>Please sign in at <a href="/events/admin">/events/admin</a> to preview draft resources.</p>';
        exit;
    }
    $slug = trim((string) ($_GET['slug'] ?? ''));
    $isTy = !empty($_GET['thankyou']);
    $resources = res_read_json_array($RESOURCES_FILE);
    list(, $res) = res_find_by_id_or_slug($resources, $slug);
    if (!$res) {
        http_response_code(404);
        header('Content-Type: text/html; charset=utf-8');
        echo '<h1>404 Resource Not Found</h1>';
        exit;
    }
    header('Content-Type: text/html; charset=utf-8');
    header('X-Frame-Options: SAMEORIGIN');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store');
    echo $isTy ? res_render_thank_you_html($res, true) : res_render_landing_html($res, true);
    exit;
}

// Require valid admin session for all /api/resources-admin/* endpoints
$adminUser = res_verify_session($COOKIE_NAME, $ADMIN_SECRET, $CONFIGURED);
if (!$adminUser) {
    res_admin_json(401, ['success' => false, 'error' => 'Authentication required.']);
}

if (in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'], true) && !res_is_same_origin()) {
    res_admin_json(403, ['success' => false, 'error' => 'Cross-origin mutation rejected.']);
}

// Sample template
if ($route === 'sample-template' && $method === 'GET') {
    res_admin_json(200, ['success' => true, 'sample' => res_sample_template()]);
}

// Assets listing
if ($route === 'assets' && $method === 'GET') {
    $images = [];
    foreach ([$ROOT_DIR . '/images/resources' => '/images/resources', $ROOT_DIR . '/assets/Logo' => '/assets/Logo', $ROOT_DIR . '/assets/Images' => '/assets/Images'] as $dir => $prefix) {
        if (!is_dir($dir)) continue;
        $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS));
        foreach ($it as $file) {
            if (!$file->isFile()) continue;
            if (preg_match('/\.(png|jpe?g|webp)$/i', $file->getFilename())) {
                $rel = str_replace('\\', '/', substr($file->getPathname(), strlen($dir)));
                $images[] = $prefix . $rel;
            }
        }
    }
    sort($images);
    res_admin_json(200, ['success' => true, 'images' => $images]);
}

// Upload Cover / OG Image
if ($route === 'upload-image' && $method === 'POST') {
    $raw = file_get_contents('php://input');
    $body = json_decode((string) $raw, true);
    if (!is_array($body)) res_admin_json(400, ['success' => false, 'error' => 'Invalid JSON request.']);
    $dataUrl = (string) ($body['dataUrl'] ?? '');
    if (!preg_match('/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+\/=]+)$/', $dataUrl, $m)) {
        res_admin_json(422, ['success' => false, 'error' => 'Only PNG, JPG, JPEG, and WebP images are allowed.']);
    }
    $mime = strtolower($m[1]);
    $bin = base64_decode($m[2], true);
    if ($bin === false || strlen($bin) === 0 || strlen($bin) > 5 * 1024 * 1024) {
        res_admin_json(422, ['success' => false, 'error' => 'Image size must be between 1 byte and 5 MB.']);
    }
    $extMap = ['image/png' => '.png', 'image/jpeg' => '.jpg', 'image/jpg' => '.jpg', 'image/webp' => '.webp'];
    $ext = $extMap[$mime];
    $orig = pathinfo((string) ($body['filename'] ?? 'cover'), PATHINFO_FILENAME);
    $base = substr(preg_replace('/[^a-z0-9-]/', '-', strtolower($orig)), 0, 40) ?: 'resource-cover';
    if (!is_dir($IMG_UPLOADS_DIR)) @mkdir($IMG_UPLOADS_DIR, 0755, true);
    $finalName = $base . '-' . base_convert((string) time(), 10, 36) . '-' . bin2hex(random_bytes(2)) . $ext;
    if (@file_put_contents($IMG_UPLOADS_DIR . '/' . $finalName, $bin) === false) {
        res_admin_json(500, ['success' => false, 'error' => 'Failed writing uploaded image to disk.']);
    }
    res_admin_json(201, [
        'success' => true,
        'url' => '/images/resources/uploads/' . $finalName,
        'filename' => $finalName,
        'bytes' => strlen($bin),
    ]);
}

// Upload Downloadable Resource File (raw binary stream OR JSON base64)
if ($route === 'upload-file' && $method === 'POST') {
    $rawInput = file_get_contents('php://input');
    if ($rawInput === false || strlen($rawInput) === 0) {
        res_admin_json(422, ['success' => false, 'error' => 'Uploaded file is empty.']);
    }
    $allowedExts = ['.pdf', '.epub', '.zip', '.doc', '.docx', '.txt', '.mp3'];
    $mimeByExt = [
        '.pdf' => 'application/pdf',
        '.epub' => 'application/epub+zip',
        '.zip' => 'application/zip',
        '.doc' => 'application/msword',
        '.docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        '.txt' => 'text/plain; charset=utf-8',
        '.mp3' => 'audio/mpeg',
    ];
    $contentType = strtolower((string) ($_SERVER['CONTENT_TYPE'] ?? ''));
    $origName = '';
    $bin = '';
    $declaredMime = strtolower((string) ($_SERVER['HTTP_X_FILE_MIME'] ?? ''));

    if (strpos($contentType, 'application/json') !== false) {
        $json = json_decode($rawInput, true);
        if (!is_array($json) || empty($json['dataUrl'])) {
            res_admin_json(400, ['success' => false, 'error' => 'Invalid file upload payload.']);
        }
        $origName = (string) ($json['filename'] ?? 'resource.pdf');
        if (!preg_match('/^data:([^;]+);base64,([A-Za-z0-9+\/=]+)$/', (string) $json['dataUrl'], $dm)) {
            res_admin_json(422, ['success' => false, 'error' => 'Invalid file data URL encoding.']);
        }
        $declaredMime = strtolower($dm[1]);
        $bin = base64_decode($dm[2], true) ?: '';
    } else {
        $origName = (string) ($_GET['filename'] ?? ($_SERVER['HTTP_X_FILE_NAME'] ?? 'resource.pdf'));
        $origName = urldecode($origName);
        $bin = $rawInput;
    }

    $ext = strtolower('.' . pathinfo($origName, PATHINFO_EXTENSION));
    if (!in_array($ext, $allowedExts, true)) {
        res_admin_json(422, ['success' => false, 'error' => 'Unsupported file format. Allowed: ' . implode(', ', $allowedExts)]);
    }
    if (strlen($bin) === 0 || strlen($bin) > 25 * 1024 * 1024) {
        res_admin_json(422, ['success' => false, 'error' => 'File must be between 1 byte and 25 MB.']);
    }
    // Signature checks matching Node handler
    if ($ext === '.pdf' && substr($bin, 0, 5) !== '%PDF-') {
        res_admin_json(422, ['success' => false, 'error' => 'Uploaded .pdf file does not have a valid PDF signature.']);
    }
    if (($ext === '.zip' || $ext === '.docx' || $ext === '.epub') && substr($bin, 0, 4) !== "PK\x03\x04") {
        res_admin_json(422, ['success' => false, 'error' => 'Uploaded archive/document does not match ' . strtoupper($ext) . ' format.']);
    }
    if ($ext === '.doc' && substr($bin, 0, 4) !== "\xD0\xCF\x11\xE0") {
        res_admin_json(422, ['success' => false, 'error' => 'Uploaded .doc file signature is invalid.']);
    }

    if (!is_dir($FILES_DIR)) @mkdir($FILES_DIR, 0700, true);
    $baseName = substr(preg_replace('/[^a-z0-9-]/', '-', strtolower(pathinfo($origName, PATHINFO_FILENAME))), 0, 48) ?: 'resource-file';
    $storedFileName = $baseName . '-' . base_convert((string) time(), 10, 36) . '-' . bin2hex(random_bytes(3)) . $ext;
    if (@file_put_contents($FILES_DIR . '/' . $storedFileName, $bin) === false) {
        res_admin_json(500, ['success' => false, 'error' => 'Failed writing downloadable file to disk.']);
    }
    $cleanOriginal = preg_replace('/[^a-zA-Z0-9._ -]/', '-', basename($origName));
    res_admin_json(201, [
        'success' => true,
        'storedFileName' => $storedFileName,
        'fileName' => $cleanOriginal,
        'fileMime' => $mimeByExt[$ext] ?? ($declaredMime ?: 'application/octet-stream'),
        'fileSizeBytes' => strlen($bin),
    ]);
}

// Analytics
if ($route === 'analytics' && $method === 'GET') {
    $analytics = res_compute_analytics($RESOURCES_FILE, $LEADS_FILE, $VIEWS_FILE);
    res_admin_json(200, array_merge(['success' => true, 'statuses' => RES_LEAD_STATUSES], $analytics));
}

// Backups
if ($route === 'backups' && $method === 'GET') {
    $listBackups = function ($dir) {
        if (!is_dir($dir)) return [];
        $files = array_values(array_filter(scandir($dir) ?: [], fn($f) => substr($f, -5) === '.json'));
        rsort($files);
        $out = [];
        foreach (array_slice($files, 0, 20) as $f) {
            $p = $dir . '/' . $f;
            $out[] = ['filename' => $f, 'bytes' => filesize($p), 'modifiedAt' => gmdate('c', filemtime($p))];
        }
        return $out;
    };
    res_admin_json(200, [
        'success' => true,
        'resourcesBackups' => $listBackups($RES_BACKUP_DIR),
        'resourceLeadsBackups' => $listBackups($LEADS_BACKUP_DIR),
    ]);
}

if ($route === 'backups/restore' && $method === 'POST') {
    $body = json_decode((string) file_get_contents('php://input'), true);
    $kind = (string) ($body['kind'] ?? '');
    $filename = (string) ($body['filename'] ?? '');
    if (!in_array($kind, ['resources', 'resource_leads'], true) || !preg_match('/^[a-zA-Z0-9._-]+\.json$/', $filename)) {
        res_admin_json(422, ['success' => false, 'error' => 'Valid backup kind and filename required.']);
    }
    $dir = $kind === 'resources' ? $RES_BACKUP_DIR : $LEADS_BACKUP_DIR;
    $path = $dir . '/' . basename($filename);
    if (!file_exists($path)) res_admin_json(404, ['success' => false, 'error' => 'Backup file not found.']);
    $parsed = json_decode((string) file_get_contents($path), true);
    if (!is_array($parsed)) res_admin_json(422, ['success' => false, 'error' => 'Backup file is not valid JSON.']);
    if ($kind === 'resources') {
        res_write_resources($RESOURCES_FILE, $RES_BACKUP_DIR, $parsed, 'restore-' . $filename);
        res_sync_to_disk($ROOT_DIR, $parsed);
    } else {
        res_write_leads($LEADS_FILE, $LEADS_BACKUP_DIR, $parsed, 'pre-restore-' . $filename);
    }
    res_admin_json(200, ['success' => true, 'kind' => $kind, 'filename' => $filename, 'count' => count($parsed)]);
}

// Leads CSV Export
if ($route === 'leads/export' && $method === 'GET') {
    $leads = res_filter_leads($LEADS_FILE);
    $idsParam = trim((string) ($_GET['ids'] ?? ''));
    if ($idsParam !== '') {
        $idSet = array_filter(array_map('trim', explode(',', $idsParam)));
        $leads = array_values(array_filter($leads, fn($l) => in_array($l['id'] ?? '', $idSet, true)));
    }
    $headers = ['Lead ID', 'Reference ID', 'Submitted Date', 'Full Name', 'Email', 'WhatsApp', 'Location', 'Resource', 'Resource Type', 'Category', 'Lead Status', 'Downloads', 'Notes'];
    $rows = [implode(',', array_map('res_csv_escape', $headers))];
    foreach ($leads as $l) {
        $rows[] = implode(',', array_map('res_csv_escape', [
            $l['id'] ?? '', $l['referenceId'] ?? '', $l['submittedAt'] ?? ($l['createdAt'] ?? ''),
            $l['fullName'] ?? '', $l['email'] ?? '', $l['whatsapp'] ?? '', $l['location'] ?? '',
            $l['resourceTitle'] ?? '', $l['resourceType'] ?? '', $l['resourceCategory'] ?? '',
            $l['status'] ?? 'New Lead', $l['downloadedCount'] ?? 0, $l['notes'] ?? '',
        ]));
    }
    $stamp = gmdate('Y-m-d');
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="resource-leads-' . $stamp . '.csv"');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store');
    echo implode("\r\n", $rows);
    exit;
}

// Leads Collection
if ($route === 'leads' && $method === 'GET') {
    $leads = res_filter_leads($LEADS_FILE);
    res_admin_json(200, ['success' => true, 'leads' => $leads, 'statuses' => RES_LEAD_STATUSES]);
}

// Lead Item
if (preg_match('#^leads/([^/]+)$#', $route, $lm)) {
    $leadId = urldecode($lm[1]);
    $leads = res_read_json_array($LEADS_FILE);
    $foundIdx = -1;
    foreach ($leads as $i => $l) {
        if (($l['id'] ?? '') === $leadId) { $foundIdx = $i; break; }
    }
    if ($foundIdx === -1) res_admin_json(404, ['success' => false, 'error' => 'Resource lead not found.']);

    if ($method === 'GET') {
        res_admin_json(200, ['success' => true, 'lead' => $leads[$foundIdx]]);
    }
    if ($method === 'PUT' || $method === 'PATCH') {
        $body = json_decode((string) file_get_contents('php://input'), true);
        if (!is_array($body)) res_admin_json(400, ['success' => false, 'error' => 'Invalid JSON request body.']);
        $cur = $leads[$foundIdx];
        if (isset($body['status'])) {
            $st = trim((string) $body['status']);
            if (!in_array($st, RES_LEAD_STATUSES, true)) {
                res_admin_json(422, ['success' => false, 'error' => 'Invalid lead status.']);
            }
            $cur['status'] = $st;
        }
        if (isset($body['notes'])) {
            $cur['notes'] = res_clean_text($body['notes'], 2000);
        }
        $cur['updatedAt'] = gmdate('c');
        $leads[$foundIdx] = $cur;
        res_write_leads($LEADS_FILE, $LEADS_BACKUP_DIR, $leads, 'update-lead');
        res_admin_json(200, ['success' => true, 'lead' => $cur]);
    }
    if ($method === 'DELETE') {
        $deleted = $leads[$foundIdx];
        array_splice($leads, $foundIdx, 1);
        res_write_leads($LEADS_FILE, $LEADS_BACKUP_DIR, $leads, 'delete-lead');
        res_admin_json(200, ['success' => true, 'deletedId' => $deleted['id'] ?? $leadId]);
    }
}

// Collection Routes: GET / POST /api/resources-admin[/resources]
if ($route === '' || $route === 'resources') {
    if ($method === 'GET') {
        $q = strtolower(trim((string) ($_GET['q'] ?? '')));
        $st = strtolower(trim((string) ($_GET['status'] ?? '')));
        $ty = strtolower(trim((string) ($_GET['type'] ?? '')));
        $analytics = res_compute_analytics($RESOURCES_FILE, $LEADS_FILE, $VIEWS_FILE);
        $statsMap = [];
        foreach ($analytics['byResource'] as $row) {
            $statsMap[$row['resourceId']] = $row;
        }
        $resources = res_read_json_array($RESOURCES_FILE);
        $list = [];
        foreach ($resources as $r) {
            $rid = (string) ($r['id'] ?? '');
            $s = $statsMap[$rid] ?? ['totalLeads' => 0, 'views' => 0, 'downloads' => 0, 'conversionRate' => 0];
            $item = array_merge($r, [
                'leadCount' => $s['totalLeads'],
                'viewCount' => $s['views'],
                'downloadCount' => $s['downloads'],
                'conversionRate' => $s['conversionRate'],
            ]);
            $rStatus = strtolower(trim((string) ($item['status'] ?? 'draft')));
            if ($st !== '' && in_array($st, ['draft', 'published', 'unpublished'], true) && $rStatus !== $st) continue;
            if ($ty !== '' && strtolower((string) ($item['resourceType'] ?? '')) !== $ty) continue;
            if ($q !== '') {
                $hay = strtolower(($item['title'] ?? '') . ' ' . ($item['slug'] ?? '') . ' ' . ($item['category'] ?? ''));
                if (strpos($hay, $q) === false) continue;
            }
            $list[] = $item;
        }
        res_admin_json(200, ['success' => true, 'resources' => $list]);
    }

    if ($method === 'POST') {
        $body = json_decode((string) file_get_contents('php://input'), true);
        if (!is_array($body)) res_admin_json(400, ['success' => false, 'error' => 'Invalid JSON request body.']);
        $existing = res_read_json_array($RESOURCES_FILE);
        list($valid, $errs, $norm) = res_validate_and_normalize($body, $existing, null);
        if (!$valid) {
            $code = (isset($errs['slug']) && strpos($errs['slug'], 'Duplicate') !== false) ? 409 : 422;
            res_admin_json($code, ['success' => false, 'error' => reset($errs) ?: 'Validation failed.', 'errors' => $errs]);
        }
        $now = gmdate('c');
        $short = substr(preg_replace('/[^a-z0-9]/', '', $norm['slug']), 0, 12) ?: 'resource';
        $norm['id'] = $norm['id'] ?: ('res-' . $short . '-' . bin2hex(random_bytes(3)));
        $norm['createdAt'] = $now;
        $norm['updatedAt'] = $now;
        $existing[] = $norm;
        res_write_resources($RESOURCES_FILE, $RES_BACKUP_DIR, $existing, 'create-' . $norm['slug']);
        res_sync_to_disk($ROOT_DIR, $existing, null, null, $norm['slug']);
        res_admin_json(201, ['success' => true, 'resource' => $norm]);
    }
}

// Validate without saving
if ($route === 'validate' && $method === 'POST') {
    $body = json_decode((string) file_get_contents('php://input'), true);
    if (!is_array($body)) res_admin_json(400, ['success' => false, 'error' => 'Invalid JSON syntax.']);
    $existing = res_read_json_array($RESOURCES_FILE);
    $payload = is_array($body['resource'] ?? null) ? $body['resource'] : $body;
    list($valid, $errs, $norm) = res_validate_and_normalize($payload, $existing, $body['editingId'] ?? null);
    res_admin_json($valid ? 200 : 422, [
        'success' => $valid,
        'valid' => $valid,
        'errors' => $errs,
        'normalized' => $norm,
    ]);
}

// Item Routes: /resources/<idOrSlug>[/action]
if (preg_match('#^resources/([^/]+)(?:/([^/]+))?$#', $route, $rm)) {
    $idOrSlug = urldecode($rm[1]);
    $action = $rm[2] ?? '';
    $resources = res_read_json_array($RESOURCES_FILE);
    list($idx, $current) = res_find_by_id_or_slug($resources, $idOrSlug);
    if ($idx === -1) res_admin_json(404, ['success' => false, 'error' => 'Resource not found.']);

    if ($action === '' && $method === 'GET') {
        res_admin_json(200, ['success' => true, 'resource' => $current]);
    }
    if ($action === '' && ($method === 'PUT' || $method === 'PATCH')) {
        $body = json_decode((string) file_get_contents('php://input'), true);
        if (!is_array($body)) res_admin_json(400, ['success' => false, 'error' => 'Invalid JSON request body.']);
        $prevSlug = $current['slug'] ?? '';
        $merged = array_merge($current, $body);
        $merged['id'] = $current['id'];
        list($valid, $errs, $norm) = res_validate_and_normalize($merged, $resources, $current['id']);
        if (!$valid) {
            $code = (isset($errs['slug']) && strpos($errs['slug'], 'Duplicate') !== false) ? 409 : 422;
            res_admin_json($code, ['success' => false, 'error' => reset($errs) ?: 'Validation failed.', 'errors' => $errs]);
        }
        $norm['id'] = $current['id'];
        $norm['createdAt'] = $current['createdAt'] ?? gmdate('c');
        $norm['updatedAt'] = gmdate('c');
        $resources[$idx] = $norm;
        res_write_resources($RESOURCES_FILE, $RES_BACKUP_DIR, $resources, 'update-' . $norm['slug']);
        res_sync_to_disk($ROOT_DIR, $resources, $prevSlug, null, $norm['slug']);
        res_admin_json(200, ['success' => true, 'resource' => $norm]);
    }
    if ($action === '' && $method === 'DELETE') {
        array_splice($resources, $idx, 1);
        res_write_resources($RESOURCES_FILE, $RES_BACKUP_DIR, $resources, 'delete-' . ($current['slug'] ?? 'resource'));
        res_sync_to_disk($ROOT_DIR, $resources, null, $current['slug'] ?? null, null);
        res_admin_json(200, ['success' => true, 'deletedId' => $current['id'], 'deletedSlug' => $current['slug'] ?? '']);
    }
    if ($action === 'status' && $method === 'POST') {
        $body = json_decode((string) file_get_contents('php://input'), true);
        if (!is_array($body)) res_admin_json(400, ['success' => false, 'error' => 'Invalid JSON request body.']);
        $st = strtolower(trim((string) ($body['status'] ?? '')));
        if (!in_array($st, ['draft', 'published', 'unpublished'], true)) {
            res_admin_json(422, ['success' => false, 'error' => 'Status must be draft, published, or unpublished.']);
        }
        $merged = array_merge($current, ['status' => $st]);
        list($valid, $errs, $norm) = res_validate_and_normalize($merged, $resources, $current['id']);
        if (!$valid) {
            res_admin_json(422, ['success' => false, 'error' => reset($errs) ?: 'Status update failed.', 'errors' => $errs]);
        }
        $norm['id'] = $current['id'];
        $norm['createdAt'] = $current['createdAt'] ?? gmdate('c');
        $norm['updatedAt'] = gmdate('c');
        $resources[$idx] = $norm;
        res_write_resources($RESOURCES_FILE, $RES_BACKUP_DIR, $resources, 'status-' . $norm['slug'] . '-' . $st);
        res_sync_to_disk($ROOT_DIR, $resources, null, null, $norm['slug']);
        res_admin_json(200, ['success' => true, 'resource' => $norm]);
    }
    if ($action === 'duplicate' && $method === 'POST') {
        $base = res_slugify(($current['slug'] ?? 'resource') . '-copy') ?: 'resource-copy';
        $cand = $base;
        $c = 2;
        $slugs = array_map(fn($r) => strtolower((string) ($r['slug'] ?? '')), $resources);
        while (in_array(strtolower($cand), $slugs, true)) {
            $cand = $base . '-' . $c;
            $c++;
        }
        $now = gmdate('c');
        $clone = $current;
        $short = substr(preg_replace('/[^a-z0-9]/', '', $cand), 0, 12) ?: 'resource';
        $clone['id'] = 'res-' . $short . '-' . bin2hex(random_bytes(3));
        $clone['slug'] = $cand;
        $clone['title'] = ($current['title'] ?? 'Resource') . ' (Copy)';
        $clone['status'] = 'draft';
        $clone['featured'] = false;
        $clone['createdAt'] = $now;
        $clone['updatedAt'] = $now;
        $resources[] = $clone;
        res_write_resources($RESOURCES_FILE, $RES_BACKUP_DIR, $resources, 'duplicate-' . $cand);
        res_sync_to_disk($ROOT_DIR, $resources, null, null, $cand);
        res_admin_json(201, ['success' => true, 'resource' => $clone]);
    }
    if ($action === 'download' && ($method === 'GET' || $method === 'HEAD')) {
        res_stream_download($FILES_DIR, $current, true);
    }
}

res_admin_json(404, ['success' => false, 'error' => 'Unknown Resources Admin endpoint.']);
