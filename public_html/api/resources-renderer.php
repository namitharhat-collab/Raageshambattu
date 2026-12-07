<?php
/**
 * Standalone PHP Resource Portal, Individual Resource Landing Page, Thank-You Page & Sitemap Renderer
 * Full parity with server/resources/resourceRenderer.js and reuses the master header/footer from events-renderer.php.
 */

require_once __DIR__ . '/events-renderer.php';

function res_h($str) {
    return htmlspecialchars((string) ($str ?? ''), ENT_QUOTES | ENT_HTML5, 'UTF-8');
}

function res_safe_json($data) {
    $json = json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    return str_replace(['<', '>', '&'], ['\\u003c', '\\u003e', '\\u0026'], $json !== false ? $json : '{}');
}

function res_format_bytes($bytes) {
    $n = (int) ($bytes ?? 0);
    if ($n <= 0) return '';
    if ($n < 1024) return $n . ' B';
    if ($n < 1048576) return max(1, (int) round($n / 1024)) . ' KB';
    return number_format($n / 1048576, 1) . ' MB';
}

function res_sanitize_rich_html($html, $maxLen = 15000) {
    $raw = substr(trim((string) $html), 0, $maxLen);
    if ($raw === '') return '';
    $clean = preg_replace('/<script\b[^>]*>[\s\S]*?<\/script>/i', '', $raw);
    $clean = preg_replace('/<style\b[^>]*>[\s\S]*?<\/style>/i', '', (string) $clean);
    $clean = preg_replace('/<(iframe|object|embed|form)\b[^>]*>[\s\S]*?<\/\1>/i', '', (string) $clean);
    $clean = strip_tags((string) $clean, '<p><br><b><strong><i><em><u><s><ul><ol><li><h2><h3><h4><blockquote><a>');
    $clean = preg_replace('/\son[a-z]+\s*=\s*(?:"[^"]*"|\'[^\']*\'|[^\s>]+)/i', '', (string) $clean);
    $clean = preg_replace('/href\s*=\s*(?:"javascript:[^"]*"|\'javascript:[^\']*\')/i', 'href="#"', (string) $clean);
    return trim((string) $clean);
}

function res_android_guard() {
    return <<<HTML
    <!-- Android In-App WebView Bridge & PostMessage Error Guard -->
    <script>
      (function () {
        if (typeof window === 'undefined') return;
        window.addEventListener('error', function (event) {
          var msg = (event && event.message) ? String(event.message) : '';
          var src = (event && event.filename) ? String(event.filename) : '';
          if (msg.indexOf('postMessage') !== -1 || src.indexOf('extension://') !== -1 || src.indexOf('chrome-extension://') !== -1) {
            if (event.preventDefault) event.preventDefault();
            return true;
          }
        }, true);
        window.addEventListener('unhandledrejection', function (event) {
          var msg = (event && event.reason && event.reason.message) ? String(event.reason.message) : String(event && event.reason || '');
          if (msg.indexOf('postMessage') !== -1) {
            if (event.preventDefault) event.preventDefault();
          }
        });
        try {
          if (typeof navigator !== 'undefined' && navigator.userAgent && /Android/i.test(navigator.userAgent)) {
            if (window.opener && typeof window.opener.postMessage !== 'function') {
              window.opener.postMessage = function () {};
            }
          }
        } catch (e) {}
      })();
    </script>
HTML;
}

function res_tracking_head() {
    return <<<HTML
    <!-- Meta Pixel Code -->
    <script>
      !function(f,b,e,v,n,t,s)
      {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
      n.callMethod.apply(n,arguments):n.queue.push(arguments)};
      if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
      n.queue=[];t=b.createElement(e);t.async=!0;
      t.src=v;s=b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t,s)}(window, document,'script',
      'https://connect.facebook.net/en_US/fbevents.js');
      fbq('init', '1420805400120525');
      fbq('init', '1591873138545564');
      fbq('track', 'PageView');
    </script>
    <noscript>
      <img height="1" width="1" style="display:none" src="https://www.facebook.com/tr?id=1420805400120525&ev=PageView&noscript=1" alt="" />
      <img height="1" width="1" style="display:none" src="https://www.facebook.com/tr?id=1591873138545564&ev=PageView&noscript=1" alt="" />
    </noscript>
    <!-- Microsoft Clarity -->
    <script type="text/javascript">
      (function(c,l,a,r,i,t,y){
        c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
        t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
        y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
      })(window, document, "clarity", "script", "yxjyf7fekj");
    </script>
HTML;
}

function res_check_svg($cls = 'w-3.5 h-3.5 text-[#2459A9]') {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-check lucide-check-circle-2 ' . res_h($cls) . '" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="m16 9-5.5 5.5L8 12"></path></svg>';
}

function res_arrow_svg($cls = 'w-4 h-4 transform group-hover:translate-x-1 transition-transform') {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-right ' . res_h($cls) . '" aria-hidden="true"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>';
}

function res_download_svg($cls = 'w-4 h-4 shrink-0') {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="' . res_h($cls) . '" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>';
}

function res_global_header() {
    return ev_global_header('resources');
}

function res_global_footer() {
    return ev_global_footer();
}

