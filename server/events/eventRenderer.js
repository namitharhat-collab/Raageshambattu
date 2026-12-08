/**
 * Dynamic Event Page, Thank-You Page, Events Listing & Sitemap Renderer
 * Uses events/hooponopono-eft-healing/ and events/index.html as structural references,
 * reusing existing /css/main.css classes, global header/footer, Meta Pixel, Clarity, and SEO JSON-LD.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  RESERVED_SLUGS,
  SLUG_REGEX,
  evaluateRegistrationAvailability,
  isValidHttpUrl,
  sanitizeRichHtml,
} from './eventSchema.js';
import { getSharedContent } from './sharedContentStore.js';
import { getStoredRegistrations, writeFileResilient } from '../registrationHandler.js';
import { ROOT_DIR } from '../envLoader.js';

const EVENTS_DIR = path.join(ROOT_DIR, 'events');
const SITEMAP_PATH = path.join(ROOT_DIR, 'sitemap.xml');

export function escHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeJsonForScript(obj) {
  return JSON.stringify(obj, null, 2)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export function renderAndroidWebViewGuard() {
  return `    <!-- Android In-App WebView Bridge & PostMessage Error Guard -->
    <script>
      (function() {
        if (typeof window !== 'undefined') {
          var _origPostMessage = window.postMessage;
          if (typeof _origPostMessage === 'function') {
            window.postMessage = function() {
              try {
                return _origPostMessage.apply(window, arguments);
              } catch (err) {
                var m = err && err.message ? String(err.message) : '';
                if (m.indexOf('Java object is gone') !== -1 || m.indexOf('Error invoking postMessage') !== -1) {
                  return;
                }
                throw err;
              }
            };
          }
          window.addEventListener('error', function(e) {
            var msg = (e && e.message) ? String(e.message) : '';
            if (
              msg.indexOf('Java object is gone') !== -1 ||
              msg.indexOf('Error invoking postMessage') !== -1 ||
              msg === 'Script error.'
            ) {
              if (e && e.stopImmediatePropagation) e.stopImmediatePropagation();
              if (e && e.preventDefault) e.preventDefault();
              return true;
            }
          }, true);
        }
      })();
    </script>`;
}

export function renderTrackingHead() {
  return `    <!-- Meta Pixel Code -->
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
    <noscript><img height="1" width="1" style="display:none"
    src="https://www.facebook.com/tr?id=1420805400120525&ev=PageView&noscript=1" alt=""
    /></noscript>
    <!-- End Meta Pixel Code -->

    <!-- Microsoft Clarity -->
    <script type="text/javascript">
        (function(c,l,a,r,i,t,y){
            c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
            t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
            y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
        })(window, document, "clarity", "script", "yxjyf7fekj");
    </script>
    <!-- End Microsoft Clarity -->`;
}

export function renderGlobalHeader(activeSection = true) {
  const activeKey = activeSection === true ? 'events' : (activeSection === false ? 'none' : String(activeSection || 'none'));
  const navCls = (key) => activeKey === key
    ? 'text-[#2459A9] font-semibold'
    : 'text-[#19263B]/80 hover:text-[#2459A9]';
  const navBar = (key) => activeKey === key
    ? '<span class="absolute bottom-0 left-0 right-0 h-0.5 bg-[#70BDFF] rounded-full"></span>'
    : '<span class="absolute bottom-0 left-0 w-0 h-0.5 bg-[#70BDFF]/70 rounded-full transition-all duration-300 group-hover:w-full"></span>';
  const mobCls = (key) => activeKey === key
    ? 'text-[#2459A9] font-bold'
    : 'text-[#19263B] hover:text-[#2459A9]';

  const eventsNavClass = navCls('events');
  const eventsUnderline = navBar('events');
  const mobileEventsClass = mobCls('events');
  const resourcesNavClass = navCls('resources');
  const resourcesUnderline = navBar('resources');
  const mobileResourcesClass = mobCls('resources');

  return `      <!-- Global Website Header -->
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
              <a class="group font-anek text-[15px] font-medium tracking-normal transition-colors relative py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9] rounded-md ${eventsNavClass}" href="/events"><span>Events</span>${eventsUnderline}</a>
              <a class="group font-anek text-[15px] font-medium tracking-normal transition-colors relative py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9] rounded-md ${resourcesNavClass}" href="/resources"><span>Resources</span>${resourcesUnderline}</a>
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
              <a class="font-anek block text-lg font-medium tracking-normal transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9] rounded-md ${mobileEventsClass}" href="/events">Events</a>
              <a class="font-anek block text-lg font-medium tracking-normal transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9] rounded-md ${mobileResourcesClass}" href="/resources">Resources</a>
              <a class="font-anek block text-lg font-medium tracking-normal transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2459A9] rounded-md text-[#19263B] hover:text-[#2459A9]" href="/contact">Contact</a>
            </nav>
          </div>
          <div class="pt-6 border-t border-[#D0E4FA] space-y-4">
            <a class="btn-premium font-anek w-full block text-center py-3.5 px-4 rounded-xl bg-[#2459A9] text-white text-sm font-semibold tracking-normal shadow-md" href="/programs">Explore Programs</a>
            <p class="font-anek text-xs text-[#64748B] text-center">Subconscious Architecture &amp; Mentoring</p>
          </div>
        </div>
      </div>`;
}

export function renderGlobalFooter() {
  return `      <!-- Global Website Footer -->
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
                    <span>Let's Connect</span>
                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-right w-4 h-4 group-hover/btn:translate-x-1 transition-transform" aria-hidden="true"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>
                  </a>
                </div>
              </div>
            </div>
          </div>
          <div class="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 font-anek text-xs text-[#E6F2FF]/70">
            <div>© 2026 Raagesh Ambattu. All rights reserved.</div>
            <div class="flex items-center gap-6">
              <a class="hover:text-[#70BDFF] transition-colors" href="/privacy">Privacy Policy</a>
              <a class="hover:text-[#70BDFF] transition-colors" href="/terms">Terms &amp; Conditions</a>
              <a class="hover:text-[#70BDFF] transition-colors" href="/disclaimer">Disclaimer</a>
            </div>
          </div>
        </div>
      </footer>`;
}

function countRegistrationsForEvent(event, allRegistrations) {
  if (!event) return 0;
  const regs = Array.isArray(allRegistrations) ? allRegistrations : getStoredRegistrations();
  return regs.filter((r) => (r.eventId && r.eventId === event.id) || (r.eventSlug && r.eventSlug === event.slug)).length;
}

function buildEventSchemaGraph(event, availability) {
  const canonicalUrl = `https://raageshambattu.com/events/${event.slug}`;
  const isCompleted = event.status === 'completed';
  const isOffline = (event.mode || 'Online') === 'Offline';
  const avail = availability || evaluateRegistrationAvailability(event, 0);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Person',
        '@id': 'https://raageshambattu.com/#person',
        name: 'Raagesh Ambattu',
        jobTitle: 'The Inner Awakener & Transformation Guide',
        url: 'https://raageshambattu.com',
        image: 'https://raageshambattu.com/assets/Images/RAAGESH-AMBATTU-24-1.png',
        sameAs: ['https://www.linkedin.com/in/raagesh-ambattu-800039363/'],
        description: 'Raagesh Ambattu is a mentor, manifestation coach and inner transformation guide in Kerala.',
      },
      {
        '@type': 'WebSite',
        '@id': 'https://raageshambattu.com/#website',
        url: 'https://raageshambattu.com',
        name: 'Raagesh Ambattu — The Inner Awakener',
        publisher: { '@id': 'https://raageshambattu.com/#person' },
      },
      {
        '@type': 'Event',
        '@id': `${canonicalUrl}#event`,
        name: event.title,
        description: event.shortDescription || event.description,
        ...(event.startDateISO ? { startDate: event.startDateISO } : {}),
        ...(event.endDateISO ? { endDate: event.endDateISO } : {}),
        eventAttendanceMode: isOffline
          ? 'https://schema.org/OfflineEventAttendanceMode'
          : 'https://schema.org/OnlineEventAttendanceMode',
        eventStatus: isCompleted
          ? 'https://schema.org/EventCompleted'
          : 'https://schema.org/EventScheduled',
        location: isOffline
          ? {
              '@type': 'Place',
              name: event.location || 'Offline Venue',
              address: event.location || 'TBA',
            }
          : {
              '@type': 'VirtualLocation',
              url: canonicalUrl,
            },
        performer: { '@id': 'https://raageshambattu.com/#person' },
        offers: {
          '@type': 'Offer',
          price: String(event.price?.amount ?? 0),
          priceCurrency: event.price?.currency || 'INR',
          availability: avail.isOpen
            ? 'https://schema.org/InStock'
            : 'https://schema.org/SoldOut',
        },
      },
    ],
  };
}

function buildClientEventConfig(event, options = {}) {
  const { includeJoinCredentials = false, regCount = 0 } = options;
  const availability = evaluateRegistrationAvailability(event, regCount);
  const priceAmount = Number(event.price?.amount ?? 0);
  const paymentType = event.payment?.type === 'paid' || priceAmount > 0 ? 'paid' : 'free';
  const isPaidEvent = paymentType === 'paid';
  const paymentPageUrl = isPaidEvent && isValidHttpUrl(event.payment?.pageUrl) ? String(event.payment.pageUrl).trim() : '';
  const cfg = {
    eventId: event.id,
    eventSlug: event.slug,
    eventTitle: event.title,
    eventDate: event.dateDisplay,
    eventTime: `${event.timeDisplay} ${event.timezone || 'IST'}`.trim(),
    startDateISO: event.startDateISO || '',
    endDateISO: event.endDateISO || '',
    duration: event.duration || '90 Minutes',
    timezone: event.timezone || 'IST',
    language: event.language || 'Malayalam',
    format: event.format || 'Live Online Webinar',
    eventType: event.eventType || 'Webinar',
    mode: event.mode || 'Online',
    platform: event.platform || 'Zoom',
    location: event.location || '',
    category: event.category || '',
    priceAmount,
    priceCurrency: event.price?.currency || 'INR',
    priceLabel: event.price?.label || (isPaidEvent ? `₹${priceAmount}` : '100% Free'),
    isPaidEvent,
    paymentType,
    paymentGateway: isPaidEvent ? (event.payment?.gateway === 'other' ? 'other' : 'razorpay') : 'none',
    paymentPageUrl,
    paymentRedirectEnabled: isPaidEvent ? (event.payment?.redirectEnabled !== false) : false,
    status: event.status,
    registrationStatus: event.registrationStatus || 'open',
    registrationOpen: availability.isOpen,
    registrationClosedReason: availability.reason,
    hasCapacityLimit: Boolean(event.maxParticipants && Number(event.maxParticipants) > 0),
    hasDeadline: Boolean(event.registrationDeadline),
    showCity: event.registrationForm?.showCity !== false,
    showWhatsappConsent: event.registrationForm?.showWhatsappConsent !== false,
    redirectAfterRegistration: event.registrationForm?.redirectAfterRegistration !== false,
    targetSheet: event.registrationForm?.targetSheet || '',
    thankYouUrl: `/events/${event.slug}/thank-you`,
  };
  if (includeJoinCredentials) {
    cfg.zoomRegistrationUrl = event.zoom?.registrationUrl || '';
    cfg.zoomMeetingId = event.zoom?.meetingId || '';
    cfg.zoomPasscode = event.zoom?.passcode || '';
    cfg.whatsappCommunityUrl = event.zoom?.whatsappCommunityUrl || '';
    cfg.autoRedirectSeconds = event.zoom?.autoRedirectSeconds ?? 10;
  }
  return cfg;
}

export function renderCheckIconSvg(className = 'w-3.5 h-3.5 text-[#2459A9]') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-check lucide-check-circle-2 ${className}" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="m16 9-5.5 5.5L8 12"></path></svg>`;
}

export function renderArrowRightSvg(className = 'w-4 h-4 transform group-hover:translate-x-1 transition-transform') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-right ${className}" aria-hidden="true"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>`;
}

function renderWhatsAppIconSvg(className = 'w-5 h-5 fill-current shrink-0') {
  return `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true"><path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/></svg>`;
}

function renderZoomVideoIconSvg(className = 'w-4 h-4 shrink-0') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${className}" aria-hidden="true"><path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/></svg>`;
}

function buildGoogleCalendarHref(event) {
  const toUtc = (iso, fallbackHrs) => {
    const dt = iso ? new Date(iso) : new Date(Date.now() + fallbackHrs * 3600 * 1000);
    const valid = Number.isNaN(dt.getTime()) ? new Date(Date.now() + fallbackHrs * 3600 * 1000) : dt;
    return valid.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  };
  const zoom = event.zoom || {};
  const details = [
    `${event.title} — ${event.format || 'Live Online Session'} with Raagesh Ambattu`,
    zoom.registrationUrl ? `Zoom Registration: ${zoom.registrationUrl}` : '',
    zoom.meetingId ? `Meeting ID: ${zoom.meetingId}` : '',
    zoom.passcode ? `Passcode: ${zoom.passcode}` : '',
    zoom.whatsappCommunityUrl ? `WhatsApp Community: ${zoom.whatsappCommunityUrl}` : '',
  ].filter(Boolean).join('\n');
  const loc = zoom.meetingId ? `Zoom Live Webinar (Meeting ID: ${zoom.meetingId})` : (event.format || 'Live Online Webinar');
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(event.title || 'Live Event')}&dates=${toUtc(event.startDateISO, 24)}/${toUtc(event.endDateISO, 25.5)}&details=${encodeURIComponent(details)}&location=${encodeURIComponent(loc)}`;
}

/**
 * Render an individual dynamic event page matching /events/hooponopono-eft-healing/ structure.
 */
