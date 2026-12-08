<?php
/**
 * Standalone PHP Public Events API (/api/events)
 * Returns published & completed events from server/data/events.json.
 */

error_reporting(0);
ini_set('display_errors', '0');

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Cache-Control: no-store, no-cache, must-revalidate');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'Method not allowed.']);
    exit;
}

$dataFile = dirname(__DIR__) . '/server/data/events.json';
$regFile = dirname(__DIR__) . '/server/data/registrations.json';
$events = [];
if (file_exists($dataFile)) {
    $decoded = json_decode((string) file_get_contents($dataFile), true);
    if (is_array($decoded)) {
        $events = $decoded;
    }
}
$registrations = [];
if (file_exists($regFile)) {
    $decodedReg = json_decode((string) file_get_contents($regFile), true);
    if (is_array($decodedReg)) {
        $registrations = $decodedReg;
    }
}

function ev_eval_availability($ev, $regCount) {
    $status = strtolower((string) ($ev['status'] ?? 'draft'));
    if ($status === 'completed') {
        return ['isOpen' => false, 'reason' => 'This event has already been completed.'];
    }
    if ($status !== 'published') {
        return ['isOpen' => false, 'reason' => 'Registration is not open for this event.'];
    }
    $regStatus = strtolower((string) ($ev['registrationStatus'] ?? 'open'));
    if ($regStatus === 'closed') {
        return ['isOpen' => false, 'reason' => 'Registration for this event is currently closed.'];
    }
    $deadline = trim((string) ($ev['registrationDeadline'] ?? ''));
    if ($deadline !== '') {
        $dlTs = strtotime($deadline);
        if ($dlTs !== false && time() > $dlTs) {
            return ['isOpen' => false, 'reason' => 'The registration deadline for this event has passed.'];
        }
    }
    $maxP = isset($ev['maxParticipants']) && is_numeric($ev['maxParticipants']) && (int) $ev['maxParticipants'] > 0
        ? (int) $ev['maxParticipants']
        : null;
    if ($maxP !== null && $regCount >= $maxP) {
        return ['isOpen' => false, 'reason' => 'All participant seats for this event have been filled.'];
    }
    return ['isOpen' => true, 'reason' => ''];
}

function ev_sanitize_public($ev, $regCount) {
    $status = strtolower($ev['status'] ?? '');
    $evId = (string) ($ev['id'] ?? '');
    $evSlug = (string) ($ev['slug'] ?? '');
    $avail = ev_eval_availability($ev, $regCount);
    $showOnListing = !isset($ev['showOnListing']) || (bool) $ev['showOnListing'];
    $maxP = isset($ev['maxParticipants']) && is_numeric($ev['maxParticipants']) && (int) $ev['maxParticipants'] > 0
        ? (int) $ev['maxParticipants']
        : null;
    $priceObj = $ev['price'] ?? ['amount' => 0, 'currency' => 'INR', 'label' => '100% Free'];
    $payIn = is_array($ev['payment'] ?? null) ? $ev['payment'] : [];
    $priceAmt = (float) ($priceObj['amount'] ?? 0);
    $payType = (($payIn['type'] ?? '') === 'paid' || $priceAmt > 0) ? 'paid' : 'free';
    $isPaidEv = ($payType === 'paid');
    return [
        'id' => $evId,
        'slug' => $evSlug,
        'status' => $status,
        'featured' => !empty($ev['featured']),
        'showOnListing' => $showOnListing,
        'title' => $ev['title'] ?? '',
        'subtitle' => $ev['subtitle'] ?? '',
        'shortTagline' => $ev['shortTagline'] ?? ($ev['subtitle'] ?? ''),
        'shortDescription' => $ev['shortDescription'] ?? ($ev['description'] ?? ''),
        'bannerImage' => $ev['bannerImage'] ?? '',
        'cardImage' => $ev['cardImage'] ?? '',
        'dateDisplay' => $ev['dateDisplay'] ?? '',
        'dateShort' => $ev['dateShort'] ?? '',
        'timeDisplay' => $ev['timeDisplay'] ?? '',
        'timeShort' => $ev['timeShort'] ?? '',
        'startDateISO' => $ev['startDateISO'] ?? '',
        'endDateISO' => $ev['endDateISO'] ?? '',
        'startTime24' => $ev['startTime24'] ?? '',
        'endTime24' => $ev['endTime24'] ?? '',
        'duration' => $ev['duration'] ?? '',
        'timezone' => $ev['timezone'] ?? 'IST',
        'language' => $ev['language'] ?? '',
        'format' => $ev['format'] ?? '',
        'eventType' => $ev['eventType'] ?? 'Webinar',
        'mode' => $ev['mode'] ?? 'Online',
        'platform' => $ev['platform'] ?? 'Zoom',
        'location' => $ev['location'] ?? '',
        'category' => $ev['category'] ?? '',
        'price' => $priceObj,
        'isPaidEvent' => $isPaidEv,
        'payment' => [
            'type' => $payType,
            'gateway' => $isPaidEv ? (($payIn['gateway'] ?? '') === 'other' ? 'other' : 'razorpay') : 'none',
            'pageUrl' => $isPaidEv ? ($payIn['pageUrl'] ?? '') : '',
            'redirectEnabled' => $isPaidEv ? (!array_key_exists('redirectEnabled', $payIn) || (bool) $payIn['redirectEnabled']) : false,
        ],
        'registrationStatus' => $ev['registrationStatus'] ?? 'open',
        'maxParticipants' => $maxP,
        'registrationDeadline' => $ev['registrationDeadline'] ?? '',
        'registrationOpen' => $avail['isOpen'],
        'registrationClosedReason' => $avail['reason'],
        'registeredCount' => $regCount,
        'spotsRemaining' => $maxP !== null ? max(0, $maxP - $regCount) : null,
        'url' => '/events/' . $evSlug,
    ];
}

