<?php
/**
 * PHP Lead Management CRM Store & Analytics Helper
 * Mirrors server/events/leadStore.js for cPanel / Apache environments.
 */

define('EV_LEAD_STATUSES', ['New Lead', 'Contacted', 'Follow-up', 'Interested', 'Qualified', 'Converted', 'Not Interested', 'Lost', 'Invalid']);
define('EV_PAYMENT_STATUSES', ['free', 'unpaid', 'pending', 'paid']);
define('EV_ATTENDANCE_STATUSES', ['pending', 'attended', 'absent']);
define('EV_FOLLOWUP_STATUSES', ['none', 'scheduled', 'completed']);

function ev_normalize_lead_status($status) {
    $s = trim((string) $status);
    if (in_array($s, EV_LEAD_STATUSES, true)) return $s;
    $legacy = ['New' => 'New Lead', 'Converted/Paid' => 'Converted', 'Payment Pending' => 'Follow-up'];
    return $legacy[$s] ?? 'New Lead';
}

function ev_leads_paths($rootDir) {
    return [
        'leads' => $rootDir . '/server/data/event_leads.json',
        'meta' => $rootDir . '/server/data/event_leads_meta.json',
        'backup' => $rootDir . '/server/data/backups/leads',
        'regs' => $rootDir . '/server/data/registrations.json',
        'events' => $rootDir . '/server/data/events.json',
    ];
}

function ev_leads_ensure($paths) {
    $dir = dirname($paths['leads']);
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    if (!is_dir($paths['backup'])) @mkdir($paths['backup'], 0755, true);
    if (!file_exists($paths['leads'])) @file_put_contents($paths['leads'], '[]');
    if (!file_exists($paths['meta'])) @file_put_contents($paths['meta'], '{"deletedRegistrationIds":[]}');
}

function ev_leads_read_raw($paths) {
    ev_leads_ensure($paths);
    $d = json_decode((string) @file_get_contents($paths['leads']), true);
    return is_array($d) ? $d : [];
}

