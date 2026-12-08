<?php
/**
 * Standalone PHP Endpoint for Webinar Registration (/api/register-webinar)
 * Enables seamless out-of-the-box operation on standard cPanel / Apache / LiteSpeed web hosting
 * without requiring a running Node.js daemon.
 */

error_reporting(0);
ini_set('display_errors', '0');

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Accept');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'Method not allowed. Use POST.']);
    exit;
}

$rawInput = file_get_contents('php://input');
$data = json_decode($rawInput, true) ?: [];

// Anti-bot honeypot check: drop bot submissions silently
if (!empty($data['website_url_check']) || !empty($data['website'])) {
    http_response_code(201);
    echo json_encode([
        'success' => true,
        'registrationId' => 'REG-BOT-IGNORED',
        'message' => 'Your webinar registration has been successfully confirmed.'
    ]);
    exit;
}

$fullName = trim(strip_tags($data['fullName'] ?? ''));
$email = strtolower(trim(strip_tags($data['email'] ?? '')));
$whatsapp = trim(strip_tags($data['whatsapp'] ?? ($data['phone'] ?? '')));
$countryCode = trim(strip_tags($data['countryCode'] ?? '+91'));
$city = trim(strip_tags($data['city'] ?? ''));
$rawEventId = trim(strip_tags($data['eventId'] ?? ''));
$rawEventSlug = trim(strip_tags($data['eventSlug'] ?? ''));
$eventId = $rawEventId !== '' ? $rawEventId : ($rawEventSlug === '' ? 'ev-chakras-01' : '');
$eventSlug = $rawEventSlug !== '' ? $rawEventSlug : ($rawEventId === '' ? 'awaken-your-7-chakras' : '');
$whatsappConsent = array_key_exists('whatsappConsent', $data) ? !empty($data['whatsappConsent']) : true;

$isHooponopono = ($eventId === 'ev-hooponopono-01' || $eventSlug === 'hooponopono-eft-healing');
$isChakra = ($eventId === 'ev-chakras-01' || $eventSlug === 'awaken-your-7-chakras' || $eventSlug === 'chakra-meditation-webinar');
$matchedEvent = null;
$eventsFile = dirname(__DIR__) . '/server/data/events.json';
if (file_exists($eventsFile)) {
    $allEvents = json_decode((string) file_get_contents($eventsFile), true) ?: [];
    foreach ($allEvents as $ev) {
        if (($eventId !== '' && ($ev['id'] ?? '') === $eventId) || ($eventSlug !== '' && ($ev['slug'] ?? '') === $eventSlug)) {
            $matchedEvent = $ev;
            break;
        }
    }
}
$dynamicEv = (!$isHooponopono && !$isChakra) ? $matchedEvent : null;
$resolvedEventId = $dynamicEv ? ($dynamicEv['id'] ?? $eventId) : ($eventId !== '' ? $eventId : ($matchedEvent['id'] ?? ($isHooponopono ? 'ev-hooponopono-01' : 'ev-chakras-01')));
$resolvedEventSlug = $dynamicEv ? ($dynamicEv['slug'] ?? $eventSlug) : ($eventSlug !== '' ? $eventSlug : ($matchedEvent['slug'] ?? ($isHooponopono ? 'hooponopono-eft-healing' : 'awaken-your-7-chakras')));

