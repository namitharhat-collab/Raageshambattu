<?php
/**
 * PHP Global / Shared Content Helper for Events
 * Mirrors server/events/sharedContentStore.js
 */

function ev_default_shared_content() {
    return [
        'speaker' => [
            'eyebrow' => 'About the Speaker',
            'headingPrefix' => 'Meet ',
            'name' => 'Raagesh Ambattu',
            'subtitle' => 'The Inner Awakener',
            'roleLine' => 'Entrepreneur, Transformation Coach & Author',
            'badgeTitle' => 'Official Live Mentoring Experience',
            'image' => '/assets/Images/RAAGESH-AMBATTU-24-1.png',
            'avatarImage' => '/assets/Images/RAAGESH-AMBATTU-24-1.png',
            'quote' => 'You don\'t attract what you want. You attract what you internally believe you deserve.',
            'bioParagraphs' => [
                'After more than 22 years across corporate leadership and entrepreneurship, Raagesh recognized a profound truth: most human struggle does not come from lack of intelligence or effort—it comes from invisible subconscious patterns.',
                'Through his initiative The Inner Awakener, Raagesh guides seekers from anxiety, emotional heaviness, and scarcity into emotional mastery, inner stillness, and purpose-driven manifestation.',
            ],
        ],
        'testimonials' => [
            [
                'theme' => 'Emotional Freedom & Inner Peace',
                'headline' => 'I Am Very Much Free',
                'quote' => "After years of carrying emotional weight, learning Ho'oponopono and subconscious clearing felt like breathing fresh air for the first time.",
                'participant' => 'Client Transformation Story',
                'videoSrc' => '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES.mp4',
                'videoPoster' => '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES.jpg',
            ],
            [
                'theme' => 'Subconscious Healing',
                'headline' => 'The Heavy Cloud Has Lifted',
                'quote' => "I lived with chronic heaviness for years. Applying Raagesh's emotional tapping techniques broke the repetitive cycle completely.",
                'participant' => 'Client Transformation Story',
                'videoSrc' => '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES-2.mp4',
                'videoPoster' => '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES-2.jpg',
            ],
            [
                'theme' => 'Calming Inner Dialogue',
                'headline' => 'Overthinking Decreased',
                'quote' => 'My mind used to race endlessly. Learning this method gave me the internal pause button. The calm clarity I have now is priceless.',
                'participant' => 'Client Transformation Story',
                'videoSrc' => '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES-3.mp4',
                'videoPoster' => '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES-3.jpg',
            ],
        ],
        'updatedAt' => gmdate('c'),
    ];
}

function ev_get_shared_content($rootDir) {
    $file = $rootDir . '/server/data/events_shared_content.json';
    $def = ev_default_shared_content();
    if (!file_exists($file)) {
        @file_put_contents($file, json_encode($def, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
        return $def;
    }
    $decoded = json_decode((string) @file_get_contents($file), true);
    if (!is_array($decoded)) return $def;
    $speaker = array_merge($def['speaker'], is_array($decoded['speaker'] ?? null) ? $decoded['speaker'] : []);
    $testimonials = is_array($decoded['testimonials'] ?? null) ? $decoded['testimonials'] : $def['testimonials'];
    return [
        'speaker' => $speaker,
        'testimonials' => $testimonials,
        'updatedAt' => $decoded['updatedAt'] ?? gmdate('c'),
    ];
}

function ev_save_shared_content($rootDir, $input) {
    if (!is_array($input)) return [false, ['_root' => 'Payload must be JSON object.'], null];
    $def = ev_default_shared_content();
    $sIn = is_array($input['speaker'] ?? null) ? $input['speaker'] : [];
    $name = trim(strip_tags((string) ($sIn['name'] ?? $def['speaker']['name'])));
    if (strlen($name) < 2) return [false, ['speakerName' => 'Speaker name is required (min 2 chars).'], null];

    $bio = [];
    if (is_array($sIn['bioParagraphs'] ?? null)) {
        foreach (array_slice($sIn['bioParagraphs'], 0, 8) as $p) {
            $t = trim(strip_tags((string) $p));
            if ($t !== '') $bio[] = $t;
        }
    }
    if (empty($bio)) $bio = $def['speaker']['bioParagraphs'];

    $cleanUrl = function ($v) {
        $s = trim((string) ($v ?? ''));
        if ($s === '') return '';
        if (preg_match('#^https?://#i', $s) || (substr($s, 0, 1) === '/' && substr($s, 0, 2) !== '//')) return $s;
        return '';
    };

    $speaker = [
        'eyebrow' => trim(strip_tags((string) ($sIn['eyebrow'] ?? 'About the Speaker'))),
        'headingPrefix' => trim(strip_tags((string) ($sIn['headingPrefix'] ?? 'Meet '))),
        'name' => $name,
        'subtitle' => trim(strip_tags((string) ($sIn['subtitle'] ?? $def['speaker']['subtitle']))),
        'roleLine' => trim(strip_tags((string) ($sIn['roleLine'] ?? $def['speaker']['roleLine']))),
        'badgeTitle' => trim(strip_tags((string) ($sIn['badgeTitle'] ?? $def['speaker']['badgeTitle']))),
        'image' => $cleanUrl($sIn['image'] ?? '') ?: $def['speaker']['image'],
        'avatarImage' => $cleanUrl($sIn['avatarImage'] ?? ($sIn['image'] ?? '')) ?: $def['speaker']['avatarImage'],
        'quote' => trim(strip_tags((string) ($sIn['quote'] ?? $def['speaker']['quote']))),
        'bioParagraphs' => $bio,
    ];

    $tOut = [];
    $tIn = is_array($input['testimonials'] ?? null) ? $input['testimonials'] : [];
    foreach (array_slice($tIn, 0, 20) as $it) {
        if (!is_array($it)) continue;
        $hl = trim(strip_tags((string) ($it['headline'] ?? '')));
        $qt = trim(strip_tags((string) ($it['quote'] ?? '')));
        if ($hl === '' && $qt === '') continue;
        $tOut[] = [
            'theme' => trim(strip_tags((string) ($it['theme'] ?? 'Transformation Story'))),
            'headline' => $hl ?: 'Participant Reflection',
            'quote' => $qt,
            'participant' => trim(strip_tags((string) ($it['participant'] ?? 'Verified Participant'))),
            'videoSrc' => $cleanUrl($it['videoSrc'] ?? ''),
            'videoPoster' => $cleanUrl($it['videoPoster'] ?? ''),
        ];
    }

    $data = ['speaker' => $speaker, 'testimonials' => $tOut, 'updatedAt' => gmdate('c')];
    $file = $rootDir . '/server/data/events_shared_content.json';
    $bkpDir = $rootDir . '/server/data/backups/shared';
    if (!is_dir(dirname($file))) @mkdir(dirname($file), 0755, true);
    if (!is_dir($bkpDir)) @mkdir($bkpDir, 0755, true);
    if (file_exists($file)) @copy($file, $bkpDir . '/shared-' . gmdate('Y-m-d\TH-i-s\Z') . '.json');
    @file_put_contents($file, json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
    return [true, [], $data];
}
