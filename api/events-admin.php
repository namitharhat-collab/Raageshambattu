<?php
/**
 * Standalone PHP Events Admin API (/api/events-admin)
 * Supports auth sessions, CRUD, JSON validation, image upload, preview, duplicate, status updates, and static HTML sync.
 */

error_reporting(0);
ini_set('display_errors', '0');

require_once __DIR__ . '/events-renderer.php';
require_once __DIR__ . '/events-leads-helper.php';

$ROOT_DIR = dirname(__DIR__);
$DATA_DIR = $ROOT_DIR . '/server/data';
$EVENTS_FILE = $DATA_DIR . '/events.json';
$BACKUP_DIR = $DATA_DIR . '/backups/events';
$UPLOADS_DIR = $ROOT_DIR . '/images/events/uploads';
$COOKIE_NAME = 'ra_events_admin_session';

function load_env_map($rootDir) {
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

$env = load_env_map($ROOT_DIR);
$ADMIN_USER = $env['EVENTS_ADMIN_USER'] ?? (getenv('EVENTS_ADMIN_USER') ?: 'admin');
$ADMIN_PASS = $env['EVENTS_ADMIN_PASSWORD'] ?? (getenv('EVENTS_ADMIN_PASSWORD') ?: '');
$ADMIN_SECRET = $env['EVENTS_ADMIN_SECRET'] ?? (getenv('EVENTS_ADMIN_SECRET') ?: hash('sha256', $ADMIN_USER . ':' . ($ADMIN_PASS ?: 'raagesh-events')));

function send_json($code, $payload) {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store, no-cache, must-revalidate');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function b64url_encode($data) {
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function b64url_decode($data) {
    $pad = strlen($data) % 4;
    if ($pad) $data .= str_repeat('=', 4 - $pad);
    return base64_decode(strtr($data, '-_', '+/'));
}

function verify_session($cookieName, $secret, $configured) {
    if (!$configured || empty($_COOKIE[$cookieName])) return null;
    $parts = explode('.', $_COOKIE[$cookieName]);
    if (count($parts) !== 2) return null;
    list($payload, $sig) = $parts;
    $expected = hash_hmac('sha256', $payload, $secret);
    if (!hash_equals($expected, $sig)) return null;
    $decoded = json_decode((string) b64url_decode($payload), true);
    if (!is_array($decoded) || empty($decoded['u']) || empty($decoded['exp'])) return null;
    if ((time() * 1000) > (float) $decoded['exp']) return null;
    return $decoded['u'];
}

function read_events($file) {
    if (!file_exists($file)) return [];
    $data = json_decode((string) file_get_contents($file), true);
    return is_array($data) ? $data : [];
}

function write_events($file, $backupDir, $events, $reason) {
    if (!is_dir(dirname($file))) @mkdir(dirname($file), 0755, true);
    if (!is_dir($backupDir)) @mkdir($backupDir, 0755, true);
    if (file_exists($file)) {
        $stamp = gmdate('Y-m-d\TH-i-s\Z');
        $safe = preg_replace('/[^a-zA-Z0-9_-]/', '_', $reason);
        @copy($file, $backupDir . '/events-' . $stamp . '-' . $safe . '.json');
    }
    @file_put_contents($file, json_encode($events, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
}

function slugify_text($text) {
    $s = strtolower(trim((string) $text));
    $s = preg_replace('/[^a-z0-9]+/', '-', $s);
    return trim((string) $s, '-');
}

function get_client_ip() {
    $xff = trim((string) ($_SERVER['HTTP_X_FORWARDED_FOR'] ?? ''));
    if ($xff !== '') {
        $parts = explode(',', $xff);
        return trim($parts[0]);
    }
    return $_SERVER['REMOTE_ADDR'] ?? 'unknown';
}

function rate_limit_state($file, $ip, $action = 'check') {
    $now = time();
    $window = 15 * 60;
    $max = 10;
    $data = [];
    if (file_exists($file)) {
        $dec = json_decode((string) file_get_contents($file), true);
        if (is_array($dec)) $data = $dec;
    }
    $entry = $data[$ip] ?? ['count' => 0, 'resetAt' => $now + $window];
    if ($now > ($entry['resetAt'] ?? 0)) {
        $entry = ['count' => 0, 'resetAt' => $now + $window];
    }
    if ($action === 'clear') {
        unset($data[$ip]);
        @file_put_contents($file, json_encode($data));
        return ['blocked' => false, 'retryAfterSec' => 0];
    }
    if ($action === 'fail') {
        $entry['count'] = ((int) $entry['count']) + 1;
        $data[$ip] = $entry;
        @file_put_contents($file, json_encode($data));
    }
    $blocked = ((int) $entry['count']) >= $max;
    $retry = max(0, ((int) $entry['resetAt']) - $now);
    return ['blocked' => $blocked, 'retryAfterSec' => $retry];
}

function is_same_origin_request() {
    $host = strtolower(preg_replace('/:\d+$/', '', (string) ($_SERVER['HTTP_HOST'] ?? '')));
    if ($host === '') return true;
    $origin = trim((string) ($_SERVER['HTTP_ORIGIN'] ?? ''));
    $referer = trim((string) ($_SERVER['HTTP_REFERER'] ?? ''));
    if ($origin !== '') {
        $oh = strtolower((string) parse_url($origin, PHP_URL_HOST));
        return $oh === $host;
    }
    if ($referer !== '') {
        $rh = strtolower((string) parse_url($referer, PHP_URL_HOST));
        return $rh === $host;
    }
    return true;
}

function is_valid_image_magic($bytes, $mime) {
    if (strlen($bytes) < 12) return false;
    $m = strtolower($mime);
    if ($m === 'image/png') return substr($bytes, 0, 8) === "\x89PNG\r\n\x1A\n";
    if ($m === 'image/jpeg' || $m === 'image/jpg') return substr($bytes, 0, 3) === "\xFF\xD8\xFF";
    if ($m === 'image/webp') return substr($bytes, 0, 4) === 'RIFF' && substr($bytes, 8, 4) === 'WEBP';
    return false;
}

function clean_str($val) {
    return trim(strip_tags((string) ($val ?? '')));
}

function clean_url($val, $allowRelative = true) {
    $s = trim((string) ($val ?? ''));
    if ($s === '') return '';
    if (preg_match('#^https?://#i', $s)) return $s;
    if ($allowRelative && substr($s, 0, 1) === '/') return $s;
    return '';
}

function validate_event_payload($raw, $existing, $editingId = null) {
    $errors = [];
    if (!is_array($raw)) return [false, ['_root' => 'Event payload must be a JSON object.'], null];

    $title = clean_str($raw['title'] ?? '');
    if (strlen($title) < 3) $errors['title'] = 'Event title is required (minimum 3 characters).';

    $slug = !empty($raw['slug']) ? slugify_text($raw['slug']) : slugify_text($title);
    $reserved = ['admin', 'js', 'api', 'preview', 'uploads', 'assets'];
    if (!$slug || !preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $slug)) {
        $errors['slug'] = 'A valid URL slug (lowercase letters, numbers, hyphens) is required.';
    } elseif (in_array($slug, $reserved, true)) {
        $errors['slug'] = "Slug \"$slug\" is reserved.";
    } else {
        foreach ($existing as $ev) {
            if (strtolower($ev['slug'] ?? '') === strtolower($slug) && ($ev['id'] ?? '') !== $editingId) {
                $errors['slug'] = "Duplicate slug \"$slug\" already exists.";
                break;
            }
        }
    }

    $desc = clean_str($raw['description'] ?? '');
    if (strlen($desc) < 10) $errors['description'] = 'Event description is required (minimum 10 characters).';

    $status = strtolower(trim((string) ($raw['status'] ?? 'draft')));
    if (!in_array($status, ['draft', 'published', 'completed'], true)) {
        $errors['status'] = 'Status must be draft, published, or completed.';
    }

    $dateDisplay = clean_str($raw['dateDisplay'] ?? ($raw['date'] ?? ''));
    if ($dateDisplay === '') $errors['dateDisplay'] = 'Event display date is required.';

    $timeDisplay = clean_str($raw['timeDisplay'] ?? ($raw['time'] ?? ''));
    if ($timeDisplay === '') $errors['timeDisplay'] = 'Event display time is required.';

    $startIso = clean_str($raw['startDateISO'] ?? '');
    $endIso = clean_str($raw['endDateISO'] ?? '');
    $startTs = $startIso !== '' ? strtotime($startIso) : false;
    $endTs = $endIso !== '' ? strtotime($endIso) : false;
    if ($startIso !== '' && $startTs === false) {
        $errors['startDateISO'] = 'startDateISO must be a valid ISO-8601 date string.';
    }
    if ($endIso !== '' && $endTs === false) {
        $errors['endDateISO'] = 'endDateISO must be a valid ISO-8601 date string.';
    }
    if ($startTs !== false && $endTs !== false && $endTs < $startTs) {
        $errors['endDateISO'] = 'End date and time cannot be earlier than the start date and time.';
    }

    $priceIn = is_array($raw['price'] ?? null) ? $raw['price'] : [];
    $amount = isset($priceIn['amount']) ? (float) $priceIn['amount'] : 0.0;
    if ($amount < 0) $errors['price.amount'] = 'Price amount cannot be negative.';

    $payIn = is_array($raw['payment'] ?? null) ? $raw['payment'] : [];
    $rawPayType = strtolower(trim((string) ($payIn['type'] ?? '')));
    if ($rawPayType !== '' && !in_array($rawPayType, ['free', 'paid'], true)) {
        $errors['payment.type'] = 'Payment event type must be free or paid.';
    }
    $payType = $rawPayType === 'paid' ? 'paid' : ($rawPayType === 'free' ? 'free' : ($amount > 0 ? 'paid' : 'free'));
    $isPaidEv = $payType === 'paid';
    $rawPayGateway = strtolower(trim((string) ($payIn['gateway'] ?? 'razorpay')));
    if ($isPaidEv && $rawPayGateway !== '' && !in_array($rawPayGateway, ['razorpay', 'other', 'none'], true)) {
        $errors['payment.gateway'] = 'Payment gateway must be razorpay or other.';
    }
    $payGateway = $isPaidEv ? ($rawPayGateway === 'other' ? 'other' : 'razorpay') : 'none';
    $payPageUrl = $isPaidEv ? trim((string) ($payIn['pageUrl'] ?? ($payIn['paymentPageUrl'] ?? ''))) : '';
    if ($isPaidEv && $payPageUrl !== '' && !preg_match('#^https?://#i', $payPageUrl)) {
        $errors['payment.pageUrl'] = 'Payment Page URL must start with http:// or https://.';
    }
    $payRedirectEnabled = $isPaidEv
        ? (array_key_exists('redirectEnabled', $payIn) ? (bool) $payIn['redirectEnabled'] : true)
        : false;

    $extUrl = trim((string) ($raw['registrationForm']['externalUrl'] ?? ''));
    if ($extUrl !== '' && clean_url($extUrl, true) === '') {
        $errors['registrationForm.externalUrl'] = 'External registration URL must start with http://, https://, or /.';
    }
    $whUrl = trim((string) ($raw['registrationForm']['webhookUrl'] ?? ''));
    if ($whUrl !== '' && !preg_match('#^https?://#i', $whUrl)) {
        $errors['registrationForm.webhookUrl'] = 'Webhook URL must start with http:// or https://.';
    }
    $zUrl = trim((string) ($raw['zoom']['registrationUrl'] ?? ''));
    if ($zUrl !== '' && !preg_match('#^https?://#i', $zUrl)) {
        $errors['zoom.registrationUrl'] = 'Zoom registration URL must start with http:// or https://.';
    }

    $eventType = clean_str($raw['eventType'] ?? 'Webinar');
    if (!in_array($eventType, ['Webinar', 'Workshop', 'Course'], true)) {
        $eventType = 'Webinar';
    }
    $mode = clean_str($raw['mode'] ?? 'Online');
    if (!in_array($mode, ['Online', 'Offline'], true)) {
        $mode = 'Online';
    }
    $location = clean_str($raw['location'] ?? '');
    if ($mode === 'Offline' && $location === '') {
        $errors['location'] = 'Location is required when Event Mode is set to Offline.';
    }
    $regStatus = strtolower(trim((string) ($raw['registrationStatus'] ?? 'open')));
    if (!in_array($regStatus, ['open', 'closed'], true)) {
        $errors['registrationStatus'] = 'Registration Status must be open or closed.';
    }
    $maxP = (isset($raw['maxParticipants']) && $raw['maxParticipants'] !== '' && $raw['maxParticipants'] !== null)
        ? (int) $raw['maxParticipants']
        : null;
    if ($maxP !== null && $maxP < 1) {
        $errors['maxParticipants'] = 'Maximum participants must be a positive whole number.';
    }
    $regDeadline = clean_str($raw['registrationDeadline'] ?? '');
    if ($regDeadline !== '' && strtotime($regDeadline) === false) {
        $errors['registrationDeadline'] = 'Registration deadline must be a valid date/time.';
    }

    if (!empty($errors)) return [false, $errors, null];

    $benefits = [];
    foreach (array_slice((array) ($raw['benefits'] ?? []), 0, 20) as $i => $b) {
        if (!is_array($b)) continue;
        $bt = clean_str($b['title'] ?? '');
        if ($bt === '') continue;
        $benefits[] = ['number' => clean_str($b['number'] ?? str_pad((string) ($i + 1), 2, '0', STR_PAD_LEFT)), 'title' => $bt, 'description' => clean_str($b['description'] ?? '')];
    }

    $topics = [];
    foreach (array_slice((array) ($raw['topics'] ?? []), 0, 24) as $i => $t) {
        if (!is_array($t)) continue;
        $tt = clean_str($t['title'] ?? '');
        if ($tt === '') continue;
        $topics[] = [
            'number' => clean_str($t['number'] ?? str_pad((string) ($i + 1), 2, '0', STR_PAD_LEFT)),
            'focusLabel' => clean_str($t['focusLabel'] ?? ('Focus Area ' . str_pad((string) ($i + 1), 2, '0', STR_PAD_LEFT))),
            'title' => $tt,
            'description' => clean_str($t['description'] ?? ''),
            'image' => clean_url($t['image'] ?? '', true) ?: '/images/events/chakra-curriculum-seven-chakras.webp',
            'footerNote' => clean_str($t['footerNote'] ?? ''),
        ];
    }

    $faqs = [];
    foreach (array_slice((array) ($raw['faqs'] ?? []), 0, 30) as $f) {
        if (!is_array($f)) continue;
        $fq = clean_str($f['question'] ?? '');
        $fa = clean_str($f['answer'] ?? '');
        if ($fq === '' || $fa === '') continue;
        $faqs[] = ['question' => $fq, 'answer' => $fa];
    }

    $testimonials = [];
    foreach (array_slice((array) ($raw['testimonials'] ?? []), 0, 20) as $st) {
        if (!is_array($st)) continue;
        $sh = clean_str($st['headline'] ?? '');
        $sq = clean_str($st['quote'] ?? '');
        if ($sh === '' && $sq === '') continue;
        $testimonials[] = [
            'theme' => clean_str($st['theme'] ?? 'Transformation Story'),
            'headline' => $sh,
            'quote' => $sq,
            'participant' => clean_str($st['participant'] ?? ''),
            'videoSrc' => clean_url($st['videoSrc'] ?? '', true),
            'videoPoster' => clean_url($st['videoPoster'] ?? '', true),
        ];
    }

    $relIn = is_array($raw['relevanceSection'] ?? null) ? $raw['relevanceSection'] : [];
    $relItems = [];
    foreach (array_slice((array) ($relIn['items'] ?? []), 0, 20) as $ri) {
        if (!is_array($ri)) continue;
        $rt = clean_str($ri['title'] ?? '');
        if ($rt === '') continue;
        $relItems[] = ['title' => $rt, 'description' => clean_str($ri['description'] ?? '')];
    }

    $cfList = [];
    foreach (array_slice((array) ($raw['registrationForm']['customFields'] ?? []), 0, 15) as $cf) {
        if (!is_array($cf)) continue;
        $cfName = slugify_text($cf['name'] ?? ($cf['label'] ?? ''));
        $cfLabel = clean_str($cf['label'] ?? '');
        if ($cfName === '' || $cfLabel === '') continue;
        $cfType = in_array($cf['type'] ?? 'text', ['text', 'number', 'textarea', 'select'], true) ? $cf['type'] : 'text';
        $cfOpts = array_values(array_filter(array_map('clean_str', (array) ($cf['options'] ?? []))));
        $cfList[] = ['name' => str_replace('-', '_', $cfName), 'label' => $cfLabel, 'type' => $cfType, 'required' => !empty($cf['required']), 'placeholder' => clean_str($cf['placeholder'] ?? ''), 'options' => $cfOpts];
    }

    $awIn = is_array($raw['awarenessSection'] ?? null) ? $raw['awarenessSection'] : [];
    $awParas = array_values(array_filter(array_map('clean_str', (array) ($awIn['paragraphs'] ?? []))));
    $mIn = is_array($raw['mentor'] ?? null) ? $raw['mentor'] : [];
    $mParas = array_values(array_filter(array_map('clean_str', (array) ($mIn['bioParagraphs'] ?? []))));

    $rawAbout = ev_sanitize_rich_html($raw['aboutHtml'] ?? '');
    if ($rawAbout === '') {
        $rawAbout = !empty($awParas)
            ? implode("\n", array_map(fn($p) => '<p>' . ev_h($p) . '</p>', $awParas))
            : '<p>' . ev_h($desc) . '</p>';
    }

    $learningCards = [];
    $rawLCards = is_array($raw['learningCards'] ?? null) ? $raw['learningCards'] : [];
    if (!empty($rawLCards)) {
        foreach (array_slice($rawLCards, 0, 5) as $i => $c) {
            if (!is_array($c)) continue;
            $ct = clean_str($c['title'] ?? '');
            $cd = clean_str($c['description'] ?? '');
            if ($ct === '' && $cd === '') continue;
            $learningCards[] = [
                'number' => clean_str($c['number'] ?? str_pad((string) ($i + 1), 2, '0', STR_PAD_LEFT)),
                'title' => $ct,
                'description' => $cd,
            ];
        }
    } else {
        $srcList = !empty($topics) ? $topics : $benefits;
        foreach (array_slice($srcList, 0, 5) as $i => $c) {
            $ct = clean_str($c['title'] ?? '');
            $cd = clean_str($c['description'] ?? '');
            if ($ct === '' && $cd === '') continue;
            $learningCards[] = [
                'number' => clean_str($c['number'] ?? str_pad((string) ($i + 1), 2, '0', STR_PAD_LEFT)),
                'title' => $ct,
                'description' => $cd,
            ];
        }
    }

    $normalized = $raw;
    $normalized['title'] = $title;
    $normalized['slug'] = $slug;
    $shortTagline = clean_str($raw['shortTagline'] ?? ($raw['subtitle'] ?? ''));
    $normalized['shortTagline'] = $shortTagline;
    $normalized['subtitle'] = clean_str($raw['subtitle'] ?? $shortTagline);
    $normalized['headlineHighlight'] = clean_str($raw['headlineHighlight'] ?? '');
    $normalized['description'] = $desc;
    $normalized['shortDescription'] = clean_str($raw['shortDescription'] ?? substr($desc, 0, 220));
    $normalized['aboutHtml'] = $rawAbout;
    $normalized['eventType'] = $eventType;
    $normalized['mode'] = $mode;
    $normalized['platform'] = $mode === 'Online' ? (clean_str($raw['platform'] ?? 'Zoom') ?: 'Zoom') : '';
    $normalized['location'] = $location;
    $normalized['category'] = clean_str($raw['category'] ?? '');
    $normalized['learningCards'] = $learningCards;
    $normalized['badge'] = clean_str($raw['badge'] ?? 'LIVE ONLINE WEBINAR');
    $normalized['status'] = $status;
    $normalized['registrationStatus'] = $regStatus;
    $normalized['maxParticipants'] = $maxP;
    $normalized['registrationDeadline'] = $regDeadline;
    $normalized['showOnListing'] = !isset($raw['showOnListing']) || (bool) $raw['showOnListing'];
    $normalized['featured'] = !empty($raw['featured']);
    $normalized['dateDisplay'] = $dateDisplay;
    $normalized['dateShort'] = clean_str($raw['dateShort'] ?? $dateDisplay);
    $normalized['timeDisplay'] = $timeDisplay;
    $normalized['timeShort'] = clean_str($raw['timeShort'] ?? $timeDisplay);
    $normalized['duration'] = clean_str($raw['duration'] ?? '90 Minutes');
    $normalized['timezone'] = clean_str($raw['timezone'] ?? 'IST') ?: 'IST';
    $normalized['startDateISO'] = $startIso;
    $normalized['endDateISO'] = $endIso;
    $normalized['language'] = clean_str($raw['language'] ?? 'Malayalam');
    $normalized['format'] = clean_str($raw['format'] ?? 'Live Online Webinar');
    $normalized['accessNote'] = clean_str($raw['accessNote'] ?? 'Zoom joining instructions are sent via WhatsApp and email upon registration.');
    $normalized['bannerImage'] = clean_url($raw['bannerImage'] ?? '', true) ?: '/images/events/hooponopono-webinar-banner.png';
    $normalized['cardImage'] = clean_url($raw['cardImage'] ?? '', true) ?: '/images/events/hooponopono-webinar-event.webp';
    $normalized['price'] = [
        'amount' => $isPaidEv ? $amount : 0.0,
        'currency' => clean_str($priceIn['currency'] ?? 'INR') ?: 'INR',
        'label' => clean_str($priceIn['label'] ?? ($isPaidEv ? (($priceIn['currency'] ?? 'INR') . ' ' . $amount) : '100% Free')),
    ];
    $normalized['payment'] = [
        'type' => $payType,
        'gateway' => $payGateway,
        'pageUrl' => $isPaidEv ? $payPageUrl : '',
        'redirectEnabled' => $payRedirectEnabled,
    ];
    $normalized['awarenessSection'] = ['eyebrow' => clean_str($awIn['eyebrow'] ?? 'DEEPER UNDERSTANDING'), 'heading' => clean_str($awIn['heading'] ?? $title), 'paragraphs' => $awParas];
    $normalized['benefits'] = $benefits;
    $normalized['topicsEyebrow'] = clean_str($raw['topicsEyebrow'] ?? 'Curricular Exploration');
    $normalized['topicsHeading'] = clean_str($raw['topicsHeading'] ?? "What You'll Discover During the Session");
    $normalized['topicsSubheading'] = clean_str($raw['topicsSubheading'] ?? '');
    $normalized['topics'] = $topics;
    $normalized['testimonialsEyebrow'] = clean_str($raw['testimonialsEyebrow'] ?? 'Community Reflections');
    $normalized['testimonialsHeading'] = clean_str($raw['testimonialsHeading'] ?? 'Real Experiences. Personal Journeys.');
    $normalized['testimonialsSubheading'] = clean_str($raw['testimonialsSubheading'] ?? '');
    $normalized['testimonials'] = $testimonials;
    $normalized['relevanceSection'] = ['eyebrow' => clean_str($relIn['eyebrow'] ?? 'Relevance & Focus'), 'heading' => clean_str($relIn['heading'] ?? 'Who Is This Session For?'), 'subheading' => clean_str($relIn['subheading'] ?? ''), 'items' => $relItems];
    $normalized['mentor'] = ['name' => clean_str($mIn['name'] ?? 'Raagesh Ambattu'), 'subtitle' => clean_str($mIn['subtitle'] ?? 'The Inner Awakener'), 'roleLine' => clean_str($mIn['roleLine'] ?? 'Spiritual Life Coach · Subconscious & Manifestation Mentor'), 'bioParagraphs' => $mParas, 'quote' => clean_str($mIn['quote'] ?? ''), 'image' => clean_url($mIn['image'] ?? '', true) ?: '/assets/Images/RAAGESH-AMBATTU-24-1.png'];
    $normalized['faqs'] = $faqs;
    $rfIn = is_array($raw['registrationForm'] ?? null) ? $raw['registrationForm'] : [];
    $normalized['registrationForm'] = [
        'badgeText' => clean_str($rfIn['badgeText'] ?? 'REGISTRATION OPEN'),
        'heading' => clean_str($rfIn['heading'] ?? 'Reserve Your Seat'),
        'scheduleText' => clean_str($rfIn['scheduleText'] ?? ($dateDisplay . ' · ' . $timeDisplay . ' ' . $normalized['timezone'])),
        'submitButtonText' => clean_str($rfIn['submitButtonText'] ?? 'Reserve My Spot'),
        'subNote' => clean_str($rfIn['subNote'] ?? ''),
        'fullNameLabel' => clean_str($rfIn['fullNameLabel'] ?? 'Full Name'),
        'emailLabel' => clean_str($rfIn['emailLabel'] ?? 'Email Address'),
        'phoneLabel' => clean_str($rfIn['phoneLabel'] ?? 'Phone / WhatsApp Number'),
        'cityLabel' => clean_str($rfIn['cityLabel'] ?? 'City / Place'),
        'showCity' => isset($rfIn['showCity']) ? (bool) $rfIn['showCity'] : true,
        'showWhatsappConsent' => isset($rfIn['showWhatsappConsent']) ? (bool) $rfIn['showWhatsappConsent'] : true,
        'whatsappConsentLabel' => clean_str($rfIn['whatsappConsentLabel'] ?? 'Send me the Zoom link and event reminders via WhatsApp.'),
        'redirectAfterRegistration' => !isset($rfIn['redirectAfterRegistration']) || (bool) $rfIn['redirectAfterRegistration'],
        'targetSheet' => clean_str($rfIn['targetSheet'] ?? ''),
        'webhookUrl' => $whUrl,
        'externalUrl' => clean_url($extUrl, true),
        'customFields' => $cfList,
    ];
    $zIn = is_array($raw['zoom'] ?? null) ? $raw['zoom'] : [];
    $normalized['zoom'] = [
        'meetingId' => clean_str($zIn['meetingId'] ?? ''),
        'passcode' => clean_str($zIn['passcode'] ?? ''),
        'registrationUrl' => clean_url($zUrl, false),
        'whatsappCommunityUrl' => clean_url($zIn['whatsappCommunityUrl'] ?? '', false),
        'autoRedirectSeconds' => max(0, (int) ($zIn['autoRedirectSeconds'] ?? 10)),
        'thankYouHeadline' => clean_str($zIn['thankYouHeadline'] ?? 'You’re In! Complete Your Joining Steps'),
        'thankYouSubheading' => clean_str($zIn['thankYouSubheading'] ?? ''),
    ];
    $cIn = is_array($raw['ctaSections'] ?? null) ? $raw['ctaSections'] : [];
    $normalized['ctaSections'] = [
        'curriculumButtonText' => clean_str($cIn['curriculumButtonText'] ?? 'SAVE MY SEAT'),
        'relevanceButtonText' => clean_str($cIn['relevanceButtonText'] ?? 'YES, I WANT TO JOIN'),
        'specificsButtonText' => clean_str($cIn['specificsButtonText'] ?? 'SAVE MY SPOT'),
        'faqButtonText' => clean_str($cIn['faqButtonText'] ?? 'RESERVE MY SPOT'),
        'finalBadge' => clean_str($cIn['finalBadge'] ?? 'JOIN THE LIVE EXPERIENCE'),
        'finalTitle' => clean_str($cIn['finalTitle'] ?? 'Take the Next Step in Your Inner Transformation Journey'),
        'finalDescription' => clean_str($cIn['finalDescription'] ?? ''),
        'finalButtonText' => clean_str($cIn['finalButtonText'] ?? 'RESERVE MY SPOT'),
        'stickyMobileLabel' => clean_str($cIn['stickyMobileLabel'] ?? ''),
        'stickyMobileButtonText' => clean_str($cIn['stickyMobileButtonText'] ?? 'RESERVE SPOT'),
    ];
    $sIn = is_array($raw['seo'] ?? null) ? $raw['seo'] : [];
    $normalized['seo'] = [
        'metaTitle' => clean_str($sIn['metaTitle'] ?? ($title . ' | Raagesh Ambattu')),
        'metaDescription' => clean_str($sIn['metaDescription'] ?? substr($desc, 0, 160)),
        'keywords' => clean_str($sIn['keywords'] ?? 'Raagesh Ambattu, Live Event, Webinar'),
        'ogImage' => clean_url($sIn['ogImage'] ?? '', true),
    ];

    return [true, [], $normalized];
}

// Parse route subpath
$reqPath = parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH) ?: '';
$subPath = '';
if (preg_match('#^/api/events-admin(?:\.php)?(?:/(.*))?$#', $reqPath, $m)) {
    $subPath = trim($m[1] ?? '', '/');
} elseif (isset($_GET['route'])) {
    $subPath = trim((string) $_GET['route'], '/');
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$rawBody = file_get_contents('php://input');
$jsonBody = json_decode((string) $rawBody, true);

if ($subPath === 'session' && $method === 'GET') {
    $u = verify_session($COOKIE_NAME, $ADMIN_SECRET, $ADMIN_PASS !== '');
    send_json(200, ['success' => true, 'authenticated' => $u !== null, 'user' => $u, 'configured' => $ADMIN_PASS !== '']);
}

if ($subPath === 'login' && $method === 'POST') {
    if ($ADMIN_PASS === '') send_json(401, ['success' => false, 'error' => 'EVENTS_ADMIN_PASSWORD is not configured in .env.']);
    if (!is_same_origin_request()) send_json(403, ['success' => false, 'error' => 'Cross-origin request rejected.']);
    $rateFile = $DATA_DIR . '/events_rate_limit.json';
    $ip = get_client_ip();
    $rl = rate_limit_state($rateFile, $ip, 'check');
    if ($rl['blocked']) {
        send_json(429, ['success' => false, 'error' => 'Too many login attempts. Try again later.', 'retryAfterSec' => $rl['retryAfterSec']]);
    }
    $u = trim((string) ($jsonBody['username'] ?? ''));
    $p = (string) ($jsonBody['password'] ?? '');
    if (!hash_equals($ADMIN_USER, $u) || !hash_equals($ADMIN_PASS, $p)) {
        rate_limit_state($rateFile, $ip, 'fail');
        send_json(401, ['success' => false, 'error' => 'Invalid username or password.']);
    }
    rate_limit_state($rateFile, $ip, 'clear');
    $exp = (time() + 12 * 3600) * 1000;
    $payload = b64url_encode(json_encode(['u' => $ADMIN_USER, 'exp' => $exp]));
    $sig = hash_hmac('sha256', $payload, $ADMIN_SECRET);
    $token = $payload . '.' . $sig;
    setcookie($COOKIE_NAME, $token, [
        'expires' => time() + 12 * 3600,
        'path' => '/',
        'httponly' => true,
        'samesite' => 'Strict',
        'secure' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https'),
    ]);
    send_json(200, ['success' => true, 'user' => $ADMIN_USER]);
}

if ($subPath === 'logout' && $method === 'POST') {
    if (!is_same_origin_request()) send_json(403, ['success' => false, 'error' => 'Cross-origin request rejected.']);
    setcookie($COOKIE_NAME, '', ['expires' => time() - 3600, 'path' => '/', 'httponly' => true, 'samesite' => 'Strict']);
    send_json(200, ['success' => true]);
}

$authedUser = verify_session($COOKIE_NAME, $ADMIN_SECRET, $ADMIN_PASS !== '');
if ($authedUser === null) {
    send_json(401, ['success' => false, 'error' => 'Authentication required.']);
}
if (in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'], true) && !is_same_origin_request()) {
    send_json(403, ['success' => false, 'error' => 'Cross-origin state-changing request rejected.']);
}

if ($subPath === 'preview' && $method === 'GET') {
    $slug = trim((string) ($_GET['slug'] ?? ''));
    $events = read_events($EVENTS_FILE);
    foreach ($events as $ev) {
        if (($ev['slug'] ?? '') === $slug || ($ev['id'] ?? '') === $slug) {
            header('Content-Type: text/html; charset=utf-8');
            echo isset($_GET['thankyou']) ? ev_render_thank_you_html($ev, true) : ev_render_landing_html($ev, true);
            exit;
        }
    }
    http_response_code(404);
    echo '<h1>404 Event Not Found</h1>';
    exit;
}

if ($subPath === 'assets' && $method === 'GET') {
    $base = $ROOT_DIR . '/images/events';
    $imgs = [];
    if (is_dir($base)) {
        $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($base));
        foreach ($it as $file) {
            if ($file->isFile() && preg_match('/\.(png|jpe?g|webp)$/i', $file->getFilename())) {
                $rel = str_replace('\\', '/', substr($file->getPathname(), strlen($ROOT_DIR)));
                $imgs[] = $rel;
            }
        }
    }
    sort($imgs);
    send_json(200, ['success' => true, 'images' => $imgs]);
}

if ($subPath === 'upload-image' && $method === 'POST') {
    $dataUrl = (string) ($jsonBody['dataUrl'] ?? '');
    if (!preg_match('#^data:(image/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$#', $dataUrl, $m)) {
        send_json(422, ['success' => false, 'error' => 'Only PNG, JPG, JPEG, and WebP images are allowed.']);
    }
    $bytes = base64_decode($m[2], true);
    if ($bytes === false || strlen($bytes) === 0 || strlen($bytes) > 5 * 1024 * 1024) {
        send_json(422, ['success' => false, 'error' => 'Image size must be under 5 MB.']);
    }
    if (!is_valid_image_magic($bytes, $m[1])) {
        send_json(422, ['success' => false, 'error' => 'Uploaded image binary header does not match declared PNG, JPG, or WebP format.']);
    }
    $extMap = ['image/png' => '.png', 'image/jpeg' => '.jpg', 'image/jpg' => '.jpg', 'image/webp' => '.webp'];
    $ext = $extMap[strtolower($m[1])];
    if (!is_dir($UPLOADS_DIR)) @mkdir($UPLOADS_DIR, 0755, true);
    $fname = 'event-' . base_convert((string) time(), 10, 36) . '-' . substr(bin2hex(random_bytes(3)), 0, 4) . $ext;
    file_put_contents($UPLOADS_DIR . '/' . $fname, $bytes);
    send_json(201, ['success' => true, 'url' => '/images/events/uploads/' . $fname, 'filename' => $fname]);
}

if ($subPath === 'backups' && $method === 'GET') {
    $listDir = function ($dir, $prefix) {
        $items = [];
        if (!is_dir($dir)) return $items;
        foreach (scandir($dir) as $f) {
            if (substr($f, -5) !== '.json' || strpos($f, $prefix) !== 0) continue;
            $full = $dir . '/' . $f;
            if (!is_file($full)) continue;
            $items[] = ['filename' => $f, 'bytes' => filesize($full), 'modifiedAt' => gmdate('c', filemtime($full))];
        }
        usort($items, fn($a, $b) => strcmp($b['filename'], $a['filename']));
        return array_slice($items, 0, 25);
    };
    $leadBkpDir = $DATA_DIR . '/backups/leads';
    send_json(200, ['success' => true, 'eventsBackups' => $listDir($BACKUP_DIR, 'events-'), 'leadsBackups' => $listDir($leadBkpDir, 'leads-')]);
}

if ($subPath === 'backups/restore' && $method === 'POST') {
    $kind = (string) ($jsonBody['kind'] ?? ($jsonBody['type'] ?? ''));
    $fn = basename((string) ($jsonBody['filename'] ?? ''));
    if (!in_array($kind, ['events', 'leads'], true) || !preg_match('/^[a-zA-Z0-9._-]+\.json$/', $fn)) {
        send_json(422, ['success' => false, 'error' => 'Valid backup kind (events|leads) and filename are required.']);
    }
    if ($kind === 'events') {
        $src = $BACKUP_DIR . '/' . $fn;
        if (!file_exists($src)) send_json(404, ['success' => false, 'error' => 'Event backup file not found.']);
        $parsed = json_decode((string) file_get_contents($src), true);
        if (!is_array($parsed)) send_json(422, ['success' => false, 'error' => 'Corrupt event backup file.']);
        write_events($EVENTS_FILE, $BACKUP_DIR, $parsed, 'restore-' . $fn);
        ev_sync_to_disk($ROOT_DIR, $parsed);
        send_json(200, ['success' => true, 'kind' => 'events', 'filename' => $fn, 'count' => count($parsed)]);
    } else {
        $src = $DATA_DIR . '/backups/leads/' . $fn;
        if (!file_exists($src)) send_json(404, ['success' => false, 'error' => 'Lead backup file not found.']);
        $parsed = json_decode((string) file_get_contents($src), true);
        if (!is_array($parsed)) send_json(422, ['success' => false, 'error' => 'Corrupt lead backup file.']);
        $paths = ev_leads_paths($ROOT_DIR);
        ev_leads_write_raw($paths, $parsed, 'restore-' . $fn);
        send_json(200, ['success' => true, 'kind' => 'leads', 'filename' => $fn, 'count' => count($parsed)]);
    }
}

if ($subPath === 'validate-json' && $method === 'POST') {
    $existing = read_events($EVENTS_FILE);
    $target = is_array($jsonBody['event'] ?? null) ? $jsonBody['event'] : $jsonBody;
    list($valid, $errs, $norm) = validate_event_payload($target, $existing, $jsonBody['editingId'] ?? null);
    send_json($valid ? 200 : 422, ['success' => $valid, 'valid' => $valid, 'errors' => $errs, 'normalized' => $norm]);
}

if ($subPath === 'shared-content') {
    if ($method === 'GET') {
        send_json(200, ['success' => true, 'sharedContent' => ev_get_shared_content($ROOT_DIR)]);
    }
    if ($method === 'PUT' || $method === 'PATCH') {
        $saved = ev_save_shared_content($ROOT_DIR, is_array($jsonBody) ? $jsonBody : []);
        ev_sync_to_disk($ROOT_DIR, read_events($EVENTS_FILE));
        send_json(200, ['success' => true, 'sharedContent' => $saved]);
    }
}

// --- CRM Lead Management & Analytics Endpoints ---
if ($subPath === 'analytics' && $method === 'GET') {
    $eventIdFilter = trim((string) ($_GET['eventId'] ?? ''));
    $events = read_events($EVENTS_FILE);
    $allLeads = ev_annotate_duplicates(ev_leads_sync_from_registrations($ROOT_DIR));
    $leads = $eventIdFilter !== ''
        ? array_values(array_filter($allLeads, fn($l) => ($l['eventId'] ?? '') === $eventIdFilter || ($l['eventSlug'] ?? '') === $eventIdFilter))
        : $allLeads;

    $byStatus = array_fill_keys(EV_LEAD_STATUSES, 0);
    $paid = 0; $unpaid = 0; $free = 0; $pendingPay = 0; $rev = 0;
    $att = 0; $abs = 0; $attPend = 0; $conv = 0; $dups = 0; $due = 0;
    $today = gmdate('Y-m-d');
    $srcMap = []; $evMap = []; $daily = []; $weekly = []; $monthly = [];

    foreach ($events as $ev) {
        if ($eventIdFilter !== '' && ($ev['id'] ?? '') !== $eventIdFilter && ($ev['slug'] ?? '') !== $eventIdFilter) continue;
        $evMap[$ev['id']] = ['eventId' => $ev['id'], 'eventSlug' => $ev['slug'], 'eventTitle' => $ev['title'], 'eventStatus' => $ev['status'], 'totalLeads' => 0, 'paidCount' => 0, 'unpaidCount' => 0, 'freeCount' => 0, 'attendedCount' => 0, 'absentCount' => 0, 'convertedCount' => 0, 'conversionRate' => 0, 'revenue' => 0];
    }

    foreach ($leads as $l) {
        $st = ev_normalize_lead_status($l['status'] ?? 'New Lead');
        $byStatus[$st]++;
        if ($st === 'Converted') $conv++;
        $ps = $l['paymentStatus'] ?? 'free';
        if ($ps === 'paid') { $paid++; $rev += (float) ($l['paymentAmount'] ?? 0); }
        elseif ($ps === 'unpaid') $unpaid++;
        elseif ($ps === 'pending') $pendingPay++;
        else $free++;
        $as = $l['attendanceStatus'] ?? 'pending';
        if ($as === 'attended') $att++;
        elseif ($as === 'absent') $abs++;
        else $attPend++;
        if (($l['duplicateCount'] ?? 0) > 0) $dups++;
        $fd = substr((string) ($l['followUp']['dateISO'] ?? ''), 0, 10);
        if (($l['followUp']['status'] ?? '') === 'scheduled' && $fd !== '' && $fd <= $today) $due++;
        $src = $l['source'] ?? 'Direct / Landing Page';
        $srcMap[$src] = ($srcMap[$src] ?? 0) + 1;

        $eid = $l['eventId'] ?? '';
        if (!isset($evMap[$eid])) {
            $evMap[$eid] = ['eventId' => $eid, 'eventSlug' => $l['eventSlug'] ?? '', 'eventTitle' => $l['eventTitle'] ?? '', 'eventStatus' => 'published', 'totalLeads' => 0, 'paidCount' => 0, 'unpaidCount' => 0, 'freeCount' => 0, 'attendedCount' => 0, 'absentCount' => 0, 'convertedCount' => 0, 'conversionRate' => 0, 'revenue' => 0];
        }
        $evMap[$eid]['totalLeads']++;
        if ($ps === 'paid') { $evMap[$eid]['paidCount']++; $evMap[$eid]['revenue'] += (float) ($l['paymentAmount'] ?? 0); }
        elseif ($ps === 'unpaid' || $ps === 'pending') $evMap[$eid]['unpaidCount']++;
        else $evMap[$eid]['freeCount']++;
        if ($as === 'attended') $evMap[$eid]['attendedCount']++;
        elseif ($as === 'absent') $evMap[$eid]['absentCount']++;
        if ($st === 'Converted') $evMap[$eid]['convertedCount']++;

        $ts = strtotime((string) ($l['registeredAt'] ?? 'now')) ?: time();
        $dk = gmdate('Y-m-d', $ts); $wk = gmdate('o-\WW', $ts); $mk = gmdate('Y-m', $ts);
        foreach ([[&$daily, $dk], [&$weekly, $wk], [&$monthly, $mk]] as $pair) {
            if (!isset($pair[0][$pair[1]])) $pair[0][$pair[1]] = ['label' => $pair[1], 'count' => 0, 'converted' => 0, 'paid' => 0];
            $pair[0][$pair[1]]['count']++;
            if ($st === 'Converted') $pair[0][$pair[1]]['converted']++;
            if ($ps === 'paid') $pair[0][$pair[1]]['paid']++;
        }
    }

    $total = count($leads);
    $byEvent = array_values(array_map(function ($r) {
        $r['conversionRate'] = $r['totalLeads'] > 0 ? round(($r['convertedCount'] / $r['totalLeads']) * 100, 1) : 0;
        return $r;
    }, $evMap));
    arsort($srcMap);
    $bySource = [];
    foreach ($srcMap as $s => $c) {
        $bySource[] = ['source' => $s, 'count' => $c, 'percentage' => $total > 0 ? round(($c / $total) * 100, 1) : 0];
    }
    ksort($daily); ksort($weekly); ksort($monthly);

    send_json(200, [
        'success' => true,
        'statuses' => EV_LEAD_STATUSES,
        'paymentStatuses' => EV_PAYMENT_STATUSES,
        'attendanceStatuses' => EV_ATTENDANCE_STATUSES,
        'summary' => ['totalLeads' => $total, 'paidCount' => $paid, 'unpaidCount' => $unpaid, 'freeCount' => $free, 'paymentPendingCount' => $pendingPay, 'totalRevenue' => $rev, 'attendedCount' => $att, 'absentCount' => $abs, 'attendancePendingCount' => $attPend, 'convertedCount' => $conv, 'conversionRate' => $total > 0 ? round(($conv / $total) * 100, 1) : 0, 'duplicateLeadsCount' => $dups, 'followUpsDueCount' => $due],
        'byStatus' => $byStatus,
        'bySource' => $bySource,
        'byEvent' => $byEvent,
        'trends' => ['daily' => array_slice(array_values($daily), -30), 'weekly' => array_slice(array_values($weekly), -16), 'monthly' => array_slice(array_values($monthly), -12)],
    ]);
}

if ($subPath === 'leads' || $subPath === 'leads/export' || $subPath === 'leads/bulk' || preg_match('#^leads/([^/]+)$#', $subPath, $leadMatch)) {
    $paths = ev_leads_paths($ROOT_DIR);
    $leads = ev_annotate_duplicates(ev_leads_sync_from_registrations($ROOT_DIR));

    if ($subPath === 'leads/bulk' && $method === 'POST') {
        $ids = array_flip(array_map('strval', $jsonBody['ids'] ?? []));
        $action = (string) ($jsonBody['action'] ?? '');
        $val = (string) ($jsonBody['value'] ?? '');
        if (empty($ids)) send_json(422, ['success' => false, 'error' => 'Select at least one lead.']);
        $rawLeads = ev_leads_read_raw($paths);
        $affected = 0;
        if ($action === 'delete') {
            $meta = ev_leads_read_meta($paths);
            $next = [];
            foreach ($rawLeads as $l) {
                if (isset($ids[$l['id']])) {
                    $affected++;
                    if (!empty($l['registrationId'])) $meta['deletedRegistrationIds'][] = $l['registrationId'];
                } else {
                    $next[] = $l;
                }
            }
            ev_leads_write_raw($paths, $next, 'bulk-delete');
            ev_leads_write_meta($paths, $meta);
            send_json(200, ['success' => true, 'affected' => $affected]);
        }
        foreach ($rawLeads as &$l) {
            if (!isset($ids[$l['id']])) continue;
            if ($action === 'status' && in_array($val, EV_LEAD_STATUSES, true)) { $l['status'] = $val; $affected++; }
            elseif ($action === 'paymentStatus' && in_array($val, EV_PAYMENT_STATUSES, true)) { $l['paymentStatus'] = $val; $affected++; }
            elseif ($action === 'attendanceStatus' && in_array($val, EV_ATTENDANCE_STATUSES, true)) { $l['attendanceStatus'] = $val; $affected++; }
            $l['updatedAt'] = gmdate('c');
        }
        ev_leads_write_raw($paths, $rawLeads, 'bulk-' . $action);
        send_json(200, ['success' => true, 'affected' => $affected]);
    }

    if (($subPath === 'leads' || $subPath === 'leads/export') && $method === 'GET') {
        $evF = trim((string) ($_GET['eventId'] ?? ''));
        $stF = trim((string) ($_GET['status'] ?? ''));
        $payF = trim((string) ($_GET['paymentStatus'] ?? ''));
        $attF = trim((string) ($_GET['attendanceStatus'] ?? ''));
        $srcF = strtolower(trim((string) ($_GET['source'] ?? '')));
        $fuF = trim((string) ($_GET['followUpStatus'] ?? ''));
        $dupF = ($_GET['duplicatesOnly'] ?? '') === 'true';
        $dFrom = trim((string) ($_GET['dateFrom'] ?? ''));
        $dTo = trim((string) ($_GET['dateTo'] ?? ''));
        $qF = strtolower(trim((string) ($_GET['q'] ?? '')));
        $sort = trim((string) ($_GET['sort'] ?? 'newest'));
        $todayStr = gmdate('Y-m-d');

        $filtered = array_values(array_filter($leads, function ($l) use ($evF, $stF, $payF, $attF, $srcF, $fuF, $dupF, $dFrom, $dTo, $qF, $todayStr) {
            if ($evF !== '' && ($l['eventId'] ?? '') !== $evF && ($l['eventSlug'] ?? '') !== $evF) return false;
            if ($stF !== '' && ($l['status'] ?? '') !== $stF) return false;
            if ($payF !== '' && ($l['paymentStatus'] ?? '') !== $payF) return false;
            if ($attF !== '' && ($l['attendanceStatus'] ?? '') !== $attF) return false;
            if ($srcF !== '' && strtolower((string) ($l['source'] ?? '')) !== $srcF) return false;
            if ($dupF && ($l['duplicateCount'] ?? 0) === 0) return false;
            if ($fuF !== '') {
                $fs = $l['followUp']['status'] ?? 'none';
                $fd = substr((string) ($l['followUp']['dateISO'] ?? ''), 0, 10);
                if ($fuF === 'overdue') { if (!($fs === 'scheduled' && $fd !== '' && $fd < $todayStr)) return false; }
                elseif ($fuF === 'due_today') { if (!($fs === 'scheduled' && $fd === $todayStr)) return false; }
                elseif ($fs !== $fuF) return false;
            }
            if ($dFrom !== '') {
                $fts = strtotime(substr($dFrom, 0, 10) . 'T00:00:00Z');
                $rts = strtotime((string) ($l['registeredAt'] ?? ''));
                if (!$rts || ($fts && $rts < $fts)) return false;
            }
            if ($dTo !== '') {
                $tts = strtotime(substr($dTo, 0, 10) . 'T23:59:59Z');
                $rts = strtotime((string) ($l['registeredAt'] ?? ''));
                if (!$rts || ($tts && $rts > $tts)) return false;
            }
            if ($qF !== '') {
                $hay = strtolower(($l['fullName'] ?? '') . ' ' . ($l['email'] ?? '') . ' ' . ($l['phone'] ?? '') . ' ' . ($l['city'] ?? '') . ' ' . ($l['registrationId'] ?? '') . ' ' . ($l['eventTitle'] ?? '') . ' ' . ($l['notes'] ?? ''));
                if (strpos($hay, $qF) === false) return false;
            }
            return true;
        }));

        usort($filtered, function ($a, $b) use ($sort) {
            if ($sort === 'oldest') return strcmp((string) ($a['registeredAt'] ?? ''), (string) ($b['registeredAt'] ?? ''));
            if ($sort === 'name') return strcasecmp((string) ($a['fullName'] ?? ''), (string) ($b['fullName'] ?? ''));
            return strcmp((string) ($b['registeredAt'] ?? ''), (string) ($a['registeredAt'] ?? ''));
        });

        if ($subPath === 'leads/export') {
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="leads-export-' . gmdate('Y-m-d') . '.csv"');
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, ['Lead ID', 'Registration ID', 'Event Title', 'Full Name', 'Email', 'Phone', 'City', 'Status', 'Payment Status', 'Amount', 'Attendance', 'Source', 'UTM Campaign', 'Follow-up Status', 'Follow-up Date', 'Notes', 'Registered At']);
            foreach ($filtered as $l) {
                fputcsv($out, [$l['id'], $l['registrationId'], $l['eventTitle'], $l['fullName'], $l['email'], $l['phone'], $l['city'], $l['status'], $l['paymentStatus'], $l['paymentAmount'] ?? 0, $l['attendanceStatus'], $l['source'], $l['utm']['campaign'] ?? '', $l['followUp']['status'] ?? 'none', $l['followUp']['dateISO'] ?? '', $l['notes'] ?? '', $l['registeredAt'] ?? '']);
            }
            fclose($out);
            exit;
        }

        send_json(200, ['success' => true, 'leads' => $filtered, 'statuses' => EV_LEAD_STATUSES, 'paymentStatuses' => EV_PAYMENT_STATUSES, 'attendanceStatuses' => EV_ATTENDANCE_STATUSES]);
    }

    if ($subPath === 'leads' && $method === 'POST') {
        $fn = trim(strip_tags((string) ($jsonBody['fullName'] ?? '')));
        $em = strtolower(trim((string) ($jsonBody['email'] ?? '')));
        $ph = trim((string) ($jsonBody['phone'] ?? ''));
        if (strlen($fn) < 2 || !filter_var($em, FILTER_VALIDATE_EMAIL) || strlen(preg_replace('/\D/', '', $ph)) < 6) {
            send_json(422, ['success' => false, 'error' => 'Valid name, email, and phone are required.']);
        }
        $events = read_events($EVENTS_FILE);
        $evId = $jsonBody['eventId'] ?? '';
        $ev = null;
        foreach ($events as $item) { if ($item['id'] === $evId || $item['slug'] === $evId) { $ev = $item; break; } }
        if (!$ev) send_json(422, ['success' => false, 'error' => 'Associated event not found.']);
        $rawLeads = ev_leads_read_raw($paths);
        $lead = [
            'id' => 'lead-' . bin2hex(random_bytes(6)),
            'registrationId' => 'REG-MANUAL-' . strtoupper(base_convert((string) time(), 10, 36)),
            'eventId' => $ev['id'],
            'eventSlug' => $ev['slug'],
            'eventTitle' => $ev['title'],
            'fullName' => $fn,
            'email' => $em,
            'phone' => $ph,
            'city' => trim(strip_tags((string) ($jsonBody['city'] ?? ''))),
            'status' => in_array($jsonBody['status'] ?? 'New Lead', EV_LEAD_STATUSES, true) ? ($jsonBody['status'] ?? 'New Lead') : 'New Lead',
            'paymentStatus' => in_array($jsonBody['paymentStatus'] ?? 'free', EV_PAYMENT_STATUSES, true) ? $jsonBody['paymentStatus'] : 'free',
            'paymentAmount' => (float) ($jsonBody['paymentAmount'] ?? ($ev['price']['amount'] ?? 0)),
            'paymentCurrency' => $ev['price']['currency'] ?? 'INR',
            'attendanceStatus' => in_array($jsonBody['attendanceStatus'] ?? 'pending', EV_ATTENDANCE_STATUSES, true) ? $jsonBody['attendanceStatus'] : 'pending',
            'source' => trim(strip_tags((string) ($jsonBody['source'] ?? 'Manual Admin Entry'))),
            'utm' => ['source' => '', 'medium' => '', 'campaign' => '', 'content' => '', 'term' => '', 'fbclid' => '', 'gclid' => ''],
            'customFields' => is_array($jsonBody['customFields'] ?? null) ? $jsonBody['customFields'] : new stdClass(),
            'notes' => trim(strip_tags((string) ($jsonBody['notes'] ?? ''))),
            'followUp' => ['dateISO' => '', 'status' => 'none', 'note' => ''],
            'submissionCount' => 1,
            'activityLog' => [['timestamp' => gmdate('c'), 'actor' => $authedUser, 'action' => 'created_manual', 'note' => 'Added manually']],
            'registeredAt' => gmdate('c'),
            'createdAt' => gmdate('c'),
            'updatedAt' => gmdate('c'),
        ];
        $rawLeads[] = $lead;
        ev_leads_write_raw($paths, $rawLeads, 'manual-create');
        send_json(201, ['success' => true, 'lead' => $lead]);
    }

    if (!empty($leadMatch)) {
        $lid = urldecode($leadMatch[1]);
        $rawLeads = ev_leads_read_raw($paths);
        $fIdx = -1;
        foreach ($rawLeads as $i => $l) { if (($l['id'] ?? '') === $lid) { $fIdx = $i; break; } }
        if ($fIdx === -1) send_json(404, ['success' => false, 'error' => 'Lead not found.']);

        if ($method === 'GET') send_json(200, ['success' => true, 'lead' => $rawLeads[$fIdx]]);
        if ($method === 'DELETE') {
            $del = $rawLeads[$fIdx];
            array_splice($rawLeads, $fIdx, 1);
            ev_leads_write_raw($paths, $rawLeads, 'delete-lead');
            if (!empty($del['registrationId'])) {
                $meta = ev_leads_read_meta($paths);
                $meta['deletedRegistrationIds'][] = $del['registrationId'];
                ev_leads_write_meta($paths, $meta);
            }
            send_json(200, ['success' => true, 'deletedId' => $lid]);
        }
        if ($method === 'PUT' || $method === 'PATCH') {
            $cur = $rawLeads[$fIdx];
            foreach (['fullName', 'email', 'phone', 'city', 'source', 'notes'] as $f) {
                if (isset($jsonBody[$f])) $cur[$f] = trim(strip_tags((string) $jsonBody[$f]));
            }
            if (isset($jsonBody['status'])) {
                if (!in_array($jsonBody['status'], EV_LEAD_STATUSES, true)) send_json(422, ['success' => false, 'error' => 'Invalid lead status.']);
                $cur['status'] = $jsonBody['status'];
            }
            if (isset($jsonBody['paymentStatus']) && in_array($jsonBody['paymentStatus'], EV_PAYMENT_STATUSES, true)) $cur['paymentStatus'] = $jsonBody['paymentStatus'];
            if (isset($jsonBody['paymentAmount'])) $cur['paymentAmount'] = max(0, (float) $jsonBody['paymentAmount']);
            if (isset($jsonBody['attendanceStatus']) && in_array($jsonBody['attendanceStatus'], EV_ATTENDANCE_STATUSES, true)) $cur['attendanceStatus'] = $jsonBody['attendanceStatus'];
            if (isset($jsonBody['followUp']) && is_array($jsonBody['followUp'])) {
                $rawFuDate = trim((string) ($jsonBody['followUp']['dateISO'] ?? ($cur['followUp']['dateISO'] ?? '')));
                if ($rawFuDate !== '' && strtotime($rawFuDate) === false) {
                    send_json(422, ['success' => false, 'error' => 'Invalid followUp.dateISO date value.']);
                }
                $cur['followUp'] = [
                    'dateISO' => $rawFuDate,
                    'status' => in_array($jsonBody['followUp']['status'] ?? 'none', EV_FOLLOWUP_STATUSES, true) ? $jsonBody['followUp']['status'] : 'none',
                    'note' => trim(strip_tags((string) ($jsonBody['followUp']['note'] ?? ''))),
                ];
            }
            $cur['updatedAt'] = gmdate('c');
            $rawLeads[$fIdx] = $cur;
            ev_leads_write_raw($paths, $rawLeads, 'update-lead');
            send_json(200, ['success' => true, 'lead' => $cur]);
        }
    }
}

if ($subPath === '' || $subPath === 'events') {
    $events = read_events($EVENTS_FILE);
    if ($method === 'GET') {
        send_json(200, ['success' => true, 'events' => $events]);
    }
    if ($method === 'POST') {
        list($valid, $errs, $norm) = validate_event_payload($jsonBody, $events, null);
        if (!$valid) {
            $code = (isset($errs['slug']) && strpos($errs['slug'], 'Duplicate') !== false) ? 409 : 422;
            send_json($code, ['success' => false, 'error' => reset($errs), 'errors' => $errs]);
        }
        $norm['id'] = 'ev-' . substr(preg_replace('/[^a-z0-9]/', '', $norm['slug']), 0, 10) . '-' . bin2hex(random_bytes(3));
        $norm['preserveStaticHtml'] = false;
        $norm['createdAt'] = gmdate('c');
        $norm['updatedAt'] = gmdate('c');
        $events[] = $norm;
        write_events($EVENTS_FILE, $BACKUP_DIR, $events, 'create-' . $norm['slug']);
        ev_sync_to_disk($ROOT_DIR, $events, null, null, $norm['slug']);
        send_json(201, ['success' => true, 'event' => $norm]);
    }
}

if (preg_match('#^events/([^/]+)(?:/([^/]+))?$#', $subPath, $m)) {
    $idOrSlug = urldecode($m[1]);
    $action = $m[2] ?? '';
    $events = read_events($EVENTS_FILE);
    $foundIdx = -1;
    foreach ($events as $i => $ev) {
        if (($ev['id'] ?? '') === $idOrSlug || ($ev['slug'] ?? '') === $idOrSlug) {
            $foundIdx = $i;
            break;
        }
    }
    if ($foundIdx === -1) send_json(404, ['success' => false, 'error' => 'Event not found.']);

    if ($action === '' && $method === 'GET') {
        send_json(200, ['success' => true, 'event' => $events[$foundIdx]]);
    }
    if ($action === '' && ($method === 'PUT' || $method === 'PATCH')) {
        $prevSlug = $events[$foundIdx]['slug'];
        $merged = array_merge($events[$foundIdx], is_array($jsonBody) ? $jsonBody : []);
        list($valid, $errs, $norm) = validate_event_payload($merged, $events, $events[$foundIdx]['id']);
        if (!$valid) {
            $code = (isset($errs['slug']) && strpos($errs['slug'], 'Duplicate') !== false) ? 409 : 422;
            send_json($code, ['success' => false, 'error' => reset($errs), 'errors' => $errs]);
        }
        $norm['id'] = $events[$foundIdx]['id'];
        $norm['preserveStaticHtml'] = false;
        $norm['updatedAt'] = gmdate('c');
        $events[$foundIdx] = $norm;
        write_events($EVENTS_FILE, $BACKUP_DIR, $events, 'update-' . $norm['slug']);
        ev_sync_to_disk($ROOT_DIR, $events, $prevSlug, null, $norm['slug']);
        send_json(200, ['success' => true, 'event' => $norm]);
    }
    if ($action === '' && $method === 'DELETE') {
        $deleted = $events[$foundIdx];
        array_splice($events, $foundIdx, 1);
        write_events($EVENTS_FILE, $BACKUP_DIR, $events, 'delete-' . $deleted['slug']);
        ev_sync_to_disk($ROOT_DIR, $events, null, $deleted['slug'], null, true);
        send_json(200, ['success' => true, 'deletedId' => $deleted['id']]);
    }
    if ($action === 'status' && $method === 'POST') {
        $st = strtolower(trim((string) ($jsonBody['status'] ?? '')));
        if (!in_array($st, ['draft', 'published', 'completed'], true)) {
            send_json(422, ['success' => false, 'error' => 'Invalid status.']);
        }
        $events[$foundIdx]['status'] = $st;
        if ($st === 'draft') $events[$foundIdx]['preserveStaticHtml'] = false;
        $events[$foundIdx]['updatedAt'] = gmdate('c');
        write_events($EVENTS_FILE, $BACKUP_DIR, $events, 'status-' . $events[$foundIdx]['slug']);
        ev_sync_to_disk($ROOT_DIR, $events, null, null, $events[$foundIdx]['slug']);
        send_json(200, ['success' => true, 'event' => $events[$foundIdx]]);
    }
    if ($action === 'duplicate' && $method === 'POST') {
        $src = $events[$foundIdx];
        $base = slugify_text($src['slug'] . '-copy');
        $cand = $base;
        $c = 2;
        $slugs = array_map(fn($e) => strtolower($e['slug'] ?? ''), $events);
        while (in_array(strtolower($cand), $slugs, true)) {
            $cand = $base . '-' . $c;
            $c++;
        }
        $clone = $src;
        $clone['id'] = 'ev-' . substr(preg_replace('/[^a-z0-9]/', '', $cand), 0, 10) . '-' . bin2hex(random_bytes(3));
        $clone['slug'] = $cand;
        $clone['title'] = $src['title'] . ' (Copy)';
        $clone['status'] = 'draft';
        $clone['featured'] = false;
        $clone['preserveStaticHtml'] = false;
        $clone['createdAt'] = gmdate('c');
        $clone['updatedAt'] = gmdate('c');
        $events[] = $clone;
        write_events($EVENTS_FILE, $BACKUP_DIR, $events, 'duplicate-' . $cand);
        ev_sync_to_disk($ROOT_DIR, $events, null, null, $cand);
        send_json(201, ['success' => true, 'event' => $clone]);
    }
}

send_json(404, ['success' => false, 'error' => 'Unknown Events Admin endpoint.']);