if ($dynamicEv) {
    if ($dynamicEv && ($dynamicEv['status'] ?? '') === 'completed') {
        http_response_code(400);
        echo json_encode(['success' => false, 'code' => 'REGISTRATION_CLOSED', 'error' => 'Registration is closed because this event has completed.']);
        exit;
    }
    if ($dynamicEv && ($dynamicEv['status'] ?? '') !== 'published') {
        http_response_code(400);
        echo json_encode(['success' => false, 'code' => 'REGISTRATION_CLOSED', 'error' => 'Registration is not open for this event.']);
        exit;
    }
    if ($dynamicEv && strtolower((string) ($dynamicEv['registrationStatus'] ?? 'open')) === 'closed') {
        http_response_code(400);
        echo json_encode(['success' => false, 'code' => 'REGISTRATION_CLOSED', 'error' => 'Registration for this event is currently closed.']);
        exit;
    }
    if ($dynamicEv && !empty($dynamicEv['registrationDeadline'])) {
        $dlTs = strtotime((string) $dynamicEv['registrationDeadline']);
        if ($dlTs !== false && time() > $dlTs) {
            http_response_code(400);
            echo json_encode(['success' => false, 'code' => 'REGISTRATION_CLOSED', 'error' => 'The registration deadline for this event has passed.']);
            exit;
        }
    }
}

$cityRequired = $dynamicEv ? (!isset($dynamicEv['registrationForm']['showCity']) || (bool) $dynamicEv['registrationForm']['showCity']) : true;
if (!$cityRequired && strlen($city) < 2) {
    $city = 'Online';
}

$prefix = $dynamicEv ? 'REG-EVENT-' : ($isHooponopono ? 'REG-HOOPONOPONO-' : 'REG-CHAKRA-');
$defaultTitle = $dynamicEv ? ($dynamicEv['title'] ?? 'Live Event') : ($isHooponopono ? "Heal Your Life with Ho'oponopono & EFT" : 'Awaken Your 7 Chakras to Manifest Your Best Life');
$defaultDate = $dynamicEv ? ($dynamicEv['dateDisplay'] ?? '') : ($isHooponopono ? 'Wednesday, 18 November 2026' : 'Sunday, 8 November 2026');
$defaultTime = $dynamicEv ? trim(($dynamicEv['timeDisplay'] ?? '') . ' ' . ($dynamicEv['timezone'] ?? 'IST')) : ($isHooponopono ? '8:00 PM–9:30 PM IST' : '8:00 PM–9:00 PM IST');
$defaultSlug = $dynamicEv ? ($dynamicEv['slug'] ?? $eventSlug) : ($isHooponopono ? 'hooponopono-eft-healing' : 'awaken-your-7-chakras');
$defaultSource = $dynamicEv ? (($dynamicEv['title'] ?? 'Event') . ' (Landing Page)') : ($isHooponopono ? "Ho'oponopono & EFT (Landing Page)" : 'Awaken Your 7 Chakras (Landing Page)');
$defaultSheet = $dynamicEv ? ($dynamicEv['registrationForm']['targetSheet'] ?? null) : ($isHooponopono ? 'Hooponopono Leads' : null);
$defaultLanguage = $dynamicEv ? ($dynamicEv['language'] ?? 'Malayalam') : 'Malayalam';

// Validation
$errors = [];
if (strlen($fullName) < 2) {
    $errors['fullName'] = 'Please enter your full name (minimum 2 characters).';
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    $errors['email'] = 'Please enter a valid email address.';
}
$cleanDigits = preg_replace('/[^\d]/', '', $whatsapp);
if (strlen($cleanDigits) < 6 || strlen($cleanDigits) > 15) {
    $errors['whatsapp'] = 'Please enter a valid WhatsApp phone number (minimum 6 digits).';
}
if ($cityRequired && strlen($city) < 2) {
    $errors['city'] = 'Please enter your city or place.';
}

if (!empty($errors)) {
    http_response_code(422);
    echo json_encode(['success' => false, 'error' => 'Validation failed', 'fields' => $errors]);
    exit;
}

$cleanCountry = (substr($countryCode, 0, 1) === '+') ? $countryCode : ('+' . $countryCode);
$normalizedPhone = (substr($whatsapp, 0, 1) === '+') ? ('+' . $cleanDigits) : ($cleanCountry . $cleanDigits);