function ev_leads_write_raw($paths, $leads, $reason = 'save') {
    ev_leads_ensure($paths);
    if (file_exists($paths['leads'])) {
        $stamp = gmdate('Y-m-d\TH-i-s\Z');
        $safe = preg_replace('/[^a-zA-Z0-9_-]/', '_', $reason);
        @copy($paths['leads'], $paths['backup'] . '/leads-' . $stamp . '-' . $safe . '.json');
    }
    @file_put_contents($paths['leads'], json_encode($leads, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
}

function ev_leads_read_meta($paths) {
    ev_leads_ensure($paths);
    $m = json_decode((string) @file_get_contents($paths['meta']), true);
    return is_array($m) && is_array($m['deletedRegistrationIds'] ?? null)
        ? $m
        : ['deletedRegistrationIds' => []];
}

function ev_leads_write_meta($paths, $meta) {
    ev_leads_ensure($paths);
    $meta['deletedRegistrationIds'] = array_slice($meta['deletedRegistrationIds'] ?? [], -500);
    @file_put_contents($paths['meta'], json_encode($meta, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
}

function ev_leads_sync_from_registrations($rootDir) {
    $paths = ev_leads_paths($rootDir);
    $leads = ev_leads_read_raw($paths);
    if (!file_exists($paths['regs'])) return $leads;
    $regs = json_decode((string) @file_get_contents($paths['regs']), true);
    if (!is_array($regs)) return $leads;

    $events = file_exists($paths['events']) ? (json_decode((string) @file_get_contents($paths['events']), true) ?: []) : [];
    $meta = ev_leads_read_meta($paths);
    $deleted = array_flip($meta['deletedRegistrationIds']);
    $seenReg = [];
    foreach ($leads as $l) {
        if (!empty($l['registrationId'])) $seenReg[$l['registrationId']] = true;
    }

    $changed = false;
    foreach ($regs as $reg) {
        $rid = $reg['registrationId'] ?? '';
        if ($rid === '' || $rid === 'REG-BOT-IGNORED' || isset($deleted[$rid]) || isset($seenReg[$rid])) continue;
        $leads[] = ev_build_lead_from_reg($reg, $events);
        $seenReg[$rid] = true;
        $changed = true;
    }
    if ($changed) ev_leads_write_raw($paths, $leads, 'sync-registrations');
    return $leads;
}

function ev_build_lead_from_reg($reg, $events) {
    $matched = null;
    foreach ($events as $ev) {
        if ((!empty($reg['eventId']) && ($ev['id'] ?? '') === $reg['eventId']) ||
            (!empty($reg['eventSlug']) && ($ev['slug'] ?? '') === $reg['eventSlug'])) {
            $matched = $ev;
            break;
        }
    }
    $eventId = $matched['id'] ?? ($reg['eventId'] ?? 'ev-chakras-01');
    $eventSlug = $matched['slug'] ?? ($reg['eventSlug'] ?? 'awaken-your-7-chakras');
    $eventTitle = $matched['title'] ?? ($reg['eventTitle'] ?? 'Live Event');
    $priceAmt = (float) ($matched['price']['amount'] ?? 0);
    $priceCur = $matched['price']['currency'] ?? 'INR';
    $regAt = $reg['registeredAt'] ?? gmdate('c');
    $rid = $reg['registrationId'] ?? '';
    $src = $reg['utmSource'] ?? ($reg['source'] ?? ($reg['sourcePage'] ?? 'Direct / Landing Page'));

    return [
        'id' => 'lead-' . substr(sha1($rid ?: ($eventId . ':' . ($reg['email'] ?? '') . ':' . $regAt)), 0, 12),
        'registrationId' => $rid,
        'eventId' => $eventId,
        'eventSlug' => $eventSlug,
        'eventTitle' => $eventTitle,
        'fullName' => trim(strip_tags((string) ($reg['fullName'] ?? ''))),
        'email' => strtolower(trim((string) ($reg['email'] ?? ''))),
        'phone' => trim((string) ($reg['whatsapp'] ?? ($reg['phone'] ?? ''))),
        'countryCode' => trim((string) ($reg['countryCode'] ?? '+91')),
        'city' => trim(strip_tags((string) ($reg['city'] ?? ''))),
        'status' => ev_normalize_lead_status($reg['leadStatus'] ?? 'New Lead'),
        'paymentStatus' => $priceAmt > 0 ? 'unpaid' : 'free',
        'paymentAmount' => $priceAmt,
        'paymentCurrency' => $priceCur,
        'attendanceStatus' => 'pending',
        'source' => $src,
        'sourcePage' => $reg['sourcePage'] ?? ($eventTitle . ' (Landing Page)'),
        'utm' => [
            'source' => $reg['utmSource'] ?? ($reg['utm_source'] ?? ''),
            'medium' => $reg['utmMedium'] ?? ($reg['utm_medium'] ?? ''),
            'campaign' => $reg['utmCampaign'] ?? ($reg['utm_campaign'] ?? ''),
            'content' => $reg['utmContent'] ?? ($reg['utm_content'] ?? ''),
            'term' => $reg['utmTerm'] ?? ($reg['utm_term'] ?? ''),
            'fbclid' => $reg['fbclid'] ?? '',
            'gclid' => $reg['gclid'] ?? '',
        ],
        'customFields' => is_array($reg['customFields'] ?? null) ? $reg['customFields'] : new stdClass(),
        'whatsappConsent' => !empty($reg['whatsappConsent']),
        'notes' => '',
        'followUp' => ['dateISO' => '', 'status' => 'none', 'note' => ''],
        'submissionCount' => 1,
        'activityLog' => [['timestamp' => $regAt, 'actor' => 'system', 'action' => 'captured', 'note' => "Registered for $eventTitle"]],
        'registeredAt' => $regAt,
        'createdAt' => $regAt,
        'updatedAt' => gmdate('c'),
    ];
}

function ev_upsert_lead_from_registration($rootDir, $reg) {
    if (empty($reg['registrationId']) || $reg['registrationId'] === 'REG-BOT-IGNORED') return;
    $paths = ev_leads_paths($rootDir);
    $leads = ev_leads_sync_from_registrations($rootDir);
    $events = file_exists($paths['events']) ? (json_decode((string) @file_get_contents($paths['events']), true) ?: []) : [];
    $idx = -1;
    foreach ($leads as $i => $l) {
        if (($l['registrationId'] ?? '') === $reg['registrationId']) {
            $idx = $i;
            break;
        }
    }
    if ($idx !== -1) {
        $leads[$idx]['fullName'] = $reg['fullName'] ?? $leads[$idx]['fullName'];
        $leads[$idx]['phone'] = $reg['whatsapp'] ?? $leads[$idx]['phone'];
        $leads[$idx]['city'] = $reg['city'] ?? $leads[$idx]['city'];
        $leads[$idx]['submissionCount'] = ($leads[$idx]['submissionCount'] ?? 1) + 1;
        $leads[$idx]['updatedAt'] = gmdate('c');
        ev_leads_write_raw($paths, $leads, 'upsert-registration');
    } else {
        $leads[] = ev_build_lead_from_reg($reg, $events);
        ev_leads_write_raw($paths, $leads, 'capture-registration');
    }
}

function ev_annotate_duplicates($leads) {
    $emails = [];
    $phones = [];
    foreach ($leads as $l) {
        $e = strtolower(trim((string) ($l['email'] ?? '')));
        $d = preg_replace('/\D/', '', (string) ($l['phone'] ?? ''));
        $p = strlen($d) >= 7 ? substr($d, -10) : $d;
        if ($e !== '') $emails[$e][] = $l;
        if ($p !== '') $phones[$p][] = $l;
    }
    return array_map(function ($l) use ($emails, $phones) {
        $e = strtolower(trim((string) ($l['email'] ?? '')));
        $d = preg_replace('/\D/', '', (string) ($l['phone'] ?? ''));
        $p = strlen($d) >= 7 ? substr($d, -10) : $d;
        $matches = [];
        $sameEvent = false;
        foreach (($emails[$e] ?? []) as $o) {
            if (($o['id'] ?? '') !== ($l['id'] ?? '')) {
                $matches[$o['id']] = true;
                if (($o['eventId'] ?? '') === ($l['eventId'] ?? '')) $sameEvent = true;
            }
        }
        foreach (($phones[$p] ?? []) as $o) {
            if (($o['id'] ?? '') !== ($l['id'] ?? '')) {
                $matches[$o['id']] = true;
                if (($o['eventId'] ?? '') === ($l['eventId'] ?? '')) $sameEvent = true;
            }
        }
        $cnt = count($matches);
        $l['status'] = ev_normalize_lead_status($l['status'] ?? 'New Lead');
        $l['duplicateCount'] = $cnt;
        $l['duplicateScope'] = $sameEvent ? 'same_event' : ($cnt > 0 ? 'cross_event' : 'none');
        $l['duplicateLeadIds'] = array_keys($matches);
        return $l;
    }, $leads);
}
