<?php
/**
 * Webhook Live Diagnostic & Test Tool (Google Sheet & Pabbly)
 * URL: https://raageshambattu.com/api/test-webhook.php
 * 
 * Verifies server-to-destination connectivity, inspects HTTP response status,
 * sends test webhook triggers to verify sheet/webhook capture, and inspects recent logs.
 */

header('X-Content-Type-Options: nosniff');

$webhookUrl = 'https://script.google.com/macros/s/AKfycbxqn9WtjtqsC0PEGzSEU9_TcvcXTmErsXWh43ut0d3_TfW3VNb_hOt_fHC4vqMMaerqUA/exec';
$envFile = dirname(__DIR__) . '/.env';
if (file_exists($envFile)) {
    $envLines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach ($envLines as $line) {
        if (strpos(trim($line), 'GOOGLE_SHEET_WEBHOOK_URL=') === 0) {
            $val = trim(substr(trim($line), strlen('GOOGLE_SHEET_WEBHOOK_URL=')));
            if (!empty($val)) {
                $webhookUrl = $val;
                break;
            }
        } elseif (strpos(trim($line), 'PABBLY_WEBHOOK_URL=') === 0 && empty($webhookUrl)) {
            $val = trim(substr(trim($line), strlen('PABBLY_WEBHOOK_URL=')));
            if (!empty($val)) $webhookUrl = $val;
        }
    }
}

$isGSheet = (strpos($webhookUrl, 'script.google.com') !== false);
$serviceName = $isGSheet ? 'Google Sheets' : 'Pabbly Connect';

$action = $_GET['action'] ?? ($_POST['action'] ?? 'ping');
$format = $_GET['format'] ?? 'html';

function executePabblyCall($url, $payload) {
    if (!function_exists('curl_init')) {
        return [
            'success' => false,
            'httpCode' => 0,
            'error' => 'cURL PHP extension is not installed or enabled.',
            'body' => '',
            'durationMs' => 0,
        ];
    }

    $startTime = microtime(true);
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => 1,
        CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_SLASHES),
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true, // Essential for Google Apps Script 302 redirects
        CURLOPT_CONNECTTIMEOUT => 6,
        CURLOPT_TIMEOUT => 15,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
    ]);

    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $error = curl_error($ch);
    $durationMs = round((microtime(true) - $startTime) * 1000, 2);
    curl_close($ch);

    return [
        'success' => ($httpCode === 200),
        'httpCode' => $httpCode,
        'error' => $error,
        'body' => $response,
        'data' => json_decode($response, true) ?: [],
        'durationMs' => $durationMs,
    ];
}

$result = null;

if ($action === 'send_test') {
    $sampleId = 'TEST-' . strtoupper(dechex(time())) . '-' . strtoupper(substr(md5(uniqid()), 0, 4));
    $payload = [
        'registrationId' => $sampleId,
        'fullName' => 'Raagesh Ambattu Test Participant',
        'email' => 'test.' . strtolower($sampleId) . '@raageshambattu.com',
        'whatsappCountryCode' => '+91',
        'whatsappNumber' => '+919847012345',
        'city' => 'Kochi',
        'whatsappConsent' => true,
        'webinarTitle' => 'Awaken Your 7 Chakras to Manifest Your Best Life',
        'webinarDate' => 'Sunday, 8 November 2026',
        'webinarTime' => '8:00 PM–9:00 PM IST',
        'language' => 'Malayalam',
        'registeredAt' => gmdate('c'),
        'testMode' => true,
    ];
    $result = executePabblyCall($webhookUrl, $payload);
    $result['sentPayload'] = $payload;
} elseif ($action === 'ping') {
    $result = executePabblyCall($webhookUrl, ['diagnostic_ping' => true, 'timestamp' => gmdate('c')]);
}

// Read recent logs
$dataDir = dirname(__DIR__) . '/server/data';
$logFile = $dataDir . '/webhook_logs.json';
$recentLogs = [];
if (file_exists($logFile)) {
    $recentLogs = array_reverse(json_decode(@file_get_contents($logFile), true) ?: []);
}