export function renderEventLandingHtml(event, options = {}) {
  const isPreview = Boolean(options.isPreview);
  const isCompleted = event.status === 'completed';
  const shared = options.sharedContent || getSharedContent();
  const speaker = shared.speaker || {};
  const sharedTestimonials = Array.isArray(shared.testimonials) ? shared.testimonials : [];
  const regCount = options.regCount !== undefined
    ? options.regCount
    : countRegistrationsForEvent(event, options.allRegistrations);
  const availability = evaluateRegistrationAvailability(event, regCount);
  const isClosed = !availability.isOpen;

  const canonicalUrl = `https://raageshambattu.com/events/${event.slug}`;
  const ogImagePath = event.seo?.ogImage || event.cardImage || event.bannerImage;
  const fullOgImage = ogImagePath.startsWith('http')
    ? ogImagePath
    : `https://raageshambattu.com${ogImagePath}`;

  const clientConfig = buildClientEventConfig(event, { includeJoinCredentials: false, regCount });
  const regForm = event.registrationForm || {};
  const cta = event.ctaSections || {};
  const awareness = event.awarenessSection || {};
  const relevance = event.relevanceSection || {};

  const isOffline = (event.mode || 'Online') === 'Offline';
  const evTypeLabel = event.eventType || 'Webinar';
  const modePlatformLabel = isOffline
    ? `Offline${event.location ? ` · ${event.location}` : ''}`
    : `Online${event.platform ? ` · ${event.platform}` : ''}`;
  const seatsLeft = event.maxParticipants && Number(event.maxParticipants) > 0
    ? Math.max(0, Number(event.maxParticipants) - regCount)
    : null;

  const previewBanner = isPreview
    ? `<div class="bg-[#102A56] text-white text-center py-2.5 px-4 font-anek text-xs font-semibold border-b border-[#70BDFF]/40 relative z-50">
        <span>PREVIEW MODE (${escHtml(event.status.toUpperCase())}) — Not publicly visible until published.</span>
        <a href="/events/admin" class="underline text-[#70BDFF] ml-3">Return to Events Admin</a>
      </div>`
    : '';

  const registrationCardContent = isClosed
    ? `<div class="space-y-4 py-4">
        <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full ${isCompleted ? 'bg-[#E6F2FF] text-[#102A56] border-[#D0E4FA]' : 'bg-rose-50 text-rose-700 border-rose-200'} border font-anek text-xs font-bold uppercase tracking-wider">
          <span>${isCompleted ? 'Session Completed' : 'Registration Closed'}</span>
        </div>
        <h2 class="font-editorial-heading text-2xl font-bold text-[#102A56] tracking-tight">${isCompleted ? 'This Live Event Has Concluded' : 'Registration Is Currently Closed'}</h2>
        <p class="font-body-editorial text-sm text-[#64748B] leading-relaxed">
          ${escHtml(availability.reason || 'Registration is no longer accepting submissions for this event. Explore upcoming live sessions or join our priority alert list.')}
        </p>
        <div class="pt-2 flex flex-col gap-3">
          <a href="/events" class="btn-premium font-anek w-full py-3.5 px-6 rounded-xl bg-[#102A56] hover:bg-[#2459A9] text-white font-bold text-xs tracking-wider uppercase text-center shadow-md">Explore Upcoming Events</a>
          <a href="/contact?subject=Priority-Event-Alerts" class="btn-premium font-anek w-full py-3 px-6 rounded-xl bg-[#F7FAFE] hover:bg-[#E6F2FF] text-[#102A56] border border-[#D0E4FA] font-semibold text-xs text-center">Notify Me About Next Session</a>
        </div>
      </div>`
    : regForm.externalUrl
    ? `<div class="space-y-4">
        <div class="space-y-2 mb-4">
          <div class="flex items-center justify-between gap-2">
            <span class="font-anek text-[11px] font-bold tracking-wider uppercase text-[#2459A9] bg-[#E6F2FF] px-2.5 py-1 rounded-full border border-[#70BDFF]/40">${escHtml(regForm.badgeText || event.price?.label || 'LIVE SESSION')}</span>
            <span class="font-anek text-xs font-semibold text-[#102A56] tracking-tight">${escHtml(regForm.scheduleText || `${event.dateShort || event.dateDisplay} · ${event.timeShort || event.timeDisplay} ${event.timezone || 'IST'}`)}</span>
          </div>
          <h2 class="font-editorial-heading text-2xl sm:text-[26px] font-bold text-[#102A56] tracking-tight leading-tight pt-1">${escHtml(regForm.heading || 'Reserve Your Spot')}</h2>
          <p class="font-body-editorial text-xs sm:text-sm text-[#64748B] leading-relaxed">${escHtml(regForm.subheading || '')}</p>
        </div>
        <div class="p-4 rounded-2xl bg-[#F7FAFE] border border-[#D0E4FA] flex items-center justify-between">
          <span class="font-anek text-xs font-semibold text-[#64748B] uppercase">Access Fee</span>
          <span class="font-anek text-lg font-bold text-[#102A56]">${escHtml(event.price?.label || '100% Free')}</span>
        </div>
        <a href="${escHtml(regForm.externalUrl)}" target="_blank" rel="noopener noreferrer" class="w-full py-4 px-6 rounded-xl bg-[#102A56] hover:bg-[#2459A9] text-white font-bold text-xs sm:text-sm tracking-wider uppercase shadow-md flex items-center justify-center gap-2 group btn-premium">
          <span>${escHtml(regForm.submitButtonText || 'Reserve Your Spot')}</span>
          ${renderArrowRightSvg()}
        </a>
        <p class="font-anek text-center text-xs text-[#2459A9] font-medium">${escHtml(regForm.subNote || '')}</p>
      </div>`
    : `<div class="space-y-2 mb-6">
        <div class="flex items-center justify-between gap-2">
          <span class="font-anek text-[11px] font-bold tracking-wider uppercase text-[#2459A9] bg-[#E6F2FF] px-2.5 py-1 rounded-full border border-[#70BDFF]/40">${escHtml(regForm.badgeText || (event.price?.amount > 0 ? event.price.label : 'FREE LIVE WEBINAR'))}</span>
          <span class="font-anek text-xs font-semibold text-[#102A56] tracking-tight">${escHtml(regForm.scheduleText || `${event.dateShort || event.dateDisplay} · ${event.timeShort || event.timeDisplay} ${event.timezone || 'IST'}`)}</span>
        </div>
        <h2 class="font-editorial-heading text-2xl sm:text-[26px] font-bold text-[#102A56] tracking-tight leading-tight pt-1">${escHtml(regForm.heading || 'Reserve Your Spot')}</h2>
        <p class="font-body-editorial text-xs sm:text-sm text-[#64748B] leading-relaxed">${escHtml(regForm.subheading || '')}</p>
      </div>

      <div id="form-general-alert" role="alert" aria-live="polite" class="hidden mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm flex items-start gap-2.5"></div>
      <div id="generalAlert" data-general-alert class="hidden"></div>

      <form id="dynamic-event-form" novalidate="" class="space-y-4" data-location-tag="hero_registration_card">
        <input type="text" name="website_url_check" class="hidden" tabindex="-1" autocomplete="off" style="display:none!important;" aria-hidden="true" />
        <div>
          <label for="fullName" class="font-anek text-xs font-semibold text-[#102A56] block mb-1">${escHtml(regForm.fullNameLabel || 'Full Name')} <span class="text-rose-600">*</span></label>
          <input id="fullName" name="fullName" placeholder="Enter your full name" aria-required="true" aria-invalid="false" autocomplete="name" autocapitalize="words" spellcheck="false" class="field-input font-anek w-full px-3.5 py-3 rounded-xl border text-sm text-[#19263B] placeholder-[#94A3B8] transition-all duration-200 border-[#D0E4FA] bg-[#F7FAFE] hover:border-[#70BDFF] focus:border-[#2459A9] focus:bg-white focus:ring-2 focus:ring-[#70BDFF]/20 min-h-[48px] touch-manipulation" type="text" value="">
          <p id="fullName-error" class="hidden font-anek text-[11px] text-rose-600 mt-1 flex items-center gap-1 field-error-msg input-error-msg"></p>
        </div>

        <div>
          <label for="email" class="font-anek text-xs font-semibold text-[#102A56] block mb-1">${escHtml(regForm.emailLabel || 'Email Address')} <span class="text-rose-600">*</span></label>
          <input id="email" name="email" placeholder="name@example.com" aria-required="true" aria-invalid="false" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" class="field-input font-anek w-full px-3.5 py-3 rounded-xl border text-sm text-[#19263B] placeholder-[#94A3B8] transition-all duration-200 border-[#D0E4FA] bg-[#F7FAFE] hover:border-[#70BDFF] focus:border-[#2459A9] focus:bg-white focus:ring-2 focus:ring-[#70BDFF]/20 min-h-[48px] touch-manipulation" type="email" value="">
          <p id="email-error" class="hidden font-anek text-[11px] text-rose-600 mt-1 flex items-center gap-1 field-error-msg input-error-msg"></p>
        </div>

        <div>
          <label for="whatsapp" class="font-anek text-xs font-semibold text-[#102A56] block mb-1">${escHtml(regForm.whatsappLabel || 'WhatsApp Number')} <span class="text-rose-600">*</span></label>
          <div class="flex gap-2">
            <select id="countryCode" name="countryCode" aria-label="Country calling code" class="font-anek w-28 sm:w-32 px-2.5 py-3 rounded-xl border border-[#D0E4FA] bg-[#F7FAFE] text-xs font-medium text-[#102A56] focus:border-[#2459A9] focus:bg-white focus:ring-2 focus:ring-[#70BDFF]/20 transition-all shrink-0 min-h-[48px] touch-manipulation">
              <option value="+91">IN (+91)</option>
              <option value="+971">UAE (+971)</option>
              <option value="+968">OM (+968)</option>
              <option value="+974">QA (+974)</option>
              <option value="+965">KW (+965)</option>
              <option value="+966">SA (+966)</option>
              <option value="+973">BH (+973)</option>
              <option value="+44">UK (+44)</option>
              <option value="+1">US/CA (+1)</option>
              <option value="+65">SG (+65)</option>
              <option value="+60">MY (+60)</option>
              <option value="+61">AU (+61)</option>
              <option value="+49">DE (+49)</option>
              <option value="+353">IE (+353)</option>
            </select>
            <input id="whatsapp" name="whatsapp" placeholder="WhatsApp number" aria-required="true" aria-invalid="false" autocomplete="tel" inputmode="tel" class="field-input font-anek flex-1 px-3.5 py-3 rounded-xl border text-sm text-[#19263B] placeholder-[#94A3B8] transition-all duration-200 border-[#D0E4FA] bg-[#F7FAFE] hover:border-[#70BDFF] focus:border-[#2459A9] focus:bg-white focus:ring-2 focus:ring-[#70BDFF]/20 min-h-[48px] touch-manipulation" type="tel" value="">
          </div>
          <p id="whatsapp-error" class="hidden font-anek text-[11px] text-rose-600 mt-1 flex items-center gap-1 field-error-msg input-error-msg"></p>
        </div>

        ${regForm.showCity !== false ? `<div>
          <label for="city" class="font-anek text-xs font-semibold text-[#102A56] block mb-1">${escHtml(regForm.cityLabel || 'City / Place')} <span class="text-rose-600">*</span></label>
          <input id="city" name="city" placeholder="e.g., Kochi, Kozhikode, Dubai" aria-required="true" aria-invalid="false" autocomplete="address-level2" autocapitalize="words" spellcheck="false" class="field-input font-anek w-full px-3.5 py-3 rounded-xl border text-sm text-[#19263B] placeholder-[#94A3B8] transition-all duration-200 border-[#D0E4FA] bg-[#F7FAFE] hover:border-[#70BDFF] focus:border-[#2459A9] focus:bg-white focus:ring-2 focus:ring-[#70BDFF]/20 min-h-[48px] touch-manipulation" type="text" value="">
          <p id="city-error" class="hidden font-anek text-[11px] text-rose-600 mt-1 flex items-center gap-1 field-error-msg input-error-msg"></p>
        </div>` : ''}

        ${(regForm.customFields || []).map((cf) => {
          const cfId = `cf-${escHtml(cf.name)}`;
          const reqAttr = cf.required ? 'aria-required="true"' : '';
          const reqStar = cf.required ? ' <span class="text-rose-600">*</span>' : '';
          let control = `<input id="${cfId}" data-custom-field="${escHtml(cf.name)}" name="cf_${escHtml(cf.name)}" placeholder="${escHtml(cf.placeholder || '')}" ${reqAttr} class="field-input font-anek w-full px-3.5 py-3 rounded-xl border text-sm text-[#19263B] border-[#D0E4FA] bg-[#F7FAFE] focus:border-[#2459A9] focus:bg-white min-h-[48px]" type="${cf.type === 'number' ? 'number' : 'text'}">`;
          if (cf.type === 'textarea') {
            control = `<textarea id="${cfId}" data-custom-field="${escHtml(cf.name)}" name="cf_${escHtml(cf.name)}" placeholder="${escHtml(cf.placeholder || '')}" ${reqAttr} class="field-input font-anek w-full px-3.5 py-3 rounded-xl border text-sm text-[#19263B] border-[#D0E4FA] bg-[#F7FAFE] focus:border-[#2459A9] focus:bg-white" rows="2"></textarea>`;
          } else if (cf.type === 'select') {
            control = `<select id="${cfId}" data-custom-field="${escHtml(cf.name)}" name="cf_${escHtml(cf.name)}" ${reqAttr} class="field-input font-anek w-full px-3.5 py-3 rounded-xl border text-sm text-[#19263B] border-[#D0E4FA] bg-[#F7FAFE] focus:border-[#2459A9] focus:bg-white min-h-[48px]"><option value="">Select...</option>${(cf.options || []).map((o) => `<option value="${escHtml(o)}">${escHtml(o)}</option>`).join('')}</select>`;
          }
          return `<div>
          <label for="${cfId}" class="font-anek text-xs font-semibold text-[#102A56] block mb-1">${escHtml(cf.label)}${reqStar}</label>
          ${control}
          <p id="cf_${escHtml(cf.name)}-error" class="hidden font-anek text-[11px] text-rose-600 mt-1 field-error-msg input-error-msg"></p>
        </div>`;
        }).join('\n        ')}

        ${regForm.showWhatsappConsent !== false ? `<div class="pt-1">
          <label class="flex items-start gap-2.5 cursor-pointer group select-none min-h-[44px] touch-manipulation">
            <input id="whatsappConsent" name="whatsappConsent" checked="" class="mt-0.5 w-4 h-4 rounded border-[#D0E4FA] text-[#2459A9] focus:ring-[#70BDFF] cursor-pointer" type="checkbox">
            <span class="font-anek text-xs text-[#64748B] leading-tight">${escHtml(regForm.whatsappConsentLabel || 'Send me the Zoom link and event reminders via WhatsApp.')}</span>
          </label>
        </div>` : ''}

        <div class="pt-2 space-y-2.5">
          <button type="submit" data-location-tag="hero_registration_card" class="w-full py-4 px-6 rounded-xl bg-[#102A56] hover:bg-[#2459A9] active:scale-[0.98] text-white font-bold text-xs sm:text-sm tracking-wider uppercase shadow-md shadow-[#102A56]/15 hover:shadow-lg hover:shadow-[#2459A9]/20 disabled:opacity-75 disabled:cursor-not-allowed flex items-center justify-center gap-2 group cursor-pointer btn-premium min-h-[48px] touch-manipulation transition-transform">
            <span>${escHtml(regForm.submitButtonText || 'Reserve My Spot')}</span>
            ${renderArrowRightSvg()}
          </button>
          <p class="font-anek text-center text-xs text-[#2459A9] font-medium">${escHtml(regForm.subNote || `${event.price?.label || '100% Free'} · ${event.duration}`)}</p>
          <div class="pt-1 border-t border-[#D0E4FA]/60 flex items-center justify-center gap-1.5 text-center">
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-shield-check w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"></path><path d="m9 12 2 2 4-4"></path></svg>
            <p class="font-anek text-[11px] text-[#64748B]">Your details are kept strictly private. <a class="text-[#2459A9] underline hover:text-[#102A56]" href="/privacy">Privacy Policy</a></p>
          </div>
        </div>
      </form>`;

  const aboutBodyHtml = sanitizeRichHtml(event.aboutHtml || '') ||
    ((awareness.paragraphs || []).length
      ? awareness.paragraphs.map((p) => `<p>${escHtml(p)}</p>`).join('\n')
      : `<p>${escHtml(event.description || event.shortDescription || '')}</p>`);

  const aboutEventSection = `          <!-- SECTION B: ABOUT THE EVENT -->
          <section id="about-event" class="py-16 sm:py-24 bg-white border-b border-[#D0E4FA]">
            <div class="max-w-5xl mx-auto px-6 sm:px-8 text-left space-y-8">
              <div data-reveal="fade-up" class="space-y-3 max-w-3xl">
                <div class="flex items-center gap-2.5">
                  <span class="w-6 h-px bg-[#2459A9]"></span>
                  <span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">${escHtml(awareness.eyebrow || 'About This Experience')}</span>
                </div>
                <h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-[#102A56] tracking-tight">${escHtml(awareness.heading && awareness.heading !== 'Why This Live Experience Matters' ? awareness.heading : 'About the Event')}</h2>
              </div>
              <div data-reveal="fade-up" class="p-7 sm:p-10 rounded-3xl bg-[#F7FAFE] border border-[#D0E4FA] shadow-sm">
                <div class="event-rich-content font-body-editorial text-sm sm:text-base text-[#475569] leading-relaxed">
                  ${aboutBodyHtml}
                </div>
                ${(event.benefits || []).length ? `<div class="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-6 mt-6 border-t border-[#D0E4FA]">
                  ${(event.benefits || []).slice(0, 6).map((b, i) => `<div class="flex items-start gap-3">
                    <div class="w-7 h-7 rounded-lg bg-[#102A56] text-[#70BDFF] font-anek text-xs font-bold flex items-center justify-center shrink-0">${escHtml(b.number || String(i + 1).padStart(2, '0'))}</div>
                    <div>
                      <strong class="font-anek text-sm font-bold text-[#102A56] block">${escHtml(b.title)}</strong>
                      ${b.description ? `<p class="font-body-editorial text-xs text-[#64748B] mt-0.5 leading-relaxed">${escHtml(b.description)}</p>` : ''}
                    </div>
                  </div>`).join('')}
                </div>` : ''}
              </div>
            </div>
          </section>`;

  const learningCards = (event.learningCards && event.learningCards.length
    ? event.learningCards
    : (event.topics || []).slice(0, 5).map((t, idx) => ({
        number: t.number || String(idx + 1).padStart(2, '0'),
        title: t.title || '',
        description: t.description || '',
      }))).filter((c) => c && c.title).slice(0, 5);

  const learningCardsSection = learningCards.length
    ? `          <!-- SECTION C: WHAT YOU WILL LEARN (5 CARDS) -->
          <section id="what-you-will-learn" class="py-16 sm:py-24 bg-[#F7FAFE] border-b border-[#D0E4FA]">
            <div class="max-w-6xl mx-auto px-6 sm:px-8 text-left space-y-10">
              <div data-reveal="fade-up" class="space-y-3 max-w-2xl">
                <div class="flex items-center gap-2.5">
                  <span class="w-6 h-px bg-[#2459A9]"></span>
                  <span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">${escHtml(event.topicsEyebrow || 'Curriculum & Key Takeaways')}</span>
                </div>
                <h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-[#102A56] tracking-tight">What You Will Learn</h2>
                <p class="font-body-editorial text-sm sm:text-base text-[#64748B]">${escHtml(event.topicsSubheading || 'Practical inner frameworks and guided exercises explored together in this session.')}</p>
              </div>
              <div data-stagger="80" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
                ${learningCards.map((card, idx) => `
                <div class="h-full">
                  <div class="rounded-2xl sm:rounded-3xl bg-white border border-[#D0E4FA] hover:border-[#2459A9] shadow-sm text-left p-6 sm:p-7 flex flex-col justify-between card-lift-hover group h-full">
                    <div class="space-y-3">
                      <div class="flex items-center justify-between gap-2">
                        <span class="font-anek text-xs font-bold px-3 py-1 rounded-full bg-[#102A56] text-[#70BDFF] border border-[#2459A9]/40">${escHtml(card.number || String(idx + 1).padStart(2, '0'))}</span>
                        <span class="font-anek text-[11px] font-bold uppercase tracking-wider text-[#2459A9]">Key Pillar</span>
                      </div>
                      <h3 class="font-card-title text-lg sm:text-xl font-bold text-[#102A56] group-hover:text-[#2459A9] transition-colors leading-snug">${escHtml(card.title)}</h3>
                      ${card.description ? `<p class="font-body-editorial text-xs sm:text-sm text-[#64748B] leading-relaxed">${escHtml(card.description)}</p>` : ''}
                    </div>
                    <div class="pt-4 mt-5 border-t border-[#D0E4FA]/60 font-anek text-xs text-[#2459A9] font-medium flex items-center gap-1.5">
                      ${renderCheckIconSvg()}
                      <span>Covered in live ${escHtml(event.duration || 'session')}</span>
                    </div>
                  </div>
                </div>`).join('')}
              </div>
              ${!isClosed ? `<div class="pt-2 flex flex-wrap items-center gap-4">
                <button type="button" data-scroll-to="register" data-location-tag="what_you_will_learn" class="font-anek group inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] shadow-lg shadow-[#70BDFF]/20 transition-all duration-200 font-bold uppercase tracking-wider cursor-pointer px-7 py-3.5 text-sm">
                  <span>${escHtml(cta.curriculumButtonText || 'Reserve My Spot')}</span>
                  ${renderArrowRightSvg()}
                </button>
                <span class="font-anek text-xs text-[#64748B]">${escHtml(event.accessNote || '')}</span>
              </div>` : ''}
            </div>
          </section>`
    : '';

  const relevanceSectionHtml = (relevance.items || []).length
    ? `          <section class="py-14 sm:py-20 bg-white border-b border-[#D0E4FA]">
            <div class="max-w-5xl mx-auto px-6 sm:px-8 text-left space-y-8">
              <div data-reveal="fade-up" class="space-y-2.5 max-w-2xl">
                <div class="flex items-center gap-2.5">
                  <span class="w-6 h-px bg-[#2459A9]"></span>
                  <span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">${escHtml(relevance.eyebrow || 'Who Should Attend')}</span>
                </div>
                <h2 class="font-editorial-heading text-2xl sm:text-3xl font-bold text-[#102A56] tracking-tight">${escHtml(relevance.heading || 'Who Is This Session For?')}</h2>
                ${relevance.subheading ? `<p class="font-body-editorial text-sm sm:text-base text-[#64748B]">${escHtml(relevance.subheading)}</p>` : ''}
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                ${(relevance.items || []).map((item) => `
                <div class="p-5 rounded-2xl bg-[#F7FAFE] border border-[#D0E4FA] flex items-start gap-3.5 shadow-sm card-lift-hover">
                  <div class="w-8 h-8 rounded-lg bg-[#E6F2FF] text-[#2459A9] flex items-center justify-center shrink-0 mt-0.5">${renderCheckIconSvg('w-4 h-4 text-[#2459A9]')}</div>
                  <div>
                    <strong class="font-anek text-sm font-bold text-[#102A56] block">${escHtml(item.title)}</strong>
                    ${item.description ? `<p class="font-body-editorial text-xs text-[#64748B] mt-0.5 leading-relaxed">${escHtml(item.description)}</p>` : ''}
                  </div>
                </div>`).join('')}
              </div>
            </div>
          </section>`
    : '';

  const speakerSection = `          <!-- SECTION D: ABOUT THE SPEAKER (GLOBAL SHARED CONTENT) -->
          <section id="about-speaker" class="py-16 sm:py-24 bg-white border-b border-[#D0E4FA]">
            <div class="max-w-6xl mx-auto px-6 sm:px-8">
              <div class="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
                <div class="lg:col-span-5 flex justify-center order-2 lg:order-1">
                  <div data-reveal="fade-up">
                    <div class="relative w-full max-w-[380px] card-lift-hover">
                      <div class="absolute inset-0 rounded-3xl bg-[#102A56] -rotate-2 scale-95 shadow-xl -z-10"></div>
                      <div class="rounded-3xl overflow-hidden shadow-2xl border border-[#D0E4FA] bg-white">
                        <img alt="${escHtml(speaker.name || 'Raagesh Ambattu')}" class="w-full h-auto object-cover card-zoom-img" loading="lazy" src="${escHtml(speaker.image || '/assets/Images/raagesh-story-portrait.png')}">
                        <div class="p-5 bg-gradient-to-t from-[#102A56] via-[#102A56]/95 to-[#102A56] text-white text-left font-anek">
                          <span class="text-[11px] uppercase tracking-wider text-[#70BDFF] font-semibold block">${escHtml(speaker.subtitle || 'The Inner Awakener')}</span>
                          <h3 class="text-lg font-bold text-white">${escHtml(speaker.name || 'Raagesh Ambattu')}</h3>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <div class="lg:col-span-7 space-y-5 text-left order-1 lg:order-2">
                  <div data-reveal="fade-up">
                    <div class="flex items-center gap-2.5">
                      <span class="w-6 h-px bg-[#2459A9]"></span>
                      <span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">${escHtml(speaker.eyebrow || 'About the Speaker')}</span>
                    </div>
                    <h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-[#102A56] tracking-tight mt-4">
                      ${escHtml(speaker.headingPrefix || 'Meet Raagesh Ambattu — ')}<span class="text-[#2459A9]">${escHtml(speaker.headingHighlight || speaker.subtitle || 'The Inner Awakener')}</span>
                    </h2>
                    <div class="space-y-3.5 font-body-editorial text-sm sm:text-base text-[#64748B] leading-relaxed mt-4">
                      ${(speaker.bioParagraphs || []).map((p) => `<p>${escHtml(p)}</p>`).join('\n                      ')}
                    </div>
                    ${speaker.quote ? `<div class="p-5 rounded-2xl bg-[#F7FAFE] border border-[#D0E4FA] mt-6">
                      <blockquote class="font-serif italic text-base sm:text-lg text-[#102A56] leading-snug">"${escHtml(speaker.quote)}"</blockquote>
                      <p class="font-anek text-xs font-semibold text-[#2459A9] uppercase tracking-wider mt-2">— ${escHtml(speaker.name || 'Raagesh Ambattu')}</p>
                    </div>` : ''}
                    ${!isClosed ? `<div class="pt-5">
                      <button type="button" data-scroll-to="register" data-location-tag="about_speaker" class="font-anek group inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] shadow-lg shadow-[#70BDFF]/20 transition-all duration-200 font-bold uppercase tracking-wider cursor-pointer px-7 py-3.5 text-sm">
                        <span>${escHtml(cta.mentorButtonText || 'Reserve Your Seat With Raagesh')}</span>
                        ${renderArrowRightSvg()}
                      </button>
                    </div>` : ''}
                  </div>
                </div>
              </div>
            </div>
          </section>`;

  const sharedTestimonialsSection = sharedTestimonials.length
    ? `          <!-- SECTION E: TESTIMONIALS (GLOBAL SHARED CONTENT) -->
          <section id="testimonials" class="py-16 sm:py-24 bg-[#F7FAFE] border-b border-[#D0E4FA]">
            <div class="max-w-6xl mx-auto px-6 sm:px-8 text-left space-y-10">
              <div data-reveal="fade-up" class="space-y-3 max-w-2xl">
                <div class="flex items-center gap-2.5">
                  <span class="w-6 h-px bg-[#2459A9]"></span>
                  <span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">Testimonials</span>
                </div>
                <h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-[#102A56] tracking-tight">Participant Experiences &amp; Transformations</h2>
                <p class="font-body-editorial text-sm sm:text-base text-[#64748B]">Stories shared by participants across Raagesh Ambattu's live webinars, workshops, and healing journeys.</p>
              </div>
              <div data-stagger="90" class="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
                ${sharedTestimonials.map((st) => {
                  const hasVideo = Boolean(st.videoSrc);
                  return hasVideo
                    ? `<div class="h-full">
                  <div role="button" tabindex="0" class="group cursor-pointer rounded-2xl sm:rounded-3xl overflow-hidden border border-[#D0E4FA] bg-white hover:border-[#2459A9] card-lift-hover shadow-sm text-left flex flex-col justify-between focus:outline-none focus:ring-2 focus:ring-[#2459A9] h-full" aria-label="Watch testimonial video: ${escHtml(st.headline)}" data-video-src="${escHtml(st.videoSrc)}" data-video-poster="${escHtml(st.videoPoster || '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES.jpg')}" data-video-theme="${escHtml(st.theme)}" data-video-headline="${escHtml(st.headline)}" data-video-quote="${escHtml(st.quote)}" data-video-participant="${escHtml(st.participant)}">
                    <div>
                      <div class="relative aspect-video bg-black overflow-hidden">
                        <img alt="${escHtml(st.headline)}" loading="lazy" class="w-full h-full object-cover card-zoom-img opacity-90 group-hover:opacity-100" src="${escHtml(st.videoPoster || '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES.jpg')}">
                        <div class="absolute inset-0 bg-[#102A56]/30 group-hover:bg-[#102A56]/20 transition-colors flex items-center justify-center">
                          <div class="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#70BDFF] text-[#102A56] flex items-center justify-center shadow-xl group-hover:scale-110 transition-transform">
                            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-play w-5 h-5 ml-0.5 fill-[#102A56]" aria-hidden="true"><path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"></path></svg>
                          </div>
                        </div>
                        <div class="absolute bottom-3 left-3">
                          <span class="font-anek text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#102A56]/85 backdrop-blur-md text-[#70BDFF] border border-[#70BDFF]/30">Watch Story</span>
                        </div>
                      </div>
                      <div class="p-6 space-y-2.5">
                        <span class="font-anek text-xs font-semibold uppercase tracking-wider text-[#2459A9] block">${escHtml(st.theme)}</span>
                        <h3 class="font-card-title text-lg sm:text-xl font-bold text-[#102A56] leading-snug group-hover:text-[#2459A9] transition-colors">"${escHtml(st.headline)}"</h3>
                        <p class="font-body-editorial text-xs sm:text-sm text-[#64748B] italic leading-relaxed line-clamp-3">"${escHtml(st.quote)}"</p>
                      </div>
                    </div>
                    <div class="px-6 pb-6 pt-0 font-anek text-xs text-[#2459A9] font-medium flex items-center justify-between gap-2">
                      <span>— ${escHtml(st.participant || 'Verified Participant')}</span>
                      <span>Play Video</span>
                    </div>
                  </div>
                </div>`
                    : `<div class="h-full">
                  <div class="rounded-2xl sm:rounded-3xl border border-[#D0E4FA] bg-white p-6 sm:p-7 shadow-sm text-left flex flex-col justify-between card-lift-hover h-full">
                    <div class="space-y-3">
                      <span class="font-anek text-xs font-semibold uppercase tracking-wider text-[#2459A9] block">${escHtml(st.theme || 'Participant Story')}</span>
                      <h3 class="font-card-title text-lg sm:text-xl font-bold text-[#102A56] leading-snug">"${escHtml(st.headline)}"</h3>
                      <p class="font-body-editorial text-xs sm:text-sm text-[#64748B] italic leading-relaxed">"${escHtml(st.quote)}"</p>
                    </div>
                    <div class="pt-4 mt-4 border-t border-[#D0E4FA]/60 font-anek text-xs font-semibold text-[#102A56]">— ${escHtml(st.participant || 'Verified Participant')}</div>
                  </div>
                </div>`;
                }).join('')}
              </div>
            </div>
          </section>`
    : '';

  const faqSectionHtml = (event.faqs || []).length
    ? `          <!-- SECTION 8: FAQ ACCORDION -->
          <section class="py-20 sm:py-28 bg-[#F7FAFE] border-b border-[#D0E4FA]">
            <div class="max-w-4xl mx-auto px-6 sm:px-8 text-left space-y-10">
              <div data-reveal="fade-up">
                <div class="space-y-2">
                  <div class="flex items-center gap-2.5">
                    <span class="w-6 h-px bg-[#2459A9]"></span>
                    <span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">Got Questions?</span>
                  </div>
                  <h2 class="font-editorial-heading text-2xl sm:text-3xl font-bold text-[#102A56] tracking-tight">Frequently Asked Questions</h2>
                </div>
              </div>
              <div class="space-y-3.5">
                ${(event.faqs || []).map((faq, idx) => `
                <div data-faq-item="" class="rounded-2xl border border-[#D0E4FA] bg-white overflow-hidden transition-colors shadow-sm card-lift-hover">
                  <button type="button" data-faq-trigger="" aria-expanded="false" aria-controls="faq-answer-${idx}" class="w-full p-5 sm:p-6 text-left flex items-center justify-between gap-4 font-card-title text-base sm:text-lg font-bold text-[#102A56] hover:text-[#2459A9] transition-colors focus:outline-none cursor-pointer">
                    <span>${escHtml(faq.question)}</span>
                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-faq-icon="" class="lucide lucide-chevron-down w-5 h-5 text-[#2459A9] transform transition-transform duration-200 shrink-0"><path d="m6 9 6 6 6-6"></path></svg>
                  </button>
                  <div id="faq-answer-${idx}" data-faq-content="" class="hidden px-5 sm:px-6 pb-5 pt-1 font-body-editorial text-sm text-[#64748B] leading-relaxed border-t border-[#D0E4FA]/60">
                    <p>${escHtml(faq.answer)}</p>
                  </div>
                </div>`).join('')}
              </div>
              ${!isClosed ? `<div class="pt-4 text-center sm:text-left">
                <button type="button" data-scroll-to="register" data-location-tag="faqs" aria-label="${escHtml(cta.faqButtonText || 'RESERVE MY SPOT')}" class="font-anek group inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] shadow-lg shadow-[#70BDFF]/20 hover:shadow-xl hover:shadow-[#70BDFF]/30 transition-all duration-200 transform hover:-translate-y-0.5 active:translate-y-0 font-bold uppercase tracking-wider cursor-pointer px-7 py-3.5 text-sm">
                  <span>${escHtml(cta.faqButtonText || 'RESERVE MY SPOT')}</span>
                  ${renderArrowRightSvg()}
                </button>
              </div>` : ''}
            </div>
          </section>`
    : '';

  return `<!DOCTYPE html>
<html lang="${escHtml(event.htmlLang || 'en')}" class="scroll-smooth">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/png" href="/assets/Logo/raagesh-ambattu.png" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />

${renderAndroidWebViewGuard()}

    <!-- Critical Asset Preload -->
    <link rel="preload" as="image" href="${escHtml(event.bannerImage)}" fetchpriority="high" />

    <!-- Primary SEO Meta Tags -->
    <title>${escHtml(event.seo?.metaTitle || `${event.title} | Raagesh Ambattu`)}</title>
    <meta name="title" content="${escHtml(event.seo?.metaTitle || `${event.title} | Raagesh Ambattu`)}" />
    <meta name="description" content="${escHtml(event.seo?.metaDescription || event.description)}" />
    <meta name="keywords" content="${escHtml(event.seo?.keywords || 'Raagesh Ambattu, Live Event, Webinar')}" />
    <meta name="author" content="Raagesh Ambattu" />
    <meta name="robots" content="${isPreview ? 'noindex, nofollow' : 'index, follow'}" />
    <meta name="theme-color" content="#102A56" />
    <link rel="canonical" href="${escHtml(canonicalUrl)}" />

    <!-- Open Graph / Facebook -->
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${escHtml(canonicalUrl)}" />
    <meta property="og:title" content="${escHtml(event.seo?.metaTitle || event.title)}" />
    <meta property="og:description" content="${escHtml(event.seo?.metaDescription || event.description)}" />
    <meta property="og:image" content="${escHtml(fullOgImage)}" />

    <!-- Twitter -->
    <meta property="twitter:card" content="summary_large_image" />
    <meta property="twitter:url" content="${escHtml(canonicalUrl)}" />
    <meta property="twitter:title" content="${escHtml(event.seo?.metaTitle || event.title)}" />
    <meta property="twitter:description" content="${escHtml(event.seo?.metaDescription || event.description)}" />
    <meta property="twitter:image" content="${escHtml(fullOgImage)}" />

    <!-- Fonts: Anek Malayalam & Anek Latin & DM Serif Display -->
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" media="print" onload="this.media='all'" />
    <noscript><link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" /></noscript>

    <!-- Stylesheet -->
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

    <!-- Schema.org Structured Data -->
    <script type="application/ld+json">
${safeJsonForScript(buildEventSchemaGraph(event, availability))}
    </script>

${renderTrackingHead()}
  </head>
  <body class="bg-[#F7FAFE] text-[#19263B] antialiased selection:bg-[#70BDFF] selection:text-[#102A56]">
    <div class="flex flex-col min-h-screen bg-[#F7FAFE] text-[#19263B] antialiased">
${previewBanner}
${renderGlobalHeader(true)}

      <main class="flex-1">
        <div class="bg-[#F7FAFE] text-[#19263B] selection:bg-[#70BDFF] selection:text-[#102A56] relative">

          <!-- SECTION A: HERO SECTION WITH PROMINENT TOP REGISTRATION -->
          <section id="hero" class="relative pt-28 pb-14 sm:pt-32 sm:pb-20 lg:pt-36 lg:pb-24 border-b border-[#D0E4FA] overflow-hidden">
            <div class="absolute top-0 right-0 w-1/2 h-full blue-gradient-hero pointer-events-none opacity-50"></div>
            <div class="absolute -top-32 right-1/4 w-[450px] h-[450px] bg-[#70BDFF]/10 rounded-full blur-3xl pointer-events-none"></div>

            <div class="max-w-7xl mx-auto px-6 sm:px-8 relative z-10">
              <div class="hero-event-grid">

                <!-- Pills Row -->
                <div class="hero-event-pills flex flex-wrap items-center gap-2 animate-hero-eyebrow text-left">
                  <span class="inline-flex items-center px-3 py-1 rounded-full bg-[#102A56] text-[#70BDFF] font-anek text-xs font-bold tracking-wider uppercase">${escHtml(evTypeLabel)}</span>
                  <span class="inline-flex items-center px-3 py-1 rounded-full bg-[#E6F2FF] text-[#2459A9] border border-[#70BDFF]/40 font-anek text-xs font-bold tracking-wider uppercase">${escHtml(modePlatformLabel)}</span>
                  ${event.category ? `<span class="inline-flex items-center px-3 py-1 rounded-full bg-white text-[#64748B] border border-[#D0E4FA] font-anek text-xs font-semibold">${escHtml(event.category)}</span>` : ''}
                  ${isCompleted
                    ? '<span class="inline-flex items-center px-3 py-1 rounded-full bg-[#E6F2FF] text-[#102A56] border border-[#D0E4FA] font-anek text-xs font-bold tracking-wider uppercase">Completed</span>'
                    : isClosed
                    ? '<span class="inline-flex items-center px-3 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-anek text-xs font-bold tracking-wider uppercase">Registration Closed</span>'
                    : '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-anek text-xs font-bold tracking-wider uppercase"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>Registration Open</span>'}
                </div>

                <!-- Banner Visual -->
                <div class="hero-event-banner text-left">
                  <div class="w-full aspect-[4/1] rounded-xl sm:rounded-2xl overflow-hidden border border-[#D0E4FA] bg-[#102A56] shadow-sm animate-chakra-glow card-lift-hover">
                    <img alt="${escHtml(event.title)}" class="w-full h-full object-cover object-center card-zoom-img" fetchpriority="high" decoding="async" src="${escHtml(event.bannerImage)}">
                  </div>
                </div>

                <!-- Header Block: Title, Tagline, Short Description & Essential Meta -->
                <div class="hero-event-header space-y-5 text-left">
                  <h1 class="font-display-hero text-3xl sm:text-4xl lg:text-[44px] xl:text-[48px] font-bold text-[#102A56] leading-[1.12] tracking-tight animate-hero-headline">
                    ${escHtml(event.headline || event.title)}
                  </h1>

                  ${(event.shortTagline || event.subtitle) ? `<p class="font-card-title text-base sm:text-lg lg:text-xl font-semibold text-[#2459A9] leading-snug animate-hero-paragraph">${escHtml(event.shortTagline || event.subtitle)}</p>` : ''}

                  <p class="font-body-editorial text-sm sm:text-base text-[#64748B] leading-relaxed max-w-2xl animate-hero-paragraph">
                    ${escHtml(event.shortDescription || event.description)}
                  </p>

                  <!-- Essential Event Details Card -->
                  <div class="p-4 rounded-2xl bg-white border border-[#D0E4FA] shadow-sm max-w-2xl animate-hero-actions card-lift-hover">
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 font-anek text-xs">
                      <div class="space-y-0.5">
                        <span class="text-[10px] uppercase font-bold text-[#64748B] tracking-wider block">Date</span>
                        <span class="font-bold text-[#102A56] block">${escHtml(event.dateShort || event.dateDisplay)}</span>
                      </div>
                      <div class="space-y-0.5">
                        <span class="text-[10px] uppercase font-bold text-[#64748B] tracking-wider block">Time (${escHtml(event.timezone || 'IST')})</span>
                        <span class="font-bold text-[#102A56] block">${escHtml(event.timeShort || event.timeDisplay)}</span>
                      </div>
                      <div class="space-y-0.5">
                        <span class="text-[10px] uppercase font-bold text-[#64748B] tracking-wider block">${isOffline ? 'Location' : 'Mode &amp; Language'}</span>
                        <span class="font-bold text-[#102A56] block">${escHtml(isOffline && event.location ? `${event.location} · ${event.language}` : `${event.mode || 'Online'} (${event.platform || 'Zoom'}) · ${event.language}`)}</span>
                      </div>
                      <div class="space-y-0.5">
                        <span class="text-[10px] uppercase font-bold text-[#2459A9] tracking-wider block">Registration Fee</span>
                        <span class="font-bold text-[#2459A9] block">${escHtml(event.price?.label || '100% Free')}${seatsLeft !== null && !isClosed ? ` · ${seatsLeft} left` : ''}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Registration Form Block (Side on desktop, immediately after Title & Details on mobile) -->
                <div class="hero-event-form w-full">
                  <div id="register" class="scroll-mt-28 sm:scroll-mt-32 rounded-2xl sm:rounded-3xl bg-white border border-[#D0E4FA] shadow-[0_16px_48px_rgba(16,42,86,0.08)] p-6 sm:p-7 lg:p-8 text-left relative overflow-hidden">
                    <div class="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#102A56] via-[#2459A9] to-[#70BDFF]"></div>
                    ${registrationCardContent}
                  </div>
                </div>

              </div>
            </div>
          </section>

${aboutEventSection}
${learningCardsSection}
${relevanceSectionHtml}
${speakerSection}
${sharedTestimonialsSection}
${faqSectionHtml}

          <!-- SECTION F: FINAL REGISTRATION CTA -->
          <section id="final-cta" class="py-20 sm:py-28 bg-gradient-to-b from-[#102A56] via-[#0E244B] to-[#0A1B38] text-white text-center relative overflow-hidden">
            <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[550px] h-[550px] bg-[#70BDFF]/10 rounded-full blur-3xl pointer-events-none animate-ambient-drift"></div>
            <div class="max-w-3xl mx-auto px-6 sm:px-8 relative z-10 space-y-6">
              <div data-reveal="fade-up">
                ${isClosed
                  ? `<div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-anek text-xs font-bold tracking-wide uppercase">
                      <span>${isCompleted ? 'Session Completed' : 'Registration Closed'}</span>
                    </div>
                    <h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-white tracking-tight mt-4">
                      ${isCompleted ? 'This Live Session Has Concluded' : 'Registrations Are Now Closed for This Session'}
                    </h2>
                    <p class="font-body-editorial text-sm sm:text-base text-[#E6F2FF]/85 max-w-xl mx-auto leading-relaxed mt-4">
                      ${escHtml(availability.reason || 'Check upcoming live webinars and workshops with Raagesh Ambattu.')}
                    </p>
                    <div class="pt-6">
                      <a href="/events" class="font-anek inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] font-bold uppercase tracking-wider px-8 py-4 text-sm shadow-lg">
                        <span>Browse All Live Events</span>
                        ${renderArrowRightSvg()}
                      </a>
                    </div>`
                  : `<div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#70BDFF]/20 text-[#70BDFF] border border-[#70BDFF]/30 font-anek text-xs font-semibold tracking-wide">
                      <span>${escHtml(cta.finalBadge || 'JOIN THE LIVE EXPERIENCE')}</span>
                    </div>
                    <h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-white tracking-tight mt-4">
                      ${escHtml(cta.finalTitle || `Reserve Your Spot for ${event.title}`)}
                    </h2>
                    <p class="font-body-editorial text-sm sm:text-base text-[#E6F2FF]/85 max-w-xl mx-auto leading-relaxed mt-4">
                      ${escHtml(cta.finalDescription || event.shortDescription || event.description)}
                    </p>
                    <div class="font-anek text-xs text-[#70BDFF] font-medium flex flex-wrap items-center justify-center gap-2 mt-4">
                      <span>${escHtml(event.dateDisplay)}</span><span>·</span><span>${escHtml(event.timeDisplay)} ${escHtml(event.timezone || 'IST')}</span><span>·</span><span>${escHtml(modePlatformLabel)}</span><span>·</span><span>${escHtml(event.price?.label || '100% Free')}</span>
                    </div>
                    <div class="pt-6">
                      <button type="button" data-scroll-to="register" data-location-tag="final_cta" aria-label="${escHtml(cta.finalButtonText || 'RESERVE MY SPOT')}" class="font-anek group inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] shadow-lg shadow-[#70BDFF]/20 hover:shadow-xl hover:shadow-[#70BDFF]/30 transition-all duration-200 transform hover:-translate-y-0.5 active:translate-y-0 font-bold uppercase tracking-wider cursor-pointer px-9 py-4 text-base">
                        <span>${escHtml(cta.finalButtonText || 'RESERVE MY SPOT')}</span>
                        ${renderArrowRightSvg()}
                      </button>
                    </div>`}
              </div>
            </div>
          </section>

        </div>

        ${!isClosed ? `<!-- STICKY MOBILE CTA BAR -->
        <aside id="mobile-sticky-bar" aria-label="Event registration bar" class="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#102A56]/95 backdrop-blur-md border-t border-[#2459A9] p-3 shadow-2xl transition-transform duration-300 translate-y-full">
          <div class="flex items-center justify-between gap-3 max-w-md mx-auto">
            <div class="text-left font-anek truncate">
              <span class="text-[10px] uppercase font-bold text-[#70BDFF] block truncate">${escHtml(cta.stickyMobileLabel || `${event.dateShort || event.dateDisplay} · ${event.timeShort || event.timeDisplay}`)}</span>
              <span class="text-xs font-bold text-white truncate block">${escHtml(event.title)}</span>
            </div>
            <button type="button" data-scroll-to="register" data-location-tag="sticky_mobile" aria-label="${escHtml(cta.stickyMobileButtonText || 'RESERVE SPOT')}" class="font-anek group inline-flex items-center justify-center gap-2 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] px-5 py-2.5 text-xs font-semibold uppercase tracking-wider cursor-pointer shadow-md shrink-0">
              <span>${escHtml(cta.stickyMobileButtonText || 'RESERVE SPOT')}</span>
              ${renderArrowRightSvg('w-3.5 h-3.5 transform group-hover:translate-x-1 transition-transform')}
            </button>
          </div>
        </aside>` : ''}

      </main>

${renderGlobalFooter()}
    </div>

    <script>
      window.__EVENT_CONFIG__ = ${safeJsonForScript(clientConfig)};
    </script>
    <script type="module" src="/js/main.js"></script>
    <script type="module" src="/js/scroll-reveal.js"></script>
    ${sharedTestimonials.some((st) => Boolean(st.videoSrc)) ? '<script type="module" src="/js/video-modal.js"></script>' : ''}
    <script type="module" src="/events/js/dynamic-event-registration.js"></script>
  </body>
</html>`;
}

/**
 * Render an event's dynamic Thank You page matching /events/hooponopono-eft-healing/thank-you/.
 */
export function renderEventThankYouHtml(event, options = {}) {
  const isPreview = Boolean(options.isPreview);
  const canonicalUrl = `https://raageshambattu.com/events/${event.slug}/thank-you`;
  const ogImagePath = event.seo?.ogImage || event.cardImage || event.bannerImage;
  const fullOgImage = ogImagePath.startsWith('http')
    ? ogImagePath
    : `https://raageshambattu.com${ogImagePath}`;

  const clientConfig = buildClientEventConfig(event, { includeJoinCredentials: true });
  const isPaidEvent = Boolean(clientConfig.isPaidEvent);
  const paymentUrl = clientConfig.paymentPageUrl || '';
  const hasPaymentUrl = Boolean(paymentUrl);
  const paymentGatewayLabel = clientConfig.paymentGateway === 'razorpay' ? 'Razorpay' : 'Online Payment';
  const zoom = event.zoom || {};
  const hasZoomUrl = Boolean(zoom.registrationUrl);
  const hasZoomCreds = Boolean(zoom.meetingId || zoom.passcode);
  const hasWhatsapp = Boolean(zoom.whatsappCommunityUrl);
  const redirectSecs = Number(zoom.autoRedirectSeconds ?? 10);
  const showAutoRedirect = hasZoomUrl && redirectSecs > 0;
  const gcalHref = buildGoogleCalendarHref(event);

  const subheadingText = zoom.thankYouSubheading && zoom.thankYouSubheading !== `Thank you for registering for ${event.title}.`
    ? escHtml(zoom.thankYouSubheading)
    : `Thank you for registering for <strong class="text-[#102A56]">${escHtml(event.title)}</strong>.${(hasWhatsapp || hasZoomUrl) ? ' Complete the access steps below:' : ''}`;

  const nextSteps = [];
  if (hasWhatsapp) {
    nextSteps.push(`<strong class="text-white">Join the Official WhatsApp Community:</strong> Confirm you are inside the group to receive the direct live join link, session updates, and reminder alerts before the broadcast.`);
  }
  if (hasZoomUrl || hasZoomCreds) {
    const credsNote = [zoom.meetingId ? `Meeting ID (<span class="font-mono text-[#70BDFF] font-bold">${escHtml(zoom.meetingId)}</span>)` : '', zoom.passcode ? `Passcode (<span class="font-mono text-[#70BDFF] font-bold">${escHtml(zoom.passcode)}</span>)` : ''].filter(Boolean).join(' and ');
    nextSteps.push(`<strong class="text-white">Pre-Register on Zoom:</strong> ${credsNote ? `Save your ${credsNote}${hasZoomUrl ? ', or pre-register to receive your direct attendee confirmation by email' : ''}.` : 'Complete your Zoom pre-registration to receive your direct attendee confirmation link by email.'}`);
  }
  nextSteps.push(`<strong class="text-white">Save the Date &amp; Attend Live:</strong> Add the event to your calendar and plan to join 10 minutes prior to ${escHtml(event.timeDisplay)} ${escHtml(event.timezone || 'IST')} on ${escHtml(event.dateDisplay)} from a quiet space with a stable internet connection.`);

  const checkLiSvg = `<svg class="w-4 h-4 text-emerald-600 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clip-rule="evenodd"/></svg>`;
  const copyIconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-3 h-3" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`;

  return `<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/png" href="/assets/Logo/raagesh-ambattu.png" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />

${renderAndroidWebViewGuard()}

    <!-- Primary SEO Meta Tags -->
    <title>Registration Confirmed | ${escHtml(event.title)} — Raagesh Ambattu</title>
    <meta name="title" content="Registration Confirmed | ${escHtml(event.title)} — Raagesh Ambattu" />
    <meta name="description" content="Your registration for ${escHtml(event.title)} is confirmed. Add the session to your calendar and access joining instructions." />
    <meta name="robots" content="noindex, nofollow" />
    <meta name="theme-color" content="#102A56" />
    <link rel="canonical" href="${escHtml(canonicalUrl)}" />

    <!-- Open Graph / Facebook -->
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${escHtml(canonicalUrl)}" />
    <meta property="og:title" content="Registration Confirmed | ${escHtml(event.title)} — Raagesh Ambattu" />
    <meta property="og:description" content="Your registration is confirmed for ${escHtml(event.dateDisplay)} at ${escHtml(event.timeDisplay)} ${escHtml(event.timezone || 'IST')}." />
    <meta property="og:image" content="${escHtml(fullOgImage)}" />

    <!-- Twitter -->
    <meta property="twitter:card" content="summary_large_image" />
    <meta property="twitter:url" content="${escHtml(canonicalUrl)}" />
    <meta property="twitter:title" content="Registration Confirmed | ${escHtml(event.title)} — Raagesh Ambattu" />
    <meta property="twitter:description" content="Your registration is confirmed for ${escHtml(event.dateDisplay)} at ${escHtml(event.timeDisplay)} ${escHtml(event.timezone || 'IST')}." />
    <meta property="twitter:image" content="${escHtml(fullOgImage)}" />

    <!-- Fonts -->
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" />

    <!-- Stylesheet -->
    <link rel="stylesheet" href="/css/main.css" />

${renderTrackingHead()}
  </head>
  <body class="bg-[#F7FAFE] text-[#19263B] antialiased selection:bg-[#70BDFF] selection:text-[#102A56]">
    <div class="flex flex-col min-h-screen bg-[#F7FAFE] text-[#19263B] antialiased">
${isPreview ? '<div class="bg-[#102A56] text-white text-center py-2 px-4 font-anek text-xs font-semibold">PREVIEW MODE — THANK YOU PAGE</div>' : ''}
${renderGlobalHeader(false)}

      <main class="flex-1">
        <div class="bg-[#F7FAFE] text-[#19263B] selection:bg-[#70BDFF] selection:text-[#102A56] min-h-screen pt-20 pb-16 sm:pt-28 sm:pb-24">
          <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5 sm:space-y-7 text-center">

            <!-- 1. COMPACT CONFIRMATION HEADER -->
            <div class="space-y-3">
              <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/15 text-emerald-800 border border-emerald-500/30 font-anek text-xs font-bold tracking-wider uppercase">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-check text-emerald-600 shrink-0" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="m16 9-5.5 5.5L8 12"></path></svg>
                <span>REGISTRATION CONFIRMED</span>
              </div>
              <h1 class="font-display-hero text-2xl sm:text-3xl lg:text-4xl font-bold text-[#102A56] tracking-tight leading-tight">
                ${escHtml(zoom.thankYouHeadline || 'You’re In! Complete Your Joining Steps')}
              </h1>
              <p class="font-body-editorial text-xs sm:text-sm text-[#64748B] max-w-xl mx-auto leading-relaxed">
                ${subheadingText}
              </p>
              <div id="registration-id-badge-container" class="pt-0.5 flex flex-wrap items-center justify-center gap-2">
                <span id="registration-id-badge" class="font-anek inline-block px-3.5 py-1 rounded-lg bg-[#E6F2FF] text-[#2459A9] text-xs font-mono font-semibold border border-[#70BDFF]/30">Registration Ref: Confirmed</span>
                ${isPaidEvent ? `<span id="payment-status-badge" class="font-anek inline-block px-3.5 py-1 rounded-lg bg-amber-50 text-amber-800 text-xs font-semibold border border-amber-300">Payment Status: Pending Verification</span>` : ''}
              </div>
              ${isPaidEvent ? `<div id="payment-pending-banner" class="max-w-2xl mx-auto mt-3 rounded-2xl bg-amber-50/90 border border-amber-300/80 p-4 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                <div class="space-y-1">
                  <div class="font-anek text-xs font-bold uppercase tracking-wider text-amber-800">Payment Status: Pending (${escHtml(clientConfig.priceLabel)})</div>
                  <p class="font-body-editorial text-xs sm:text-sm text-[#475569]">${hasPaymentUrl ? `Your seat details are saved. Complete your ${escHtml(paymentGatewayLabel)} payment to finalize confirmation. Payment status stays pending until verified via payment gateway confirmation.` : 'Your registration is saved. Payment checkout is being finalized by our team — your seat remains marked Pending until payment confirmation is verified.'}</p>
                </div>
                ${hasPaymentUrl ? `<a id="btn-complete-payment" href="${escHtml(paymentUrl)}" class="font-anek shrink-0 inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-[#102A56] hover:bg-[#2459A9] text-white text-xs font-bold uppercase tracking-wider transition-all shadow-sm">Complete Payment</a>` : ''}
              </div>` : ''}
            </div>

            <!-- 2. INTERACTIVE AUTO-REDIRECT BANNER -->
            ${showAutoRedirect ? `<div id="zoom-redirect-bar" class="rounded-2xl bg-gradient-to-r from-[#E6F2FF] via-white to-[#E6F2FF] border border-[#70BDFF]/50 p-3 sm:p-3.5 shadow-sm text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div class="flex items-center gap-2">
                <span class="w-2.5 h-2.5 rounded-full bg-[#2459A9] animate-ping shrink-0"></span>
                <div class="font-anek text-xs sm:text-sm text-[#102A56]">
                  <span class="font-semibold">Auto-redirecting to Zoom registration in</span>
                  <span id="zoom-redirect-countdown" class="font-mono font-bold text-sm sm:text-base text-[#2459A9] mx-1">${redirectSecs}</span>
                  <span>seconds...</span>
                </div>
              </div>
              <div class="flex items-center gap-2.5 self-end sm:self-auto shrink-0 font-anek">
                <a id="btn-redirect-now" href="${escHtml(zoom.registrationUrl)}" target="_blank" rel="noopener noreferrer" class="px-3.5 py-1.5 rounded-xl bg-[#2459A9] hover:bg-[#102A56] text-white text-xs font-bold tracking-wide transition-all shadow-sm">Go to Zoom Now</a>
                <button id="btn-cancel-zoom-redirect" type="button" class="text-xs text-[#64748B] hover:text-[#102A56] underline cursor-pointer">Stay on page</button>
              </div>
            </div>` : ''}

            <!-- 3. MOBILE FIRST SCREEN DUAL CTA BAR -->
            ${(hasWhatsapp || hasZoomUrl) ? `<div class="md:hidden grid grid-cols-1 ${hasWhatsapp && hasZoomUrl ? 'sm:grid-cols-2' : ''} gap-2.5 pt-0.5">
              ${hasWhatsapp ? `<a id="btn-join-whatsapp-top" href="${escHtml(zoom.whatsappCommunityUrl)}" target="_blank" rel="noopener noreferrer" class="font-anek w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl btn-whatsapp font-bold text-xs tracking-normal shadow-md shadow-emerald-500/20 active:scale-[0.98] transition-all btn-premium">
                ${renderWhatsAppIconSvg('w-4 h-4 fill-current shrink-0')}
                <span>Step 1: Join WhatsApp Community</span>
              </a>` : ''}
              ${hasZoomUrl ? `<a id="btn-register-zoom-top" href="${escHtml(zoom.registrationUrl)}" target="_blank" rel="noopener noreferrer" class="font-anek w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl btn-zoom font-bold text-xs tracking-normal shadow-md shadow-[#2459A9]/20 active:scale-[0.98] transition-all btn-premium">
                ${renderZoomVideoIconSvg('w-3.5 h-3.5 shrink-0')}
                <span>${hasWhatsapp ? 'Step 2: Register on Zoom Pass' : 'Complete Zoom Registration'}</span>
              </a>` : ''}
            </div>` : ''}

            <!-- 4. DUAL ACTION HUB: DETAILED ACTION CARDS -->
            ${(hasWhatsapp || hasZoomUrl || hasZoomCreds) ? `<div class="space-y-4">
              <div class="grid grid-cols-1 ${hasWhatsapp && (hasZoomUrl || hasZoomCreds) ? 'md:grid-cols-2' : ''} gap-5 sm:gap-6 text-left items-stretch">

                ${hasWhatsapp ? `<!-- CARD 1: WHATSAPP COMMUNITY VIP -->
                <div class="rounded-3xl bg-gradient-to-b from-[#F0FDF4] to-white border-2 border-emerald-400/80 p-6 sm:p-8 shadow-md hover:shadow-xl transition-all duration-300 flex flex-col justify-between card-lift-hover relative overflow-hidden group">
                  <div class="absolute -top-12 -right-12 w-36 h-36 bg-emerald-400/10 rounded-full blur-2xl pointer-events-none"></div>
                  <div class="space-y-3.5 relative z-10">
                    <div class="flex items-center justify-between gap-3">
                      <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-800 border border-emerald-500/30 font-anek text-[11px] font-bold tracking-wider uppercase">
                        <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                        STEP 1 — CRITICAL
                      </span>
                      <span class="font-anek text-xs font-semibold text-emerald-700 flex items-center gap-1">
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="w-3.5 h-3.5 text-emerald-600" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/></svg>
                        VIP Access
                      </span>
                    </div>
                    <div class="space-y-1">
                      <h2 class="font-editorial-heading text-xl sm:text-2xl font-bold text-[#102A56] group-hover:text-emerald-800 transition-colors">Join the Official WhatsApp Community</h2>
                      <p class="font-body-editorial text-xs sm:text-sm text-[#475569] leading-relaxed">Never miss the live session. Receive instant reminders, direct join links, and updates for ${escHtml(event.title)} directly on WhatsApp.</p>
                    </div>
                    <ul class="space-y-1.5 pt-1 font-anek text-xs sm:text-[13px] text-[#334155]">
                      <li class="flex items-center gap-2">${checkLiSvg}<span>Direct Zoom join link sent before session start</span></li>
                      <li class="flex items-center gap-2">${checkLiSvg}<span>Session materials &amp; cohort updates</span></li>
                      <li class="flex items-center gap-2">${checkLiSvg}<span>Announcements only • Private &amp; spam-free</span></li>
                    </ul>
                  </div>
                  <div class="pt-5 mt-4 border-t border-emerald-200/60 space-y-2 relative z-10">
                    <a id="btn-join-whatsapp" href="${escHtml(zoom.whatsappCommunityUrl)}" target="_blank" rel="noopener noreferrer" class="font-anek w-full inline-flex items-center justify-center gap-2.5 py-3.5 px-6 rounded-xl btn-whatsapp font-bold text-sm tracking-normal shadow-lg shadow-emerald-500/25 transition-all transform active:scale-[0.99] btn-premium">
                      ${renderWhatsAppIconSvg()}
                      <span>Join WhatsApp Community</span>
                    </a>
                    <p class="font-anek text-[11px] text-center text-[#64748B]">Clicking opens WhatsApp in a secure new tab</p>
                  </div>
                </div>` : ''}

                ${(hasZoomUrl || hasZoomCreds) ? `<!-- CARD 2: ZOOM PRE-REGISTRATION & CREDENTIALS -->
                <div class="rounded-3xl bg-gradient-to-b from-[#F0F7FF] to-white border-2 border-[#2459A9]/60 p-6 sm:p-8 shadow-md hover:shadow-xl transition-all duration-300 flex flex-col justify-between card-lift-hover relative overflow-hidden group">
                  <div class="absolute -top-12 -right-12 w-36 h-36 bg-[#70BDFF]/15 rounded-full blur-2xl pointer-events-none"></div>
                  <div class="space-y-3.5 relative z-10">
                    <div class="flex items-center justify-between gap-3">
                      <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#102A56]/10 text-[#102A56] border border-[#102A56]/20 font-anek text-[11px] font-bold tracking-wider uppercase">
                        ${renderZoomVideoIconSvg('w-3.5 h-3.5 text-[#2459A9]')}
                        ${hasWhatsapp ? 'STEP 2 — ACCESS PASS' : 'ZOOM ACCESS PASS'}
                      </span>
                      <span class="font-anek text-xs font-semibold text-[#2459A9]">Zoom Webinar</span>
                    </div>
                    <div class="space-y-1">
                      <h2 class="font-editorial-heading text-xl sm:text-2xl font-bold text-[#102A56] group-hover:text-[#2459A9] transition-colors">${hasZoomUrl ? 'Pre-Register on Zoom &amp; Save Details' : 'Zoom Session Details'}</h2>
                      <p class="font-body-editorial text-xs sm:text-sm text-[#475569] leading-relaxed">${hasZoomUrl ? 'Pre-register on Zoom to get your dedicated one-click participant link, or save your Meeting ID and Passcode below.' : 'Save your Meeting ID and Passcode below to join the session directly in your Zoom app.'}</p>
                    </div>
                    ${hasZoomCreds ? `<div class="p-3 rounded-2xl bg-white border border-[#D0E4FA] space-y-2 shadow-sm">
                      ${zoom.meetingId ? `<div class="flex items-center justify-between gap-2 text-xs">
                        <span class="font-anek text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">Meeting ID</span>
                        <div class="flex items-center gap-2">
                          <span id="text-meeting-id" class="font-mono font-bold text-sm text-[#102A56]">${escHtml(zoom.meetingId)}</span>
                          <button id="btn-copy-meeting-id" type="button" data-copy-target="${escHtml(zoom.meetingId)}" aria-label="Copy Meeting ID" class="font-anek copy-credential-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F7FAFE] hover:bg-[#E6F2FF] text-[#2459A9] border border-[#D0E4FA] text-xs font-semibold transition-all cursor-pointer">${copyIconSvg}<span class="copy-label copy-text">Copy</span></button>
                        </div>
                      </div>` : ''}
                      ${zoom.passcode ? `<div class="border-t border-[#D0E4FA]/60 pt-1.5 flex items-center justify-between gap-2 text-xs">
                        <span class="font-anek text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">Passcode</span>
                        <div class="flex items-center gap-2">
                          <span id="text-passcode" class="font-mono font-bold text-sm text-[#102A56]">${escHtml(zoom.passcode)}</span>
                          <button id="btn-copy-passcode" type="button" data-copy-target="${escHtml(zoom.passcode)}" aria-label="Copy Passcode" class="font-anek copy-credential-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F7FAFE] hover:bg-[#E6F2FF] text-[#2459A9] border border-[#D0E4FA] text-xs font-semibold transition-all cursor-pointer">${copyIconSvg}<span class="copy-label copy-text">Copy</span></button>
                        </div>
                      </div>` : ''}
                    </div>` : ''}
                  </div>
                  ${hasZoomUrl ? `<div class="pt-5 mt-4 border-t border-[#D0E4FA]/80 space-y-2 relative z-10">
                    <a id="btn-register-zoom" href="${escHtml(zoom.registrationUrl)}" target="_blank" rel="noopener noreferrer" class="font-anek w-full inline-flex items-center justify-center gap-2.5 py-3.5 px-6 rounded-xl btn-zoom font-bold text-sm tracking-normal shadow-lg shadow-[#2459A9]/20 transition-all transform active:scale-[0.99] btn-premium">
                      ${renderZoomVideoIconSvg()}
                      <span>Complete Zoom Registration</span>
                    </a>
                    <p class="font-anek text-[11px] text-center text-[#64748B]">Opens Zoom registration in a secure new tab</p>
                  </div>` : ''}
                </div>` : ''}

              </div>
            </div>` : ''}

            <!-- 5. SESSION DETAILS & CALENDAR INTEGRATION -->
            <div class="rounded-3xl bg-white border border-[#D0E4FA] p-6 sm:p-8 lg:p-10 shadow-lg text-left space-y-5">
              <div class="border-b border-[#D0E4FA]/80 pb-4">
                <span class="font-anek text-xs font-bold tracking-wider uppercase text-[#2459A9] block mb-1">SESSION DETAILS</span>
                <h2 class="font-editorial-heading text-lg sm:text-2xl font-bold text-[#102A56]">${escHtml(event.title)}</h2>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 font-anek text-xs sm:text-sm">
                <div class="p-3.5 rounded-2xl bg-[#F7FAFE] border border-[#D0E4FA]/60 space-y-1">
                  <span class="text-[11px] uppercase tracking-wider text-[#64748B] font-semibold flex items-center gap-1.5"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-calendar w-3.5 h-3.5 text-[#2459A9]" aria-hidden="true"><path d="M8 2v3"></path><path d="M16 2v3"></path><rect x="3" y="3" width="18" height="18" rx="2"></rect><path d="M3 9h18"></path></svg>Date</span>
                  <span class="font-bold text-[#102A56] text-sm block">${escHtml(event.dateDisplay)}</span>
                </div>
                <div class="p-3.5 rounded-2xl bg-[#F7FAFE] border border-[#D0E4FA]/60 space-y-1">
                  <span class="text-[11px] uppercase tracking-wider text-[#64748B] font-semibold flex items-center gap-1.5"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-clock w-3.5 h-3.5 text-[#2459A9]" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="M12 6v6l4 2"></path></svg>Time &amp; Duration</span>
                  <span class="font-bold text-[#102A56] text-sm block">${escHtml(event.timeDisplay)} ${escHtml(event.timezone || 'IST')} (${escHtml(event.duration)})</span>
                </div>
                <div class="p-3.5 rounded-2xl bg-[#F7FAFE] border border-[#D0E4FA]/60 space-y-1">
                  <span class="text-[11px] uppercase tracking-wider text-[#64748B] font-semibold flex items-center gap-1.5"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-globe-2 w-3.5 h-3.5 text-[#2459A9]" aria-hidden="true"><path d="M21.54 15H17a2 2 0 0 0-2 2v4.54"></path><path d="M7 3.34V5a3 3 0 0 0 3 3a2 2 0 0 1 2 2c0 1.1.9 2 2 2a2 2 0 0 0 2-2c0-1.1.9-2 2-2h3.17"></path><path d="M11 21.95V18a2 2 0 0 0-2-2a2 2 0 0 1-2-2v-1a2 2 0 0 0-2-2H2.05"></path><circle cx="12" cy="12" r="10"></circle></svg>Language</span>
                  <span class="font-bold text-[#102A56] text-sm block">${escHtml(event.language)}</span>
                </div>
                <div class="p-3.5 rounded-2xl bg-[#E6F2FF] border border-[#70BDFF]/40 space-y-1">
                  <span class="text-[11px] uppercase tracking-wider text-[#2459A9] font-semibold flex items-center gap-1.5">${renderZoomVideoIconSvg('w-3.5 h-3.5 text-[#2459A9]')}Format</span>
                  <span class="font-bold text-[#2459A9] text-sm block">${escHtml(event.format)}</span>
                </div>
              </div>
              <div class="pt-2 flex flex-wrap items-center gap-3">
                <a id="btn-google-calendar" href="${escHtml(gcalHref)}" target="_blank" rel="noopener noreferrer" class="font-anek inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#102A56] hover:bg-[#2459A9] text-white text-xs font-semibold tracking-wide transition-colors">
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-calendar w-3.5 h-3.5 text-[#70BDFF]" aria-hidden="true"><path d="M8 2v3"></path><path d="M16 2v3"></path><rect x="3" y="3" width="18" height="18" rx="2"></rect><path d="M3 9h18"></path></svg>
                  <span>Add to Google Calendar</span>
                </a>
                <button id="btn-download-ics" type="button" class="font-anek inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F7FAFE] hover:bg-[#E6F2FF] text-[#102A56] border border-[#D0E4FA] text-xs font-semibold tracking-wide transition-colors cursor-pointer">
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-download w-3.5 h-3.5 text-[#2459A9]" aria-hidden="true"><path d="M12 15V3"></path><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><path d="m7 10 5 5 5-5"></path></svg>
                  <span>Download iCal / Outlook (.ics)</span>
                </button>
              </div>
            </div>

            <!-- 6. WHAT HAPPENS NEXT -->
            <div class="rounded-3xl bg-[#102A56] text-white p-6 sm:p-8 lg:p-10 shadow-xl border border-[#2459A9] text-left space-y-5">
              <div class="space-y-1">
                <span class="font-anek text-xs font-bold tracking-wider uppercase text-[#70BDFF]">WHAT HAPPENS NEXT</span>
                <h3 class="font-editorial-heading text-lg sm:text-2xl font-bold text-white">Next Steps for Your Session</h3>
              </div>
              <div class="space-y-3.5">
                ${nextSteps.map((html, idx) => `<div class="flex items-start gap-3.5">
                  <div class="w-6 h-6 rounded-full bg-[#70BDFF] text-[#102A56] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">${idx + 1}</div>
                  <p class="font-body-editorial text-xs sm:text-sm text-[#E6F2FF] leading-relaxed">${html}</p>
                </div>`).join('\n                ')}
              </div>
            </div>

            <!-- 7. NAVIGATION RETURN -->
            <div class="pt-2 flex flex-wrap items-center justify-center gap-3.5">
              <a class="font-anek inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#2459A9] hover:bg-[#102A56] text-white font-semibold text-xs sm:text-sm transition-all shadow-md" href="/">
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-house" aria-hidden="true"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"></path><path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path></svg>
                <span>Return to Homepage</span>
              </a>
              <a class="font-anek inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white hover:bg-[#F7FAFE] text-[#102A56] border border-[#D0E4FA] font-medium text-xs sm:text-sm transition-all" href="/events">Browse All Events</a>
              <a class="font-anek inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white hover:bg-[#F7FAFE] text-[#102A56] border border-[#D0E4FA] font-medium text-xs sm:text-sm transition-all" href="/contact">
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-mail text-[#2459A9]" aria-hidden="true"><path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7"></path><rect x="2" y="4" width="20" height="16" rx="2"></rect></svg>
                <span>Have Questions? Contact Support</span>
              </a>
            </div>

          </div>
        </div>
      </main>

${renderGlobalFooter()}
    </div>

    <script>
      window.__EVENT_CONFIG__ = ${safeJsonForScript(clientConfig)};
    </script>
    <script type="module" src="/js/main.js"></script>
    <script type="module" src="/js/scroll-reveal.js"></script>
    <script type="module" src="/events/js/dynamic-event-thank-you.js"></script>
  </body>
</html>`;
}

/**
 * Render the public Events listing page (/events/index.html) preserving existing design & tests.
 */
export function renderEventsListingHtml(allEvents, options = {}) {
  const allRegistrations = Array.isArray(options.allRegistrations)
    ? options.allRegistrations
    : getStoredRegistrations();

  const publicEvents = allEvents.filter(
    (ev) => (ev.status === 'published' || ev.status === 'completed') && ev.showOnListing !== false
  );

  // Featured event: prefer published + featured, then first published, then first listed
  const featured =
    publicEvents.find((ev) => ev.featured && ev.status === 'published') ||
    publicEvents.find((ev) => ev.status === 'published') ||
    publicEvents[0] ||
    null;

  const schemaGraph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Person',
        '@id': 'https://raageshambattu.com/#person',
        name: 'Raagesh Ambattu',
        jobTitle: 'The Inner Awakener & Transformation Guide',
        url: 'https://raageshambattu.com',
        image: 'https://raageshambattu.com/assets/Images/RAAGESH-AMBATTU-24-1.png',
        sameAs: ['https://www.linkedin.com/in/raagesh-ambattu-800039363/'],
        description: 'Raagesh Ambattu is a mentor and inner transformation guide who helps people activate the unseen forces that drive success, love, health, and peace.',
      },
      {
        '@type': 'WebSite',
        '@id': 'https://raageshambattu.com/#website',
        url: 'https://raageshambattu.com',
        name: 'Raagesh Ambattu — The Inner Awakener',
        publisher: { '@id': 'https://raageshambattu.com/#person' },
      },
      ...publicEvents.map((ev) => {
        const avail = evaluateRegistrationAvailability(ev, countRegistrationsForEvent(ev, allRegistrations));
        const isOffline = (ev.mode || 'Online') === 'Offline';
        return {
          '@type': 'Event',
          '@id': `https://raageshambattu.com/events/${ev.slug}#event`,
          name: ev.title,
          description: ev.shortDescription || ev.description,
          ...(ev.startDateISO ? { startDate: ev.startDateISO } : {}),
          ...(ev.endDateISO ? { endDate: ev.endDateISO } : {}),
          eventAttendanceMode: isOffline
            ? 'https://schema.org/OfflineEventAttendanceMode'
            : 'https://schema.org/OnlineEventAttendanceMode',
          eventStatus: ev.status === 'completed'
            ? 'https://schema.org/EventCompleted'
            : 'https://schema.org/EventScheduled',
          location: isOffline
            ? { '@type': 'Place', name: ev.location || 'Offline Venue', address: ev.location || 'TBA' }
            : { '@type': 'VirtualLocation', url: `https://raageshambattu.com/events/${ev.slug}` },
          performer: { '@id': 'https://raageshambattu.com/#person' },
          offers: {
            '@type': 'Offer',
            price: String(ev.price?.amount ?? 0),
            priceCurrency: ev.price?.currency || 'INR',
            availability: avail.isOpen ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
          },
        };
      }),
    ],
  };

  const featuredAvail = featured
    ? evaluateRegistrationAvailability(featured, countRegistrationsForEvent(featured, allRegistrations))
    : { isOpen: false, reason: '' };
  const featuredOffline = featured && (featured.mode || 'Online') === 'Offline';
  const featuredModeLabel = featured
    ? (featuredOffline ? `Offline${featured.location ? ` · ${featured.location}` : ''}` : `Online${featured.platform ? ` · ${featured.platform}` : ''}`)
    : '';

  const featuredBlock = featured
    ? `<section class="py-16 sm:py-24 bg-white border-b border-[#D0E4FA]">
        <div class="max-w-7xl mx-auto px-6 sm:px-8">
          <div data-reveal="fade-up">
            <div class="flex items-center justify-between mb-8">
              <div class="flex items-center gap-2.5">
                <span class="w-6 h-px bg-[#2459A9]"></span>
                <span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">Featured Live Experience</span>
              </div>
            </div>
            <div class="rounded-3xl bg-gradient-to-br from-[#102A56] via-[#153468] to-[#0A1B38] text-white p-7 sm:p-10 lg:p-12 shadow-2xl border border-[#2459A9] relative overflow-hidden text-left card-lift-hover">
              <div class="absolute top-0 right-0 w-96 h-96 bg-[#70BDFF]/15 rounded-full blur-3xl pointer-events-none animate-ambient-drift"></div>
              <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center relative z-10">
                <div class="lg:col-span-6 order-1">
                  <a class="block relative rounded-2xl overflow-hidden shadow-2xl border border-white/20 aspect-[16/9] group bg-[#0A1B38]" aria-label="View event details for ${escHtml(featured.title)}" href="/events/${escHtml(featured.slug)}">
                    <img alt="${escHtml(featured.title)}" class="w-full h-full object-cover object-center card-zoom-img" fetchpriority="high" decoding="async" loading="eager" src="${escHtml(featured.cardImage || featured.bannerImage)}">
                  </a>
                </div>
                <div class="lg:col-span-6 order-2 space-y-6">
                  <div class="flex flex-wrap items-center gap-2.5">
                    ${featured.status === 'completed'
                      ? '<span class="font-anek inline-flex items-center gap-2 text-xs font-bold tracking-wider uppercase text-white bg-white/10 px-3.5 py-1.5 rounded-full border border-white/20 shadow-sm">COMPLETED</span>'
                      : !featuredAvail.isOpen
                      ? '<span class="font-anek inline-flex items-center gap-2 text-xs font-bold tracking-wider uppercase text-rose-700 bg-rose-50 px-3.5 py-1.5 rounded-full border border-rose-200 shadow-sm">REGISTRATION CLOSED</span>'
                      : '<span class="font-anek inline-flex items-center gap-2 text-xs font-bold tracking-wider uppercase text-emerald-300 bg-emerald-950/60 px-3.5 py-1.5 rounded-full border border-emerald-500/40 shadow-sm"><span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>REGISTRATION OPEN</span>'}
                    <span class="font-anek text-xs font-bold uppercase tracking-wider text-[#70BDFF] bg-white/10 px-3 py-1.5 rounded-full border border-white/15">${escHtml(featured.eventType || 'Webinar')} · ${escHtml(featuredModeLabel)}</span>
                  </div>
                  <div class="space-y-3">
                    <h2 class="font-display-hero text-2xl sm:text-3xl lg:text-[36px] font-bold text-white tracking-tight leading-snug"><a class="hover:text-[#70BDFF] transition-colors" href="/events/${escHtml(featured.slug)}">${escHtml(featured.title)}</a></h2>
                    ${(featured.shortTagline || featured.subtitle) ? `<p class="font-card-title text-sm sm:text-base font-semibold text-[#70BDFF]">${escHtml(featured.shortTagline || featured.subtitle)}</p>` : ''}
                    <p class="font-body-editorial text-sm sm:text-base text-[#E6F2FF]/90 leading-relaxed">${escHtml(featured.shortDescription || featured.description)}</p>
                  </div>
                  <div class="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-white/15 font-anek text-xs sm:text-sm text-[#E6F2FF]">
                    <div><span class="text-[10px] uppercase tracking-wider text-[#70BDFF] font-semibold block mb-1">Date</span><span class="font-bold text-white text-xs sm:text-sm">${escHtml(featured.dateDisplay)}</span></div>
                    <div><span class="text-[10px] uppercase tracking-wider text-[#70BDFF] font-semibold block mb-1">Time</span><span class="font-bold text-white text-xs sm:text-sm">${escHtml(featured.timeShort || featured.timeDisplay)} ${escHtml(featured.timezone || 'IST')}</span></div>
                    <div><span class="text-[10px] uppercase tracking-wider text-[#70BDFF] font-semibold block mb-1">${featuredOffline ? 'Venue' : 'Mode & Language'}</span><span class="font-bold text-white text-xs sm:text-sm">${escHtml(featuredModeLabel)} · ${escHtml(featured.language)}</span></div>
                    <div><span class="text-[10px] uppercase tracking-wider text-[#70BDFF] font-semibold block mb-1">Registration Fee</span><span class="font-bold text-[#70BDFF] text-xs sm:text-sm">${escHtml(featured.price?.label || '100% Free')}</span></div>
                  </div>
                  <div class="pt-2 flex flex-wrap items-center gap-4">
                    <a class="font-anek inline-flex items-center gap-2 px-8 py-3.5 sm:py-4 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] font-bold text-sm tracking-wide shadow-lg shadow-[#70BDFF]/20 btn-premium group" href="/events/${escHtml(featured.slug)}"><span>${featured.status === 'completed' || !featuredAvail.isOpen ? 'View Details' : 'Register Now'}</span>${renderArrowRightSvg()}</a>
                    <span class="font-anek text-xs text-[#E6F2FF]/70">${escHtml(featured.accessNote || '')}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>`
    : '';

  const renderListingCard = (ev) => {
    const isComp = ev.status === 'completed';
    const regCount = countRegistrationsForEvent(ev, allRegistrations);
    const avail = evaluateRegistrationAvailability(ev, regCount);
    const isClosed = !avail.isOpen;
    const isOffline = (ev.mode || 'Online') === 'Offline';
    const modeIndicator = isOffline
      ? `Offline${ev.location ? ` · ${ev.location}` : ''}`
      : `Online${ev.platform ? ` · ${ev.platform}` : ''}`;

    const statusPill = isComp
      ? '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold bg-[#E6F2FF] text-[#102A56] border border-[#D0E4FA]">Completed</span>'
      : isClosed
      ? '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold bg-rose-50 text-rose-700 border border-rose-200">Registration Closed</span>'
      : '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>Registration Open</span>';

    return `<div class="h-full">
                <article class="group rounded-3xl bg-white border border-[#D0E4FA] hover:border-[#2459A9] overflow-hidden shadow-sm card-lift-hover flex flex-col justify-between text-left h-full">
                  <div>
                    <a class="block relative aspect-[16/9] overflow-hidden bg-[#102A56]" aria-label="View event details for ${escHtml(ev.title)}" href="/events/${escHtml(ev.slug)}">
                      <img alt="${escHtml(ev.title)}" class="w-full h-full object-cover object-center card-zoom-img" loading="lazy" decoding="async" src="${escHtml(ev.cardImage || ev.bannerImage)}">
                    </a>
                    <div class="p-7 sm:p-8 space-y-4">
                      <div class="flex flex-wrap items-center justify-between gap-2 font-anek text-xs">
                        ${statusPill}
                        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F7FAFE] border border-[#D0E4FA] font-bold text-[#102A56]">${escHtml(ev.eventType || 'Webinar')} · ${escHtml(ev.mode || 'Online')}</span>
                      </div>
                      <div class="space-y-1.5">
                        <h3 class="font-card-title text-xl sm:text-2xl font-bold text-[#102A56] group-hover:text-[#2459A9] transition-colors leading-snug"><a class="hover:underline" href="/events/${escHtml(ev.slug)}">${escHtml(ev.title)}</a></h3>
                        ${(ev.shortTagline || ev.subtitle) ? `<p class="font-anek text-xs sm:text-sm font-semibold text-[#2459A9]">${escHtml(ev.shortTagline || ev.subtitle)}</p>` : ''}
                      </div>
                      <p class="font-body-editorial text-xs sm:text-sm text-[#475569] leading-relaxed">${escHtml(ev.shortDescription || ev.description)}</p>
                      <div class="pt-3 border-t border-[#D0E4FA]/60 space-y-2 font-anek text-xs text-[#64748B]">
                        <div class="flex items-center gap-2"><span>Date: <strong class="text-[#102A56] font-semibold">${escHtml(ev.dateDisplay)}</strong></span></div>
                        <div class="flex items-center gap-2"><span>Time: <strong class="text-[#102A56] font-semibold">${escHtml(ev.timeShort || ev.timeDisplay)} ${escHtml(ev.timezone || 'IST')} (${escHtml(ev.duration)})</strong></span></div>
                        <div class="flex items-center gap-2"><span>Mode: <strong class="text-[#102A56] font-semibold">${escHtml(modeIndicator)} · ${escHtml(ev.language)}</strong></span></div>
                      </div>
                    </div>
                  </div>
                  <div class="p-7 sm:p-8 pt-0 border-t border-[#D0E4FA]/60 mt-4 flex items-center justify-between gap-4">
                    <div>
                      <span class="font-anek text-[10px] uppercase tracking-wider text-[#64748B] block font-semibold">Registration Fee</span>
                      <span class="font-anek text-base font-bold text-[#102A56]">${escHtml(ev.price?.label || '100% Free')}</span>
                    </div>
                    <a class="font-anek inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl ${isComp || isClosed ? 'bg-[#102A56] hover:bg-[#2459A9]' : 'bg-[#2459A9] hover:bg-[#102A56]'} text-white text-xs font-semibold tracking-wide btn-premium shadow-sm group/btn" href="/events/${escHtml(ev.slug)}"><span>${isComp || isClosed ? 'View Details' : 'Register Now'}</span>${renderArrowRightSvg('w-3.5 h-3.5 group-hover/btn:translate-x-1 transition-transform')}</a>
                  </div>
                </article>
              </div>`;
  };

  const upcomingEvents = publicEvents.filter((ev) => ev.status !== 'completed');
  const completedEvents = publicEvents.filter((ev) => ev.status === 'completed');

  const eventCardsHtml = upcomingEvents.length
    ? upcomingEvents.map(renderListingCard).join('\n')
    : `<div class="lg:col-span-2 rounded-3xl bg-white border border-[#D0E4FA] p-10 text-center space-y-3">
        <h3 class="font-card-title text-xl font-bold text-[#102A56]">New Live Sessions Coming Soon</h3>
        <p class="font-body-editorial text-sm text-[#64748B]">Join our priority notification list below to receive upcoming event dates and Zoom links first.</p>
      </div>`;

  const completedSectionHtml = completedEvents.length
    ? `
          <section class="py-16 sm:py-24 bg-white border-b border-[#D0E4FA]">
            <div class="max-w-7xl mx-auto px-6 sm:px-8 space-y-10">
              <div data-reveal="fade-up">
                <div class="text-left space-y-2.5 max-w-2xl">
                  <div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">Past Editions</span></div>
                  <h2 class="font-editorial-heading text-3xl sm:text-4xl font-bold text-[#102A56] tracking-tight">Completed Sessions</h2>
                  <p class="font-body-editorial text-sm sm:text-base text-[#64748B]">Archive of recently conducted masterclasses and guided healing workshops.</p>
                </div>
              </div>
              <div data-stagger="100" class="grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
${completedEvents.map(renderListingCard).join('\n')}
              </div>
            </div>
          </section>`
    : '';

  const listingFaqs = [
    {
      q: "Are Raagesh Ambattu's live webinars free to attend?",
      a: 'Many introductory masterclasses—including Chakra Awareness and introductory EFT workshops—are completely free as community initiatives. Paid intensives clearly display their fee on the event page.',
    },
    {
      q: 'What platform is used and how will I receive joining instructions?',
      a: 'All live sessions are hosted interactively via Zoom. Immediately after registering, you are redirected to the confirmation page and joining details are shared via email and WhatsApp prior to the session.',
    },
    {
      q: 'Do I need previous background in meditation or energy work?',
      a: 'No prior experience is required. Sessions are structured for beginners as well as practitioners seeking practical emotional clarity, nervous-system regulation, and grounded daily tools.',
    },
    {
      q: 'What language will the sessions be delivered in?',
      a: 'Live sessions are primarily delivered in Malayalam or English depending on the cohort, and the exact language is always listed clearly on every event card and detail page.',
    },
  ];
  const listingFaqHtml = listingFaqs
    .map(
      (faq, idx) => `<div data-faq-item class="rounded-2xl border border-[#D0E4FA] bg-white overflow-hidden transition-colors shadow-sm card-lift-hover">
                  <button type="button" data-faq-trigger aria-expanded="${idx === 0 ? 'true' : 'false'}" class="w-full p-5 sm:p-6 text-left flex items-center justify-between gap-4 font-card-title text-base sm:text-lg font-bold text-[#102A56] hover:text-[#2459A9] transition-colors focus:outline-none cursor-pointer">
                    <span>${escHtml(faq.q)}</span>
                    <svg data-faq-icon xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-down w-5 h-5 text-[#2459A9] transform transition-transform duration-200 shrink-0 ${idx === 0 ? 'rotate-180' : ''}" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>
                  </button>
                  <div data-faq-content class="${idx === 0 ? '' : 'hidden '}px-5 sm:px-6 pb-5 sm:pb-6 pt-0 font-body-editorial text-sm text-[#475569] leading-relaxed border-t border-[#D0E4FA]/50">${escHtml(faq.a)}</div>
                </div>`
    )
    .join('\n');

  const listingFaqSectionHtml = `
          <section class="py-20 sm:py-24 bg-[#F7FAFE] border-b border-[#D0E4FA]">
            <div class="max-w-4xl mx-auto px-6 sm:px-8 text-left space-y-10">
              <div data-reveal="fade-up">
                <div class="space-y-2">
                  <div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">Got Questions?</span></div>
                  <h2 class="font-editorial-heading text-2xl sm:text-3xl font-bold text-[#102A56] tracking-tight">Frequently Asked Questions About Live Sessions</h2>
                </div>
              </div>
              <div class="space-y-3.5">
${listingFaqHtml}
              </div>
              <div class="pt-2 text-center sm:text-left flex flex-wrap items-center gap-4">
                <a class="font-anek px-6 py-3 rounded-xl bg-[#2459A9] hover:bg-[#102A56] text-white font-semibold text-xs tracking-normal shadow-sm btn-premium" href="${ctaPrimaryLinkForFaq(featured)}">Reserve Webinar Spot</a>
                <a class="font-anek text-xs text-[#2459A9] hover:underline font-semibold" href="/contact">Have a specific question? Contact us →</a>
              </div>
            </div>
          </section>`;

  function ctaPrimaryLinkForFaq(feat) {
    return feat ? `/events/${escHtml(feat.slug)}` : '/contact?subject=Priority-Event-Alerts';
  }

  const ctaPrimaryLink = featured ? `/events/${escHtml(featured.slug)}` : '/contact?subject=Priority-Event-Alerts';

  return `<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/png" href="/assets/Logo/raagesh-ambattu.png" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    ${featured ? `<link rel="preload" as="image" href="${escHtml(featured.cardImage || featured.bannerImage)}" fetchpriority="high" />` : ''}

    <!-- Primary SEO Meta Tags -->
    <title>Live Events & Webinars | Raagesh Ambattu — The Inner Awakener</title>
    <meta name="title" content="Live Events & Webinars | Raagesh Ambattu — The Inner Awakener" />
    <meta name="description" content="Discover upcoming live webinars and events with Raagesh Ambattu. Explore guided inner transformation, manifestation, and emotional healing experiences." />
    <meta name="keywords" content="Raagesh Ambattu, The Inner Awakener, Inner Transformation, Manifestation Coach, Law of Attraction, Subconscious Reprogramming, Money Mindset, Mind Training, Personal Growth, NLP, Kerala, Malayalam Personal Development" />
    <meta name="author" content="Raagesh Ambattu" />
    <meta name="robots" content="index, follow" />
    <meta name="theme-color" content="#102A56" />
    <link rel="canonical" href="https://raageshambattu.com/events" />

    <!-- Open Graph / Facebook -->
    <meta property="og:type" content="website" />
    <meta property="og:url" content="https://raageshambattu.com/events" />
    <meta property="og:title" content="Live Events & Webinars | Raagesh Ambattu — The Inner Awakener" />
    <meta property="og:description" content="Discover upcoming live webinars and events with Raagesh Ambattu." />
    <meta property="og:image" content="https://raageshambattu.com/assets/Images/RAAGESH-AMBATTU-24-1.png" />

    <!-- Twitter -->
    <meta property="twitter:card" content="summary_large_image" />
    <meta property="twitter:url" content="https://raageshambattu.com/events" />
    <meta property="twitter:title" content="Live Events & Webinars | Raagesh Ambattu — The Inner Awakener" />
    <meta property="twitter:description" content="Discover upcoming live webinars and events with Raagesh Ambattu." />
    <meta property="twitter:image" content="https://raageshambattu.com/assets/Images/RAAGESH-AMBATTU-24-1.png" />

    <!-- Fonts: Anek Malayalam & Anek Latin & DM Serif Display -->
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" media="print" onload="this.media='all'" />
    <noscript><link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" /></noscript>

    <!-- Stylesheet -->
    <link rel="stylesheet" href="/css/main.css" />
    <style>
      .priority-cta-grid { display: grid; grid-template-columns: 1fr; gap: 1.75rem; align-items: center; }
      .priority-cta-actions { text-align: center; }
      @media (min-width: 1024px) {
        .priority-cta-grid { grid-template-columns: minmax(0, 1fr) auto; gap: 2.5rem; }
        .priority-cta-actions { text-align: right; }
      }
    </style>

    <!-- Schema.org Structured Data -->
    <script type="application/ld+json">
${safeJsonForScript(schemaGraph)}
    </script>
${renderTrackingHead()}
  </head>
  <body class="bg-[#F7FAFE] text-[#19263B] antialiased selection:bg-[#70BDFF] selection:text-[#102A56]">
    <div class="flex flex-col min-h-screen bg-[#F7FAFE] text-[#19263B] antialiased">
${renderGlobalHeader(true)}
      <main class="flex-1">
        <div class="bg-[#F7FAFE] text-[#19263B] selection:bg-[#70BDFF] selection:text-[#102A56]">
          <section class="relative pt-32 pb-16 sm:pt-36 sm:pb-20 lg:pt-40 lg:pb-22 border-b border-[#D0E4FA] overflow-hidden bg-white">
            <div class="absolute top-0 right-0 w-2/3 h-full blue-gradient-hero pointer-events-none opacity-50"></div>
            <div class="absolute top-1/3 left-10 w-96 h-96 bg-[#70BDFF]/10 rounded-full blur-3xl pointer-events-none"></div>
            <div class="max-w-7xl mx-auto px-6 sm:px-8 relative z-10 text-left space-y-6">
              <div class="flex items-center gap-3 animate-hero-eyebrow"><span class="w-8 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-bold tracking-[0.2em] text-[#2459A9] uppercase">LIVE EXPERIENCES &amp; CALENDAR</span></div>
              <h1 class="font-display-hero text-4xl sm:text-5xl lg:text-[62px] font-bold text-[#102A56] leading-[1.08] tracking-tight max-w-4xl animate-hero-headline">Experiences That Open <br class="hidden sm:inline"><span class="text-[#2459A9]">New Possibilities.</span></h1>
              <p class="font-body-editorial text-base sm:text-lg text-[#64748B] max-w-2xl leading-relaxed animate-hero-paragraph">Explore upcoming live webinars and guided learning experiences with Raagesh Ambattu, designed to encourage reflection, subconscious awareness, and inner transformation.</p>
              <div class="pt-2 flex flex-wrap items-center gap-3 sm:gap-4 font-anek text-xs sm:text-[13px] text-[#475569] animate-hero-actions">
                <div class="flex items-center gap-2 bg-[#F7FAFE] px-3.5 py-1.5 rounded-full border border-[#D0E4FA]">${renderCheckIconSvg()}<span>Grounded, reflective frameworks</span></div>
                <div class="flex items-center gap-2 bg-[#F7FAFE] px-3.5 py-1.5 rounded-full border border-[#D0E4FA]">${renderCheckIconSvg()}<span>Interactive live participation</span></div>
                <div class="flex items-center gap-2 bg-[#F7FAFE] px-3.5 py-1.5 rounded-full border border-[#D0E4FA]">${renderCheckIconSvg()}<span>Natively delivered in Malayalam</span></div>
              </div>
            </div>
          </section>

${featuredBlock}

          <section class="py-20 sm:py-28 bg-[#F7FAFE] border-b border-[#D0E4FA]">
            <div class="max-w-7xl mx-auto px-6 sm:px-8 space-y-10">
              <div data-reveal="fade-up">
                <div class="text-left space-y-2.5 max-w-2xl">
                  <div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">Learning Calendar</span></div>
                  <h2 class="font-editorial-heading text-3xl sm:text-4xl font-bold text-[#102A56] tracking-tight">Scheduled Live Sessions</h2>
                  <p class="font-body-editorial text-sm sm:text-base text-[#64748B]">Confirmed dates for upcoming and recent live masterclasses with Raagesh Ambattu.</p>
                </div>
              </div>
              <div data-stagger="100" class="grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
${eventCardsHtml}
              </div>
              <div class="mt-8 rounded-3xl bg-gradient-to-br from-[#102A56] via-[#143568] to-[#0A1B38] text-white p-7 sm:p-10 lg:p-12 border border-[#2459A9] shadow-xl text-left relative overflow-hidden card-lift-hover">
                <div class="absolute top-0 right-0 w-80 h-80 bg-[#70BDFF]/10 rounded-full blur-3xl pointer-events-none"></div>
                <div class="priority-cta-grid relative z-10">
                  <div class="space-y-4">
                    <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#70BDFF]/20 text-[#70BDFF] border border-[#70BDFF]/30 font-anek text-xs font-semibold uppercase tracking-wider"><span>Priority Announcements</span></div>
                    <h3 class="font-card-title text-2xl sm:text-3xl font-bold text-white leading-snug">Be Notified When New Dates Are Finalized</h3>
                    <p class="font-body-editorial text-sm sm:text-base text-[#E6F2FF]/85 leading-relaxed max-w-2xl">Raagesh Ambattu periodically hosts interactive masterclasses, guided meditations, and private mentoring cohorts. Join our community notification list to receive room access links and dates as soon as they are announced.</p>
                  </div>
                  <div class="priority-cta-actions space-y-3 shrink-0">
                    <a class="font-anek w-full sm:w-auto inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] font-semibold text-xs tracking-normal shadow-md btn-premium" href="/contact?subject=Priority-Event-Alerts"><span>Join Priority Notification List</span>${renderArrowRightSvg('w-3.5 h-3.5')}</a>
                    <p class="font-anek text-[11px] text-[#E6F2FF]/60">Planning a corporate session? <a class="underline hover:text-white" href="/contact?subject=Private-Group-Session">Contact office</a></p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section class="py-20 sm:py-28 bg-white border-b border-[#D0E4FA]">
            <div class="max-w-7xl mx-auto px-6 sm:px-8 space-y-12">
              <div data-reveal="fade-up">
                <div class="text-left space-y-2.5 max-w-2xl">
                  <div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">Session Standards</span></div>
                  <h2 class="font-editorial-heading text-3xl sm:text-4xl font-bold text-[#102A56] tracking-tight">What to Expect in Raagesh's Live Sessions</h2>
                  <p class="font-body-editorial text-base text-[#64748B]">Every masterclass is structured to ensure real personal value without exaggerated promises.</p>
                </div>
              </div>
              <div data-stagger="80" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 text-left">
                <div class="h-full"><div class="p-6 rounded-2xl bg-[#F7FAFE] border border-[#D0E4FA] space-y-3 card-lift-hover h-full"><h3 class="font-card-title text-base font-bold text-[#102A56]">Safe, Focused Atmosphere</h3><p class="font-body-editorial text-xs sm:text-sm text-[#64748B] leading-relaxed">Dedicated virtual rooms engineered for quiet focus, self-inquiry, and distraction-free learning.</p></div></div>
                <div class="h-full"><div class="p-6 rounded-2xl bg-[#F7FAFE] border border-[#D0E4FA] space-y-3 card-lift-hover h-full"><h3 class="font-card-title text-base font-bold text-[#102A56]">Nuanced Malayalam Delivery</h3><p class="font-body-editorial text-xs sm:text-sm text-[#64748B] leading-relaxed">Taught natively in Malayalam to preserve cultural depth and intuitive emotional resonance.</p></div></div>
                <div class="h-full"><div class="p-6 rounded-2xl bg-[#F7FAFE] border border-[#D0E4FA] space-y-3 card-lift-hover h-full"><h3 class="font-card-title text-base font-bold text-[#102A56]">Direct Participant Q&amp;A</h3><p class="font-body-editorial text-xs sm:text-sm text-[#64748B] leading-relaxed">Open question-and-answer periods where you can clarify personal blockages directly with Raagesh.</p></div></div>
                <div class="h-full"><div class="p-6 rounded-2xl bg-[#F7FAFE] border border-[#D0E4FA] space-y-3 card-lift-hover h-full"><h3 class="font-card-title text-base font-bold text-[#102A56]">Practical Daily Integration</h3><p class="font-body-editorial text-xs sm:text-sm text-[#64748B] leading-relaxed">Actionable inquiry exercises that seamlessly translate into your daily routine and relationships.</p></div></div>
              </div>
            </div>
          </section>
${completedSectionHtml}
${listingFaqSectionHtml}

          <section class="py-24 sm:py-32 bg-gradient-to-b from-[#102A56] via-[#143568] to-[#0A1B38] text-white relative overflow-hidden text-center">
            <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-[#70BDFF]/10 rounded-full blur-3xl pointer-events-none animate-ambient-drift"></div>
            <div class="max-w-4xl mx-auto px-6 sm:px-8 relative z-10 space-y-8">
              <div data-reveal="fade-up">
                <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#70BDFF]/20 text-[#70BDFF] border border-[#70BDFF]/30 font-anek text-xs font-semibold tracking-wide"><span>CONTINUOUS INNER EVOLUTION</span></div>
                <h2 class="font-editorial-heading text-3xl sm:text-4xl lg:text-5xl font-bold text-white tracking-tight mt-4">Find the Experience That Speaks to You</h2>
                <p class="font-body-editorial text-base sm:text-lg text-[#E6F2FF]/90 max-w-2xl mx-auto leading-relaxed mt-4">Whether you are beginning with our free introductory live webinar or exploring ongoing personal mentorship, your pathway starts with awareness.</p>
                <div class="flex flex-wrap items-center justify-center gap-4 pt-6">
                  <a class="font-anek px-8 py-4 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] font-bold text-sm tracking-normal shadow-xl shadow-[#70BDFF]/20 btn-premium" href="${ctaPrimaryLink}">${featured ? `Explore ${escHtml(featured.title)}` : 'Get Notified'}</a>
                  <a class="font-anek inline-flex items-center gap-2 px-8 py-4 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm tracking-normal border border-white/20 btn-premium" href="/contact?subject=General-Events-Enquiry"><span>Contact Raagesh's Office</span></a>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>
${renderGlobalFooter()}
    </div>
    <script type="module" src="/js/main.js"></script>
    <script type="module" src="/js/scroll-reveal.js"></script>
    <script type="module" src="/events/js/events-listing.js"></script>
  </body>
</html>`;
}