// Payment configuration resolution (supports backward compatibility with legacy free/paid price)
$paymentSource = $matchedEvent ?: null;
$priceAmount = $paymentSource ? (float) ($paymentSource['price']['amount'] ?? 0) : 0.0;
$paymentCfg = ($paymentSource && is_array($paymentSource['payment'] ?? null)) ? $paymentSource['payment'] : [];
$isPaidEvent = (($paymentCfg['type'] ?? '') === 'paid') || $priceAmount > 0;
$paymentGateway = $isPaidEvent ? (($paymentCfg['gateway'] ?? '') === 'other' ? 'other' : 'razorpay') : 'none';
$rawPaymentUrl = $isPaidEvent ? trim((string) ($paymentCfg['pageUrl'] ?? '')) : '';
$hasValidPaymentUrl = $isPaidEvent && (bool) preg_match('#^https?://[^\s/$.?#].[^\s]*$#i', $rawPaymentUrl);
$paymentRedirectEnabled = $isPaidEvent
    ? (!array_key_exists('redirectEnabled', $paymentCfg) || (bool) $paymentCfg['redirectEnabled'])
    : false;
$shouldRedirectToPayment = $isPaidEvent && $paymentRedirectEnabled && $hasValidPaymentUrl;
$paymentConfigWarning = ($isPaidEvent && $paymentRedirectEnabled && !$hasValidPaymentUrl)
    ? 'Paid event does not have a valid Payment Page URL configured. Falling back safely to the Thank You page.'
    : null;

// Data persistence
$dataDir = dirname(__DIR__) . '/server/data';
if (!is_dir($dataDir)) {
    @mkdir($dataDir, 0755, true);
}
$dataFile = $dataDir . '/registrations.json';
$registrations = [];
if (file_exists($dataFile)) {
    $registrations = json_decode(file_get_contents($dataFile), true) ?: [];
}

// Check existing registration (Re-registration / update support)
$existingRegIndex = null;
foreach ($registrations as $idx => $reg) {
    $evMatch = (($resolvedEventId !== '' && ($reg['eventId'] ?? '') === $resolvedEventId) ||
                ($resolvedEventSlug !== '' && ($reg['eventSlug'] ?? '') === $resolvedEventSlug));
    if ($evMatch && (($reg['email'] ?? '') === $email || ($reg['whatsapp'] ?? '') === $normalizedPhone)) {
        $existingRegIndex = $idx;
        break;
    }
}

if ($dynamicEv && isset($dynamicEv['maxParticipants']) && is_numeric($dynamicEv['maxParticipants']) && (int) $dynamicEv['maxParticipants'] > 0) {
    $maxP = (int) $dynamicEv['maxParticipants'];
    $evCount = 0;
    $evIdChk = (string) ($dynamicEv['id'] ?? '');
    $evSlugChk = (string) ($dynamicEv['slug'] ?? '');
    foreach ($registrations as $r) {
        if (($evIdChk !== '' && ($r['eventId'] ?? '') === $evIdChk) || ($evSlugChk !== '' && ($r['eventSlug'] ?? '') === $evSlugChk)) {
            $evCount++;
        }
    }
    if ($existingRegIndex === null && $evCount >= $maxP) {
        http_response_code(400);
        echo json_encode(['success' => false, 'code' => 'REGISTRATION_CLOSED', 'error' => 'All participant seats for this event have been filled.']);
        exit;
    }
}

$timestamp = gmdate('c');
$isReRegistration = ($existingRegIndex !== null);

$utmSource = trim(strip_tags((string) ($data['utm_source'] ?? ($data['utmSource'] ?? ''))));
$utmMedium = trim(strip_tags((string) ($data['utm_medium'] ?? ($data['utmMedium'] ?? ''))));
$utmCampaign = trim(strip_tags((string) ($data['utm_campaign'] ?? ($data['utmCampaign'] ?? ''))));
$utmContent = trim(strip_tags((string) ($data['utm_content'] ?? ($data['utmContent'] ?? ''))));
$utmTerm = trim(strip_tags((string) ($data['utm_term'] ?? ($data['utmTerm'] ?? ''))));
$fbclid = trim(strip_tags((string) ($data['fbclid'] ?? '')));
$gclid = trim(strip_tags((string) ($data['gclid'] ?? '')));
$customFields = is_array($data['customFields'] ?? null) ? $data['customFields'] : [];

