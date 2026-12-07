<?php
/**
 * Standalone PHP Endpoint for Updating Money Blocks Interest (/api/update-lead-interest)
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

$leadId = trim(strip_tags($data['leadId'] ?? ''));
$email = strtolower(trim(strip_tags($data['email'] ?? '')));
$rawInterest = trim(strip_tags($data['interest'] ?? 'Interested'));
$interest = (stripos($rawInterest, 'not') !== false) ? 'Not Interested' : 'Interested';

$dataDir = dirname(__DIR__) . '/server/data';
$dataFile = $dataDir . '/money_blocks_leads.json';

if (file_exists($dataFile)) {
    $leads = json_decode(file_get_contents($dataFile), true) ?: [];
    foreach ($leads as &$item) {
        if ((!empty($leadId) && isset($item['leadId']) && $item['leadId'] === $leadId) ||
            (!empty($email) && isset($item['email']) && strtolower($item['email']) === $email)) {
            $item['interest'] = $interest;
            $item['interestUpdatedAt'] = date('c');
            break;
        }
    }
    unset($item);
    @file_put_contents($dataFile, json_encode($leads, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
}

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
    'action' => 'update_interest',
    'sheetName' => 'Page 2',
    'targetSheet' => 'Page 2',
    'leadId' => $leadId,
    'email' => $email,
    'interest' => $interest,
];

$lowerEmail = strtolower($email);
$isTest = (
    strpos($lowerEmail, '@example.com') !== false ||
    strpos($lowerEmail, 'test.') !== false ||
    strpos($lowerEmail, 'unittest') !== false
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

http_response_code(200);
echo json_encode([
    'success' => true,
    'leadId' => $leadId,
    'interest' => $interest,
    'message' => 'Interest updated successfully.',
]);