function safeRemoveSlugDirectory(slug) {
  if (!slug || !SLUG_REGEX.test(slug) || RESERVED_SLUGS.has(slug)) return;
  const targetDir = path.resolve(EVENTS_DIR, slug);
  if (!targetDir.startsWith(EVENTS_DIR + path.sep)) return;
  if (fs.existsSync(targetDir)) {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
}

function syncSitemapXml(allEvents) {
  try {
    if (!fs.existsSync(SITEMAP_PATH)) return;
    const raw = fs.readFileSync(SITEMAP_PATH, 'utf8');
    const urlMatches = raw.match(/<url>[\s\S]*?<\/url>/g) || [];
    const nonEventUrls = urlMatches.filter((block) => !block.includes('https://raageshambattu.com/events/'));

    const today = new Date().toISOString().slice(0, 10);
    const eventUrls = allEvents
      .filter((ev) => ev.status === 'published' || ev.status === 'completed')
      .map((ev) => {
        const lastmod = (ev.updatedAt || today).slice(0, 10);
        return `  <url>\n    <loc>https://raageshambattu.com/events/${escHtml(ev.slug)}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.95</priority>\n  </url>`;
      });

    const rebuilt = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...nonEventUrls.map((u) => '  ' + u.trim()), ...eventUrls].join('\n')}\n</urlset>\n`;
    fs.writeFileSync(SITEMAP_PATH, rebuilt, 'utf8');
  } catch (err) {
    console.warn('[Sitemap Sync] Failed to update sitemap.xml:', err.message);
  }
}

/**
 * Synchronize static HTML files on disk for published/completed events,
 * remove unpublished/deleted slug directories, regenerate /events/index.html, and update sitemap.xml.
 */
export function syncEventsToDisk(allEvents, options = {}) {
  const { previousSlug = null, deletedSlug = null, targetSlug = null, listingOnly = false } = options;
  const sharedContent = getSharedContent();
  const allRegistrations = getStoredRegistrations();

  if (previousSlug && !allEvents.some((ev) => ev.slug === previousSlug)) {
    safeRemoveSlugDirectory(previousSlug);
  }
  if (deletedSlug) {
    safeRemoveSlugDirectory(deletedSlug);
  }

  for (const ev of allEvents) {
    if (!ev.slug || !SLUG_REGEX.test(ev.slug) || RESERVED_SLUGS.has(ev.slug)) continue;
    if (listingOnly) continue;
    if (targetSlug && ev.slug !== targetSlug) continue;

    if (ev.status === 'published' || ev.status === 'completed') {
      if (ev.preserveStaticHtml) {
        // Leave original hand-crafted static HTML files untouched
        continue;
      }
      const eventDir = path.join(EVENTS_DIR, ev.slug);
      const tyDir = path.join(eventDir, 'thank-you');
      fs.mkdirSync(tyDir, { recursive: true });
      writeFileResilient(
        path.join(eventDir, 'index.html'),
        renderEventLandingHtml(ev, { sharedContent, allRegistrations })
      );
      writeFileResilient(path.join(tyDir, 'index.html'), renderEventThankYouHtml(ev));
    } else {
      // Draft / unpublished events must not have live public pages
      if (!ev.preserveStaticHtml) {
        safeRemoveSlugDirectory(ev.slug);
      }
    }
  }

  // Update events/index.html listing
  writeFileResilient(
    path.join(EVENTS_DIR, 'index.html'),
    renderEventsListingHtml(allEvents, { allRegistrations })
  );
  syncSitemapXml(allEvents);
}