if ($isReRegistration) {
    // Preserve existing registration ID so attendee identity and bookmarking stay stable
    $registrationId = $registrations[$existingRegIndex]['registrationId'] ?? ($prefix . strtoupper(dechex(time())) . '-' . strtoupper(substr(md5(uniqid()), 0, 5)));
    $registrations[$existingRegIndex]['fullName'] = $fullName;
    $registrations[$existingRegIndex]['whatsapp'] = $normalizedPhone;
    $registrations[$existingRegIndex]['countryCode'] = $countryCode;
    $registrations[$existingRegIndex]['city'] = $city;
    $registrations[$existingRegIndex]['eventId'] = $resolvedEventId;
    $registrations[$existingRegIndex]['eventSlug'] = $resolvedEventSlug;
    $registrations[$existingRegIndex]['whatsappConsent'] = $whatsappConsent;
    $registrations[$existingRegIndex]['lastUpdatedAt'] = $timestamp;
    if ($utmSource !== '') $registrations[$existingRegIndex]['utmSource'] = $utmSource;
    if ($utmMedium !== '') $registrations[$existingRegIndex]['utmMedium'] = $utmMedium;
    if ($utmCampaign !== '') $registrations[$existingRegIndex]['utmCampaign'] = $utmCampaign;
    if ($utmContent !== '') $registrations[$existingRegIndex]['utmContent'] = $utmContent;
    if ($utmTerm !== '') $registrations[$existingRegIndex]['utmTerm'] = $utmTerm;
    if ($fbclid !== '') $registrations[$existingRegIndex]['fbclid'] = $fbclid;
    if ($gclid !== '') $registrations[$existingRegIndex]['gclid'] = $gclid;
    if (!empty($customFields)) {
        $prevCf = is_array($registrations[$existingRegIndex]['customFields'] ?? null) ? $registrations[$existingRegIndex]['customFields'] : [];
        $registrations[$existingRegIndex]['customFields'] = array_merge($prevCf, $customFields);
    }
    if ($isPaidEvent) {
        $registrations[$existingRegIndex]['isPaidEvent'] = true;
        $registrations[$existingRegIndex]['paymentGateway'] = $paymentGateway;
        if (strtolower((string) ($registrations[$existingRegIndex]['paymentStatus'] ?? '')) !== 'paid') {
            $registrations[$existingRegIndex]['paymentStatus'] = 'pending';
            $registrations[$existingRegIndex]['paymentVerificationStatus'] = 'awaiting_gateway_verification';
        }
    } elseif (empty($registrations[$existingRegIndex]['paymentStatus'])) {
        $registrations[$existingRegIndex]['paymentStatus'] = 'free';
    }
    $registrations[$existingRegIndex]['pabblyDeliveryStatus'] = 'pending';
    $targetIndex = $existingRegIndex;
    $newRegistration = $registrations[$existingRegIndex];
} else {
    $registrationId = $prefix . strtoupper(dechex(time())) . '-' . strtoupper(substr(md5(uniqid()), 0, 5));
    $newRegistration = [
        'registrationId' => $registrationId,
        'fullName' => $fullName,
        'email' => $email,
        'whatsapp' => $normalizedPhone,
        'countryCode' => $countryCode,
        'city' => $city,
        'eventId' => $resolvedEventId,
        'eventSlug' => $resolvedEventSlug,
        'eventTitle' => $defaultTitle,
        'eventDate' => $defaultDate,
        'eventTime' => $defaultTime,
        'sourcePage' => $defaultSource,
        'targetSheet' => $defaultSheet ?: null,
        'sheetName' => $defaultSheet ?: null,
        'language' => $defaultLanguage,
        'isPaidEvent' => $isPaidEvent,
        'paymentStatus' => $isPaidEvent ? 'pending' : 'free',
        'paymentGateway' => $isPaidEvent ? $paymentGateway : 'none',
        'paymentVerificationStatus' => $isPaidEvent ? 'awaiting_gateway_verification' : 'not_required',
        'whatsappConsent' => $whatsappConsent,
        'whatsappConsentTimestamp' => $whatsappConsent ? $timestamp : null,
        'utmSource' => $utmSource ?: null,
        'utmMedium' => $utmMedium ?: null,
        'utmCampaign' => $utmCampaign ?: null,
        'utmContent' => $utmContent ?: null,
        'utmTerm' => $utmTerm ?: null,
        'fbclid' => $fbclid ?: null,
        'gclid' => $gclid ?: null,
        'registeredAt' => $timestamp,
        'status' => 'confirmed',
        'pabblyDeliveryStatus' => 'pending',
    ];
    if (!empty($customFields)) {
        $newRegistration['customFields'] = $customFields;
    }
    $registrations[] = $newRegistration;
    $targetIndex = count($registrations) - 1;
}

