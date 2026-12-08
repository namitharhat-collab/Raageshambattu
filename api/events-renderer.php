<?php
/**
 * Standalone PHP Event Page Renderer (/events/* & /events/<slug>/*)
 * Full parity with server/events/eventRenderer.js
 */

require_once __DIR__ . '/events-shared-helper.php';

function ev_h($str) {
    return htmlspecialchars((string) ($str ?? ''), ENT_QUOTES | ENT_HTML5, 'UTF-8');
}

function ev_sanitize_rich_html($html) {
    $raw = trim((string) $html);
    if ($raw === '') return '';
    $clean = preg_replace('/<script\b[^>]*>[\s\S]*?<\/script>/i', '', $raw);
    $clean = preg_replace('/<style\b[^>]*>[\s\S]*?<\/style>/i', '', (string) $clean);
    $clean = preg_replace('/<(iframe|object|embed|form)\b[^>]*>[\s\S]*?<\/\1>/i', '', (string) $clean);
    $clean = strip_tags((string) $clean, '<p><br><b><strong><i><em><u><s><ul><ol><li><h2><h3><h4><blockquote><a>');
    $clean = preg_replace('/\son[a-z]+\s*=\s*(?:"[^"]*"|\'[^\']*\'|[^\s>]+)/i', '', (string) $clean);
    $clean = preg_replace('/href\s*=\s*(?:"javascript:[^"]*"|\'javascript:[^\']*\')/i', 'href="#"', (string) $clean);
    return trim((string) $clean);
}

function ev_get_reg_count($rootDir, $event) {
    $regFile = $rootDir . '/server/data/registrations.json';
    if (!file_exists($regFile)) return 0;
    $decoded = json_decode((string) file_get_contents($regFile), true);
    if (!is_array($decoded)) return 0;
    $id = (string) ($event['id'] ?? '');
    $slug = (string) ($event['slug'] ?? '');
    $count = 0;
    foreach ($decoded as $r) {
        if (($id !== '' && ($r['eventId'] ?? '') === $id) || ($slug !== '' && ($r['eventSlug'] ?? '') === $slug)) {
            $count++;
        }
    }
    return $count;
}

function ev_check_reg_availability($event, $regCount = 0) {
    $status = strtolower((string) ($event['status'] ?? 'draft'));
    if ($status === 'completed') {
        return ['isOpen' => false, 'reason' => 'This event has already been completed.'];
    }
    if ($status !== 'published') {
        return ['isOpen' => false, 'reason' => 'Registration is not open for this event.'];
    }
    if (strtolower((string) ($event['registrationStatus'] ?? 'open')) === 'closed') {
        return ['isOpen' => false, 'reason' => 'Registration for this event is currently closed.'];
    }
    $deadline = trim((string) ($event['registrationDeadline'] ?? ''));
    if ($deadline !== '') {
        $dlTs = strtotime($deadline);
        if ($dlTs !== false && time() > $dlTs) {
            return ['isOpen' => false, 'reason' => 'The registration deadline for this event has passed.'];
        }
    }
    $maxP = isset($event['maxParticipants']) && is_numeric($event['maxParticipants']) && (int) $event['maxParticipants'] > 0
        ? (int) $event['maxParticipants']
        : null;
    if ($maxP !== null && $regCount >= $maxP) {
        return ['isOpen' => false, 'reason' => 'All participant seats for this event have been filled.'];
    }
    return ['isOpen' => true, 'reason' => ''];
}

function ev_safe_json($data) {
    $json = json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    return str_replace(['<', '>', '&'], ['\\u003c', '\\u003e', '\\u0026'], $json !== false ? $json : '{}');
}

