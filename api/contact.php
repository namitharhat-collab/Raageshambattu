<?php
/**
 * Standalone PHP Endpoint for Contact Form Proxy (/api/contact)
 * Enables seamless out-of-the-box operation on standard cPanel / Apache / LiteSpeed web hosting.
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
if (!empty($data['website_url_check'])) {
    http_response_code(200);
    echo json_encode([
        'success' => true,
        'message' => 'Thank you for your message. We will get back to you shortly.'
    ]);
    exit;
}

$name = trim(strip_tags($data['name'] ?? ''));
$email = strtolower(trim(strip_tags($data['email'] ?? '')));
$subject = trim(strip_tags($data['subject'] ?? 'General Enquiry'));
$message = trim(strip_tags($data['message'] ?? ''));

if (strlen($name) < 2 || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($message) < 5) {
    http_response_code(422);
    echo json_encode(['success' => false, 'error' => 'Please provide valid name, email, and message.']);
    exit;
}

$webhookUrl = 'https://connect.pabbly.com/webhook-listener/webhook/IjU3NjYwNTZjMDYzMzA0MzA1MjZlNTUzNyI_3D_pc/IjU3NjcwNTY4MDYzZjA0MzE1MjY0NTUzYzUxMzEi_pc';
$envFile = dirname(__DIR__) . '/.env';
if (file_exists($envFile)) {
    $envLines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach ($envLines as $line) {
        if (strpos(trim($line), 'PABBLY_CONTACT_WEBHOOK_URL=') === 0) {
            $val = trim(substr(trim($line), strlen('PABBLY_CONTACT_WEBHOOK_URL=')));
            if (!empty($val)) $webhookUrl = $val;
            break;
        }
    }
}

$payload = [
    'name' => $name,
    'email' => $email,
    'subject' => $subject,
    'message' => $message,
    'submittedAt' => gmdate('c'),
];

if (function_exists('curl_init')) {
    $ch = curl_init($webhookUrl);
    curl_setopt($ch, CURLOPT_POST, 1);
    curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($payload));
    curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json', 'Accept: application/json']);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 4);
    @curl_exec($ch);
    curl_close($ch);
}

http_response_code(200);
echo json_encode([
    'success' => true,
    'message' => 'Thank you for reaching out. Your message has been received.',
]);