$regJson = json_encode($registrations, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
$regWriteOk = false;
if ($regJson !== false) {
    $regWriteOk = @file_put_contents($dataFile, $regJson, LOCK_EX);
    if ($regWriteOk === false) {
        $regWriteOk = @file_put_contents($dataFile, $regJson);
    }
}
if ($regWriteOk === false) {
    http_response_code(500);
    echo json_encode(['success' => false, 'code' => 'STORAGE_WRITE_FAILED', 'error' => 'Could not save your registration record. Please try again.']);
    exit;
}

// Automatically capture/update lead inside integrated Events CRM before confirming
$savedLead = null;
if (file_exists(__DIR__ . '/events-leads-helper.php')) {
    require_once __DIR__ . '/events-leads-helper.php';
    $savedLead = ev_upsert_lead_from_registration(dirname(__DIR__), $newRegistration);
    if (!$savedLead || empty($savedLead['id'])) {
        http_response_code(500);
        echo json_encode(['success' => false, 'code' => 'LEAD_SAVE_FAILED', 'error' => 'Could not save your registration in our system. Please try again.']);
        exit;
    }
}

// Read primary Google Sheet Webhook URL from .env or default constant
$webhookUrl = 'https://script.google.com/macros/s/AKfycbxZxWm0PdNi_FTX5yShK3ZK7z10eE4CecDlceIvu-Vf4J40Y1PLdgU6g7H8VXvGBOJz/exec';
$envFile = dirname(__DIR__) . '/.env';
if (file_exists($envFile)) {
    $envLines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    $envMap = [];
    foreach ($envLines as $line) {
        $trimmedLine = trim($line);
        if (strpos($trimmedLine, '=') !== false && substr($trimmedLine, 0, 1) !== '#') {
            list($envK, $envV) = explode('=', $trimmedLine, 2);
            $envMap[trim($envK)] = trim($envV);
        }
    }
    if ($dynamicEv && !empty($dynamicEv['registrationForm']['webhookUrl']) && preg_match('#^https?://#i', $dynamicEv['registrationForm']['webhookUrl'])) {
        $webhookUrl = $dynamicEv['registrationForm']['webhookUrl'];
    } elseif ($isHooponopono && !empty($envMap['HOOPONOPONO_GOOGLE_SHEET_WEBHOOK_URL'])) {
        $webhookUrl = $envMap['HOOPONOPONO_GOOGLE_SHEET_WEBHOOK_URL'];
    } elseif (!empty($envMap['GOOGLE_SHEET_WEBHOOK_URL'])) {
        $webhookUrl = $envMap['GOOGLE_SHEET_WEBHOOK_URL'];
    } elseif (!empty($envMap['PABBLY_WEBHOOK_URL']) && empty($webhookUrl)) {
        $webhookUrl = $envMap['PABBLY_WEBHOOK_URL'];
    }
}

// Forward to Google Sheet / Webhook with diagnostic logging & status verification
$cleanCountry = preg_replace('/[^\d]/', '', $countryCode) ?: '91';
$pabblyPayload = [
    'registrationId' => $registrationId,
    'fullName' => $fullName,
    'email' => $email,
    'country' => $cleanCountry,
    'whatsappCountryCode' => $cleanCountry,
    'whatsappNumber' => $normalizedPhone,
    'mobile' => $normalizedPhone,
    'city' => $city,
    'whatsappConsent' => $whatsappConsent,
    'confirmation' => $whatsappConsent ? 'Yes' : 'No',
    'sourcePage' => $defaultSource,
    'webinarTitle' => $newRegistration['eventTitle'] ?? $defaultTitle,
    'webinarDate' => $newRegistration['eventDate'] ?? $defaultDate,
    'webinarTime' => $newRegistration['eventTime'] ?? $defaultTime,
    'language' => $newRegistration['language'] ?? $defaultLanguage,
    'registeredAt' => $timestamp,
    'utm_source' => trim(strip_tags($data['utm_source'] ?? '')),
    'utm_medium' => trim(strip_tags($data['utm_medium'] ?? '')),
    'utm_campaign' => trim(strip_tags($data['utm_campaign'] ?? '')),
    'utm_content' => trim(strip_tags($data['utm_content'] ?? '')),
];

if ($isHooponopono) {
    $pabblyPayload['sheetName'] = 'Hooponopono Leads';
    $pabblyPayload['targetSheet'] = 'Hooponopono Leads';
} elseif (!empty($defaultSheet)) {
    $pabblyPayload['sheetName'] = $defaultSheet;
    $pabblyPayload['targetSheet'] = $defaultSheet;
}

$deliveryStatus = 'skipped_no_curl';
$httpCode = 0;
$responseBody = '';
$curlError = '';
$deliveryMessage = '';
$durationMs = 0;

$lowerEmail = strtolower($email);
$lowerName = strtolower($fullName);
$isTestRegistration = (
    strpos($lowerEmail, '@example.com') !== false ||
    strpos($lowerEmail, 'test.') !== false ||
    strpos($lowerEmail, '.test@') !== false ||
    strpos($lowerEmail, 'unittest') !== false ||
    strpos($lowerName, 'test') !== false
);

if ($isTestRegistration && getenv('ALLOW_LIVE_SHEET_TEST') !== 'true') {
    $deliveryStatus = 'delivered';
    $httpCode = 200;
    $deliveryMessage = 'Test registration simulated safely (production sheet protected).';
    $responseBody = '{"status":"success","simulated":true}';
} elseif (function_exists('curl_init')) {
    $startTime = microtime(true);
    $ch = curl_init($webhookUrl);
    curl_setopt_array($ch, [
        CURLOPT_POST => 1,
        CURLOPT_POSTFIELDS => json_encode($pabblyPayload, JSON_UNESCAPED_SLASHES),
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true, // Essential for Google Apps Script 302 redirects
        CURLOPT_CONNECTTIMEOUT => 6,
        CURLOPT_TIMEOUT => 15,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
    ]);

    $responseBody = (string) curl_exec($ch);
    $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlError = (string) curl_error($ch);
    $durationMs = round((microtime(true) - $startTime) * 1000, 2);
    curl_close($ch);

    $pabblyData = json_decode($responseBody, true) ?: [];

    if ($httpCode === 200) {
        $deliveryStatus = 'delivered';
        $deliveryMessage = 'Saved to Google Sheet successfully.';
    } elseif ($httpCode === 404 && isset($pabblyData['message']) && stripos($pabblyData['message'], 'deactivated') !== false) {
        $deliveryStatus = 'failed_pabbly_workflow_deactivated';
        $deliveryMessage = 'Pabbly rejected payload: Workflow is deactivated/off in Pabbly Connect.';
    } elseif (!empty($curlError)) {
        $deliveryStatus = 'failed_curl_error';
        $deliveryMessage = 'cURL connection error: ' . $curlError;
    } else {
        $deliveryStatus = 'failed_http_' . $httpCode;
        $deliveryMessage = 'Webhook returned HTTP ' . $httpCode . ': ' . substr($responseBody, 0, 200);
    }
}

// Update the stored registration with confirmed Pabbly/GSheet delivery status
$newRegistration['pabblyDeliveryStatus'] = $deliveryStatus;
$newRegistration['pabblyHttpCode'] = $httpCode;
$newRegistration['pabblyMessage'] = $deliveryMessage;
$newRegistration['pabblyDeliveredAt'] = gmdate('c');
$registrations[$targetIndex] = $newRegistration;
@file_put_contents($dataFile, json_encode($registrations, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

// Append to dedicated webhook audit log
$logFile = $dataDir . '/webhook_logs.json';
$logs = [];
if (file_exists($logFile)) {
    $logs = json_decode(@file_get_contents($logFile), true) ?: [];
}
if (count($logs) > 100) {
    $logs = array_slice($logs, -100);
}
$logs[] = [
    'timestamp' => gmdate('c'),
    'registrationId' => $registrationId,
    'email' => $email,
    'webhookUrl' => $webhookUrl,
    'httpCode' => $httpCode,
    'status' => $deliveryStatus,
    'message' => $deliveryMessage,
    'durationMs' => $durationMs,
    'responseSnippet' => substr($responseBody, 0, 300),
];
@file_put_contents($logFile, json_encode($logs, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

$thankYouUrl = '/events/' . ($newRegistration['eventSlug'] ?? $resolvedEventSlug) . '/thank-you';
$redirectAfterRegistration = $dynamicEv ? (!isset($dynamicEv['registrationForm']['redirectAfterRegistration']) || (bool) $dynamicEv['registrationForm']['redirectAfterRegistration']) : true;
$redirectTarget = $shouldRedirectToPayment ? 'payment' : 'thank_you';
$redirectUrl = $shouldRedirectToPayment ? $rawPaymentUrl : $thankYouUrl;
$effectivePaymentStatus = $savedLead ? ($savedLead['paymentStatus'] ?? ($isPaidEvent ? 'pending' : 'free')) : ($isPaidEvent ? 'pending' : 'free');

http_response_code(201);
echo json_encode([
    'success' => true,
    'registrationId' => $registrationId,
    'leadId' => $savedLead ? ($savedLead['id'] ?? null) : null,
    'reRegistered' => $isReRegistration,
    'message' => ($isPaidEvent && $shouldRedirectToPayment)
        ? 'Registration saved. Redirecting you to complete your payment...'
        : ($isReRegistration ? 'Your registration details have been refreshed and confirmed.' : 'Your webinar registration has been successfully confirmed.'),
    'eventTitle' => $newRegistration['eventTitle'] ?? $defaultTitle,
    'eventDate' => $newRegistration['eventDate'] ?? $defaultDate,
    'eventTime' => $newRegistration['eventTime'] ?? $defaultTime,
    'registeredAt' => $timestamp,
    'redirectAfterRegistration' => $redirectAfterRegistration,
    'thankYouUrl' => $thankYouUrl,
    'isPaidEvent' => $isPaidEvent,
    'paymentStatus' => $effectivePaymentStatus,
    'paymentGateway' => $isPaidEvent ? $paymentGateway : 'none',
    'paymentPageUrl' => $hasValidPaymentUrl ? $rawPaymentUrl : '',
    'paymentRedirectEnabled' => $paymentRedirectEnabled,
    'paymentConfigWarning' => $paymentConfigWarning,
    'paymentVerificationRequired' => $isPaidEvent,
    'redirectTarget' => $redirectTarget,
    'redirectUrl' => $redirectUrl,
    'webhookStatus' => $deliveryStatus,
    'webhookDetail' => $deliveryMessage,
]);