function ev_android_guard() {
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

function ev_tracking_head() {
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
    <!-- End Meta Pixel Code -->
    <!-- Microsoft Clarity -->
    <script type="text/javascript">
      (function(c,l,a,r,i,t,y){
        c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
        t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
        y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
      })(window, document, "clarity", "script", "yxjyf7fekj");
    </script>
    <!-- End Microsoft Clarity -->
HTML;
}

function ev_global_header($activeSection = true) {
    $activeKey = $activeSection === true ? 'events' : ($activeSection === false ? 'none' : (string) ($activeSection ?: 'none'));
    $navCls = fn($key) => $activeKey === $key
        ? 'text-[#2459A9] font-semibold'
        : 'text-[#19263B]/80 hover:text-[#2459A9]';
    $navBar = fn($key) => $activeKey === $key
        ? '<span class="absolute bottom-0 left-0 right-0 h-0.5 bg-[#70BDFF] rounded-full"></span>'
        : '<span class="absolute bottom-0 left-0 w-0 h-0.5 bg-[#70BDFF]/70 rounded-full transition-all duration-300 group-hover:w-full"></span>';
    $mobCls = fn($key) => $activeKey === $key
        ? 'text-[#2459A9] font-bold'
        : 'text-[#19263B] hover:text-[#2459A9]';

    $eventsNavClass = $navCls('events');
    $eventsUnderline = $navBar('events');
    $mobileEventsClass = $mobCls('events');
    $resourcesNavClass = $navCls('resources');
    $resourcesUnderline = $navBar('resources');
    $mobileResourcesClass = $mobCls('resources');

    return <<<HTML
      <!-- Global Website Header -->
      <header class="fixed top-0 left-0 right-0 z-40 transition-all duration-300 ease-out border-b bg-[#F7FAFE]/80 backdrop-blur-sm border-transparent py-4 sm:py-5">
        <div class="max-w-7xl mx-auto px-6 sm:px-8">
          <div class="flex items-center justify-between">
            <a class="flex items-center gap-3.5 group focus:outline-none" href="/">
              <div class="w-10 h-10 rounded-xl bg-white p-1 shadow-sm border border-[#D0E4FA] group-hover:border-[#70BDFF] transition-colors flex items-center justify-center">
                <img alt="Raagesh Ambattu Monogram" class="w-full h-full object-contain" src="/assets/Logo/raagesh-logo-emblem.png">
              </div>
              <div class="flex flex-col text-left">
                <span class="font-anek tracking-tight text-base sm:text-lg font-bold text-[#102A56] leading-none group-hover:text-[#2459A9] transition-colors">RAAGESH AMBATTU</span>
                <span class="text-[11px] text-[#2459A9] tracking-wider uppercase mt-1 font-semibold">The Inner Awakener</span>
              </div>
            </a>
            <nav class="hidden md:flex items-center gap-6 lg:gap-8 xl:gap-9" aria-label="Primary Navigation">
              <a class="group font-anek text-[15px] font-medium tracking-normal transition-colors relative py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9] rounded-md text-[#19263B]/80 hover:text-[#2459A9]" href="/"><span>Home</span><span class="absolute bottom-0 left-0 w-0 h-0.5 bg-[#70BDFF]/70 rounded-full transition-all duration-300 group-hover:w-full"></span></a>
              <a class="group font-anek text-[15px] font-medium tracking-normal transition-colors relative py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9] rounded-md text-[#19263B]/80 hover:text-[#2459A9]" href="/about"><span>About</span><span class="absolute bottom-0 left-0 w-0 h-0.5 bg-[#70BDFF]/70 rounded-full transition-all duration-300 group-hover:w-full"></span></a>
              <a class="group font-anek text-[15px] font-medium tracking-normal transition-colors relative py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9] rounded-md text-[#19263B]/80 hover:text-[#2459A9]" href="/programs"><span>Programs</span><span class="absolute bottom-0 left-0 w-0 h-0.5 bg-[#70BDFF]/70 rounded-full transition-all duration-300 group-hover:w-full"></span></a>
              <a class="group font-anek text-[15px] font-medium tracking-normal transition-colors relative py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9] rounded-md {$eventsNavClass}" href="/events"><span>Events</span>{$eventsUnderline}</a>
              <a class="group font-anek text-[15px] font-medium tracking-normal transition-colors relative py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9] rounded-md {$resourcesNavClass}" href="/resources"><span>Resources</span>{$resourcesUnderline}</a>
              <a class="group font-anek text-[15px] font-medium tracking-normal transition-colors relative py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9] rounded-md text-[#19263B]/80 hover:text-[#2459A9]" href="/contact"><span>Contact</span><span class="absolute bottom-0 left-0 w-0 h-0.5 bg-[#70BDFF]/70 rounded-full transition-all duration-300 group-hover:w-full"></span></a>
            </nav>
            <div class="hidden md:flex items-center">
              <a class="btn-premium font-anek px-6 py-2.5 rounded-xl text-sm font-semibold tracking-normal bg-[#102A56] hover:bg-[#2459A9] text-white shadow-md shadow-[#102A56]/15 hover:shadow-lg hover:shadow-[#2459A9]/25" href="/programs">Explore Programs</a>
            </div>
            <div class="md:hidden flex items-center gap-3">
              <a class="btn-premium font-anek px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#102A56] text-white sm:hidden" href="/programs">Programs</a>
              <button class="p-2 rounded-xl text-[#102A56] hover:text-[#2459A9] hover:bg-[#E6F2FF] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9]" aria-label="Open Menu" aria-expanded="false" data-mobile-menu-toggle=""><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-menu w-6 h-6" aria-hidden="true"><path d="M4 5h16"></path><path d="M4 12h16"></path><path d="M4 19h16"></path></svg></button>
            </div>
          </div>
        </div>
      </header>

      <!-- Mobile Navigation Drawer -->
      <div data-mobile-drawer="" class="fixed inset-0 z-50 md:hidden transition-opacity duration-300 opacity-0 pointer-events-none" aria-hidden="true">
        <div data-mobile-overlay="" class="fixed inset-0 bg-[#102A56]/60 backdrop-blur-sm transition-opacity duration-300"></div>
        <div class="mobile-panel fixed inset-y-0 right-0 max-w-xs w-full bg-[#F7FAFE] border-l border-[#D0E4FA] p-8 flex flex-col justify-between shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] translate-x-full">
          <div>
            <div class="flex items-center justify-between pb-6 border-b border-[#D0E4FA]">
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-xl bg-white p-1 border border-[#D0E4FA] flex items-center justify-center"><img alt="Logo" class="w-full h-full object-contain" src="/assets/Logo/raagesh-logo-emblem.png"></div>
                <div class="text-left">
                  <div class="font-anek font-bold text-sm text-[#102A56]">RAAGESH AMBATTU</div>
                  <div class="font-anek text-[11px] text-[#2459A9] tracking-wider uppercase font-medium">The Inner Awakener</div>
                </div>
              </div>
              <button class="p-1.5 text-[#64748B] hover:text-[#102A56] rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9]" aria-label="Close" data-mobile-close=""><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x w-5 h-5" aria-hidden="true"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg></button>
            </div>
            <nav class="py-8 space-y-5 text-left" aria-label="Mobile Navigation">
              <a class="font-anek block text-lg font-medium tracking-normal transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9] rounded-md text-[#19263B] hover:text-[#2459A9]" href="/">Home</a>
              <a class="font-anek block text-lg font-medium tracking-normal transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9] rounded-md text-[#19263B] hover:text-[#2459A9]" href="/about">About</a>
              <a class="font-anek block text-lg font-medium tracking-normal transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9] rounded-md text-[#19263B] hover:text-[#2459A9]" href="/programs">Programs</a>
              <a class="font-anek block text-lg font-medium tracking-normal transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9] rounded-md {$mobileEventsClass}" href="/events">Events</a>
              <a class="font-anek block text-lg font-medium tracking-normal transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9] rounded-md {$mobileResourcesClass}" href="/resources">Resources</a>
              <a class="font-anek block text-lg font-medium tracking-normal transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9] rounded-md text-[#19263B] hover:text-[#2459A9]" href="/contact">Contact</a>
            </nav>
          </div>
          <div class="pt-6 border-t border-[#D0E4FA] space-y-4">
            <a class="btn-premium font-anek w-full block text-center py-3.5 px-4 rounded-xl bg-[#2459A9] text-white text-sm font-semibold tracking-normal shadow-md" href="/programs">Explore Programs</a>
            <p class="font-anek text-xs text-[#64748B] text-center">Subconscious Architecture &amp; Mentoring</p>
          </div>
        </div>
      </div>
HTML;
}

function ev_global_footer() {
    return <<<HTML
      <!-- Global Website Footer -->
      <footer class="bg-gradient-to-b from-[#102A56] via-[#0D2247] to-[#0A1B38] text-[#E6F2FF] pt-20 pb-12 border-t border-[#2459A9]/40 relative overflow-hidden text-left">
        <div class="absolute top-0 right-1/4 w-[500px] h-[500px] bg-[#70BDFF]/10 rounded-full blur-3xl pointer-events-none -z-10 animate-ambient-drift"></div>
        <div class="absolute -top-32 -left-32 w-80 h-80 rounded-full border border-[#70BDFF]/10 pointer-events-none -z-10"></div>
        <div class="max-w-7xl mx-auto px-6 sm:px-8 relative z-10">
          <div data-reveal="fade-up">
            <div class="grid grid-cols-1 md:grid-cols-12 gap-12 lg:gap-16 pb-16 border-b border-white/10 items-start">
              <div class="md:col-span-5 space-y-5">
                <a class="flex items-center gap-4 group inline-flex" href="/">
                  <div class="w-12 h-12 rounded-2xl bg-white p-1.5 flex items-center justify-center shadow-lg border border-[#70BDFF]/30 group-hover:border-[#70BDFF] transition-colors">
                    <img alt="Raagesh Ambattu Logo" class="w-full h-full object-contain" src="/assets/Logo/raagesh-logo-emblem.png">
                  </div>
                  <div class="flex flex-col text-left">
                    <span class="font-anek text-xl font-bold text-white tracking-tight leading-tight group-hover:text-[#70BDFF] transition-colors">RAAGESH AMBATTU</span>
                    <span class="font-anek text-[11px] text-[#70BDFF] tracking-wider uppercase font-semibold">The Inner Awakener</span>
                  </div>
                </a>
                <p class="font-anek text-[15px] text-[#E6F2FF]/85 leading-relaxed font-normal max-w-sm">Supporting greater awareness of the beliefs and subconscious patterns that influence how we experience life.</p>
                <div class="pt-1 font-anek text-xs text-[#70BDFF] font-medium flex items-center gap-2">
                  <span class="w-1.5 h-1.5 rounded-full bg-[#70BDFF] animate-pulse"></span>
                  <span>Over two decades of corporate leadership &amp; transformation mentoring</span>
                </div>
              </div>
              <div class="md:col-span-3 space-y-4">
                <div class="font-anek text-xs font-semibold uppercase tracking-wider text-[#70BDFF]">Navigation</div>
                <nav class="flex flex-col space-y-2.5 font-anek text-sm font-medium" aria-label="Footer Navigation">
                  <a class="text-[#E6F2FF]/85 hover:text-[#70BDFF] transition-colors" href="/">Home</a>
                  <a class="text-[#E6F2FF]/85 hover:text-[#70BDFF] transition-colors" href="/about">About</a>
                  <a class="text-[#E6F2FF]/85 hover:text-[#70BDFF] transition-colors" href="/programs">Programs</a>
                  <a class="text-[#E6F2FF]/85 hover:text-[#70BDFF] transition-colors" href="/events">Events</a>
                  <a class="text-[#E6F2FF]/85 hover:text-[#70BDFF] transition-colors" href="/resources">Resources</a>
                  <a class="text-[#E6F2FF]/85 hover:text-[#70BDFF] transition-colors" href="/contact">Contact</a>
                </nav>
              </div>
              <div class="md:col-span-4 space-y-5">
                <div class="font-anek text-xs font-semibold uppercase tracking-wider text-[#70BDFF]">Connection</div>
                <div class="space-y-3 font-anek text-xs text-[#E6F2FF]/85">
                  <div>
                    <span class="text-[11px] text-[#70BDFF] uppercase tracking-wider block font-semibold mb-1">Email Correspondence</span>
                    <a href="mailto:contact@raageshambattu.com" class="hover:text-[#70BDFF] transition-colors inline-flex items-center gap-2 normal-case text-sm font-medium">
                      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-mail w-4 h-4 text-[#70BDFF]" aria-hidden="true"><path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7"></path><rect x="2" y="4" width="20" height="16" rx="2"></rect></svg>
                      <span>contact@raageshambattu.com</span>
                    </a>
                  </div>
                  <div>
                    <span class="text-[11px] text-[#70BDFF] uppercase tracking-wider block font-semibold mb-1">Professional Network</span>
                    <a href="https://www.linkedin.com/in/raagesh-ambattu-800039363/" target="_blank" rel="noopener noreferrer" class="hover:text-[#70BDFF] transition-colors inline-flex items-center gap-2 normal-case text-sm font-medium">
                      <svg class="w-4 h-4 text-[#70BDFF]" viewBox="0 0 24 24" fill="currentColor"><path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z"></path></svg>
                      <span>Raagesh Ambattu on LinkedIn</span>
                    </a>
                  </div>
                </div>
                <div class="pt-2">
                  <a class="font-anek inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-[#70BDFF] text-white hover:text-[#102A56] text-sm font-semibold tracking-normal border border-white/10 hover:border-[#70BDFF] btn-premium group/btn" href="/contact">
                    <span>Reach Out to Raagesh's Office</span>
                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-right w-4 h-4 transform group-hover/btn:translate-x-1 transition-transform" aria-hidden="true"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>
                  </a>
                </div>
              </div>
            </div>
            <div class="pt-8 flex flex-col sm:flex-row justify-between items-center gap-4 text-xs font-anek text-[#E6F2FF]/60">
              <div class="text-center sm:text-left">© 2026 Raagesh Ambattu · The Inner Awakener. All rights reserved.</div>
              <div class="flex flex-wrap justify-center gap-6">
                <a class="hover:text-[#70BDFF] transition-colors" href="/privacy">Privacy Policy</a>
                <a class="hover:text-[#70BDFF] transition-colors" href="/terms">Terms &amp; Conditions</a>
                <a class="hover:text-[#70BDFF] transition-colors" href="/disclaimer">Disclaimer</a>
              </div>
            </div>
          </div>
        </div>
      </footer>
HTML;
}

function ev_check_svg($cls = 'w-3.5 h-3.5 text-[#2459A9]') {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-check-big ' . ev_h($cls) . ' shrink-0" aria-hidden="true"><path d="M21.801 10A10 10 0 1 1 17 3.335"></path><path d="m9 11 3 3L22 4"></path></svg>';
}

function ev_arrow_svg($cls = 'w-4 h-4 transform group-hover:translate-x-1 transition-transform') {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-right ' . ev_h($cls) . '" aria-hidden="true"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>';
}

function ev_build_event_schema_graph($event, $avail = null) {
    $canonical = 'https://raageshambattu.com/events/' . ($event['slug'] ?? '');
    $isCompleted = ($event['status'] ?? '') === 'completed';
    $isOffline = ($event['mode'] ?? 'Online') === 'Offline';
    $isOpen = $avail ? !empty($avail['isOpen']) : !$isCompleted;
    $eventNode = [
        '@type' => 'Event',
        '@id' => $canonical . '#event',
        'name' => $event['title'] ?? '',
        'description' => $event['shortDescription'] ?? ($event['description'] ?? ''),
        'eventAttendanceMode' => $isOffline ? 'https://schema.org/OfflineEventAttendanceMode' : 'https://schema.org/OnlineEventAttendanceMode',
        'eventStatus' => $isCompleted ? 'https://schema.org/EventCompleted' : 'https://schema.org/EventScheduled',
        'location' => $isOffline
            ? ['@type' => 'Place', 'name' => $event['location'] ?: 'Offline Venue', 'address' => $event['location'] ?: 'TBA']
            : ['@type' => 'VirtualLocation', 'url' => $canonical],
        'performer' => ['@id' => 'https://raageshambattu.com/#person'],
        'offers' => [
            '@type' => 'Offer',
            'price' => (string) ($event['price']['amount'] ?? 0),
            'priceCurrency' => $event['price']['currency'] ?? 'INR',
            'availability' => $isOpen ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
        ],
    ];
    if (!empty($event['startDateISO'])) $eventNode['startDate'] = $event['startDateISO'];
    if (!empty($event['endDateISO'])) $eventNode['endDate'] = $event['endDateISO'];

    return [
        '@context' => 'https://schema.org',
        '@graph' => [
            [
                '@type' => 'Person',
                '@id' => 'https://raageshambattu.com/#person',
                'name' => 'Raagesh Ambattu',
                'jobTitle' => 'The Inner Awakener & Transformation Guide',
                'url' => 'https://raageshambattu.com',
                'image' => 'https://raageshambattu.com/assets/Images/RAAGESH-AMBATTU-24-1.png',
                'sameAs' => ['https://www.linkedin.com/in/raagesh-ambattu-800039363/'],
                'description' => 'Raagesh Ambattu is a mentor, manifestation coach and inner transformation guide in Kerala.',
            ],
            [
                '@type' => 'WebSite',
                '@id' => 'https://raageshambattu.com/#website',
                'url' => 'https://raageshambattu.com',
                'name' => 'Raagesh Ambattu — The Inner Awakener',
                'publisher' => ['@id' => 'https://raageshambattu.com/#person'],
            ],
            $eventNode,
        ],
    ];
}

function ev_build_client_config($event, $includeJoinCredentials = false, $regCount = 0) {
    $regForm = $event['registrationForm'] ?? [];
    $zoom = $event['zoom'] ?? [];
    $price = $event['price'] ?? [];
    $pay = is_array($event['payment'] ?? null) ? $event['payment'] : [];
    $priceAmt = (float) ($price['amount'] ?? 0);
    $payType = (($pay['type'] ?? '') === 'paid' || $priceAmt > 0) ? 'paid' : 'free';
    $isPaidEv = ($payType === 'paid');
    $rawPayUrl = trim((string) ($pay['pageUrl'] ?? ''));
    $payPageUrl = ($isPaidEv && preg_match('#^https?://#i', $rawPayUrl)) ? $rawPayUrl : '';
    $payGateway = $isPaidEv ? (($pay['gateway'] ?? '') === 'other' ? 'other' : 'razorpay') : 'none';
    $payRedirectEnabled = $isPaidEv ? (!array_key_exists('redirectEnabled', $pay) || (bool) $pay['redirectEnabled']) : false;
    $avail = ev_check_reg_availability($event, $regCount);
    $cfg = [
        'eventId' => $event['id'] ?? '',
        'eventSlug' => $event['slug'] ?? '',
        'eventTitle' => $event['title'] ?? '',
        'eventDate' => $event['dateDisplay'] ?? '',
        'eventTime' => trim(($event['timeDisplay'] ?? '') . ' ' . ($event['timezone'] ?? 'IST')),
        'startDateISO' => $event['startDateISO'] ?? '',
        'endDateISO' => $event['endDateISO'] ?? '',
        'duration' => $event['duration'] ?? '90 Minutes',
        'timezone' => $event['timezone'] ?? 'IST',
        'language' => $event['language'] ?? 'Malayalam',
        'format' => $event['format'] ?? 'Live Online Webinar',
        'eventType' => $event['eventType'] ?? 'Webinar',
        'mode' => $event['mode'] ?? 'Online',
        'platform' => $event['platform'] ?? 'Zoom',
        'location' => $event['location'] ?? '',
        'category' => $event['category'] ?? '',
        'priceAmount' => $priceAmt,
        'priceCurrency' => $price['currency'] ?? 'INR',
        'priceLabel' => $price['label'] ?? ($isPaidEv ? ('₹' . $priceAmt) : '100% Free'),
        'isPaidEvent' => $isPaidEv,
        'paymentType' => $payType,
        'paymentGateway' => $payGateway,
        'paymentPageUrl' => $payPageUrl,
        'paymentRedirectEnabled' => $payRedirectEnabled,
        'status' => $event['status'] ?? 'draft',
        'registrationStatus' => $event['registrationStatus'] ?? 'open',
        'registrationOpen' => $avail['isOpen'],
        'registrationClosedReason' => $avail['reason'],
        'hasCapacityLimit' => !empty($event['maxParticipants']) && (int) $event['maxParticipants'] > 0,
        'hasDeadline' => !empty($event['registrationDeadline']),
        'targetSheet' => $regForm['targetSheet'] ?? '',
        'externalUrl' => $regForm['externalUrl'] ?? '',
        'redirectAfterRegistration' => isset($regForm['redirectAfterRegistration']) ? (bool) $regForm['redirectAfterRegistration'] : true,
        'thankYouUrl' => '/events/' . ($event['slug'] ?? '') . '/thank-you',
        'showCity' => isset($regForm['showCity']) ? (bool) $regForm['showCity'] : true,
        'showWhatsappConsent' => isset($regForm['showWhatsappConsent']) ? (bool) $regForm['showWhatsappConsent'] : true,
        'customFields' => is_array($regForm['customFields'] ?? null) ? array_values($regForm['customFields']) : [],
    ];
    if ($includeJoinCredentials) {
        $cfg['zoomRegistrationUrl'] = $zoom['registrationUrl'] ?? '';
        $cfg['zoomMeetingId'] = $zoom['meetingId'] ?? '';
        $cfg['zoomPasscode'] = $zoom['passcode'] ?? '';
        $cfg['whatsappCommunityUrl'] = $zoom['whatsappCommunityUrl'] ?? '';
        $cfg['autoRedirectSeconds'] = $zoom['autoRedirectSeconds'] ?? 10;
    }
    return $cfg;
}

function ev_render_landing_html($event, $isPreview = false, $rootDir = null) {
    $resolvedRoot = $rootDir ?: dirname(__DIR__);
    $shared = ev_get_shared_content($resolvedRoot);
    $speaker = $shared['speaker'] ?? [];
    $sharedTestimonials = is_array($shared['testimonials'] ?? null) ? $shared['testimonials'] : [];
    $regCount = ev_get_reg_count($resolvedRoot, $event);
    $avail = ev_check_reg_availability($event, $regCount);
    $isClosed = empty($avail['isOpen']);

    $slug = $event['slug'] ?? 'event';
    $canonical = 'https://raageshambattu.com/events/' . $slug;
    $ogImgPath = $event['seo']['ogImage'] ?? ($event['cardImage'] ?? ($event['bannerImage'] ?? '/images/events/hooponopono-webinar-event.webp'));
    $fullOgImg = strpos($ogImgPath, 'http') === 0 ? $ogImgPath : 'https://raageshambattu.com' . $ogImgPath;
    $isCompleted = ($event['status'] ?? '') === 'completed';

    $regForm = $event['registrationForm'] ?? [];
    $awareness = $event['awarenessSection'] ?? [];
    $relevance = $event['relevanceSection'] ?? [];
    $cta = $event['ctaSections'] ?? [];
    $seo = $event['seo'] ?? [];
    $price = $event['price'] ?? ['amount' => 0, 'currency' => 'INR', 'label' => '100% Free'];

    $isOffline = ($event['mode'] ?? 'Online') === 'Offline';
    $evTypeLabel = ev_h($event['eventType'] ?? 'Webinar');
    $modePlatformLabel = ev_h($isOffline
        ? ('Offline' . (!empty($event['location']) ? ' · ' . $event['location'] : ''))
        : ('Online' . (!empty($event['platform']) ? ' · ' . $event['platform'] : '')));

    $clientCfg = ev_build_client_config($event, false, $regCount);
    $schemaGraph = ev_build_event_schema_graph($event, $avail);

    $titleHtml = ev_h($event['headline'] ?? ($event['title'] ?? ''));

    // Registration Card
    $externalUrl = trim((string) ($regForm['externalUrl'] ?? ''));
    if ($isClosed) {
        $closedBadge = $isCompleted ? 'Session Completed' : 'Registration Closed';
        $closedTitle = $isCompleted ? 'This Live Event Has Concluded' : 'Registration Is Currently Closed';
        $closedReason = ev_h($avail['reason'] ?: 'Registration is no longer accepting submissions for this event.');
        $registrationCardContent = '<div class="space-y-4 py-4">'
            . '<div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full ' . ($isCompleted ? 'bg-[#E6F2FF] text-[#102A56] border-[#D0E4FA]' : 'bg-rose-50 text-rose-700 border-rose-200') . ' border font-anek text-xs font-bold uppercase tracking-wider"><span>' . $closedBadge . '</span></div>'
            . '<h2 class="font-editorial-heading text-2xl font-bold text-[#102A56] tracking-tight">' . $closedTitle . '</h2>'
            . '<p class="font-body-editorial text-sm text-[#64748B] leading-relaxed">' . $closedReason . '</p>'
            . '<div class="pt-2 flex flex-col gap-3"><a href="/events" class="btn-premium font-anek w-full py-3.5 px-6 rounded-xl bg-[#102A56] hover:bg-[#2459A9] text-white font-bold text-xs tracking-wider uppercase text-center shadow-md">Explore Upcoming Events</a></div>'
            . '</div>';
    } elseif ($externalUrl !== '') {
        $btnLabel = ev_h($regForm['submitButtonText'] ?? 'Register Now');
        $subNote = ev_h($regForm['subNote'] ?? (($price['label'] ?? '100% Free') . ' · ' . ($event['duration'] ?? '90 Minutes')));
        $registrationCardContent = '<div class="space-y-4 text-center">'
            . '<a href="' . ev_h($externalUrl) . '" target="_blank" rel="noopener noreferrer" class="w-full py-4 px-6 rounded-xl bg-[#102A56] hover:bg-[#2459A9] text-white font-bold text-xs sm:text-sm tracking-wider uppercase shadow-md flex items-center justify-center gap-2 btn-premium">'
            . '<span>' . $btnLabel . '</span>' . ev_arrow_svg() . '</a>'
            . '<p class="font-anek text-center text-xs text-[#2459A9] font-medium">' . $subNote . '</p>'
            . '</div>';
    } else {
        $cityHtml = (($regForm['showCity'] ?? true) !== false)
            ? '<div class="space-y-1.5">'
                . '<label for="city" class="font-anek block text-xs font-semibold text-[#102A56] uppercase tracking-wider">' . ev_h($regForm['cityLabel'] ?? 'City / Place') . ' <span class="text-rose-500">*</span></label>'
                . '<input id="city" name="city" required="" aria-required="true" placeholder="e.g. Kochi, Kerala" autocomplete="address-level2" class="w-full px-3.5 py-2.5 sm:py-3 rounded-xl border border-[#D0E4FA] focus:border-[#2459A9] focus:ring-2 focus:ring-[#70BDFF]/40 bg-[#F7FAFE]/50 focus:bg-white transition-all text-base sm:text-sm text-[#102A56] placeholder-[#94A3B8] focus:outline-none" type="text" value="" />'
                . '<p id="city-error" class="hidden font-anek text-[11px] text-rose-600 mt-1 field-error-msg input-error-msg"></p>'
                . '</div>'
            : '';

        $customFieldsHtml = '';
        foreach (($regForm['customFields'] ?? []) as $cf) {
            $cfName = ev_h($cf['name'] ?? '');
            $cfLabel = ev_h($cf['label'] ?? $cfName);
            $cfReq = !empty($cf['required']);
            $cfType = ($cf['type'] ?? 'text');
            if ($cfName === '') continue;
            $customFieldsHtml .= '<div class="space-y-1.5">'
                . '<label for="cf_' . $cfName . '" class="font-anek block text-xs font-semibold text-[#102A56] uppercase tracking-wider">' . $cfLabel . ($cfReq ? ' <span class="text-rose-500">*</span>' : '') . '</label>';
            if ($cfType === 'textarea') {
                $customFieldsHtml .= '<textarea id="cf_' . $cfName . '" name="' . $cfName . '" data-custom-field="' . $cfName . '" ' . ($cfReq ? 'required aria-required="true"' : '') . ' placeholder="' . ev_h($cf['placeholder'] ?? '') . '" rows="2" class="w-full px-3.5 py-2.5 rounded-xl border border-[#D0E4FA] focus:border-[#2459A9] focus:ring-2 focus:ring-[#70BDFF]/40 bg-[#F7FAFE]/50 focus:bg-white transition-all text-base sm:text-sm text-[#102A56] placeholder-[#94A3B8] focus:outline-none"></textarea>';
            } elseif ($cfType === 'select' && is_array($cf['options'] ?? null) && !empty($cf['options'])) {
                $opts = '<option value="">Select...</option>';
                foreach ($cf['options'] as $o) {
                    $opts .= '<option value="' . ev_h($o) . '">' . ev_h($o) . '</option>';
                }
                $customFieldsHtml .= '<select id="cf_' . $cfName . '" name="' . $cfName . '" data-custom-field="' . $cfName . '" ' . ($cfReq ? 'required aria-required="true"' : '') . ' class="w-full px-3.5 py-2.5 sm:py-3 rounded-xl border border-[#D0E4FA] focus:border-[#2459A9] focus:ring-2 focus:ring-[#70BDFF]/40 bg-[#F7FAFE]/50 focus:bg-white transition-all text-base sm:text-sm text-[#102A56] focus:outline-none">' . $opts . '</select>';
            } else {
                $inpType = ($cfType === 'number') ? 'number' : 'text';
                $customFieldsHtml .= '<input id="cf_' . $cfName . '" name="' . $cfName . '" data-custom-field="' . $cfName . '" ' . ($cfReq ? 'required aria-required="true"' : '') . ' placeholder="' . ev_h($cf['placeholder'] ?? '') . '" class="w-full px-3.5 py-2.5 sm:py-3 rounded-xl border border-[#D0E4FA] focus:border-[#2459A9] focus:ring-2 focus:ring-[#70BDFF]/40 bg-[#F7FAFE]/50 focus:bg-white transition-all text-base sm:text-sm text-[#102A56] placeholder-[#94A3B8] focus:outline-none" type="' . $inpType . '" value="" />';
            }
            $customFieldsHtml .= '<p id="cf_' . $cfName . '-error" class="hidden font-anek text-[11px] text-rose-600 mt-1 field-error-msg input-error-msg"></p></div>';
        }

        $waConsentHtml = (($regForm['showWhatsappConsent'] ?? true) !== false)
            ? '<div class="pt-1"><label class="flex items-start gap-2.5 cursor-pointer group select-none min-h-[44px] touch-manipulation">'
                . '<input id="whatsappConsent" name="whatsappConsent" checked="" class="mt-0.5 w-4 h-4 rounded border-[#D0E4FA] text-[#2459A9] focus:ring-[#70BDFF] cursor-pointer" type="checkbox">'
                . '<span class="font-anek text-xs text-[#64748B] leading-tight">' . ev_h($regForm['whatsappConsentLabel'] ?? 'Send me the Zoom link and event reminders via WhatsApp.') . '</span>'
                . '</label></div>'
            : '';

        $subNote = ev_h($regForm['subNote'] ?? (($price['label'] ?? '100% Free') . ' · ' . ($event['duration'] ?? '90 Minutes')));
        $regFormFullNameLabel = ev_h($regForm['fullNameLabel'] ?? 'Full Name');
        $regFormEmailLabel = ev_h($regForm['emailLabel'] ?? 'Email Address');
        $regFormPhoneLabel = ev_h($regForm['phoneLabel'] ?? ($regForm['whatsappLabel'] ?? 'Phone / WhatsApp Number'));
        $regFormBtnText = ev_h($regForm['submitButtonText'] ?? 'Reserve My Spot');
        $arrowSvg = ev_arrow_svg();
        $registrationCardContent = <<<HTML
      <form id="dynamic-event-form" class="space-y-3.5 text-left" novalidate="">
        <div id="form-general-alert" class="hidden mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm" role="alert"></div>
        <div style="position:absolute;left:-9999px;top:-9999px;opacity:0;height:0;overflow:hidden" aria-hidden="true">
          <label for="website_url_check">Website</label>
          <input type="text" id="website_url_check" name="website_url_check" tabindex="-1" autocomplete="off" value="" />
        </div>
        <div class="space-y-1.5">
          <label for="fullName" class="font-anek block text-xs font-semibold text-[#102A56] uppercase tracking-wider">{$regFormFullNameLabel} <span class="text-rose-500">*</span></label>
          <input id="fullName" name="fullName" required="" aria-required="true" placeholder="Enter your full name" autocomplete="name" class="w-full px-3.5 py-2.5 sm:py-3 rounded-xl border border-[#D0E4FA] focus:border-[#2459A9] focus:ring-2 focus:ring-[#70BDFF]/40 bg-[#F7FAFE]/50 focus:bg-white transition-all text-base sm:text-sm text-[#102A56] placeholder-[#94A3B8] focus:outline-none" type="text" value="" />
          <p id="fullName-error" class="hidden font-anek text-[11px] text-rose-600 mt-1 field-error-msg input-error-msg"></p>
        </div>
        <div class="space-y-1.5">
          <label for="email" class="font-anek block text-xs font-semibold text-[#102A56] uppercase tracking-wider">{$regFormEmailLabel} <span class="text-rose-500">*</span></label>
          <input id="email" name="email" required="" aria-required="true" placeholder="yourname@example.com" autocomplete="email" class="w-full px-3.5 py-2.5 sm:py-3 rounded-xl border border-[#D0E4FA] focus:border-[#2459A9] focus:ring-2 focus:ring-[#70BDFF]/40 bg-[#F7FAFE]/50 focus:bg-white transition-all text-base sm:text-sm text-[#102A56] placeholder-[#94A3B8] focus:outline-none" type="email" value="" />
          <p id="email-error" class="hidden font-anek text-[11px] text-rose-600 mt-1 field-error-msg input-error-msg"></p>
        </div>
        <div class="space-y-1.5">
          <label for="whatsapp" class="font-anek block text-xs font-semibold text-[#102A56] uppercase tracking-wider">{$regFormPhoneLabel} <span class="text-rose-500">*</span></label>
          <div class="flex gap-2">
            <select id="countryCode" name="countryCode" aria-label="Country code" class="w-28 sm:w-32 px-2.5 py-2.5 sm:py-3 rounded-xl border border-[#D0E4FA] focus:border-[#2459A9] focus:ring-2 focus:ring-[#70BDFF]/40 bg-[#F7FAFE]/50 focus:bg-white transition-all text-sm text-[#102A56] focus:outline-none">
              <option value="+91" selected="">IN +91</option>
              <option value="+971">AE +971</option>
              <option value="+1">US +1</option>
              <option value="+44">UK +44</option>
              <option value="+65">SG +65</option>
              <option value="+60">MY +60</option>
              <option value="+61">AU +61</option>
            </select>
            <input id="whatsapp" name="whatsapp" required="" aria-required="true" placeholder="10-digit WhatsApp number" autocomplete="tel" class="flex-1 min-w-0 px-3.5 py-2.5 sm:py-3 rounded-xl border border-[#D0E4FA] focus:border-[#2459A9] focus:ring-2 focus:ring-[#70BDFF]/40 bg-[#F7FAFE]/50 focus:bg-white transition-all text-base sm:text-sm text-[#102A56] placeholder-[#94A3B8] focus:outline-none" type="tel" value="" />
          </div>
          <p id="whatsapp-error" class="hidden font-anek text-[11px] text-rose-600 mt-1 field-error-msg input-error-msg"></p>
        </div>
        {$cityHtml}
        {$customFieldsHtml}
        {$waConsentHtml}
        <div class="pt-2 space-y-2.5">
          <button type="submit" data-location-tag="hero_registration_card" class="w-full py-4 px-6 rounded-xl bg-[#102A56] hover:bg-[#2459A9] active:scale-[0.98] text-white font-bold text-xs sm:text-sm tracking-wider uppercase shadow-md shadow-[#102A56]/15 hover:shadow-lg hover:shadow-[#2459A9]/20 disabled:opacity-75 disabled:cursor-not-allowed flex items-center justify-center gap-2 group cursor-pointer btn-premium min-h-[48px] touch-manipulation transition-transform">
            <span>{$regFormBtnText}</span>
            {$arrowSvg}
          </button>
          <p class="font-anek text-center text-xs text-[#2459A9] font-medium">{$subNote}</p>
          <div class="pt-1 border-t border-[#D0E4FA]/60 flex items-center justify-center gap-1.5 text-center">
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-shield-check w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"></path><path d="m9 12 2 2 4-4"></path></svg>
            <p class="font-anek text-[11px] text-[#64748B]">Your details are kept strictly private. <a class="text-[#2459A9] underline hover:text-[#102A56]" href="/privacy">Privacy Policy</a></p>
          </div>
        </div>
      </form>
HTML;
    }

    // Section B: About the Event (Rich HTML)
    $aboutHtml = ev_sanitize_rich_html($event['aboutHtml'] ?? '');
    if ($aboutHtml === '') {
        $awarenessParas = $awareness['paragraphs'] ?? [];
        if (empty($awarenessParas)) $awarenessParas = [$event['description'] ?? ($event['shortDescription'] ?? '')];
        $aboutHtml = implode("\n", array_map(fn($p) => '<p>' . ev_h($p) . '</p>', $awarenessParas));
    }

    // Benefits (rendered inside About if configured on legacy events)
    $benefits = $event['benefits'] ?? [];
    $benefitsGridHtml = '';
    if (!empty($benefits)) {
        $bCards = '';
        foreach (array_slice($benefits, 0, 6) as $idx => $b) {
            $num = ev_h($b['number'] ?? str_pad((string) ($idx + 1), 2, '0', STR_PAD_LEFT));
            $bDesc = !empty($b['description']) ? '<p class="font-body-editorial text-xs text-[#64748B] mt-0.5 leading-relaxed">' . ev_h($b['description']) . '</p>' : '';
            $bCards .= '<div class="flex items-start gap-3"><div class="w-7 h-7 rounded-lg bg-[#102A56] text-[#70BDFF] font-anek text-xs font-bold flex items-center justify-center shrink-0">' . $num . '</div><div><strong class="font-anek text-sm font-bold text-[#102A56] block">' . ev_h($b['title'] ?? '') . '</strong>' . $bDesc . '</div></div>';
        }
        $benefitsGridHtml = '<div class="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-6 mt-6 border-t border-[#D0E4FA]">' . $bCards . '</div>';
    }

    // Section C: What You Will Learn (up to 5 cards)
    $learningCards = $event['learningCards'] ?? [];
    if (empty($learningCards) && !empty($event['topics'])) {
        foreach (array_slice($event['topics'], 0, 5) as $idx => $t) {
            $learningCards[] = [
                'number' => $t['number'] ?? str_pad((string) ($idx + 1), 2, '0', STR_PAD_LEFT),
                'title' => $t['title'] ?? '',
                'description' => $t['description'] ?? '',
            ];
        }
    }
    $learningCards = array_values(array_filter(array_slice($learningCards, 0, 5), fn($c) => !empty($c['title'])));
    $learningSection = '';
    if (!empty($learningCards)) {
        $lHtml = '';
        foreach ($learningCards as $idx => $card) {
            $cNum = ev_h($card['number'] ?? str_pad((string) ($idx + 1), 2, '0', STR_PAD_LEFT));
            $cDesc = !empty($card['description']) ? '<p class="font-body-editorial text-xs sm:text-sm text-[#64748B] leading-relaxed">' . ev_h($card['description']) . '</p>' : '';
            $lHtml .= '<div class="h-full"><div class="rounded-2xl sm:rounded-3xl bg-white border border-[#D0E4FA] hover:border-[#2459A9] shadow-sm text-left p-6 sm:p-7 flex flex-col justify-between card-lift-hover group h-full">'
                . '<div class="space-y-3"><div class="flex items-center justify-between gap-2"><span class="font-anek text-xs font-bold px-3 py-1 rounded-full bg-[#102A56] text-[#70BDFF] border border-[#2459A9]/40">' . $cNum . '</span><span class="font-anek text-[11px] font-bold uppercase tracking-wider text-[#2459A9]">Key Pillar</span></div>'
                . '<h3 class="font-card-title text-lg sm:text-xl font-bold text-[#102A56] group-hover:text-[#2459A9] transition-colors leading-snug">' . ev_h($card['title']) . '</h3>' . $cDesc . '</div>'
                . '<div class="pt-4 mt-5 border-t border-[#D0E4FA]/60 font-anek text-xs text-[#2459A9] font-medium flex items-center gap-1.5">' . ev_check_svg() . '<span>Covered in live ' . ev_h($event['duration'] ?? 'session') . '</span></div>'
                . '</div></div>';
        }
        $curBtn = !$isClosed ? '<div class="pt-2 flex flex-wrap items-center gap-4"><button type="button" data-scroll-to="register" data-location-tag="what_you_will_learn" class="font-anek group inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] shadow-lg shadow-[#70BDFF]/20 transition-all font-bold uppercase tracking-wider cursor-pointer px-7 py-3.5 text-sm"><span>' . ev_h($cta['curriculumButtonText'] ?? 'Reserve My Spot') . '</span>' . ev_arrow_svg() . '</button><span class="font-anek text-xs text-[#64748B]">' . ev_h($event['accessNote'] ?? '') . '</span></div>' : '';
        $learningSection = '<section id="what-you-will-learn" class="py-16 sm:py-24 bg-[#F7FAFE] border-b border-[#D0E4FA]"><div class="max-w-6xl mx-auto px-6 sm:px-8 text-left space-y-10"><div data-reveal="fade-up" class="space-y-3 max-w-2xl"><div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">' . ev_h($event['topicsEyebrow'] ?? 'Curriculum & Key Takeaways') . '</span></div><h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-[#102A56] tracking-tight">What You Will Learn</h2><p class="font-body-editorial text-sm sm:text-base text-[#64748B]">' . ev_h($event['topicsSubheading'] ?? 'Practical inner frameworks and guided exercises explored together in this session.') . '</p></div><div data-stagger="80" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">' . $lHtml . '</div>' . $curBtn . '</div></section>';
    }

    // Section E: Global Shared Testimonials
    $testimonialsSection = '';
    if (!empty($sharedTestimonials)) {
        $testCards = '';
        foreach ($sharedTestimonials as $st) {
            if (!empty($st['videoSrc'])) {
                $poster = ev_h($st['videoPoster'] ?? '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES.jpg');
                $testCards .= '<div class="h-full"><div role="button" tabindex="0" class="group cursor-pointer rounded-2xl sm:rounded-3xl overflow-hidden border border-[#D0E4FA] bg-white hover:border-[#2459A9] card-lift-hover shadow-sm text-left flex flex-col justify-between focus:outline-none focus:ring-2 focus:ring-[#2459A9] h-full" aria-label="Watch testimonial video: ' . ev_h($st['headline'] ?? '') . '" data-video-src="' . ev_h($st['videoSrc']) . '" data-video-poster="' . $poster . '" data-video-theme="' . ev_h($st['theme'] ?? '') . '" data-video-headline="' . ev_h($st['headline'] ?? '') . '" data-video-quote="' . ev_h($st['quote'] ?? '') . '" data-video-participant="' . ev_h($st['participant'] ?? '') . '"><div><div class="relative aspect-video bg-black overflow-hidden"><img alt="' . ev_h($st['headline'] ?? '') . '" loading="lazy" class="w-full h-full object-cover card-zoom-img opacity-90 group-hover:opacity-100" src="' . $poster . '"><div class="absolute inset-0 bg-[#102A56]/30 group-hover:bg-[#102A56]/20 transition-colors flex items-center justify-center"><div class="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#70BDFF] text-[#102A56] flex items-center justify-center shadow-xl group-hover:scale-110 transition-transform"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-play w-5 h-5 ml-0.5 fill-[#102A56]" aria-hidden="true"><path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"></path></svg></div></div><div class="absolute bottom-3 left-3"><span class="font-anek text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#102A56]/85 backdrop-blur-md text-[#70BDFF] border border-[#70BDFF]/30">Watch Story</span></div></div><div class="p-6 space-y-2.5"><span class="font-anek text-xs font-semibold uppercase tracking-wider text-[#2459A9] block">' . ev_h($st['theme'] ?? '') . '</span><h3 class="font-card-title text-lg sm:text-xl font-bold text-[#102A56] leading-snug group-hover:text-[#2459A9] transition-colors">"' . ev_h($st['headline'] ?? '') . '"</h3><p class="font-body-editorial text-xs sm:text-sm text-[#64748B] italic leading-relaxed line-clamp-3">"' . ev_h($st['quote'] ?? '') . '"</p></div></div><div class="px-6 pb-6 pt-0 font-anek text-xs text-[#2459A9] font-medium flex items-center justify-between gap-2"><span>— ' . ev_h($st['participant'] ?? 'Verified Participant') . '</span><span>Play Video</span></div></div></div>';
            } else {
                $testCards .= '<div class="h-full"><div class="rounded-2xl sm:rounded-3xl border border-[#D0E4FA] bg-white p-6 sm:p-7 shadow-sm text-left flex flex-col justify-between card-lift-hover h-full"><div class="space-y-3"><span class="font-anek text-xs font-semibold uppercase tracking-wider text-[#2459A9] block">' . ev_h($st['theme'] ?? 'Participant Story') . '</span><h3 class="font-card-title text-lg sm:text-xl font-bold text-[#102A56] leading-snug">"' . ev_h($st['headline'] ?? '') . '"</h3><p class="font-body-editorial text-xs sm:text-sm text-[#64748B] italic leading-relaxed">"' . ev_h($st['quote'] ?? '') . '"</p></div><div class="pt-4 mt-4 border-t border-[#D0E4FA]/60 font-anek text-xs font-semibold text-[#102A56]">— ' . ev_h($st['participant'] ?? 'Verified Participant') . '</div></div></div>';
            }
        }
        $testimonialsSection = '<section id="testimonials" class="py-16 sm:py-24 bg-[#F7FAFE] border-b border-[#D0E4FA]"><div class="max-w-6xl mx-auto px-6 sm:px-8 text-left space-y-10"><div data-reveal="fade-up" class="space-y-3 max-w-2xl"><div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">Testimonials</span></div><h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-[#102A56] tracking-tight">Participant Experiences &amp; Transformations</h2><p class="font-body-editorial text-sm sm:text-base text-[#64748B]">Stories shared by participants across Raagesh Ambattu\'s live webinars, workshops, and healing journeys.</p></div><div data-stagger="90" class="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">' . $testCards . '</div></div></section>';
    }

    // Optional Relevance Section
    $relItems = $relevance['items'] ?? [];
    $relevanceSection = '';
    if (!empty($relItems)) {
        $relCards = '';
        foreach ($relItems as $it) {
            $desc = !empty($it['description']) ? '<p class="font-body-editorial text-xs text-[#64748B] mt-0.5 leading-relaxed">' . ev_h($it['description']) . '</p>' : '';
            $relCards .= '<div class="p-5 rounded-2xl bg-[#F7FAFE] border border-[#D0E4FA] flex items-start gap-3.5 shadow-sm card-lift-hover"><div class="w-8 h-8 rounded-lg bg-[#E6F2FF] text-[#2459A9] flex items-center justify-center shrink-0 mt-0.5">' . ev_check_svg('w-4 h-4 text-[#2459A9]') . '</div><div><strong class="font-anek text-sm font-bold text-[#102A56] block">' . ev_h($it['title'] ?? '') . '</strong>' . $desc . '</div></div>';
        }
        $relevanceSection = '<section class="py-14 sm:py-20 bg-white border-b border-[#D0E4FA]"><div class="max-w-5xl mx-auto px-6 sm:px-8 text-left space-y-8"><div data-reveal="fade-up" class="space-y-2.5 max-w-2xl"><div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">' . ev_h($relevance['eyebrow'] ?? 'Who Should Attend') . '</span></div><h2 class="font-editorial-heading text-2xl sm:text-3xl font-bold text-[#102A56] tracking-tight">' . ev_h($relevance['heading'] ?? 'Who Is This Session For?') . '</h2></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-4">' . $relCards . '</div></div></section>';
    }

    // Global Speaker Bio
    $speakerParas = !empty($speaker['bioParagraphs']) && is_array($speaker['bioParagraphs']) ? $speaker['bioParagraphs'] : ['Known for his authentic, empathetic, and grounded guidance, Raagesh blends emotional clearing tools and practical mindfulness into everyday clarity.'];
    $speakerParasHtml = '';
    foreach ($speakerParas as $p) {
        $speakerParasHtml .= '<p>' . ev_h($p) . '</p>';
    }

    // FAQ Section
    $faqs = $event['faqs'] ?? [];
    $faqSection = '';
    if (!empty($faqs)) {
        $faqItemsHtml = '';
        foreach ($faqs as $idx => $faq) {
            $faqItemsHtml .= '<div data-faq-item="" class="rounded-2xl border border-[#D0E4FA] bg-white overflow-hidden transition-colors shadow-sm card-lift-hover">'
                . '<button type="button" data-faq-trigger="" aria-expanded="false" aria-controls="faq-answer-' . $idx . '" class="w-full p-5 sm:p-6 text-left flex items-center justify-between gap-4 font-card-title text-base sm:text-lg font-bold text-[#102A56] hover:text-[#2459A9] transition-colors focus:outline-none cursor-pointer">'
                . '<span>' . ev_h($faq['question'] ?? '') . '</span>'
                . '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-faq-icon="" class="lucide lucide-chevron-down w-5 h-5 text-[#2459A9] transform transition-transform duration-200 shrink-0"><path d="m6 9 6 6 6-6"></path></svg>'
                . '</button>'
                . '<div id="faq-answer-' . $idx . '" data-faq-content="" class="hidden px-5 sm:px-6 pb-5 pt-1 font-body-editorial text-sm text-[#64748B] leading-relaxed border-t border-[#D0E4FA]/60"><p>' . ev_h($faq['answer'] ?? '') . '</p></div></div>';
        }
        $faqBtn = !$isClosed ? '<div class="pt-4 text-center sm:text-left"><button type="button" data-scroll-to="register" data-location-tag="faqs" aria-label="' . ev_h($cta['faqButtonText'] ?? 'RESERVE MY SPOT') . '" class="font-anek group inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] shadow-lg shadow-[#70BDFF]/20 transition-all font-bold uppercase tracking-wider cursor-pointer px-7 py-3.5 text-sm"><span>' . ev_h($cta['faqButtonText'] ?? 'RESERVE MY SPOT') . '</span>' . ev_arrow_svg() . '</button></div>' : '';
        $faqSection = '<section class="py-16 sm:py-24 bg-[#F7FAFE] border-b border-[#D0E4FA]"><div class="max-w-4xl mx-auto px-6 sm:px-8 text-left space-y-10"><div data-reveal="fade-up"><div class="space-y-2"><div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">Got Questions?</span></div><h2 class="font-editorial-heading text-2xl sm:text-3xl font-bold text-[#102A56] tracking-tight">Frequently Asked Questions</h2></div></div><div class="space-y-3.5">' . $faqItemsHtml . '</div>' . $faqBtn . '</div></section>';
    }

    $previewBanner = $isPreview ? '<div class="bg-[#102A56] text-white text-center py-2 px-4 font-anek text-xs font-semibold tracking-wide">PREVIEW MODE — Changes are saved in Admin Dashboard (' . ev_h(strtoupper($event['status'] ?? 'draft')) . ')</div>' : '';
    $robots = $isPreview ? 'noindex, nofollow' : 'index, follow';
    $androidGuard = ev_android_guard();
    $trackingHead = ev_tracking_head();
    $globalHeader = ev_global_header(true);
    $globalFooter = ev_global_footer();
    $schemaJson = ev_safe_json($schemaGraph);
    $clientConfigJson = ev_safe_json($clientCfg);

    $dateShort = ev_h($event['dateShort'] ?? ($event['dateDisplay'] ?? ''));
    $timeShort = ev_h($event['timeShort'] ?? ($event['timeDisplay'] ?? ''));
    $tz = ev_h($event['timezone'] ?? 'IST');
    $lang = ev_h($event['language'] ?? 'Malayalam');
    $priceLabel = ev_h($price['label'] ?? '100% Free');

    $htmlLang = ev_h($event['htmlLang'] ?? 'en');
    $banner = ev_h($event['bannerImage'] ?? '/images/events/hooponopono-webinar-banner.png');
    $metaTitle = ev_h($seo['metaTitle'] ?? (($event['title'] ?? '') . ' | Raagesh Ambattu'));
    $metaDesc = ev_h($seo['metaDescription'] ?? ($event['shortDescription'] ?? ($event['description'] ?? '')));
    $metaKw = ev_h($seo['keywords'] ?? 'Raagesh Ambattu, Live Event, Webinar');
    $canonicalUrl = ev_h($canonical);
    $ogFull = ev_h($fullOgImg);
    $shortTagline = ev_h($event['shortTagline'] ?? ($event['subtitle'] ?? ''));
    $taglineHtml = $shortTagline !== '' ? '<p class="font-card-title text-base sm:text-lg lg:text-xl font-semibold text-[#2459A9] leading-snug animate-hero-paragraph">' . $shortTagline . '</p>' : '';
    $catBadgeHtml = !empty($event['category']) ? '<span class="inline-flex items-center px-3 py-1 rounded-full bg-white text-[#64748B] border border-[#D0E4FA] font-anek text-xs font-semibold">' . ev_h($event['category']) . '</span>' : '';
    $regPillHtml = $isCompleted
        ? '<span class="inline-flex items-center px-3 py-1 rounded-full bg-[#E6F2FF] text-[#102A56] border border-[#D0E4FA] font-anek text-xs font-bold tracking-wider uppercase">Completed</span>'
        : ($isClosed
            ? '<span class="inline-flex items-center px-3 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-anek text-xs font-bold tracking-wider uppercase">Registration Closed</span>'
            : '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-anek text-xs font-bold tracking-wider uppercase"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>Registration Open</span>');
    $descHtml = ev_h($event['shortDescription'] ?? ($event['description'] ?? ''));
    $evTitleAttr = ev_h($event['title'] ?? '');
    $speakerName = ev_h($speaker['name'] ?? 'Raagesh Ambattu');
    $speakerImg = ev_h($speaker['image'] ?? '/assets/Images/raagesh-story-portrait.png');
    $speakerAvatar = ev_h($speaker['avatarImage'] ?? ($speaker['image'] ?? '/assets/Images/RAAGESH-AMBATTU-24-1.png'));
    $speakerSub = ev_h($speaker['subtitle'] ?? 'The Inner Awakener');
    $speakerRole = ev_h($speaker['roleLine'] ?? 'Spiritual Life Coach · Subconscious & Manifestation Mentor');
    $speakerEyebrow = ev_h($speaker['eyebrow'] ?? 'About the Speaker');
    $speakerPrefix = ev_h($speaker['headingPrefix'] ?? 'Meet Raagesh Ambattu — ');
    $speakerHighlight = ev_h($speaker['headingHighlight'] ?? ($speaker['subtitle'] ?? 'The Inner Awakener'));
    $speakerQuote = ev_h($speaker['quote'] ?? 'You don’t attract what you want. You attract what you internally believe you deserve.');
    $speakerBtnHtml = !$isClosed ? '<div class="pt-5"><button type="button" data-scroll-to="register" data-location-tag="about_speaker" class="font-anek group inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] shadow-lg shadow-[#70BDFF]/20 transition-all font-bold uppercase tracking-wider cursor-pointer px-7 py-3.5 text-sm"><span>' . ev_h($cta['mentorButtonText'] ?? 'Reserve Your Seat With Raagesh') . '</span>' . ev_arrow_svg() . '</button></div>' : '';
    $heroBtnHtml = !$isClosed ? '<button type="button" data-scroll-to="register" data-location-tag="hero_cta" class="font-anek inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] font-bold text-xs uppercase tracking-wider shadow-md btn-premium cursor-pointer"><span>' . ev_h($regForm['submitButtonText'] ?? 'Register Now') . '</span>' . ev_arrow_svg('w-3.5 h-3.5') . '</button>' : '';
    $modeLabelTitle = $isOffline ? 'Location' : 'Mode &amp; Language';
    $modeSummaryVal = $modePlatformLabel . ' · ' . $lang;
    $awEyebrow = ev_h($awareness['eyebrow'] ?? 'About This Experience');
    $awHeading = ev_h((!empty($awareness['heading']) && $awareness['heading'] !== 'Why This Live Experience Matters') ? $awareness['heading'] : 'About the Event');

    $dateFull = ev_h($event['dateDisplay'] ?? '');
    $timeFull = ev_h($event['timeDisplay'] ?? '');
    if ($isClosed) {
        $fPill = $isCompleted ? 'Session Completed' : 'Registration Closed';
        $fH2 = $isCompleted ? 'This Live Session Has Concluded' : 'Registrations Are Now Closed for This Session';
        $fDesc = ev_h($avail['reason'] ?: 'Check upcoming live webinars and workshops with Raagesh Ambattu.');
        $finalSectionInner = '<div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-anek text-xs font-bold tracking-wide uppercase"><span>' . $fPill . '</span></div>'
            . '<h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-white tracking-tight mt-4">' . $fH2 . '</h2>'
            . '<p class="font-body-editorial text-sm sm:text-base text-[#E6F2FF]/85 max-w-xl mx-auto leading-relaxed mt-4">' . $fDesc . '</p>'
            . '<div class="pt-6"><a href="/events" class="font-anek inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] font-bold uppercase tracking-wider px-8 py-4 text-sm shadow-lg"><span>Browse All Live Events</span>' . ev_arrow_svg() . '</a></div>';
    } else {
        $fBadge = ev_h($cta['finalBadge'] ?? 'JOIN THE LIVE EXPERIENCE');
        $fTitle = ev_h($cta['finalTitle'] ?? ('Reserve Your Spot for ' . ($event['title'] ?? '')));
        $fDesc = ev_h($cta['finalDescription'] ?? ($event['shortDescription'] ?? ($event['description'] ?? '')));
        $fBtnTxt = ev_h($cta['finalButtonText'] ?? 'RESERVE MY SPOT');
        $finalSectionInner = '<div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#70BDFF]/20 text-[#70BDFF] border border-[#70BDFF]/30 font-anek text-xs font-semibold tracking-wide"><span>' . $fBadge . '</span></div>'
            . '<h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-white tracking-tight mt-4">' . $fTitle . '</h2>'
            . '<p class="font-body-editorial text-sm sm:text-base text-[#E6F2FF]/85 max-w-xl mx-auto leading-relaxed mt-4">' . $fDesc . '</p>'
            . '<div class="font-anek text-xs text-[#70BDFF] font-medium flex flex-wrap items-center justify-center gap-2 mt-4"><span>' . $dateFull . '</span><span>·</span><span>' . $timeFull . ' ' . $tz . '</span><span>·</span><span>' . $modePlatformLabel . '</span><span>·</span><span>' . $priceLabel . '</span></div>'
            . '<div class="pt-6"><button type="button" data-scroll-to="register" data-location-tag="final_cta" aria-label="' . $fBtnTxt . '" class="font-anek group inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] shadow-lg shadow-[#70BDFF]/20 transition-all font-bold uppercase tracking-wider cursor-pointer px-9 py-4 text-base"><span>' . $fBtnTxt . '</span>' . ev_arrow_svg() . '</button></div>';
    }
    $stickyBar = !$isClosed ? '<aside id="mobile-sticky-bar" aria-label="Event registration bar" class="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#102A56]/95 backdrop-blur-md border-t border-[#2459A9] p-3 shadow-2xl transition-transform duration-300 translate-y-full"><div class="flex items-center justify-between gap-3 max-w-md mx-auto"><div class="text-left font-anek truncate"><span class="text-[10px] uppercase font-bold text-[#70BDFF] block truncate">' . ev_h($cta['stickyMobileLabel'] ?? ($dateShort . ' · ' . $timeShort)) . '</span><span class="text-xs font-bold text-white truncate block">' . ev_h($event['title'] ?? '') . '</span></div><button type="button" data-scroll-to="register" data-location-tag="sticky_mobile" aria-label="' . ev_h($cta['stickyMobileButtonText'] ?? 'RESERVE SPOT') . '" class="font-anek group inline-flex items-center justify-center gap-2 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] px-5 py-2.5 text-xs font-semibold uppercase tracking-wider cursor-pointer shadow-md shrink-0"><span>' . ev_h($cta['stickyMobileButtonText'] ?? 'RESERVE SPOT') . '</span>' . ev_arrow_svg('w-3.5 h-3.5') . '</button></div></aside>' : '';

    return <<<HTML
<!DOCTYPE html>
<html lang="{$htmlLang}" class="scroll-smooth">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/png" href="/assets/Logo/raagesh-ambattu.png" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
{$androidGuard}
    <link rel="preload" as="image" href="{$banner}" fetchpriority="high" />
    <title>{$metaTitle}</title>
    <meta name="title" content="{$metaTitle}" />
    <meta name="description" content="{$metaDesc}" />
    <meta name="keywords" content="{$metaKw}" />
    <meta name="author" content="Raagesh Ambattu" />
    <meta name="robots" content="{$robots}" />
    <meta name="theme-color" content="#102A56" />
    <link rel="canonical" href="{$canonicalUrl}" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="{$canonicalUrl}" />
    <meta property="og:title" content="{$metaTitle}" />
    <meta property="og:description" content="{$metaDesc}" />
    <meta property="og:image" content="{$ogFull}" />
    <meta property="twitter:card" content="summary_large_image" />
    <meta property="twitter:url" content="{$canonicalUrl}" />
    <meta property="twitter:title" content="{$metaTitle}" />
    <meta property="twitter:description" content="{$metaDesc}" />
    <meta property="twitter:image" content="{$ogFull}" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" media="print" onload="this.media='all'" />
    <noscript><link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" /></noscript>
    <link rel="stylesheet" href="/css/main.css" />
    <style>
      .hero-event-grid { display: grid; grid-template-columns: 1fr; gap: 1.25rem; }
      .hero-event-pills { order: 1; }
      .hero-event-header { order: 2; }
      .hero-event-form { order: 3; }
      .hero-event-banner { order: 4; }
      @media (min-width: 1024px) {
        .hero-event-grid { grid-template-columns: repeat(12, minmax(0, 1fr)); column-gap: 2.5rem; row-gap: 1.25rem; align-items: start; }
        .hero-event-pills { order: 0; grid-column: 1 / span 7; grid-row: 1; }
        .hero-event-banner { order: 0; grid-column: 1 / span 7; grid-row: 2; }
        .hero-event-header { order: 0; grid-column: 1 / span 7; grid-row: 3; }
        .hero-event-form { order: 0; grid-column: 8 / span 5; grid-row: 1 / span 3; position: sticky; top: 6.5rem; }
      }
      .event-rich-content h2, .event-rich-content h3, .event-rich-content h4 { font-family: 'DM Serif Display', Georgia, serif; color: #102A56; font-weight: 700; margin-top: 1.15rem; margin-bottom: 0.45rem; }
      .event-rich-content h2 { font-size: 1.35rem; }
      .event-rich-content h3 { font-size: 1.15rem; }
      .event-rich-content p { margin-bottom: 0.85rem; }
      .event-rich-content ul, .event-rich-content ol { padding-left: 1.25rem; margin-bottom: 0.9rem; }
      .event-rich-content ul { list-style-type: disc; }
      .event-rich-content ol { list-style-type: decimal; }
      .event-rich-content li { margin-bottom: 0.35rem; }
      .event-rich-content a { color: #2459A9; text-decoration: underline; }
      .event-rich-content blockquote { border-left: 3px solid #70BDFF; padding-left: 1rem; font-style: italic; color: #102A56; margin: 1rem 0; }
    </style>
    <script type="application/ld+json">{$schemaJson}</script>
{$trackingHead}
  </head>
  <body class="bg-[#F7FAFE] text-[#19263B] antialiased selection:bg-[#70BDFF] selection:text-[#102A56]">
    <div class="flex flex-col min-h-screen bg-[#F7FAFE] text-[#19263B] antialiased">
{$previewBanner}
{$globalHeader}
      <main class="flex-1">
        <div class="bg-[#F7FAFE] text-[#19263B] selection:bg-[#70BDFF] selection:text-[#102A56] pb-24 md:pb-0">
          <section id="hero" class="relative pt-28 pb-14 sm:pt-32 sm:pb-20 lg:pt-36 lg:pb-24 border-b border-[#D0E4FA] overflow-hidden">
            <div class="max-w-7xl mx-auto px-6 sm:px-8 relative z-10">
              <div class="hero-event-grid">
                <div class="hero-event-pills flex flex-wrap items-center gap-2 animate-hero-eyebrow text-left">
                  <span class="inline-flex items-center px-3 py-1 rounded-full bg-[#102A56] text-[#70BDFF] font-anek text-xs font-bold tracking-wider uppercase">{$evTypeLabel}</span>
                  <span class="inline-flex items-center px-3 py-1 rounded-full bg-[#E6F2FF] text-[#2459A9] border border-[#70BDFF]/40 font-anek text-xs font-bold tracking-wider uppercase">{$modePlatformLabel}</span>
                  {$catBadgeHtml}
                  {$regPillHtml}
                </div>
                <div class="hero-event-banner text-left">
                  <div class="w-full aspect-[4/1] rounded-xl sm:rounded-2xl overflow-hidden border border-[#D0E4FA] bg-[#102A56] shadow-sm animate-chakra-glow card-lift-hover">
                    <img src="{$banner}" alt="{$evTitleAttr}" fetchpriority="high" class="w-full h-full object-cover object-center card-zoom-img" />
                  </div>
                </div>
                <div class="hero-event-header space-y-5 text-left">
                  <h1 class="font-display-hero text-3xl sm:text-4xl lg:text-[44px] xl:text-[48px] font-bold text-[#102A56] tracking-tight leading-[1.12] animate-hero-headline">{$titleHtml}</h1>
                  {$taglineHtml}
                  <p class="font-body-editorial text-sm sm:text-base text-[#64748B] leading-relaxed max-w-2xl">{$descHtml}</p>
                  <div class="p-4 rounded-2xl bg-white border border-[#D0E4FA] shadow-sm max-w-2xl animate-hero-actions card-lift-hover">
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 font-anek text-xs">
                      <div class="space-y-0.5"><span class="text-[10px] uppercase font-bold text-[#64748B] tracking-wider block">Date</span><span class="font-bold text-[#102A56] block">{$dateShort}</span></div>
                      <div class="space-y-0.5"><span class="text-[10px] uppercase font-bold text-[#64748B] tracking-wider block">Time ({$tz})</span><span class="font-bold text-[#102A56] block">{$timeShort}</span></div>
                      <div class="space-y-0.5"><span class="text-[10px] uppercase font-bold text-[#64748B] tracking-wider block">{$modeLabelTitle}</span><span class="font-bold text-[#102A56] block">{$modeSummaryVal}</span></div>
                      <div class="space-y-0.5"><span class="text-[10px] uppercase font-bold text-[#2459A9] tracking-wider block">Registration Fee</span><span class="font-bold text-[#2459A9] block">{$priceLabel}</span></div>
                    </div>
                  </div>
                </div>
                <div class="hero-event-form w-full">
                  <div id="register" class="scroll-mt-28 sm:scroll-mt-32 rounded-2xl sm:rounded-3xl bg-white border border-[#D0E4FA] shadow-[0_16px_48px_rgba(16,42,86,0.08)] p-6 sm:p-7 lg:p-8 text-left relative overflow-hidden">
                    <div class="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#102A56] via-[#2459A9] to-[#70BDFF]"></div>
{$registrationCardContent}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section id="about-event" class="py-16 sm:py-24 bg-white border-b border-[#D0E4FA]">
            <div class="max-w-5xl mx-auto px-6 sm:px-8 text-left space-y-8">
              <div data-reveal="fade-up" class="space-y-3 max-w-3xl">
                <div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">{$awEyebrow}</span></div>
                <h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-[#102A56] tracking-tight">{$awHeading}</h2>
              </div>
              <div data-reveal="fade-up" class="p-7 sm:p-10 rounded-3xl bg-[#F7FAFE] border border-[#D0E4FA] shadow-sm">
                <div class="event-rich-content font-body-editorial text-sm sm:text-base text-[#475569] leading-relaxed">{$aboutHtml}</div>
                {$benefitsGridHtml}
              </div>
            </div>
          </section>

{$learningSection}
{$relevanceSection}

          <section id="about-speaker" class="py-16 sm:py-24 bg-white border-b border-[#D0E4FA]">
            <div class="max-w-6xl mx-auto px-6 sm:px-8">
              <div class="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
                <div class="lg:col-span-5 flex justify-center order-2 lg:order-1">
                  <div data-reveal="fade-up">
                    <div class="relative w-full max-w-[380px] card-lift-hover">
                      <div class="absolute inset-0 rounded-3xl bg-[#102A56] -rotate-2 scale-95 shadow-xl -z-10"></div>
                      <div class="rounded-3xl overflow-hidden shadow-2xl border border-[#D0E4FA] bg-white">
                        <img alt="{$speakerName}" class="w-full h-auto object-cover card-zoom-img" loading="lazy" src="{$speakerImg}">
                        <div class="p-5 bg-gradient-to-t from-[#102A56] via-[#102A56]/95 to-[#102A56] text-white text-left font-anek">
                          <span class="text-[11px] uppercase tracking-wider text-[#70BDFF] font-semibold block">{$speakerSub}</span>
                          <h3 class="text-lg font-bold text-white">{$speakerName}</h3>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <div class="lg:col-span-7 space-y-5 text-left order-1 lg:order-2">
                  <div data-reveal="fade-up">
                    <div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">{$speakerEyebrow}</span></div>
                    <h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-[#102A56] tracking-tight mt-4">{$speakerPrefix}<span class="text-[#2459A9]">{$speakerHighlight}</span></h2>
                    <div class="space-y-3.5 font-body-editorial text-sm sm:text-base text-[#64748B] leading-relaxed mt-4">{$speakerParasHtml}</div>
                    <div class="p-5 rounded-2xl bg-[#F7FAFE] border border-[#D0E4FA] mt-6">
                      <blockquote class="font-serif italic text-base sm:text-lg text-[#102A56] leading-snug">"{$speakerQuote}"</blockquote>
                      <p class="font-anek text-xs font-semibold text-[#2459A9] uppercase tracking-wider mt-2">— {$speakerName}</p>
                    </div>
                    {$speakerBtnHtml}
                  </div>
                </div>
              </div>
            </div>
          </section>

{$testimonialsSection}
{$faqSection}

          <section id="final-cta" class="py-20 sm:py-28 bg-gradient-to-b from-[#102A56] via-[#0E244B] to-[#0A1B38] text-white text-center relative overflow-hidden">
            <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[550px] h-[550px] bg-[#70BDFF]/10 rounded-full blur-3xl pointer-events-none animate-ambient-drift"></div>
            <div class="max-w-3xl mx-auto px-6 sm:px-8 relative z-10 space-y-6">
              <div data-reveal="fade-up">{$finalSectionInner}</div>
            </div>
          </section>
        </div>
{$stickyBar}
      </main>
{$globalFooter}
    </div>
    <script>
      window.__EVENT_CONFIG__ = {$clientConfigJson};
    </script>
    <script type="module" src="/js/main.js"></script>
    <script type="module" src="/js/scroll-reveal.js"></script>
    <script type="module" src="/js/video-modal.js"></script>
    <script type="module" src="/events/js/dynamic-event-registration.js"></script>
  </body>
</html>
HTML;
}

function ev_whatsapp_svg($cls = 'w-5 h-5 fill-current shrink-0') {
    return '<svg class="' . ev_h($cls) . '" viewBox="0 0 24 24" aria-hidden="true"><path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/></svg>';
}

function ev_zoom_video_svg($cls = 'w-4 h-4 shrink-0') {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="' . ev_h($cls) . '" aria-hidden="true"><path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/></svg>';
}

function ev_build_google_calendar_href($event) {
    $toUtc = function ($iso, $fallbackHrs) {
        $ts = $iso ? strtotime((string) $iso) : false;
        if ($ts === false) $ts = time() + (int) ($fallbackHrs * 3600);
        return gmdate('Ymd\THis\Z', $ts);
    };
    $zoom = $event['zoom'] ?? [];
    $lines = array_filter([
        ($event['title'] ?? 'Live Event') . ' — ' . ($event['format'] ?? 'Live Online Session') . ' with Raagesh Ambattu',
        !empty($zoom['registrationUrl']) ? 'Zoom Registration: ' . $zoom['registrationUrl'] : '',
        !empty($zoom['meetingId']) ? 'Meeting ID: ' . $zoom['meetingId'] : '',
        !empty($zoom['passcode']) ? 'Passcode: ' . $zoom['passcode'] : '',
        !empty($zoom['whatsappCommunityUrl']) ? 'WhatsApp Community: ' . $zoom['whatsappCommunityUrl'] : '',
    ]);
    $loc = !empty($zoom['meetingId']) ? 'Zoom Live Webinar (Meeting ID: ' . $zoom['meetingId'] . ')' : ($event['format'] ?? 'Live Online Webinar');
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' . rawurlencode((string) ($event['title'] ?? 'Live Event'))
        . '&dates=' . $toUtc($event['startDateISO'] ?? '', 24) . '/' . $toUtc($event['endDateISO'] ?? '', 25.5)
        . '&details=' . rawurlencode(implode("\n", $lines))
        . '&location=' . rawurlencode($loc);
}

function ev_render_thank_you_html($event, $isPreview = false) {
    $slug = $event['slug'] ?? 'event';
    $canonical = 'https://raageshambattu.com/events/' . $slug . '/thank-you';
    $ogImgPath = $event['seo']['ogImage'] ?? ($event['cardImage'] ?? ($event['bannerImage'] ?? '/images/events/hooponopono-webinar-event.webp'));
    $fullOgImg = strpos($ogImgPath, 'http') === 0 ? $ogImgPath : 'https://raageshambattu.com' . $ogImgPath;
    $zoom = $event['zoom'] ?? [];
    $clientCfg = ev_build_client_config($event, true);

    $hasZoomUrl = !empty($zoom['registrationUrl']);
    $hasZoomCreds = !empty($zoom['meetingId']) || !empty($zoom['passcode']);
    $hasWa = !empty($zoom['whatsappCommunityUrl']);
    $redirSecs = (int) ($zoom['autoRedirectSeconds'] ?? 10);
    $showAutoRedir = $hasZoomUrl && $redirSecs > 0;

    $androidGuard = ev_android_guard();
    $trackingHead = ev_tracking_head();
    $globalHeader = ev_global_header(false);
    $globalFooter = ev_global_footer();
    $previewBanner = $isPreview ? '<div class="bg-[#102A56] text-white text-center py-2 px-4 font-anek text-xs font-semibold">PREVIEW MODE — THANK YOU PAGE</div>' : '';

    $redirBar = $showAutoRedir
        ? '<div id="zoom-redirect-bar" class="rounded-2xl bg-gradient-to-r from-[#E6F2FF] via-white to-[#E6F2FF] border border-[#70BDFF]/50 p-3 sm:p-3.5 shadow-sm text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"><div class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-full bg-[#2459A9] animate-ping shrink-0"></span><div class="font-anek text-xs sm:text-sm text-[#102A56]"><span class="font-semibold">Auto-redirecting to Zoom registration in</span><span id="zoom-redirect-countdown" class="font-mono font-bold text-sm sm:text-base text-[#2459A9] mx-1">' . $redirSecs . '</span><span>seconds...</span></div></div><div class="flex items-center gap-2.5 self-end sm:self-auto shrink-0 font-anek"><a id="btn-redirect-now" href="' . ev_h($zoom['registrationUrl']) . '" target="_blank" rel="noopener noreferrer" class="px-3.5 py-1.5 rounded-xl bg-[#2459A9] hover:bg-[#102A56] text-white text-xs font-bold tracking-wide transition-all shadow-sm">Go to Zoom Now</a><button id="btn-cancel-zoom-redirect" type="button" class="text-xs text-[#64748B] hover:text-[#102A56] underline cursor-pointer">Stay on page</button></div></div>'
        : '';

    $mobileDualBar = '';
    if ($hasWa || $hasZoomUrl) {
        $mCols = ($hasWa && $hasZoomUrl) ? 'sm:grid-cols-2' : '';
        $mWa = $hasWa ? '<a id="btn-join-whatsapp-top" href="' . ev_h($zoom['whatsappCommunityUrl']) . '" target="_blank" rel="noopener noreferrer" class="font-anek w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl btn-whatsapp font-bold text-xs tracking-normal shadow-md shadow-emerald-500/20 active:scale-[0.98] transition-all btn-premium">' . ev_whatsapp_svg('w-4 h-4 fill-current shrink-0') . '<span>Step 1: Join WhatsApp Community</span></a>' : '';
        $mZoom = $hasZoomUrl ? '<a id="btn-register-zoom-top" href="' . ev_h($zoom['registrationUrl']) . '" target="_blank" rel="noopener noreferrer" class="font-anek w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl btn-zoom font-bold text-xs tracking-normal shadow-md shadow-[#2459A9]/20 active:scale-[0.98] transition-all btn-premium">' . ev_zoom_video_svg('w-3.5 h-3.5 shrink-0') . '<span>' . ($hasWa ? 'Step 2: Register on Zoom Pass' : 'Complete Zoom Registration') . '</span></a>' : '';
        $mobileDualBar = '<div class="md:hidden grid grid-cols-1 ' . $mCols . ' gap-2.5 pt-0.5">' . $mWa . $mZoom . '</div>';
    }

    $checkLi = '<svg class="w-4 h-4 text-emerald-600 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clip-rule="evenodd"/></svg>';
    $copyIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-3 h-3" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>';

    $waBox = $hasWa
        ? '<div class="rounded-3xl bg-gradient-to-b from-[#F0FDF4] to-white border-2 border-emerald-400/80 p-6 sm:p-8 shadow-md hover:shadow-xl transition-all duration-300 flex flex-col justify-between card-lift-hover relative overflow-hidden group"><div class="absolute -top-12 -right-12 w-36 h-36 bg-emerald-400/10 rounded-full blur-2xl pointer-events-none"></div><div class="space-y-3.5 relative z-10"><div class="flex items-center justify-between gap-3"><span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-800 border border-emerald-500/30 font-anek text-[11px] font-bold tracking-wider uppercase"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>STEP 1 — CRITICAL</span><span class="font-anek text-xs font-semibold text-emerald-700">VIP Access</span></div><div class="space-y-1"><h2 class="font-editorial-heading text-xl sm:text-2xl font-bold text-[#102A56] group-hover:text-emerald-800 transition-colors">Join the Official WhatsApp Community</h2><p class="font-body-editorial text-xs sm:text-sm text-[#475569] leading-relaxed">Never miss the live session. Receive instant reminders, direct join links, and updates for ' . ev_h($event['title'] ?? '') . ' directly on WhatsApp.</p></div><ul class="space-y-1.5 pt-1 font-anek text-xs sm:text-[13px] text-[#334155]"><li class="flex items-center gap-2">' . $checkLi . '<span>Direct Zoom join link sent before session start</span></li><li class="flex items-center gap-2">' . $checkLi . '<span>Session materials &amp; cohort updates</span></li><li class="flex items-center gap-2">' . $checkLi . '<span>Announcements only • Private &amp; spam-free</span></li></ul></div><div class="pt-5 mt-4 border-t border-emerald-200/60 space-y-2 relative z-10"><a id="btn-join-whatsapp" href="' . ev_h($zoom['whatsappCommunityUrl']) . '" target="_blank" rel="noopener noreferrer" class="font-anek w-full inline-flex items-center justify-center gap-2.5 py-3.5 px-6 rounded-xl btn-whatsapp font-bold text-sm tracking-normal shadow-lg shadow-emerald-500/25 transition-all btn-premium">' . ev_whatsapp_svg() . '<span>Join WhatsApp Community</span></a><p class="font-anek text-[11px] text-center text-[#64748B]">Clicking opens WhatsApp in a secure new tab</p></div></div>'
        : '';

    $zoomBox = '';
    if ($hasZoomUrl || $hasZoomCreds) {
        $credsHtml = '';
        if ($hasZoomCreds) {
            $midHtml = !empty($zoom['meetingId']) ? '<div class="flex items-center justify-between gap-2 text-xs"><span class="font-anek text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">Meeting ID</span><div class="flex items-center gap-2"><span id="text-meeting-id" class="font-mono font-bold text-sm text-[#102A56]">' . ev_h($zoom['meetingId']) . '</span><button id="btn-copy-meeting-id" type="button" data-copy-target="' . ev_h($zoom['meetingId']) . '" aria-label="Copy Meeting ID" class="font-anek copy-credential-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F7FAFE] hover:bg-[#E6F2FF] text-[#2459A9] border border-[#D0E4FA] text-xs font-semibold transition-all cursor-pointer">' . $copyIcon . '<span class="copy-label copy-text">Copy</span></button></div></div>' : '';
            $passHtml = !empty($zoom['passcode']) ? '<div class="border-t border-[#D0E4FA]/60 pt-1.5 flex items-center justify-between gap-2 text-xs"><span class="font-anek text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">Passcode</span><div class="flex items-center gap-2"><span id="text-passcode" class="font-mono font-bold text-sm text-[#102A56]">' . ev_h($zoom['passcode']) . '</span><button id="btn-copy-passcode" type="button" data-copy-target="' . ev_h($zoom['passcode']) . '" aria-label="Copy Passcode" class="font-anek copy-credential-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F7FAFE] hover:bg-[#E6F2FF] text-[#2459A9] border border-[#D0E4FA] text-xs font-semibold transition-all cursor-pointer">' . $copyIcon . '<span class="copy-label copy-text">Copy</span></button></div></div>' : '';
            $credsHtml = '<div class="p-3 rounded-2xl bg-white border border-[#D0E4FA] space-y-2 shadow-sm">' . $midHtml . $passHtml . '</div>';
        }
        $zBtn = $hasZoomUrl ? '<div class="pt-5 mt-4 border-t border-[#D0E4FA]/80 space-y-2 relative z-10"><a id="btn-register-zoom" href="' . ev_h($zoom['registrationUrl']) . '" target="_blank" rel="noopener noreferrer" class="font-anek w-full inline-flex items-center justify-center gap-2.5 py-3.5 px-6 rounded-xl btn-zoom font-bold text-sm tracking-normal shadow-lg shadow-[#2459A9]/20 transition-all btn-premium">' . ev_zoom_video_svg() . '<span>Complete Zoom Registration</span></a><p class="font-anek text-[11px] text-center text-[#64748B]">Opens Zoom registration in a secure new tab</p></div>' : '';
        $zBadgeText = $hasWa ? 'STEP 2 — ACCESS PASS' : 'ZOOM ACCESS PASS';
        $zTitleText = $hasZoomUrl ? 'Pre-Register on Zoom &amp; Save Details' : 'Zoom Session Details';
        $zDescText = $hasZoomUrl ? 'Pre-register on Zoom to get your dedicated one-click participant link, or save your Meeting ID and Passcode below.' : 'Save your Meeting ID and Passcode below to join the session directly in your Zoom app.';
        $zoomBox = '<div class="rounded-3xl bg-gradient-to-b from-[#F0F7FF] to-white border-2 border-[#2459A9]/60 p-6 sm:p-8 shadow-md hover:shadow-xl transition-all duration-300 flex flex-col justify-between card-lift-hover relative overflow-hidden group"><div class="absolute -top-12 -right-12 w-36 h-36 bg-[#70BDFF]/15 rounded-full blur-2xl pointer-events-none"></div><div class="space-y-3.5 relative z-10"><div class="flex items-center justify-between gap-3"><span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#102A56]/10 text-[#102A56] border border-[#102A56]/20 font-anek text-[11px] font-bold tracking-wider uppercase">' . ev_zoom_video_svg('w-3.5 h-3.5 text-[#2459A9]') . $zBadgeText . '</span><span class="font-anek text-xs font-semibold text-[#2459A9]">Zoom Webinar</span></div><div class="space-y-1"><h2 class="font-editorial-heading text-xl sm:text-2xl font-bold text-[#102A56] group-hover:text-[#2459A9] transition-colors">' . $zTitleText . '</h2><p class="font-body-editorial text-xs sm:text-sm text-[#475569] leading-relaxed">' . $zDescText . '</p></div>' . $credsHtml . '</div>' . $zBtn . '</div>';
    }
    $gridCols = ($hasWa && ($hasZoomUrl || $hasZoomCreds)) ? 'md:grid-cols-2' : '';
    $boxesWrap = ($hasWa || $hasZoomUrl || $hasZoomCreds) ? '<div class="space-y-4"><div class="grid grid-cols-1 ' . $gridCols . ' gap-5 sm:gap-6 text-left items-stretch">' . $waBox . $zoomBox . '</div></div>' : '';

    $evTitle = ev_h($event['title'] ?? '');
    $tyHead = ev_h($zoom['thankYouHeadline'] ?? 'You’re In! Complete Your Joining Steps');
    $customSub = trim((string) ($zoom['thankYouSubheading'] ?? ''));
    $defaultSub = 'Thank you for registering for ' . ($event['title'] ?? '') . '.';
    $tySubHtml = ($customSub !== '' && $customSub !== $defaultSub)
        ? ev_h($customSub)
        : ('Thank you for registering for <strong class="text-[#102A56]">' . $evTitle . '</strong>.' . (($hasWa || $hasZoomUrl) ? ' Complete the access steps below:' : ''));

    $nextSteps = [];
    if ($hasWa) {
        $nextSteps[] = '<strong class="text-white">Join the Official WhatsApp Community:</strong> Confirm you are inside the group to receive the direct live join link, session updates, and reminder alerts before the broadcast.';
    }
    if ($hasZoomUrl || $hasZoomCreds) {
        $credsNoteParts = [];
        if (!empty($zoom['meetingId'])) $credsNoteParts[] = 'Meeting ID (<span class="font-mono text-[#70BDFF] font-bold">' . ev_h($zoom['meetingId']) . '</span>)';
        if (!empty($zoom['passcode'])) $credsNoteParts[] = 'Passcode (<span class="font-mono text-[#70BDFF] font-bold">' . ev_h($zoom['passcode']) . '</span>)';
        $credsStr = implode(' and ', $credsNoteParts);
        $nextSteps[] = '<strong class="text-white">Pre-Register on Zoom:</strong> ' . ($credsStr !== '' ? ('Save your ' . $credsStr . ($hasZoomUrl ? ', or pre-register to receive your direct attendee confirmation by email.' : '.')) : 'Complete your Zoom pre-registration to receive your direct attendee confirmation link by email.');
    }
    $nextSteps[] = '<strong class="text-white">Save the Date &amp; Attend Live:</strong> Add the event to your calendar and plan to join 10 minutes prior to ' . ev_h($event['timeDisplay'] ?? '') . ' ' . ev_h($event['timezone'] ?? 'IST') . ' on ' . ev_h($event['dateDisplay'] ?? '') . ' from a quiet space with a stable internet connection.';
    $nextStepsHtml = '';
    foreach ($nextSteps as $idx => $stepHtml) {
        $nextStepsHtml .= '<div class="flex items-start gap-3.5"><div class="w-6 h-6 rounded-full bg-[#70BDFF] text-[#102A56] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">' . ($idx + 1) . '</div><p class="font-body-editorial text-xs sm:text-sm text-[#E6F2FF] leading-relaxed">' . $stepHtml . '</p></div>';
    }

    $clientJson = ev_safe_json($clientCfg);
    $isPaidEv = !empty($clientCfg['isPaidEvent']);
    $payUrl = $clientCfg['paymentPageUrl'] ?? '';
    $payGatewayLbl = ($clientCfg['paymentGateway'] ?? '') === 'razorpay' ? 'Razorpay' : 'Online Payment';
    $payPriceLbl = ev_h($clientCfg['priceLabel'] ?? '');
    $payBadgeHtml = $isPaidEv
        ? '<span id="payment-status-badge" class="font-anek inline-block px-3.5 py-1 rounded-lg bg-amber-50 text-amber-800 text-xs font-semibold border border-amber-300">Payment Status: Pending Verification</span>'
        : '';
    $payBannerHtml = '';
    if ($isPaidEv) {
        $payDesc = $payUrl !== ''
            ? ('Your seat details are saved. Complete your ' . ev_h($payGatewayLbl) . ' payment to finalize confirmation. Payment status stays pending until verified via payment gateway confirmation.')
            : 'Your registration is saved. Payment checkout is being finalized by our team — your seat remains marked Pending until payment confirmation is verified.';
        $payCta = $payUrl !== ''
            ? '<a id="btn-complete-payment" href="' . ev_h($payUrl) . '" class="font-anek shrink-0 inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-[#102A56] hover:bg-[#2459A9] text-white text-xs font-bold uppercase tracking-wider transition-all shadow-sm">Complete Payment</a>'
            : '';
        $payBannerHtml = '<div id="payment-pending-banner" class="max-w-2xl mx-auto mt-3 rounded-2xl bg-amber-50/90 border border-amber-300/80 p-4 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm"><div class="space-y-1"><div class="font-anek text-xs font-bold uppercase tracking-wider text-amber-800">Payment Status: Pending (' . $payPriceLbl . ')</div><p class="font-body-editorial text-xs sm:text-sm text-[#475569]">' . $payDesc . '</p></div>' . $payCta . '</div>';
    }
    $canonicalUrl = ev_h($canonical);
    $d = ev_h($event['dateDisplay'] ?? '');
    $t = ev_h($event['timeDisplay'] ?? '');
    $tz = ev_h($event['timezone'] ?? 'IST');
    $ogFull = ev_h($fullOgImg);
    $dur = ev_h($event['duration'] ?? '90 Minutes');
    $lang = ev_h($event['language'] ?? 'Malayalam');
    $fmt = ev_h($event['format'] ?? 'Live Online Webinar');
    $gcalHref = ev_h(ev_build_google_calendar_href($event));

    return <<<HTML
<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/png" href="/assets/Logo/raagesh-ambattu.png" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
{$androidGuard}
    <title>Registration Confirmed | {$evTitle} — Raagesh Ambattu</title>
    <meta name="title" content="Registration Confirmed | {$evTitle} — Raagesh Ambattu" />
    <meta name="description" content="Your registration for {$evTitle} is confirmed. Add the session to your calendar and access joining instructions." />
    <meta name="robots" content="noindex, nofollow" />
    <meta name="theme-color" content="#102A56" />
    <link rel="canonical" href="{$canonicalUrl}" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="{$canonicalUrl}" />
    <meta property="og:title" content="Registration Confirmed | {$evTitle} — Raagesh Ambattu" />
    <meta property="og:description" content="Your registration is confirmed for {$d} at {$t} {$tz}." />
    <meta property="og:image" content="{$ogFull}" />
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
      <main class="flex-1">
        <div class="bg-[#F7FAFE] text-[#19263B] selection:bg-[#70BDFF] selection:text-[#102A56] min-h-screen pt-20 pb-16 sm:pt-28 sm:pb-24">
          <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5 sm:space-y-7 text-center">
            <div class="space-y-3">
              <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/15 text-emerald-800 border border-emerald-500/30 font-anek text-xs font-bold tracking-wider uppercase">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-check text-emerald-600 shrink-0" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="m16 9-5.5 5.5L8 12"></path></svg>
                <span>REGISTRATION CONFIRMED</span>
              </div>
              <h1 class="font-display-hero text-2xl sm:text-3xl lg:text-4xl font-bold text-[#102A56] tracking-tight leading-tight">{$tyHead}</h1>
              <p class="font-body-editorial text-xs sm:text-sm text-[#64748B] max-w-xl mx-auto leading-relaxed">{$tySubHtml}</p>
              <div id="registration-id-badge-container" class="pt-0.5 flex flex-wrap items-center justify-center gap-2">
                <span id="registration-id-badge" class="font-anek inline-block px-3.5 py-1 rounded-lg bg-[#E6F2FF] text-[#2459A9] text-xs font-mono font-semibold border border-[#70BDFF]/30">Registration Ref: Confirmed</span>
                {$payBadgeHtml}
              </div>
              {$payBannerHtml}
            </div>
{$redirBar}
{$mobileDualBar}
{$boxesWrap}
            <div class="rounded-3xl bg-white border border-[#D0E4FA] p-6 sm:p-8 lg:p-10 shadow-lg text-left space-y-5">
              <div class="border-b border-[#D0E4FA]/80 pb-4">
                <span class="font-anek text-xs font-bold tracking-wider uppercase text-[#2459A9] block mb-1">SESSION DETAILS</span>
                <h2 class="font-editorial-heading text-lg sm:text-2xl font-bold text-[#102A56]">{$evTitle}</h2>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 font-anek text-xs sm:text-sm">
                <div class="p-3.5 rounded-2xl bg-[#F7FAFE] border border-[#D0E4FA]/60 space-y-1"><span class="text-[11px] uppercase tracking-wider text-[#64748B] font-semibold flex items-center gap-1.5"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-calendar w-3.5 h-3.5 text-[#2459A9]" aria-hidden="true"><path d="M8 2v3"></path><path d="M16 2v3"></path><rect x="3" y="3" width="18" height="18" rx="2"></rect><path d="M3 9h18"></path></svg>Date</span><span class="font-bold text-[#102A56] text-sm block">{$d}</span></div>
                <div class="p-3.5 rounded-2xl bg-[#F7FAFE] border border-[#D0E4FA]/60 space-y-1"><span class="text-[11px] uppercase tracking-wider text-[#64748B] font-semibold flex items-center gap-1.5"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-clock w-3.5 h-3.5 text-[#2459A9]" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="M12 6v6l4 2"></path></svg>Time &amp; Duration</span><span class="font-bold text-[#102A56] text-sm block">{$t} {$tz} ({$dur})</span></div>
                <div class="p-3.5 rounded-2xl bg-[#F7FAFE] border border-[#D0E4FA]/60 space-y-1"><span class="text-[11px] uppercase tracking-wider text-[#64748B] font-semibold flex items-center gap-1.5"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-globe-2 w-3.5 h-3.5 text-[#2459A9]" aria-hidden="true"><path d="M21.54 15H17a2 2 0 0 0-2 2v4.54"></path><path d="M7 3.34V5a3 3 0 0 0 3 3a2 2 0 0 1 2 2c0 1.1.9 2 2 2a2 2 0 0 0 2-2c0-1.1.9-2 2-2h3.17"></path><path d="M11 21.95V18a2 2 0 0 0-2-2a2 2 0 0 1-2-2v-1a2 2 0 0 0-2-2H2.05"></path><circle cx="12" cy="12" r="10"></circle></svg>Language</span><span class="font-bold text-[#102A56] text-sm block">{$lang}</span></div>
                <div class="p-3.5 rounded-2xl bg-[#E6F2FF] border border-[#70BDFF]/40 space-y-1"><span class="text-[11px] uppercase tracking-wider text-[#2459A9] font-semibold flex items-center gap-1.5"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-3.5 h-3.5 text-[#2459A9]" aria-hidden="true"><path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/></svg>Format</span><span class="font-bold text-[#2459A9] text-sm block">{$fmt}</span></div>
              </div>
              <div class="pt-2 flex flex-wrap items-center gap-3">
                <a id="btn-google-calendar" href="{$gcalHref}" target="_blank" rel="noopener noreferrer" class="font-anek inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#102A56] hover:bg-[#2459A9] text-white text-xs font-semibold tracking-wide transition-colors"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-calendar w-3.5 h-3.5 text-[#70BDFF]" aria-hidden="true"><path d="M8 2v3"></path><path d="M16 2v3"></path><rect x="3" y="3" width="18" height="18" rx="2"></rect><path d="M3 9h18"></path></svg><span>Add to Google Calendar</span></a>
                <button id="btn-download-ics" type="button" class="font-anek inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F7FAFE] hover:bg-[#E6F2FF] text-[#102A56] border border-[#D0E4FA] text-xs font-semibold tracking-wide transition-colors cursor-pointer"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-download w-3.5 h-3.5 text-[#2459A9]" aria-hidden="true"><path d="M12 15V3"></path><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><path d="m7 10 5 5 5-5"></path></svg><span>Download iCal / Outlook (.ics)</span></button>
              </div>
            </div>
            <div class="rounded-3xl bg-[#102A56] text-white p-6 sm:p-8 lg:p-10 shadow-xl border border-[#2459A9] text-left space-y-5">
              <div class="space-y-1">
                <span class="font-anek text-xs font-bold tracking-wider uppercase text-[#70BDFF]">WHAT HAPPENS NEXT</span>
                <h3 class="font-editorial-heading text-lg sm:text-2xl font-bold text-white">Next Steps for Your Session</h3>
              </div>
              <div class="space-y-3.5">{$nextStepsHtml}</div>
            </div>
            <div class="pt-2 flex flex-wrap items-center justify-center gap-3.5">
              <a class="font-anek inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#2459A9] hover:bg-[#102A56] text-white font-semibold text-xs sm:text-sm transition-all shadow-md" href="/"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-house" aria-hidden="true"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"></path><path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path></svg><span>Return to Homepage</span></a>
              <a class="font-anek inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white hover:bg-[#F7FAFE] text-[#102A56] border border-[#D0E4FA] font-medium text-xs sm:text-sm transition-all" href="/events">Browse All Events</a>
              <a class="font-anek inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white hover:bg-[#F7FAFE] text-[#102A56] border border-[#D0E4FA] font-medium text-xs sm:text-sm transition-all" href="/contact"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-mail text-[#2459A9]" aria-hidden="true"><path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7"></path><rect x="2" y="4" width="20" height="16" rx="2"></rect></svg><span>Have Questions? Contact Support</span></a>
            </div>
          </div>
        </div>
      </main>
{$globalFooter}
    </div>
    <script>
      window.__EVENT_CONFIG__ = {$clientJson};
    </script>
    <script type="module" src="/js/main.js"></script>
    <script type="module" src="/js/scroll-reveal.js"></script>
    <script type="module" src="/events/js/dynamic-event-thank-you.js"></script>
  </body>
</html>
HTML;
}

function ev_render_listing_card($ev, $rootDir = null) {
    $resolvedRoot = $rootDir ?: dirname(__DIR__);
    $isComp = ($ev['status'] ?? '') === 'completed';
    $regCount = ev_get_reg_count($resolvedRoot, $ev);
    $avail = ev_check_reg_availability($ev, $regCount);
    $isClosed = empty($avail['isOpen']);
    $isOffline = ($ev['mode'] ?? 'Online') === 'Offline';
    $modeIndicator = $isOffline
        ? ('Offline' . (!empty($ev['location']) ? ' · ' . $ev['location'] : ''))
        : ('Online' . (!empty($ev['platform']) ? ' · ' . $ev['platform'] : ''));

    $statusPill = $isComp
        ? '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold bg-[#E6F2FF] text-[#102A56] border border-[#D0E4FA]">Completed</span>'
        : ($isClosed
            ? '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold bg-rose-50 text-rose-700 border border-rose-200">Registration Closed</span>'
            : '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>Registration Open</span>');
    $slug = ev_h($ev['slug'] ?? '');
    $title = ev_h($ev['title'] ?? '');
    $tagline = ev_h($ev['shortTagline'] ?? ($ev['subtitle'] ?? ''));
    $taglineHtml = $tagline !== '' ? '<p class="font-anek text-xs sm:text-sm font-semibold text-[#2459A9]">' . $tagline . '</p>' : '';
    $img = ev_h($ev['cardImage'] ?? ($ev['bannerImage'] ?? '/images/events/hooponopono-webinar-event.webp'));
    $desc = ev_h($ev['shortDescription'] ?? ($ev['description'] ?? ''));
    return '<div class="h-full"><article class="group rounded-3xl bg-white border border-[#D0E4FA] hover:border-[#2459A9] overflow-hidden shadow-sm card-lift-hover flex flex-col justify-between text-left h-full">'
        . '<div><a class="block relative aspect-[16/9] overflow-hidden bg-[#102A56]" aria-label="View event details for ' . $title . '" href="/events/' . $slug . '"><img alt="' . $title . '" class="w-full h-full object-cover object-center card-zoom-img" loading="lazy" src="' . $img . '"></a>'
        . '<div class="p-7 sm:p-8 space-y-4"><div class="flex flex-wrap items-center justify-between gap-2 font-anek text-xs">' . $statusPill . '<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F7FAFE] border border-[#D0E4FA] font-bold text-[#102A56]">' . ev_h($ev['eventType'] ?? 'Webinar') . ' · ' . ev_h($ev['mode'] ?? 'Online') . '</span></div>'
        . '<div class="space-y-1.5"><h3 class="font-card-title text-xl sm:text-2xl font-bold text-[#102A56] group-hover:text-[#2459A9] transition-colors leading-snug"><a class="hover:underline" href="/events/' . $slug . '">' . $title . '</a></h3>' . $taglineHtml . '</div>'
        . '<p class="font-body-editorial text-xs sm:text-sm text-[#475569] leading-relaxed">' . $desc . '</p>'
        . '<div class="pt-3 border-t border-[#D0E4FA]/60 space-y-2 font-anek text-xs text-[#64748B]">'
        . '<div class="flex items-center gap-2"><span>Date: <strong class="text-[#102A56] font-semibold">' . ev_h($ev['dateDisplay'] ?? '') . '</strong></span></div>'
        . '<div class="flex items-center gap-2"><span>Time: <strong class="text-[#102A56] font-semibold">' . ev_h($ev['timeShort'] ?? ($ev['timeDisplay'] ?? '')) . ' ' . ev_h($ev['timezone'] ?? 'IST') . ' (' . ev_h($ev['duration'] ?? '') . ')</strong></span></div>'
        . '<div class="flex items-center gap-2"><span>Mode: <strong class="text-[#102A56] font-semibold">' . ev_h($modeIndicator) . ' · ' . ev_h($ev['language'] ?? '') . '</strong></span></div></div></div></div>'
        . '<div class="p-7 sm:p-8 pt-0 border-t border-[#D0E4FA]/60 mt-4 flex items-center justify-between gap-4"><div><span class="font-anek text-[10px] uppercase tracking-wider text-[#64748B] block font-semibold">Registration Fee</span><span class="font-anek text-base font-bold text-[#102A56]">' . ev_h($ev['price']['label'] ?? '100% Free') . '</span></div>'
        . '<a class="font-anek inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl ' . (($isComp || $isClosed) ? 'bg-[#102A56] hover:bg-[#2459A9]' : 'bg-[#2459A9] hover:bg-[#102A56]') . ' text-white text-xs font-semibold tracking-wide btn-premium shadow-sm group/btn" href="/events/' . $slug . '"><span>' . (($isComp || $isClosed) ? 'View Details' : 'Register Now') . '</span>' . ev_arrow_svg('w-3.5 h-3.5 group-hover/btn:translate-x-1 transition-transform') . '</a></div></article></div>';
}

function ev_render_listing_html($allEvents, $rootDir = null) {
    $resolvedRoot = $rootDir ?: dirname(__DIR__);
    $publicEvents = array_values(array_filter($allEvents, function ($e) {
        $st = $e['status'] ?? '';
        $show = !isset($e['showOnListing']) || (bool) $e['showOnListing'];
        return ($st === 'published' || $st === 'completed') && $show;
    }));
    $featured = null;
    foreach ($publicEvents as $e) {
        if (!empty($e['featured']) && ($e['status'] ?? '') === 'published') { $featured = $e; break; }
    }
    if (!$featured) {
        foreach ($publicEvents as $e) {
            if (($e['status'] ?? '') === 'published') { $featured = $e; break; }
        }
    }
    if (!$featured && !empty($publicEvents)) $featured = $publicEvents[0];

    $upcoming = array_values(array_filter($publicEvents, fn($e) => ($e['status'] ?? '') !== 'completed'));
    $completed = array_values(array_filter($publicEvents, fn($e) => ($e['status'] ?? '') === 'completed'));

    $featuredBlock = '';
    if ($featured) {
        $fAvail = ev_check_reg_availability($featured, ev_get_reg_count($resolvedRoot, $featured));
        $fIsClosed = empty($fAvail['isOpen']);
        $fIsComp = ($featured['status'] ?? '') === 'completed';
        $fOffline = ($featured['mode'] ?? 'Online') === 'Offline';
        $fModeLabel = $fOffline
            ? ('Offline' . (!empty($featured['location']) ? ' · ' . $featured['location'] : ''))
            : ('Online' . (!empty($featured['platform']) ? ' · ' . $featured['platform'] : ''));
        $fStatusBadge = $fIsComp
            ? 'COMPLETED'
            : ($fIsClosed ? 'REGISTRATION CLOSED' : 'REGISTRATION OPEN');
        $fCtaLabel = ($fIsComp || $fIsClosed) ? 'View Details' : 'Register Now';
        $featuredBlock = '<section class="py-12 sm:py-16 bg-gradient-to-br from-[#102A56] via-[#173972] to-[#0E244B] text-white relative overflow-hidden border-y border-[#2459A9]/40"><div class="max-w-7xl mx-auto px-6 sm:px-8 relative z-10"><div data-reveal="fade-up"><div class="rounded-3xl bg-white/5 border border-white/15 backdrop-blur-md p-6 sm:p-10 shadow-2xl"><div class="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center text-left"><div class="lg:col-span-5"><a class="block relative rounded-2xl overflow-hidden shadow-xl aspect-[16/10] border border-white/15 group" href="/events/' . ev_h($featured['slug']) . '"><img alt="' . ev_h($featured['title']) . '" class="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500" loading="lazy" src="' . ev_h($featured['cardImage'] ?? $featured['bannerImage']) . '"><div class="absolute top-3 left-3"><span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full ' . ($fIsClosed ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-emerald-500 text-white') . ' font-anek text-xs font-bold shadow-md">' . $fStatusBadge . '</span></div></a></div><div class="lg:col-span-7 space-y-5"><div class="flex flex-wrap items-center gap-2 font-anek text-xs"><span class="px-3 py-1 rounded-full bg-[#70BDFF]/20 text-[#70BDFF] border border-[#70BDFF]/30 font-semibold">' . ev_h($featured['eventType'] ?? 'Webinar') . ' · ' . ev_h($fModeLabel) . '</span><span class="text-[#E6F2FF]/80 font-medium">' . ev_h($featured['dateDisplay'] ?? '') . ' · ' . ev_h($featured['timeShort'] ?? ($featured['timeDisplay'] ?? '')) . ' ' . ev_h($featured['timezone'] ?? 'IST') . ' · ' . ev_h($featured['price']['label'] ?? '100% Free') . '</span></div><h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-white leading-tight">' . ev_h($featured['title']) . '</h2><p class="font-body-editorial text-sm sm:text-base text-[#E6F2FF]/85 leading-relaxed">' . ev_h($featured['shortTagline'] ?? ($featured['shortDescription'] ?? $featured['description'])) . '</p><div class="pt-2 flex flex-wrap items-center gap-4"><a class="font-anek inline-flex items-center gap-2 px-8 py-3.5 sm:py-4 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] font-bold text-sm tracking-wide shadow-lg shadow-[#70BDFF]/20 btn-premium group" href="/events/' . ev_h($featured['slug']) . '"><span>' . $fCtaLabel . '</span>' . ev_arrow_svg() . '</a><span class="font-anek text-xs text-[#E6F2FF]/70">' . ev_h($featured['accessNote'] ?? '') . '</span></div></div></div></div></div></div></section>';
    }

    $upcomingHtml = !empty($upcoming)
        ? implode("\n", array_map(fn($e) => ev_render_listing_card($e, $resolvedRoot), $upcoming))
        : '<div class="lg:col-span-2 rounded-3xl bg-white border border-[#D0E4FA] p-10 text-center space-y-3"><h3 class="font-card-title text-xl font-bold text-[#102A56]">New Live Sessions Coming Soon</h3><p class="font-body-editorial text-sm text-[#64748B]">Join our priority notification list below to receive upcoming event dates and Zoom links first.</p></div>';

    $completedSectionHtml = '';
    if (!empty($completed)) {
        $completedSectionHtml = '<section class="py-16 sm:py-24 bg-white border-b border-[#D0E4FA]"><div class="max-w-7xl mx-auto px-6 sm:px-8 space-y-10"><div data-reveal="fade-up"><div class="text-left space-y-2.5 max-w-2xl"><div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">Past Editions</span></div><h2 class="font-editorial-heading text-3xl sm:text-4xl font-bold text-[#102A56] tracking-tight">Completed Sessions</h2><p class="font-body-editorial text-sm sm:text-base text-[#64748B]">Archive of recently conducted masterclasses and guided healing workshops.</p></div></div><div data-stagger="100" class="grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">' . implode("\n", array_map(fn($e) => ev_render_listing_card($e, $resolvedRoot), $completed)) . '</div></div></section>';
    }

    $ctaLink = $featured ? ('/events/' . ev_h($featured['slug'])) : '/contact?subject=Priority-Event-Alerts';
    $listingFaqs = [
        ["Are Raagesh Ambattu's live webinars free to attend?", 'Many introductory masterclasses—including Chakra Awareness and introductory EFT workshops—are completely free as community initiatives. Paid intensives clearly display their fee on the event page.'],
        ['What platform is used and how will I receive joining instructions?', 'All live sessions are hosted interactively via Zoom. Immediately after registering, you are redirected to the confirmation page and joining details are shared via email and WhatsApp prior to the session.'],
        ['Do I need previous background in meditation or energy work?', 'No prior experience is required. Sessions are structured for beginners as well as practitioners seeking practical emotional clarity, nervous-system regulation, and grounded daily tools.'],
        ['What language will the sessions be delivered in?', 'Live sessions are primarily delivered in Malayalam or English depending on the cohort, and the exact language is always listed clearly on every event card and detail page.'],
    ];
    $faqCards = '';
    foreach ($listingFaqs as $i => $f) {
        $exp = $i === 0 ? 'true' : 'false';
        $hid = $i === 0 ? '' : 'hidden ';
        $rot = $i === 0 ? 'rotate-180' : '';
        $faqCards .= '<div data-faq-item class="rounded-2xl border border-[#D0E4FA] bg-white overflow-hidden transition-colors shadow-sm card-lift-hover"><button type="button" data-faq-trigger aria-expanded="' . $exp . '" class="w-full p-5 sm:p-6 text-left flex items-center justify-between gap-4 font-card-title text-base sm:text-lg font-bold text-[#102A56] hover:text-[#2459A9] transition-colors focus:outline-none cursor-pointer"><span>' . ev_h($f[0]) . '</span><svg data-faq-icon xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-down w-5 h-5 text-[#2459A9] transform transition-transform duration-200 shrink-0 ' . $rot . '" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg></button><div data-faq-content class="' . $hid . 'px-5 sm:px-6 pb-5 sm:pb-6 pt-0 font-body-editorial text-sm text-[#475569] leading-relaxed border-t border-[#D0E4FA]/50">' . ev_h($f[1]) . '</div></div>';
    }

    $listingFaqSection = '<section class="py-20 sm:py-24 bg-[#F7FAFE] border-b border-[#D0E4FA]"><div class="max-w-4xl mx-auto px-6 sm:px-8 text-left space-y-10"><div data-reveal="fade-up"><div class="space-y-2"><div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">Got Questions?</span></div><h2 class="font-editorial-heading text-2xl sm:text-3xl font-bold text-[#102A56] tracking-tight">Frequently Asked Questions About Live Sessions</h2></div></div><div class="space-y-3.5">' . $faqCards . '</div><div class="pt-2 text-center sm:text-left flex flex-wrap items-center gap-4"><a class="font-anek px-6 py-3 rounded-xl bg-[#2459A9] hover:bg-[#102A56] text-white font-semibold text-xs tracking-normal shadow-sm btn-premium" href="' . $ctaLink . '">Reserve Webinar Spot</a><a class="font-anek text-xs text-[#2459A9] hover:underline font-semibold" href="/contact">Have a specific question? Contact us →</a></div></div></section>';

    $androidGuard = ev_android_guard();
    $trackingHead = ev_tracking_head();
    $globalHeader = ev_global_header(true);
    $globalFooter = ev_global_footer();

    return <<<HTML
<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/png" href="/assets/Logo/raagesh-ambattu.png" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
{$androidGuard}
    <title>Upcoming Live Events &amp; Webinars | Raagesh Ambattu — The Inner Awakener</title>
    <meta name="title" content="Upcoming Live Events & Webinars | Raagesh Ambattu — The Inner Awakener" />
    <meta name="description" content="Explore Raagesh Ambattu's live online webinars, healing workshops, and conscious transformation events on emotional healing, chakra awareness, and manifestation." />
    <meta name="robots" content="index, follow" />
    <meta name="theme-color" content="#102A56" />
    <link rel="canonical" href="https://raageshambattu.com/events" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" media="print" onload="this.media='all'" />
    <noscript><link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" /></noscript>
    <link rel="stylesheet" href="/css/main.css" />
{$trackingHead}
  </head>
  <body class="bg-[#F7FAFE] text-[#19263B] antialiased selection:bg-[#70BDFF] selection:text-[#102A56]">
    <div class="flex flex-col min-h-screen bg-[#F7FAFE] text-[#19263B] antialiased">
{$globalHeader}
      <main class="flex-1">
        <div class="overflow-hidden bg-[#F7FAFE] text-[#19263B]">
          <section class="relative pt-32 pb-20 sm:pt-40 sm:pb-24 bg-white border-b border-[#D0E4FA] overflow-hidden text-left">
            <div class="max-w-7xl mx-auto px-6 sm:px-8 relative z-10"><div class="max-w-3xl space-y-5"><div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#E6F2FF] border border-[#70BDFF]/40 text-[#2459A9] font-anek text-xs font-semibold tracking-wide"><span class="w-1.5 h-1.5 rounded-full bg-[#2459A9] animate-pulse"></span><span>Live Gatherings &amp; Masterclasses</span></div><h1 class="font-display-hero text-4xl sm:text-5xl lg:text-6xl font-bold text-[#102A56] tracking-tight leading-[1.12]">Upcoming Live <span class="text-[#2459A9]">Transformations</span></h1><p class="font-body-editorial text-base sm:text-lg text-[#475569] leading-relaxed max-w-2xl">Interactive webinars, guided energetic healings, and practical subconscious reprogramming sessions led directly by Raagesh Ambattu.</p></div></div>
          </section>
{$featuredBlock}
          <section class="py-20 sm:py-28 bg-[#F7FAFE] border-b border-[#D0E4FA]">
            <div class="max-w-7xl mx-auto px-6 sm:px-8 space-y-10">
              <div data-reveal="fade-up"><div class="text-left space-y-2.5 max-w-2xl"><div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">Learning Calendar</span></div><h2 class="font-editorial-heading text-3xl sm:text-4xl font-bold text-[#102A56] tracking-tight">Scheduled Live Sessions</h2><p class="font-body-editorial text-sm sm:text-base text-[#64748B]">Confirmed dates for upcoming and recent live masterclasses with Raagesh Ambattu.</p></div></div>
              <div data-stagger="100" class="grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">{$upcomingHtml}</div>
            </div>
          </section>
{$completedSectionHtml}
{$listingFaqSection}
          <section class="py-24 sm:py-32 bg-gradient-to-b from-[#102A56] via-[#143568] to-[#0A1B38] text-white relative overflow-hidden text-center">
            <div class="max-w-4xl mx-auto px-6 sm:px-8 relative z-10 space-y-8"><div data-reveal="fade-up"><div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#70BDFF]/20 text-[#70BDFF] border border-[#70BDFF]/30 font-anek text-xs font-semibold tracking-wide"><span>CONTINUOUS INNER EVOLUTION</span></div><h2 class="font-editorial-heading text-3xl sm:text-4xl lg:text-5xl font-bold text-white tracking-tight mt-4">Find the Experience That Matches Your Current Chapter</h2><p class="font-body-editorial text-base sm:text-lg text-[#E6F2FF]/85 max-w-2xl mx-auto leading-relaxed mt-4">Reserve your spot for an upcoming live workshop or join our priority alert list to stay informed when new healing intensives open.</p><div class="pt-6 flex flex-col sm:flex-row items-center justify-center gap-4"><a class="font-anek inline-flex items-center gap-2 px-8 py-4 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] font-bold text-sm tracking-wide shadow-xl btn-premium w-full sm:w-auto justify-center" href="{$ctaLink}"><span>Reserve Upcoming Spot</span></a><a class="font-anek inline-flex items-center gap-2 px-8 py-4 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-semibold text-sm tracking-wide w-full sm:w-auto justify-center transition-colors" href="/contact?subject=Priority-Event-Alerts">Get Event Alerts</a></div></div></div>
          </section>
        </div>
      </main>
{$globalFooter}
    </div>
    <script type="module" src="/js/main.js"></script>
    <script type="module" src="/js/scroll-reveal.js"></script>
    <script type="module" src="/events/js/events-listing.js"></script>
  </body>
</html>
HTML;
}

function ev_safe_remove_dir($eventsDir, $slug) {
    $reserved = ['admin', 'js', 'api', 'preview', 'uploads', 'assets'];
    if (!$slug || !preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $slug) || in_array($slug, $reserved, true)) return;
    $target = $eventsDir . '/' . $slug;
    if (!is_dir($target)) return;
    foreach ([$target . '/thank-you/index.html', $target . '/index.html'] as $f) {
        if (file_exists($f)) @unlink($f);
    }
    if (is_dir($target . '/thank-you')) @rmdir($target . '/thank-you');
    @rmdir($target);
}

function ev_sync_sitemap_xml($rootDir, $allEvents) {
    $sitemapPath = $rootDir . '/sitemap.xml';
    if (!file_exists($sitemapPath)) return;
    $raw = (string) file_get_contents($sitemapPath);
    if (!preg_match_all('/<url>[\s\S]*?<\/url>/', $raw, $matches)) return;
    $nonEvent = [];
    foreach ($matches[0] as $block) {
        if (strpos($block, 'https://raageshambattu.com/events/') === false) {
            $nonEvent[] = '  ' . trim($block);
        }
    }
    $today = gmdate('Y-m-d');
    $evUrls = [];
    foreach ($allEvents as $ev) {
        $st = $ev['status'] ?? 'draft';
        if ($st !== 'published' && $st !== 'completed') continue;
        $slug = ev_h($ev['slug'] ?? '');
        $lastmod = substr((string) ($ev['updatedAt'] ?? $today), 0, 10);
        $evUrls[] = "  <url>\n    <loc>https://raageshambattu.com/events/{$slug}</loc>\n    <lastmod>{$lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.95</priority>\n  </url>";
    }
    $rebuilt = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n"
        . implode("\n", array_merge($nonEvent, $evUrls))
        . "\n</urlset>\n";
    @file_put_contents($sitemapPath, $rebuilt);
}

function ev_sync_to_disk($rootDir, $events, $prevSlug = null, $deletedSlug = null, $targetSlug = null, $listingOnly = false) {
    $eventsDir = $rootDir . '/events';
    $reserved = ['admin', 'js', 'api', 'preview', 'uploads', 'assets'];
    if ($prevSlug) {
        $found = false;
        foreach ($events as $e) { if (($e['slug'] ?? '') === $prevSlug) { $found = true; break; } }
        if (!$found) ev_safe_remove_dir($eventsDir, $prevSlug);
    }
    if ($deletedSlug) ev_safe_remove_dir($eventsDir, $deletedSlug);

    foreach ($events as $ev) {
        $slug = $ev['slug'] ?? '';
        if (!$slug || !preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $slug) || in_array($slug, $reserved, true)) continue;
        if ($listingOnly) continue;
        if ($targetSlug && $slug !== $targetSlug) continue;
        $st = $ev['status'] ?? 'draft';
        if ($st === 'published' || $st === 'completed') {
            if (!empty($ev['preserveStaticHtml'])) continue;
            $dir = $eventsDir . '/' . $slug;
            $ty = $dir . '/thank-you';
            if (!is_dir($ty)) @mkdir($ty, 0755, true);
            @file_put_contents($dir . '/index.html', ev_render_landing_html($ev, false, $rootDir));
            @file_put_contents($ty . '/index.html', ev_render_thank_you_html($ev, false));
        } else {
            if (empty($ev['preserveStaticHtml'])) ev_safe_remove_dir($eventsDir, $slug);
        }
    }
    @file_put_contents($eventsDir . '/index.html', ev_render_listing_html($events, $rootDir));
    ev_sync_sitemap_xml($rootDir, $events);
}