function ev_send_cached($payload) {
    $json = json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    $etag = 'W/"' . substr(sha1((string) $json), 0, 16) . '"';
    header('Cache-Control: public, max-age=15, must-revalidate');
    header('ETag: ' . $etag);
    $ifNoneMatch = trim((string) ($_SERVER['HTTP_IF_NONE_MATCH'] ?? ''));
    if ($ifNoneMatch !== '' && ($ifNoneMatch === '*' || strpos($ifNoneMatch, $etag) !== false)) {
        http_response_code(304);
        exit;
    }
    echo $json;
    exit;
}

$slug = isset($_GET['slug']) ? trim((string) $_GET['slug']) : '';
if ($slug !== '') {
    $matched = null;
    foreach ($events as $ev) {
        $status = strtolower($ev['status'] ?? '');
        if (($status === 'published' || $status === 'completed') && ($ev['slug'] ?? '') === $slug) {
            $matched = $ev;
            break;
        }
    }
    if (!$matched) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'Event not found.']);
        exit;
    }
    $evId = (string) ($matched['id'] ?? '');
    $regCount = 0;
    foreach ($registrations as $r) {
        if (($evId !== '' && ($r['eventId'] ?? '') === $evId) || ($r['eventSlug'] ?? '') === $slug) {
            $regCount++;
        }
    }
    ev_send_cached(['success' => true, 'event' => ev_sanitize_public($matched, $regCount)]);
}

$listedRaw = [];
$byId = [];
$bySlug = [];
foreach ($events as $ev) {
    $status = strtolower($ev['status'] ?? '');
    $showOnListing = !isset($ev['showOnListing']) || (bool) $ev['showOnListing'];
    if (($status === 'published' || $status === 'completed') && $showOnListing) {
        $listedRaw[] = $ev;
        $eid = (string) ($ev['id'] ?? '');
        $eslug = (string) ($ev['slug'] ?? '');
        if ($eid !== '') $byId[$eid] = $eid;
        if ($eslug !== '') $bySlug[$eslug] = $eid;
    }
}
$countMap = [];
foreach ($registrations as $r) {
    $m1 = !empty($r['eventId']) && isset($byId[$r['eventId']]) ? $byId[$r['eventId']] : null;
    $m2 = !empty($r['eventSlug']) && isset($bySlug[$r['eventSlug']]) ? $bySlug[$r['eventSlug']] : null;
    if ($m1 !== null) $countMap[$m1] = ($countMap[$m1] ?? 0) + 1;
    if ($m2 !== null && $m2 !== $m1) $countMap[$m2] = ($countMap[$m2] ?? 0) + 1;
}

$listedEvents = [];
foreach ($listedRaw as $ev) {
    $eid = (string) ($ev['id'] ?? '');
    $listedEvents[] = ev_sanitize_public($ev, $countMap[$eid] ?? 0);
}
ev_send_cached(['success' => true, 'events' => $listedEvents]);