function res_render_listing_html($allResources) {
    $published = array_values(array_filter($allResources, function ($r) {
        return strtolower((string) ($r['status'] ?? '')) === 'published' && (!isset($r['showOnListing']) || (bool) $r['showOnListing']);
    }));
    $cats = [];
    $types = [];
    foreach ($published as $r) {
        $c = trim((string) ($r['category'] ?? ''));
        $t = trim((string) ($r['resourceType'] ?? ''));
        if ($c !== '' && !in_array($c, $cats, true)) $cats[] = $c;
        if ($t !== '' && !in_array($t, $types, true)) $types[] = $t;
    }

    $schemaDocs = array_map(fn($r) => [
        '@type' => 'DigitalDocument',
        'name' => $r['title'] ?? '',
        'description' => $r['shortDescription'] ?? '',
        'url' => 'https://raageshambattu.com/resources/' . ($r['slug'] ?? ''),
    ], $published);
    $schemaJson = res_safe_json([
        '@context' => 'https://schema.org',
        '@graph' => array_merge([[
            '@type' => 'CollectionPage',
            '@id' => 'https://raageshambattu.com/resources#collection',
            'url' => 'https://raageshambattu.com/resources',
            'name' => 'Resource Library — eBooks, Guides & Workbooks | Raagesh Ambattu',
            'description' => 'Explore free downloadable eBooks, PDF guides, workbooks, and practical subconscious transformation tools by Raagesh Ambattu.',
        ]], $schemaDocs),
    ]);

    $cardsHtml = '';
    if (!empty($published)) {
        foreach ($published as $r) {
            $typeLabel = res_h($r['resourceType'] ?? 'eBook');
            $catLabel = res_h($r['category'] ?? '');
            $sizeLabel = res_format_bytes($r['downloadConfig']['fileSizeBytes'] ?? 0);
            $slug = res_h($r['slug'] ?? '');
            $url = '/resources/' . $slug;
            $title = res_h($r['title'] ?? '');
            $tagline = !empty($r['shortTagline']) ? '<p class="font-anek text-xs font-semibold text-[#2459A9]">' . res_h($r['shortTagline']) . '</p>' : '';
            $catPill = $catLabel !== '' ? '<span class="font-anek text-[11px] font-semibold px-3 py-1 rounded-full bg-white/95 text-[#102A56] border border-[#D0E4FA]">' . $catLabel . '</span>' : '';
            $sizePill = $sizeLabel !== '' ? '<div class="font-anek text-xs text-[#64748B]">Instant Free Access · ' . res_h($sizeLabel) . '</div>' : '';
            $cover = res_h($r['coverImage'] ?? '/assets/Logo/raagesh-ambattu.png');
            $btnLabel = res_h($r['downloadConfig']['downloadButtonText'] ?? ($r['landingContent']['ctaButtonText'] ?? 'Download Now'));

            $cardsHtml .= "\n              <article class=\"resource-card group rounded-3xl bg-white border border-[#D0E4FA] hover:border-[#2459A9] overflow-hidden shadow-sm card-lift-hover flex flex-col justify-between text-left h-full\" data-category=\"" . strtolower($catLabel) . "\" data-type=\"" . strtolower($typeLabel) . "\">\n"
                . "                <div>\n"
                . "                  <a class=\"block relative aspect-[16/9] overflow-hidden bg-[#102A56]\" href=\"{$url}\" aria-label=\"Explore {$title}\">\n"
                . "                    <img alt=\"{$title}\" class=\"w-full h-full object-cover object-center card-zoom-img\" loading=\"lazy\" decoding=\"async\" src=\"{$cover}\">\n"
                . "                    <div class=\"absolute top-3 left-3 flex flex-wrap gap-1.5\">\n"
                . "                      <span class=\"font-anek text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-[#102A56]/90 text-[#70BDFF] border border-white/15 backdrop-blur-sm\">{$typeLabel}</span>\n"
                . "                      {$catPill}\n"
                . "                    </div>\n"
                . "                  </a>\n"
                . "                  <div class=\"p-6 sm:p-7 space-y-3\">\n"
                . "                    <h3 class=\"font-card-title text-xl font-bold text-[#102A56] group-hover:text-[#2459A9] transition-colors leading-snug\"><a class=\"hover:underline\" href=\"{$url}\">{$title}</a></h3>\n"
                . "                    {$tagline}\n"
                . "                    <p class=\"font-body-editorial text-xs sm:text-sm text-[#475569] leading-relaxed\">" . res_h($r['shortDescription'] ?? '') . "</p>\n"
                . "                    {$sizePill}\n"
                . "                  </div>\n"
                . "                </div>\n"
                . "                <div class=\"p-6 sm:p-7 pt-0 mt-2\">\n"
                . "                  <a class=\"font-anek w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#2459A9] hover:bg-[#102A56] text-white text-xs sm:text-sm font-semibold tracking-wide btn-premium shadow-sm group/btn\" href=\"{$url}\">\n"
                . "                    " . res_download_svg('w-4 h-4') . "\n"
                . "                    <span>{$btnLabel}</span>\n"
                . "                    " . res_arrow_svg('w-3.5 h-3.5 group-hover/btn:translate-x-1 transition-transform') . "\n"
                . "                  </a>\n"
                . "                </div>\n"
                . "              </article>";
        }
    } else {
        $cardsHtml = '<div class="col-span-full rounded-3xl bg-white border border-[#D0E4FA] p-10 text-center space-y-3"><h3 class="font-card-title text-xl font-bold text-[#102A56]">New Transformation Guides Coming Soon</h3><p class="font-body-editorial text-sm text-[#64748B] max-w-lg mx-auto">Our digital eBooks, workbooks, and guided meditation audios are currently being prepared. Check back shortly or explore our upcoming live webinars.</p></div>';
    }

    $filterBar = '';
    if (count($published) > 1) {
        $typeBtns = '';
        foreach ($types as $t) {
            $typeBtns .= '<button type="button" data-res-filter="' . res_h(strtolower($t)) . '" class="font-anek px-4 py-2 rounded-full text-xs font-semibold bg-white text-[#102A56] border border-[#D0E4FA] hover:bg-[#E6F2FF] cursor-pointer">' . res_h($t) . '</button>';
        }
        $catBtns = '';
        foreach ($cats as $c) {
            $catBtns .= '<button type="button" data-res-cat="' . res_h(strtolower($c)) . '" class="font-anek px-4 py-2 rounded-full text-xs font-semibold bg-white text-[#2459A9] border border-[#D0E4FA] hover:bg-[#E6F2FF] cursor-pointer">' . res_h($c) . '</button>';
        }
        $filterBar = '<div class="flex flex-wrap items-center gap-2 pt-2"><button type="button" data-res-filter="all" class="res-filter-btn active font-anek px-4 py-2 rounded-full text-xs font-semibold bg-[#102A56] text-white cursor-pointer">All Resources</button>' . $typeBtns . $catBtns . '</div>';
    }

    $gridClass = !empty($published) ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7 items-stretch' : 'w-full';
    $androidGuard = res_android_guard();
    $trackingHead = res_tracking_head();
    $globalHeader = res_global_header();
    $globalFooter = res_global_footer();
    $checkSvg = res_check_svg();
    $arrowSvg = res_arrow_svg();

    return <<<HTML
<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/png" href="/assets/Logo/raagesh-ambattu.png" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
{$androidGuard}
    <title>Resources &amp; Guides — eBooks, Workbooks &amp; Downloads | Raagesh Ambattu</title>
    <meta name="title" content="Resources &amp; Guides — eBooks, Workbooks &amp; Downloads | Raagesh Ambattu" />
    <meta name="description" content="Explore free downloadable eBooks, PDF guides, workbooks, and subconscious alignment tools by Raagesh Ambattu — The Inner Awakener." />
    <meta name="robots" content="index, follow" />
    <meta name="theme-color" content="#102A56" />
    <link rel="canonical" href="https://raageshambattu.com/resources" />

    <meta property="og:type" content="website" />
    <meta property="og:url" content="https://raageshambattu.com/resources" />
    <meta property="og:title" content="Resource Library | Raagesh Ambattu — The Inner Awakener" />
    <meta property="og:description" content="Download practical eBooks, guided workbooks, and emotional healing frameworks by Raagesh Ambattu." />
    <meta property="og:image" content="https://raageshambattu.com/assets/Images/RAAGESH-AMBATTU-24-1.png" />

    <meta property="twitter:card" content="summary_large_image" />
    <meta property="twitter:url" content="https://raageshambattu.com/resources" />
    <meta property="twitter:title" content="Resource Library | Raagesh Ambattu — The Inner Awakener" />
    <meta property="twitter:description" content="Download practical eBooks, guided workbooks, and emotional healing frameworks by Raagesh Ambattu." />
    <meta property="twitter:image" content="https://raageshambattu.com/assets/Images/RAAGESH-AMBATTU-24-1.png" />

    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" media="print" onload="this.media='all'" />
    <noscript><link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" /></noscript>
    <link rel="stylesheet" href="/css/main.css" />

    <script type="application/ld+json">
{$schemaJson}
    </script>
{$trackingHead}
  </head>
  <body class="bg-[#F7FAFE] text-[#19263B] antialiased selection:bg-[#70BDFF] selection:text-[#102A56]">
    <div class="flex flex-col min-h-screen bg-[#F7FAFE] text-[#19263B] antialiased">
{$globalHeader}
      <main class="flex-1">
        <section class="relative pt-32 pb-16 sm:pt-36 sm:pb-20 lg:pt-40 lg:pb-22 border-b border-[#D0E4FA] overflow-hidden bg-white">
          <div class="absolute top-0 right-0 w-2/3 h-full blue-gradient-hero pointer-events-none opacity-50"></div>
          <div class="absolute top-1/3 left-10 w-96 h-96 bg-[#70BDFF]/10 rounded-full blur-3xl pointer-events-none"></div>
          <div class="max-w-7xl mx-auto px-6 sm:px-8 relative z-10 text-left space-y-6">
            <div class="flex items-center gap-3 animate-hero-eyebrow">
              <span class="w-8 h-px bg-[#2459A9]"></span>
              <span class="font-anek text-xs font-bold tracking-[0.2em] text-[#2459A9] uppercase">DIGITAL RESOURCE LIBRARY</span>
            </div>
            <h1 class="font-display-hero text-4xl sm:text-5xl lg:text-[60px] font-bold text-[#102A56] leading-[1.08] tracking-tight max-w-4xl animate-hero-headline">
              Practical Guides for <br class="hidden sm:inline"><span class="text-[#2459A9]">Deep Inner Transformation.</span>
            </h1>
            <p class="font-body-editorial text-base sm:text-lg text-[#64748B] max-w-2xl leading-relaxed animate-hero-paragraph">
              Every eBook, reflective workbook, and step-by-step guide in our Resource Library is thoughtfully created to translate subconscious awareness into clear, repeatable daily practices you can revisit at your own pace.
            </p>
            <div class="pt-2 flex flex-wrap items-center gap-3 sm:gap-4 font-anek text-xs sm:text-[13px] text-[#475569] animate-hero-actions">
              <div class="flex items-center gap-2 bg-[#F7FAFE] px-3.5 py-1.5 rounded-full border border-[#D0E4FA]">{$checkSvg}<span>Actionable PDF workbooks &amp; eBooks</span></div>
              <div class="flex items-center gap-2 bg-[#F7FAFE] px-3.5 py-1.5 rounded-full border border-[#D0E4FA]">{$checkSvg}<span>Grounded emotional &amp; mindset tools</span></div>
              <div class="flex items-center gap-2 bg-[#F7FAFE] px-3.5 py-1.5 rounded-full border border-[#D0E4FA]">{$checkSvg}<span>Instant digital download</span></div>
            </div>
          </div>
        </section>

        <section class="py-18 sm:py-24 bg-[#F7FAFE] border-b border-[#D0E4FA]">
          <div class="max-w-7xl mx-auto px-6 sm:px-8 space-y-10">
            <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div class="text-left space-y-2.5 max-w-2xl">
                <div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">Curated Downloads</span></div>
                <h2 class="font-editorial-heading text-3xl sm:text-4xl font-bold text-[#102A56] tracking-tight">Available Resources</h2>
                <p class="font-body-editorial text-sm sm:text-base text-[#64748B]">Select any resource below to explore what is inside and unlock your free copy.</p>
              </div>
              {$filterBar}
            </div>
            <div id="resources-grid" class="{$gridClass}">
{$cardsHtml}
            </div>
          </div>
        </section>

        <section class="py-20 sm:py-24 bg-gradient-to-b from-[#102A56] via-[#143568] to-[#0A1B38] text-white text-center relative overflow-hidden">
          <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[550px] h-[550px] bg-[#70BDFF]/10 rounded-full blur-3xl pointer-events-none"></div>
          <div class="max-w-3xl mx-auto px-6 sm:px-8 relative z-10 space-y-6">
            <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#70BDFF]/20 text-[#70BDFF] border border-[#70BDFF]/30 font-anek text-xs font-semibold uppercase tracking-wide"><span>LIVE GUIDANCE &amp; PROGRAMS</span></div>
            <h2 class="font-editorial-heading text-3xl sm:text-4xl font-bold text-white tracking-tight">Want Interactive Live Mentoring?</h2>
            <p class="font-body-editorial text-sm sm:text-base text-[#E6F2FF]/85 leading-relaxed">Complement your reading with upcoming live workshops and structured transformation cohorts led personally by Raagesh Ambattu.</p>
            <div class="flex flex-wrap justify-center gap-4 pt-2">
              <a href="/events" class="font-anek inline-flex items-center gap-2 px-7 py-3.5 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] font-bold text-sm shadow-lg btn-premium">
                <span>View Live Events</span>
                {$arrowSvg}
              </a>
              <a href="/programs" class="font-anek inline-flex items-center gap-2 px-7 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm border border-white/20 btn-premium">
                <span>Explore Programs</span>
              </a>
            </div>
          </div>
        </section>
      </main>
{$globalFooter}
    </div>
    <script type="module" src="/js/main.js"></script>
    <script type="module" src="/js/scroll-reveal.js"></script>
    <script type="module" src="/resources/js/resources-listing.js"></script>
  </body>
</html>
HTML;
}

function res_render_landing_html($resource, $isPreview = false) {
    $slug = $resource['slug'] ?? '';
    $canonicalUrl = 'https://raageshambattu.com/resources/' . $slug;
    $coverUrl = $resource['coverImage'] ?? '/assets/Logo/raagesh-ambattu.png';
    $ogImage = $resource['seo']['ogImage'] ?? $coverUrl;
    $fullOgImage = strpos($ogImage, 'http') === 0 ? $ogImage : 'https://raageshambattu.com' . $ogImage;

    $lc = is_array($resource['landingContent'] ?? null) ? $resource['landingContent'] : [];
    $dl = is_array($resource['downloadConfig'] ?? null) ? $resource['downloadConfig'] : [];
    $lf = is_array($resource['leadForm'] ?? null) ? $resource['leadForm'] : [];
    $fields = is_array($lf['fields'] ?? null) ? $lf['fields'] : [];

    $clientCfgJson = res_safe_json([
        'resourceId' => $resource['id'] ?? '',
        'resourceSlug' => $slug,
        'resourceTitle' => $resource['title'] ?? '',
        'resourceType' => $resource['resourceType'] ?? 'eBook',
        'thankYouUrl' => '/resources/' . $slug . '/thank-you',
        'isPreview' => $isPreview,
        'fields' => $fields,
        'customFields' => array_values(is_array($lf['customFields'] ?? null) ? $lf['customFields'] : []),
    ]);

    $schemaJson = res_safe_json([
        '@context' => 'https://schema.org',
        '@graph' => [[
            '@type' => 'DigitalDocument',
            '@id' => $canonicalUrl . '#resource',
            'name' => $resource['title'] ?? '',
            'description' => $resource['shortDescription'] ?? '',
            'author' => ['@type' => 'Person', 'name' => $resource['author'] ?? 'Raagesh Ambattu'],
            'url' => $canonicalUrl,
            'image' => $fullOgImage,
        ]],
    ]);

    $nameReq = !isset($fields['name']['required']) || !empty($fields['name']['required']);
    $emailReq = !isset($fields['email']['required']) || !empty($fields['email']['required']);
    $waEnabled = !isset($fields['whatsapp']['enabled']) || !empty($fields['whatsapp']['enabled']);
    $waReq = !empty($fields['whatsapp']['required']);
    $locEnabled = !isset($fields['location']['enabled']) || !empty($fields['location']['enabled']);
    $locReq = !empty($fields['location']['required']);

    $nameLabel = res_h($fields['name']['label'] ?? 'Full Name');
    $namePh = res_h($fields['name']['placeholder'] ?? 'Enter your full name');
    $emailLabel = res_h($fields['email']['label'] ?? 'Email Address');
    $emailPh = res_h($fields['email']['placeholder'] ?? 'you@example.com');
    $waLabel = res_h($fields['whatsapp']['label'] ?? 'WhatsApp Number');
    $waPh = res_h($fields['whatsapp']['placeholder'] ?? '9876543210');
    $locLabel = res_h($fields['location']['label'] ?? 'City / Location');
    $locPh = res_h($fields['location']['placeholder'] ?? 'Your City');

    $waHtml = '';
    if ($waEnabled) {
        $waReqAttr = $waReq ? 'required aria-required="true"' : '';
        $waStar = $waReq ? '<span class="text-rose-500">*</span>' : '<span class="text-[#64748B] font-normal">(Optional)</span>';
        $waHtml = <<<HTML
          <div class="space-y-1.5 text-left">
            <label for="rf-whatsapp" class="font-anek block text-xs sm:text-sm font-semibold text-[#102A56]">{$waLabel} {$waStar}</label>
            <div class="flex gap-2">
              <select id="rf-country-code" name="countryCode" aria-label="Country code" class="w-24 sm:w-28 shrink-0 px-2.5 py-2.5 sm:py-3 rounded-xl bg-[#F7FAFE] border border-[#D0E4FA] text-xs sm:text-sm font-semibold text-[#102A56] focus:outline-none focus:border-[#2459A9]">
                <option value="+91" selected>IN +91</option>
                <option value="+971">AE +971</option>
                <option value="+1">US +1</option>
                <option value="+44">UK +44</option>
                <option value="+61">AU +61</option>
                <option value="+65">SG +65</option>
                <option value="+966">SA +966</option>
                <option value="+974">QA +974</option>
                <option value="+968">OM +968</option>
                <option value="+965">KW +965</option>
              </select>
              <input id="rf-whatsapp" name="whatsapp" type="tel" {$waReqAttr} placeholder="{$waPh}" class="flex-1 min-w-0 px-4 py-2.5 sm:py-3 rounded-xl bg-[#F7FAFE] border border-[#D0E4FA] text-sm text-[#102A56] placeholder-[#94A3B8] focus:outline-none focus:border-[#2459A9] focus:bg-white transition-all" />
            </div>
            <p class="field-error-msg font-anek text-xs text-rose-600 hidden" data-error-for="whatsapp"></p>
          </div>
HTML;
    }

    $locHtml = '';
    if ($locEnabled) {
        $locReqAttr = $locReq ? 'required aria-required="true"' : '';
        $locStar = $locReq ? '<span class="text-rose-500">*</span>' : '<span class="text-[#64748B] font-normal">(Optional)</span>';
        $locHtml = <<<HTML
          <div class="space-y-1.5 text-left">
            <label for="rf-location" class="font-anek block text-xs sm:text-sm font-semibold text-[#102A56]">{$locLabel} {$locStar}</label>
            <input id="rf-location" name="location" type="text" {$locReqAttr} placeholder="{$locPh}" class="w-full px-4 py-2.5 sm:py-3 rounded-xl bg-[#F7FAFE] border border-[#D0E4FA] text-sm text-[#102A56] placeholder-[#94A3B8] focus:outline-none focus:border-[#2459A9] focus:bg-white transition-all" />
            <p class="field-error-msg font-anek text-xs text-rose-600 hidden" data-error-for="location"></p>
          </div>
HTML;
    }

    $customFieldsHtml = '';
    $cfList = is_array($lf['customFields'] ?? null) ? $lf['customFields'] : [];
    foreach ($cfList as $idx => $cf) {
        $fid = 'rcf_' . res_h($cf['id'] ?? ('field_' . $idx));
        $reqAttr = !empty($cf['required']) ? 'required aria-required="true"' : '';
        $star = !empty($cf['required']) ? '<span class="text-rose-500">*</span>' : '<span class="text-[#64748B] font-normal">(Optional)</span>';
        $label = res_h($cf['label'] ?? 'Additional Information');
        $ph = res_h($cf['placeholder'] ?? '');
        $keyAttr = res_h($cf['id'] ?? ('custom_' . $idx));
        $type = $cf['type'] ?? 'text';
        if ($type === 'textarea') {
            $inputEl = "<textarea id=\"{$fid}\" name=\"{$keyAttr}\" data-custom-field=\"1\" data-field-label=\"{$label}\" rows=\"2\" {$reqAttr} placeholder=\"{$ph}\" class=\"w-full px-4 py-2.5 rounded-xl bg-[#F7FAFE] border border-[#D0E4FA] text-sm text-[#102A56] focus:outline-none focus:border-[#2459A9] focus:bg-white transition-all\"></textarea>";
        } elseif ($type === 'select' && !empty($cf['options']) && is_array($cf['options'])) {
            $optTags = '<option value="">Select...</option>';
            foreach ($cf['options'] as $opt) {
                $optTags .= '<option value="' . res_h($opt) . '">' . res_h($opt) . '</option>';
            }
            $inputEl = "<select id=\"{$fid}\" name=\"{$keyAttr}\" data-custom-field=\"1\" data-field-label=\"{$label}\" {$reqAttr} class=\"w-full px-4 py-2.5 rounded-xl bg-[#F7FAFE] border border-[#D0E4FA] text-sm text-[#102A56] focus:outline-none focus:border-[#2459A9] focus:bg-white transition-all\">{$optTags}</select>";
        } else {
            $iType = $type === 'number' ? 'number' : 'text';
            $inputEl = "<input id=\"{$fid}\" name=\"{$keyAttr}\" data-custom-field=\"1\" data-field-label=\"{$label}\" type=\"{$iType}\" {$reqAttr} placeholder=\"{$ph}\" class=\"w-full px-4 py-2.5 sm:py-3 rounded-xl bg-[#F7FAFE] border border-[#D0E4FA] text-sm text-[#102A56] focus:outline-none focus:border-[#2459A9] focus:bg-white transition-all\" />";
        }
        $customFieldsHtml .= "<div class=\"space-y-1.5 text-left\"><label for=\"{$fid}\" class=\"font-anek block text-xs sm:text-sm font-semibold text-[#102A56]\">{$label} {$star}</label>{$inputEl}<p class=\"field-error-msg font-anek text-xs text-rose-600 hidden\" data-error-for=\"{$keyAttr}\"></p></div>";
    }

    $benefits = is_array($lc['benefitsList'] ?? null) ? array_values(array_filter($lc['benefitsList'], fn($b) => !empty($b['title']))) : [];
    $benefitsHtml = '';
    if (!empty($benefits)) {
        $bCards = '';
        foreach ($benefits as $idx => $b) {
            $num = str_pad((string) ($idx + 1), 2, '0', STR_PAD_LEFT);
            $bDesc = !empty($b['description']) ? '<p class="font-body-editorial text-xs sm:text-sm text-[#64748B] leading-relaxed">' . res_h($b['description']) . '</p>' : '';
            $bCards .= '<div class="rounded-2xl bg-white border border-[#D0E4FA] p-6 shadow-sm card-lift-hover space-y-2.5"><div class="w-9 h-9 rounded-xl bg-[#E6F2FF] text-[#2459A9] font-anek text-xs font-bold flex items-center justify-center">' . $num . '</div><h3 class="font-card-title text-lg font-bold text-[#102A56] leading-snug">' . res_h($b['title']) . '</h3>' . $bDesc . '</div>';
        }
        $bHeading = res_h($lc['benefitsHeading'] ?? 'Key Benefits & Takeaways');
        $bDescTop = !empty($lc['benefitsDescription']) ? '<p class="font-body-editorial text-sm sm:text-base text-[#64748B]">' . res_h($lc['benefitsDescription']) . '</p>' : '';
        $benefitsHtml = <<<HTML
        <section id="benefits" class="py-16 sm:py-24 bg-[#F7FAFE] border-b border-[#D0E4FA]">
          <div class="max-w-6xl mx-auto px-6 sm:px-8 text-left space-y-10">
            <div data-reveal="fade-up" class="space-y-3 max-w-2xl">
              <div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">Key Takeaways</span></div>
              <h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-[#102A56] tracking-tight">{$bHeading}</h2>
              {$bDescTop}
            </div>
            <div data-stagger="80" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {$bCards}
            </div>
          </div>
        </section>
HTML;
    }

    $aboutHtml = res_sanitize_rich_html($lc['aboutContent'] ?? '');
    if ($aboutHtml === '') {
        $aboutHtml = '<p>' . res_h($resource['fullDescription'] ?? ($resource['shortDescription'] ?? '')) . '</p>';
    }

    $previewBanner = $isPreview
        ? '<div class="bg-[#102A56] text-white text-center py-2 px-4 font-anek text-xs font-semibold tracking-wide">PREVIEW MODE — STATUS: ' . res_h(strtoupper((string) ($resource['status'] ?? 'draft'))) . ' · CHANGES NOT LIVE YET UNTIL PUBLISHED</div>'
        : '';

    $androidGuard = res_android_guard();
    $trackingHead = res_tracking_head();
    $globalHeader = res_global_header();
    $globalFooter = res_global_footer();
    $dlSvg5 = res_download_svg('w-5 h-5');
    $dlSvg4 = res_download_svg('w-4 h-4');
    $seoTitle = res_h($resource['seo']['seoTitle'] ?? (($resource['title'] ?? '') . ' | Resources — Raagesh Ambattu'));
    $seoDesc = res_h($resource['seo']['metaDescription'] ?? ($resource['shortDescription'] ?? ''));
    $formHeading = res_h($lf['heading'] ?? 'Get Instant Free Access');
    $formDesc = !empty($lf['description']) ? '<p class="font-body-editorial text-xs sm:text-sm text-[#64748B] leading-relaxed">' . res_h($lf['description']) . '</p>' : '';
    $submitText = res_h($lf['submitButtonText'] ?? ($dl['downloadButtonText'] ?? 'Download Now'));
    $subNote = !empty($lf['subNote']) ? '<p class="font-anek text-[11px] text-center text-[#64748B] leading-relaxed pt-1">' . res_h($lf['subNote']) . '</p>' : '';
    $ctaText = res_h($lc['ctaButtonText'] ?? ($dl['downloadButtonText'] ?? 'Download Now'));
    $catBadge = !empty($resource['category']) ? '<span class="inline-flex items-center px-3 py-1 rounded-full bg-[#E6F2FF] text-[#2459A9] border border-[#70BDFF]/40 font-anek text-xs font-bold">' . res_h($resource['category']) . '</span>' : '';
    $authorBadge = !empty($resource['author']) ? '<span class="inline-flex items-center px-3 py-1 rounded-full bg-white text-[#64748B] border border-[#D0E4FA] font-anek text-xs font-semibold">By ' . res_h($resource['author']) . '</span>' : '';
    $subH = !empty($lc['subheading']) ? '<p class="font-card-title text-base sm:text-lg lg:text-xl font-semibold text-[#2459A9] leading-snug">' . res_h($lc['subheading']) . '</p>' : '';
    $introP = !empty($lc['introduction']) ? '<p class="font-body-editorial text-sm sm:text-base text-[#19263B]/90 leading-relaxed max-w-2xl">' . res_h($lc['introduction']) . '</p>' : '';
    $shortDescP = (!empty($resource['shortDescription']) && ($resource['shortDescription'] ?? '') !== ($lc['introduction'] ?? ''))
        ? '<p class="font-body-editorial text-sm text-[#64748B] leading-relaxed max-w-2xl">' . res_h($resource['shortDescription']) . '</p>' : '';
    $bottomDescP = !empty($lc['bottomCtaDescription']) ? '<p class="font-body-editorial text-sm sm:text-base text-[#E6F2FF]/85 max-w-xl mx-auto leading-relaxed">' . res_h($lc['bottomCtaDescription']) . '</p>' : '';
    $titleH = res_h($resource['title'] ?? '');
    $mainH = res_h($lc['mainHeading'] ?? ($resource['title'] ?? ''));
    $typeUpper = res_h(strtoupper((string) ($resource['resourceType'] ?? 'RESOURCE')));
    $aboutHeading = res_h($lc['aboutHeading'] ?? 'About the Resource');
    $bottomHeading = res_h($lc['bottomCtaHeading'] ?? ('Download ' . ($resource['title'] ?? '')));
    $robots = $isPreview ? 'noindex, nofollow' : 'index, follow';

    return <<<HTML
<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/png" href="/assets/Logo/raagesh-ambattu.png" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
{$androidGuard}
    <title>{$seoTitle}</title>
    <meta name="title" content="{$seoTitle}" />
    <meta name="description" content="{$seoDesc}" />
    <meta name="robots" content="{$robots}" />
    <meta name="theme-color" content="#102A56" />
    <link rel="canonical" href="{$canonicalUrl}" />

    <meta property="og:type" content="article" />
    <meta property="og:url" content="{$canonicalUrl}" />
    <meta property="og:title" content="{$seoTitle}" />
    <meta property="og:description" content="{$seoDesc}" />
    <meta property="og:image" content="{$fullOgImage}" />

    <meta property="twitter:card" content="summary_large_image" />
    <meta property="twitter:url" content="{$canonicalUrl}" />
    <meta property="twitter:title" content="{$seoTitle}" />
    <meta property="twitter:description" content="{$seoDesc}" />
    <meta property="twitter:image" content="{$fullOgImage}" />

    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" media="print" onload="this.media='all'" />
    <noscript><link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" /></noscript>
    <link rel="stylesheet" href="/css/main.css" />
    <style>
      .hero-res-grid { display: grid; grid-template-columns: 1fr; gap: 1.5rem; }
      @media (min-width: 1024px) {
        .hero-res-grid { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); column-gap: 2.75rem; align-items: start; }
        .hero-res-form { position: sticky; top: 6.5rem; }
      }
      .resource-rich-content h2, .resource-rich-content h3, .resource-rich-content h4 { font-family: 'DM Serif Display', Georgia, serif; color: #102A56; font-weight: 700; margin-top: 1.15rem; margin-bottom: 0.45rem; }
      .resource-rich-content p { margin-bottom: 0.9rem; }
      .resource-rich-content ul, .resource-rich-content ol { padding-left: 1.25rem; margin-bottom: 0.9rem; }
      .resource-rich-content ul { list-style-type: disc; }
      .resource-rich-content ol { list-style-type: decimal; }
      .resource-rich-content a { color: #2459A9; text-decoration: underline; }
      .resource-rich-content blockquote { border-left: 3px solid #70BDFF; padding-left: 1rem; font-style: italic; color: #102A56; margin: 1rem 0; }
    </style>

    <script type="application/ld+json">
{$schemaJson}
    </script>
{$trackingHead}
  </head>
  <body class="bg-[#F7FAFE] text-[#19263B] antialiased selection:bg-[#70BDFF] selection:text-[#102A56]">
    <div class="flex flex-col min-h-screen bg-[#F7FAFE] text-[#19263B] antialiased">
{$previewBanner}
{$globalHeader}
      <main class="flex-1">
        <section id="resource-hero" class="relative pt-28 pb-16 sm:pt-32 sm:pb-20 lg:pt-36 lg:pb-24 border-b border-[#D0E4FA] overflow-hidden">
          <div class="absolute top-0 right-0 w-1/2 h-full blue-gradient-hero pointer-events-none opacity-50"></div>
          <div class="max-w-7xl mx-auto px-6 sm:px-8 relative z-10">
            <div class="hero-res-grid">
              <div class="space-y-6 text-left">
                <div class="flex flex-wrap items-center gap-2">
                  <a href="/resources" class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white text-[#2459A9] border border-[#D0E4FA] font-anek text-xs font-semibold hover:bg-[#E6F2FF]">← Resources</a>
                  <span class="inline-flex items-center px-3 py-1 rounded-full bg-[#102A56] text-[#70BDFF] font-anek text-xs font-bold tracking-wider uppercase">{$typeUpper}</span>
                  {$catBadge}
                  {$authorBadge}
                </div>

                <h1 class="font-display-hero text-3xl sm:text-4xl lg:text-[46px] font-bold text-[#102A56] leading-[1.12] tracking-tight">{$mainH}</h1>
                {$subH}
                {$introP}
                {$shortDescP}

                <div class="w-full max-w-xl rounded-2xl overflow-hidden border border-[#D0E4FA] bg-[#102A56] shadow-md aspect-[16/9]">
                  <img src="{$coverUrl}" alt="{$titleH}" class="w-full h-full object-cover object-center" fetchpriority="high" decoding="async" />
                </div>

                <div class="pt-1 flex flex-wrap items-center gap-4">
                  <button type="button" data-scroll-to="resource-form" class="font-anek inline-flex items-center gap-2.5 px-7 py-3.5 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] font-bold text-sm uppercase tracking-wider shadow-md cursor-pointer btn-premium">
                    {$dlSvg4}
                    <span>{$ctaText}</span>
                  </button>
                  <span class="font-anek text-xs text-[#64748B]">Instant access via our secure thank-you page</span>
                </div>
              </div>

              <div class="hero-res-form w-full">
                <div id="resource-form-card" class="scroll-mt-28 rounded-2xl sm:rounded-3xl bg-white border border-[#D0E4FA] shadow-[0_16px_48px_rgba(16,42,86,0.08)] p-6 sm:p-7 lg:p-8 text-left relative overflow-hidden">
                  <div class="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#102A56] via-[#2459A9] to-[#70BDFF]"></div>
                  <div id="resource-form" class="space-y-4">
                    <div class="space-y-1.5 pb-2 border-b border-[#D0E4FA]/70">
                      <span class="font-anek text-[11px] font-bold uppercase tracking-wider text-[#2459A9] block">FREE {$typeUpper}</span>
                      <h2 class="font-editorial-heading text-xl sm:text-2xl font-bold text-[#102A56]">{$formHeading}</h2>
                      {$formDesc}
                    </div>
                    <div id="resource-form-alert" role="alert" aria-live="polite" class="hidden p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm"></div>
                    <form id="resource-lead-form" novalidate class="space-y-3.5">
                      <input type="text" name="website_url" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0" />
                      <div class="space-y-1.5 text-left">
                        <label for="rf-full-name" class="font-anek block text-xs sm:text-sm font-semibold text-[#102A56]">{$nameLabel} <span class="text-rose-500">*</span></label>
                        <input id="rf-full-name" name="fullName" type="text" required aria-required="true" placeholder="{$namePh}" class="w-full px-4 py-2.5 sm:py-3 rounded-xl bg-[#F7FAFE] border border-[#D0E4FA] text-sm text-[#102A56] placeholder-[#94A3B8] focus:outline-none focus:border-[#2459A9] focus:bg-white transition-all" />
                        <p class="field-error-msg font-anek text-xs text-rose-600 hidden" data-error-for="fullName"></p>
                      </div>
                      <div class="space-y-1.5 text-left">
                        <label for="rf-email" class="font-anek block text-xs sm:text-sm font-semibold text-[#102A56]">{$emailLabel} <span class="text-rose-500">*</span></label>
                        <input id="rf-email" name="email" type="email" required aria-required="true" placeholder="{$emailPh}" class="w-full px-4 py-2.5 sm:py-3 rounded-xl bg-[#F7FAFE] border border-[#D0E4FA] text-sm text-[#102A56] placeholder-[#94A3B8] focus:outline-none focus:border-[#2459A9] focus:bg-white transition-all" />
                        <p class="field-error-msg font-anek text-xs text-rose-600 hidden" data-error-for="email"></p>
                      </div>
                      {$waHtml}
                      {$locHtml}
                      {$customFieldsHtml}
                      <div class="pt-2">
                        <button type="submit" id="rf-submit-btn" class="font-anek w-full inline-flex items-center justify-center gap-2.5 py-3.5 sm:py-4 px-6 rounded-xl bg-[#102A56] hover:bg-[#2459A9] text-white font-bold text-sm sm:text-base tracking-wide shadow-lg shadow-[#102A56]/15 cursor-pointer btn-premium">
                          {$dlSvg5}
                          <span>{$submitText}</span>
                        </button>
                      </div>
                      {$subNote}
                    </form>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="about-resource" class="py-16 sm:py-24 bg-white border-b border-[#D0E4FA]">
          <div class="max-w-5xl mx-auto px-6 sm:px-8 text-left space-y-8">
            <div data-reveal="fade-up" class="space-y-3 max-w-3xl">
              <div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">What You Will Discover</span></div>
              <h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-[#102A56] tracking-tight">{$aboutHeading}</h2>
            </div>
            <div data-reveal="fade-up" class="p-7 sm:p-10 rounded-3xl bg-[#F7FAFE] border border-[#D0E4FA] shadow-sm">
              <div class="resource-rich-content font-body-editorial text-sm sm:text-base text-[#475569] leading-relaxed">
                {$aboutHtml}
              </div>
            </div>
          </div>
        </section>

{$benefitsHtml}

        <section id="resource-bottom-cta" class="py-20 sm:py-28 bg-gradient-to-b from-[#102A56] via-[#0E244B] to-[#0A1B38] text-white text-center relative overflow-hidden">
          <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[550px] h-[550px] bg-[#70BDFF]/10 rounded-full blur-3xl pointer-events-none"></div>
          <div class="max-w-3xl mx-auto px-6 sm:px-8 relative z-10 space-y-6">
            <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#70BDFF]/20 text-[#70BDFF] border border-[#70BDFF]/30 font-anek text-xs font-semibold uppercase tracking-wide">
              <span>FREE {$typeUpper} DOWNLOAD</span>
            </div>
            <h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-white tracking-tight">{$bottomHeading}</h2>
            {$bottomDescP}
            <div class="pt-4">
              <button type="button" data-scroll-to="resource-form" class="font-anek group inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] shadow-lg shadow-[#70BDFF]/20 font-bold uppercase tracking-wider cursor-pointer px-9 py-4 text-sm sm:text-base btn-premium">
                {$dlSvg4}
                <span>{$ctaText}</span>
              </button>
            </div>
          </div>
        </section>
      </main>
{$globalFooter}
    </div>
    <script>
      window.__RESOURCE_CONFIG__ = {$clientCfgJson};
    </script>
    <script type="module" src="/js/main.js"></script>
    <script type="module" src="/js/scroll-reveal.js"></script>
    <script type="module" src="/resources/js/resource-landing.js"></script>
  </body>
</html>
HTML;
}

function res_render_thank_you_html($resource, $isPreview = false) {
    $slug = $resource['slug'] ?? '';
    $canonicalUrl = 'https://raageshambattu.com/resources/' . $slug . '/thank-you';
    $dl = is_array($resource['downloadConfig'] ?? null) ? $resource['downloadConfig'] : [];
    $hasFile = !empty($dl['storedFileName']);
    $downloadEndpoint = $isPreview
        ? '/api/resources-admin/resources/' . rawurlencode((string) ($resource['id'] ?? '')) . '/download'
        : '/api/resources/download?slug=' . rawurlencode($slug);
    $sizeLabel = res_format_bytes($dl['fileSizeBytes'] ?? 0);

    $tyJson = res_safe_json([
        'resourceId' => $resource['id'] ?? '',
        'resourceSlug' => $slug,
        'resourceTitle' => $resource['title'] ?? '',
        'isPreview' => $isPreview,
        'baseDownloadUrl' => $downloadEndpoint,
    ]);

    $androidGuard = res_android_guard();
    $trackingHead = res_tracking_head();
    $globalHeader = res_global_header();
    $globalFooter = res_global_footer();
    $checkSvg = res_check_svg('w-4 h-4 text-emerald-600');
    $dlSvg5 = res_download_svg('w-5 h-5');

    $previewBanner = $isPreview ? '<div class="bg-[#102A56] text-white text-center py-2 px-4 font-anek text-xs font-semibold">PREVIEW MODE — RESOURCE THANK YOU PAGE</div>' : '';
    $titleH = res_h($resource['title'] ?? '');
    $tyHeading = res_h($dl['thankYouHeading'] ?? 'Thank You! Your Resource Is Ready');
    $tyDesc = res_h($dl['thankYouDescription'] ?? ('Your copy of ' . ($resource['title'] ?? '') . ' is unlocked below.'));
    $cover = res_h($resource['coverImage'] ?? '/assets/Logo/raagesh-ambattu.png');
    $typeMeta = res_h($resource['resourceType'] ?? 'Digital Resource') . ($sizeLabel !== '' ? ' · ' . res_h($sizeLabel) : '');
    $fileNameHtml = !empty($dl['fileName']) ? '<div class="font-anek text-xs text-[#64748B] truncate">' . res_h($dl['fileName']) . '</div>' : '';
    $btnText = res_h($dl['thankYouButtonText'] ?? ($dl['downloadButtonText'] ?? 'Download Now'));

    $actionBlock = $hasFile
        ? '<div class="pt-2 flex flex-col sm:flex-row items-center justify-center gap-4"><a id="btn-download-resource" href="' . res_h($downloadEndpoint) . '" class="font-anek w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-4 rounded-xl bg-[#102A56] hover:bg-[#2459A9] text-white font-bold text-sm uppercase tracking-wider shadow-lg btn-premium">' . $dlSvg5 . '<span>' . $btnText . '</span></a><a href="/resources" class="font-anek inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#F7FAFE] hover:bg-[#E6F2FF] text-[#102A56] border border-[#D0E4FA] font-semibold text-xs sm:text-sm"><span>← Back to All Resources</span></a></div>'
        : '<div class="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-anek text-sm">The downloadable file for this resource is currently being updated. Please check back shortly or contact us.</div><div><a href="/resources" class="font-anek inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#102A56] text-white text-xs font-semibold">← Back to Resources</a></div>';

    return <<<HTML
<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/png" href="/assets/Logo/raagesh-ambattu.png" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
{$androidGuard}
    <title>Download Ready | {$titleH} — Raagesh Ambattu</title>
    <meta name="robots" content="noindex, nofollow" />
    <meta name="theme-color" content="#102A56" />
    <link rel="canonical" href="{$canonicalUrl}" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" media="print" onload="this.media='all'" />
    <noscript><link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" /></noscript>
    <link rel="stylesheet" href="/css/main.css" />
{$trackingHead}
  </head>
  <body class="bg-[#F7FAFE] text-[#19263B] antialiased selection:bg-[#70BDFF] selection:text-[#102A56]">
    <div class="flex flex-col min-h-screen bg-[#F7FAFE] text-[#19263B] antialiased">
{$previewBanner}
{$globalHeader}
      <main class="flex-1 pt-28 pb-20 sm:pt-36 sm:pb-24">
        <div class="max-w-3xl mx-auto px-6 sm:px-8">
          <div class="rounded-3xl bg-white border border-[#D0E4FA] shadow-[0_16px_48px_rgba(16,42,86,0.08)] p-8 sm:p-12 text-center space-y-6 relative overflow-hidden">
            <div class="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#102A56] via-[#2459A9] to-[#70BDFF]"></div>
            <div class="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-anek text-xs font-bold uppercase tracking-wider">
              {$checkSvg}
              <span>Submission Confirmed</span>
            </div>

            <div class="space-y-3">
              <h1 id="ty-heading" class="font-display-hero text-3xl sm:text-4xl font-bold text-[#102A56] tracking-tight leading-tight">{$tyHeading}</h1>
              <p id="ty-personal-greeting" class="font-anek text-sm font-semibold text-[#2459A9] hidden"></p>
              <p class="font-body-editorial text-sm sm:text-base text-[#64748B] max-w-xl mx-auto leading-relaxed">{$tyDesc}</p>
            </div>

            <div class="rounded-2xl bg-[#F7FAFE] border border-[#D0E4FA] p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-5 text-left">
              <img src="{$cover}" alt="{$titleH}" class="w-24 h-24 rounded-xl object-cover border border-[#D0E4FA] shrink-0" />
              <div class="space-y-1 flex-1 min-w-0 text-center sm:text-left">
                <div class="font-anek text-xs font-bold uppercase tracking-wider text-[#2459A9]">{$typeMeta}</div>
                <div class="font-card-title text-lg font-bold text-[#102A56]">{$titleH}</div>
                {$fileNameHtml}
              </div>
            </div>

            <div id="ty-download-error" class="hidden p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-anek text-xs sm:text-sm"></div>
            {$actionBlock}

            <div class="pt-4 border-t border-[#D0E4FA] flex flex-wrap items-center justify-center gap-5 font-anek text-xs text-[#64748B]">
              <a href="/events" class="hover:text-[#2459A9] underline">Explore Live Webinars</a>
              <a href="/programs" class="hover:text-[#2459A9] underline">Browse Transformation Programs</a>
            </div>
          </div>
        </div>
      </main>
{$globalFooter}
    </div>
    <script>
      window.__RESOURCE_THANKYOU__ = {$tyJson};
    </script>
    <script type="module" src="/js/main.js"></script>
    <script type="module" src="/resources/js/resource-thank-you.js"></script>
  </body>
</html>
HTML;
}

function res_safe_remove_dir($resourcesDir, $slug) {
    $reserved = ['admin', 'js', 'api', 'preview', 'uploads', 'assets'];
    if (!$slug || !preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $slug) || in_array($slug, $reserved, true)) return;
    $target = $resourcesDir . '/' . $slug;
    if (!is_dir($target)) return;
    foreach ([$target . '/thank-you/index.html', $target . '/index.html'] as $f) {
        if (file_exists($f)) @unlink($f);
    }
    if (is_dir($target . '/thank-you')) @rmdir($target . '/thank-you');
    @rmdir($target);
}

function res_sync_sitemap_xml($rootDir, $allResources) {
    $sitemapPath = $rootDir . '/sitemap.xml';
    if (!file_exists($sitemapPath)) return;
    $raw = (string) file_get_contents($sitemapPath);
    if (!preg_match_all('/<url>[\s\S]*?<\/url>/', $raw, $matches)) return;
    $preserved = [];
    foreach ($matches[0] as $block) {
        if (strpos($block, 'https://raageshambattu.com/resources/') === false) {
            $preserved[] = '  ' . trim($block);
        }
    }
    $today = gmdate('Y-m-d');
    $resUrls = [];
    foreach ($allResources as $r) {
        if (strtolower((string) ($r['status'] ?? 'draft')) !== 'published') continue;
        $slug = res_h($r['slug'] ?? '');
        $lastmod = substr((string) ($r['updatedAt'] ?? $today), 0, 10);
        $resUrls[] = "  <url>\n    <loc>https://raageshambattu.com/resources/{$slug}</loc>\n    <lastmod>{$lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.85</priority>\n  </url>";
    }
    $rebuilt = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n"
        . implode("\n", array_merge($preserved, $resUrls))
        . "\n</urlset>\n";
    @file_put_contents($sitemapPath, $rebuilt);
}

function res_sync_to_disk($rootDir, $resources, $prevSlug = null, $deletedSlug = null, $targetSlug = null) {
    $resourcesDir = $rootDir . '/resources';
    $reserved = ['admin', 'js', 'api', 'preview', 'uploads', 'assets'];
    if (!is_dir($resourcesDir)) @mkdir($resourcesDir, 0755, true);

    if ($prevSlug) {
        $found = false;
        foreach ($resources as $r) { if (($r['slug'] ?? '') === $prevSlug) { $found = true; break; } }
        if (!$found) res_safe_remove_dir($resourcesDir, $prevSlug);
    }
    if ($deletedSlug) res_safe_remove_dir($resourcesDir, $deletedSlug);

    foreach ($resources as $r) {
        $slug = $r['slug'] ?? '';
        if (!$slug || !preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $slug) || in_array($slug, $reserved, true)) continue;
        if ($targetSlug && $slug !== $targetSlug) continue;
        if (strtolower((string) ($r['status'] ?? 'draft')) === 'published') {
            $dir = $resourcesDir . '/' . $slug;
            $ty = $dir . '/thank-you';
            if (!is_dir($ty)) @mkdir($ty, 0755, true);
            @file_put_contents($dir . '/index.html', res_render_landing_html($r, false));
            @file_put_contents($ty . '/index.html', res_render_thank_you_html($r, false));
        } else {
            res_safe_remove_dir($resourcesDir, $slug);
        }
    }
    @file_put_contents($resourcesDir . '/index.html', res_render_listing_html($resources));
    res_sync_sitemap_xml($rootDir, $resources);
}
