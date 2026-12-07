<?php
/**
 * Standalone PHP Endpoint for Money Blocks Lead Capture (/api/money-blocks-lead)
 * Enables seamless operation on cPanel / Apache / LiteSpeed web hosting.
 */

error_reporting(0);
ini_set('display_errors', '0');

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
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

$fullName = trim(strip_tags($data['fullName'] ?? $data['name'] ?? ''));
$email = strtolower(trim(strip_tags($data['email'] ?? '')));
$rawPhone = trim(strip_tags($data['phone'] ?? $data['mobile'] ?? $data['whatsapp'] ?? ''));
$countryCode = trim(strip_tags($data['countryCode'] ?? '+91'));
$city = trim(strip_tags($data['city'] ?? $data['place'] ?? ''));

$errors = [];
if (strlen($fullName) < 2) {
    $errors['fullName'] = 'Please enter your full name (minimum 2 characters).';
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    $errors['email'] = 'Please enter a valid email address.';
}

$cleanDigits = preg_replace('/[^\d]/', '', $rawPhone);
$cleanCountry = preg_replace('/[^\d]/', '', $countryCode) ?: '91';

$nationalNumber = $cleanDigits;
if (strpos($cleanDigits, $cleanCountry) === 0 && strlen($cleanDigits) > 10) {
    $nationalNumber = substr($cleanDigits, strlen($cleanCountry));
}

if ($cleanCountry === '91') {
    if (strlen($nationalNumber) !== 10 || !preg_match('/^[6-9]\d{9}$/', $nationalNumber)) {
        $errors['phone'] = 'Please enter a valid 10-digit Indian mobile number.';
    }
} elseif (strlen($cleanDigits) < 7 || strlen($cleanDigits) > 15) {
    $errors['phone'] = 'Please enter a valid phone number (7-15 digits).';
}

if (strlen($city) < 2) {
    $errors['city'] = 'Please enter your city or place.';
}

if (!empty($errors)) {
    http_response_code(422);
    echo json_encode(['success' => false, 'error' => 'Validation failed', 'fields' => $errors]);
    exit;
}

$normalizedPhone = '+' . $cleanCountry . $nationalNumber;
$dataDir = dirname(__DIR__) . '/server/data';
if (!is_dir($dataDir)) {
    @mkdir($dataDir, 0755, true);
}
$dataFile = $dataDir . '/money_blocks_leads.json';
$leads = file_exists($dataFile) ? (json_decode(file_get_contents($dataFile), true) ?: []) : [];

$timestamp = date('c');
$leadId = 'LEAD-MB-' . strtoupper(dechex(time())) . '-' . strtoupper(substr(md5(uniqid()), 0, 5));

$targetIndex = -1;
foreach ($leads as $i => $item) {
    if (isset($item['email']) && strtolower($item['email']) === $email) {
        $targetIndex = $i;
        break;
    }
}

if ($targetIndex >= 0) {
    $leadId = $leads[$targetIndex]['leadId'];
    $leads[$targetIndex]['fullName'] = $fullName;
    $leads[$targetIndex]['mobile'] = $normalizedPhone;
    $leads[$targetIndex]['country'] = $cleanCountry;
    $leads[$targetIndex]['city'] = $city;
    $leads[$targetIndex]['lastUpdatedAt'] = $timestamp;
} else {
    $newLead = [
        'leadId' => $leadId,
        'fullName' => $fullName,
        'email' => $email,
        'mobile' => $normalizedPhone,
        'country' => $cleanCountry,
        'city' => $city,
        'interest' => 'Watching Video',
        'sourcePage' => 'Heal Your Money Blocks',
        'registeredAt' => $timestamp,
        'utmSource' => trim(strip_tags($data['utm_source'] ?? '')),
        'utmMedium' => trim(strip_tags($data['utm_medium'] ?? '')),
        'utmCampaign' => trim(strip_tags($data['utm_campaign'] ?? '')),
        'utmContent' => trim(strip_tags($data['utm_content'] ?? '')),
    ];
    $leads[] = $newLead;
}

@file_put_contents($dataFile, json_encode($leads, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

// Read Google Sheet Webhook URL (prioritizing dedicated Money Blocks webhook)
$webhookUrl = 'https://script.google.com/macros/s/AKfycbwzYJqmOXl3Ub8fbQo3ywmKF5w2tzz01CsWSUTxs4GUafwVXIK5rAmHcDpPtoknWl-3/exec';
$envFile = dirname(__DIR__) . '/.env';
if (file_exists($envFile)) {
    $envLines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    $dedicatedUrl = null;
    $fallbackUrl = null;
    foreach ($envLines as $line) {
        $trimmed = trim($line);
        if (strpos($trimmed, 'MONEY_BLOCKS_GOOGLE_SHEET_WEBHOOK_URL=') === 0) {
            $val = trim(substr($trimmed, strlen('MONEY_BLOCKS_GOOGLE_SHEET_WEBHOOK_URL=')));
            if (!empty($val)) $dedicatedUrl = $val;
        } elseif (strpos($trimmed, 'GOOGLE_SHEET_WEBHOOK_URL=') === 0) {
            $val = trim(substr($trimmed, strlen('GOOGLE_SHEET_WEBHOOK_URL=')));
            if (!empty($val)) $fallbackUrl = $val;
        }
    }
    if ($dedicatedUrl) {
        $webhookUrl = $dedicatedUrl;
    } elseif ($fallbackUrl) {
        $webhookUrl = $fallbackUrl;
    }
}

$payload = [
    'sheetName' => 'Page 2',
    'targetSheet' => 'Page 2',
    'fullName' => $fullName,
    'email' => $email,
    'country' => $cleanCountry,
    'mobile' => $normalizedPhone,
    'city' => $city,
    'interest' => 'Watching Video',
    'sourcePage' => 'Heal Your Money Blocks',
    'leadId' => $leadId,
    'utm_source' => trim(strip_tags($data['utm_source'] ?? '')),
    'utm_medium' => trim(strip_tags($data['utm_medium'] ?? '')),
    'utm_campaign' => trim(strip_tags($data['utm_campaign'] ?? '')),
    'utm_content' => trim(strip_tags($data['utm_content'] ?? '')),
];

// Test isolation guard
$lowerEmail = strtolower($email);
$lowerName = strtolower($fullName);
$isTest = (
    strpos($lowerEmail, '@example.com') !== false ||
    strpos($lowerEmail, 'test.') !== false ||
    strpos($lowerEmail, 'unittest') !== false ||
    strpos($lowerName, 'test') !== false
);

if (!$isTest && function_exists('curl_init')) {
    $ch = curl_init($webhookUrl);
    $curlOptions = [
        CURLOPT_POST => 1,
        CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_SLASHES),
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 6,
        CURLOPT_TIMEOUT => 12,
        CURLOPT_SSL_VERIFYPEER => true,
    ];
    if (!ini_get('open_basedir')) {
        @curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
    }
    curl_setopt_array($ch, $curlOptions);
    @curl_exec($ch);
    @curl_close($ch);
}

http_response_code(201);
echo json_encode([
    'success' => true,
    'leadId' => $leadId,
    'fullName' => $fullName,
    'email' => $email,
    'message' => 'Lead registered successfully.',
]);