if ($format === 'json') {
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'webhookUrl' => $webhookUrl,
        'action' => $action,
        'result' => $result,
        'recentLogsCount' => count($recentLogs),
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    exit;
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title><?= htmlspecialchars($serviceName) ?> Live Diagnostic Tool — Raagesh Ambattu</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-[#F7FAFE] text-[#19263B] font-sans antialiased min-h-screen py-10 px-4">
  <div class="max-w-3xl mx-auto space-y-6">

    <!-- Header -->
    <div class="bg-white rounded-3xl p-6 sm:p-8 border border-[#D0E4FA] shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E6F2FF] text-[#2459A9] text-xs font-bold uppercase tracking-wider mb-2">
          Diagnostic Tool
        </div>
        <h1 class="text-2xl font-bold text-[#102A56]"><?= htmlspecialchars($serviceName) ?> Live Status</h1>
        <p class="text-xs sm:text-sm text-gray-500 mt-1">Live Server ↔ <?= htmlspecialchars($serviceName) ?> Integration</p>
      </div>
      <div class="flex items-center gap-2">
        <a href="?action=ping" class="px-4 py-2 text-xs font-bold rounded-xl border border-[#D0E4FA] hover:bg-[#F7FAFE] text-[#102A56] transition">Check Status (Ping)</a>
        <a href="?action=send_test" class="px-4 py-2 text-xs font-bold rounded-xl bg-[#2459A9] hover:bg-[#102A56] text-white shadow-md transition">Send Test Trigger</a>
      </div>
    </div>

    <!-- Webhook URL Display -->
    <div class="bg-white rounded-2xl p-5 border border-[#D0E4FA] shadow-sm space-y-2">
      <span class="text-xs uppercase font-bold text-gray-400 tracking-wider">Active Destination URL</span>
      <div class="p-3 rounded-xl bg-gray-50 border border-gray-200 font-mono text-xs sm:text-sm text-gray-700 break-all select-all">
        <?= htmlspecialchars($webhookUrl) ?>
      </div>
    </div>

    <!-- Test Result -->
    <?php if ($result): ?>
      <?php 
        $isActive = ($result['httpCode'] === 200);
        $isDeactivated = ($result['httpCode'] === 404);
      ?>
      <div class="rounded-3xl p-6 border-2 <?= $isActive ? 'bg-emerald-50/60 border-emerald-400' : ($isDeactivated ? 'bg-amber-50/60 border-amber-400' : 'bg-rose-50/60 border-rose-400') ?> shadow-sm space-y-4">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <span class="w-3.5 h-3.5 rounded-full <?= $isActive ? 'bg-emerald-500' : ($isDeactivated ? 'bg-amber-500 animate-pulse' : 'bg-rose-500') ?>"></span>
            <h2 class="text-lg font-bold <?= $isActive ? 'text-emerald-950' : ($isDeactivated ? 'text-amber-950' : 'text-rose-950') ?>">
              <?php if ($isActive): ?>
                ✅ <?= htmlspecialchars($serviceName) ?> is ACTIVE & CONNECTED (HTTP 200)
              <?php elseif ($isDeactivated): ?>
                ⚠️ <?= htmlspecialchars($serviceName) ?> Endpoint Returned HTTP 404
              <?php else: ?>
                ❌ Connection / Delivery Error (HTTP <?= $result['httpCode'] ?>)
              <?php endif; ?>
            </h2>
          </div>
          <span class="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-white/80 border border-current">
            <?= $result['durationMs'] ?> ms
          </span>
        </div>

        <?php if ($isDeactivated): ?>
          <div class="p-4 rounded-2xl bg-white border border-amber-300 text-xs sm:text-sm space-y-2 text-amber-900">
            <p class="font-bold">⚠️ കാരണം / Issue Detected:</p>
            <p>The webhook endpoint returned HTTP 404 Not Found.</p>
            <p class="leading-relaxed">
              If using Pabbly, ensure your workflow is activated (toggled ON). If using Google Apps Script, ensure the deployment URL is set to "Execute as: Me" and "Who has access: Anyone".
            </p>
          </div>
        <?php elseif ($isActive): ?>
          <div class="p-4 rounded-2xl bg-white border border-emerald-300 text-xs sm:text-sm text-emerald-900 space-y-1">
            <p class="font-bold">🎉 <?= htmlspecialchars($serviceName) ?> successfully received and accepted the payload!</p>
            <p class="text-xs text-emerald-700">Check your <?= htmlspecialchars($serviceName) ?> to verify the new registration row.</p>
          </div>
        <?php endif; ?>

        <!-- Response Payload Snippet -->
        <div class="space-y-1">
          <span class="text-xs uppercase font-bold text-gray-500">Pabbly Server Response:</span>
          <pre class="p-3 rounded-xl bg-white border border-gray-200 font-mono text-xs overflow-x-auto text-gray-800"><?= htmlspecialchars($result['body'] ?: ($result['error'] ?? 'Empty')) ?></pre>
        </div>

        <?php if (isset($result['sentPayload'])): ?>
          <div class="space-y-1">
            <span class="text-xs uppercase font-bold text-gray-500">Sample Payload Sent:</span>
            <pre class="p-3 rounded-xl bg-white border border-gray-200 font-mono text-xs overflow-x-auto text-gray-800"><?= htmlspecialchars(json_encode($result['sentPayload'], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES)) ?></pre>
          </div>
        <?php endif; ?>
      </div>
    <?php endif; ?>

    <!-- Recent Webhook Delivery Audit Log -->
    <div class="bg-white rounded-3xl p-6 border border-[#D0E4FA] shadow-sm space-y-4">
      <div class="flex items-center justify-between">
        <h3 class="font-bold text-[#102A56] text-base">Recent Live Registrations & Webhook Log</h3>
        <span class="text-xs text-gray-400 font-mono"><?= count($recentLogs) ?> records</span>
      </div>

      <?php if (empty($recentLogs)): ?>
        <p class="text-xs text-gray-400 italic">No registrations logged yet.</p>
      <?php else: ?>
        <div class="space-y-2.5 max-h-96 overflow-y-auto pr-1">
          <?php foreach (array_slice($recentLogs, 0, 15) as $log): ?>
            <div class="p-3 rounded-xl bg-gray-50 border border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div class="space-y-0.5">
                <div class="font-bold text-[#102A56] flex items-center gap-2">
                  <span><?= htmlspecialchars($log['registrationId'] ?? 'N/A') ?></span>
                  <span class="text-gray-400 font-normal"><?= htmlspecialchars($log['email'] ?? '') ?></span>
                </div>
                <div class="text-gray-500 text-[11px]"><?= htmlspecialchars($log['message'] ?? '') ?></div>
              </div>
              <div class="flex items-center gap-2 self-end sm:self-auto shrink-0">
                <span class="px-2 py-0.5 rounded font-mono font-bold <?= ($log['httpCode'] === 200) ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800' ?>">
                  HTTP <?= htmlspecialchars((string)($log['httpCode'] ?? 0)) ?>
                </span>
                <span class="text-[11px] text-gray-400"><?= substr($log['timestamp'] ?? '', 11, 8) ?></span>
              </div>
            </div>
          <?php endforeach; ?>
        </div>
      <?php endif; ?>
    </div>

  </div>
</body>
</html>
