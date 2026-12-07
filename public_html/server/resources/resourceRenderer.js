/**
 * Dynamic Resource Portal, Individual Resource Landing Page, Thank-You Page & Sitemap Renderer
 * Matches raageshambattu.com design system and reuses global header/footer/tracking helpers from eventRenderer.js.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  escHtml,
  safeJsonForScript,
  renderAndroidWebViewGuard,
  renderTrackingHead,
  renderGlobalHeader,
  renderGlobalFooter,
  renderCheckIconSvg,
  renderArrowRightSvg,
} from '../events/eventRenderer.js';
import {
  RESOURCE_RESERVED_SLUGS,
  RESOURCE_SLUG_REGEX,
  sanitizeRichHtml,
} from './resourceSchema.js';

const ROOT_DIR = process.cwd().endsWith('public_html')
  ? process.cwd()
  : path.join(process.cwd(), 'public_html');

const RESOURCES_DIR = path.join(ROOT_DIR, 'resources');
const SITEMAP_PATH = path.join(ROOT_DIR, 'sitemap.xml');

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}

function renderDownloadIconSvg(className = 'w-4 h-4 shrink-0') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${className}" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>`;
}

/**
 * Render Public Resource Homepage (/resources/index.html)
 */
export function renderResourcesListingHtml(allResources = []) {
  const published = allResources.filter(
    (r) => r.status === 'published' && r.showOnListing !== false
  );
  const categories = Array.from(
    new Set(published.map((r) => (r.category || '').trim()).filter(Boolean))
  );
  const types = Array.from(
    new Set(published.map((r) => (r.resourceType || '').trim()).filter(Boolean))
  );

  const schemaGraph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': 'https://raageshambattu.com/resources#collection',
        url: 'https://raageshambattu.com/resources',
        name: 'Resource Library — eBooks, Guides & Workbooks | Raagesh Ambattu',
        description: 'Explore free downloadable eBooks, PDF guides, workbooks, and practical subconscious transformation tools by Raagesh Ambattu.',
      },
      ...published.map((r) => ({
        '@type': 'DigitalDocument',
        name: r.title,
        description: r.shortDescription,
        url: `https://raageshambattu.com/resources/${r.slug}`,
      })),
    ],
  };

  const cardsHtml = published.length
    ? published
        .map((r) => {
          const typeLabel = escHtml(r.resourceType || 'eBook');
          const catLabel = escHtml(r.category || '');
          const sizeLabel = formatBytes(r.downloadConfig?.fileSizeBytes);
          const url = `/resources/${escHtml(r.slug)}`;
          return `
              <article class="resource-card group rounded-3xl bg-white border border-[#D0E4FA] hover:border-[#2459A9] overflow-hidden shadow-sm card-lift-hover flex flex-col justify-between text-left h-full" data-category="${catLabel.toLowerCase()}" data-type="${typeLabel.toLowerCase()}">
                <div>
                  <a class="block relative aspect-[16/9] overflow-hidden bg-[#102A56]" href="${url}" aria-label="Explore ${escHtml(r.title)}">
                    <img alt="${escHtml(r.title)}" class="w-full h-full object-cover object-center card-zoom-img" loading="lazy" src="${escHtml(r.coverImage || '/assets/Logo/raagesh-ambattu.png')}">
                    <div class="absolute top-3 left-3 flex flex-wrap gap-1.5">
                      <span class="font-anek text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-[#102A56]/90 text-[#70BDFF] border border-white/15 backdrop-blur-sm">${typeLabel}</span>
                      ${catLabel ? `<span class="font-anek text-[11px] font-semibold px-3 py-1 rounded-full bg-white/95 text-[#102A56] border border-[#D0E4FA]">${catLabel}</span>` : ''}
                    </div>
                  </a>
                  <div class="p-7 space-y-3">
                    <h2 class="font-card-title text-xl font-bold text-[#102A56] group-hover:text-[#2459A9] transition-colors leading-snug">
                      <a href="${url}">${escHtml(r.title)}</a>
                    </h2>
                    ${r.shortTagline ? `<p class="font-anek text-xs font-semibold text-[#2459A9]">${escHtml(r.shortTagline)}</p>` : ''}
                    <p class="font-body-editorial text-sm text-[#64748B] leading-relaxed">${escHtml(r.shortDescription)}</p>
                  </div>
                </div>
                <div class="px-7 pb-7 pt-4 border-t border-[#D0E4FA]/70 flex items-center justify-between gap-3">
                  <div class="font-anek text-xs text-[#64748B]">
                    ${r.author ? `<span class="font-semibold text-[#102A56]">By ${escHtml(r.author)}</span>` : '<span>Free Digital Resource</span>'}
                    ${sizeLabel ? `<span class="ml-1.5 text-[#2459A9]">· ${escHtml(sizeLabel)}</span>` : ''}
                  </div>
                  <a class="font-anek inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#102A56] hover:bg-[#2459A9] text-white font-semibold text-xs tracking-wide shadow-sm btn-premium shrink-0 group/btn" href="${url}">
                    <span>Explore Resource</span>
                    ${renderArrowRightSvg('w-3.5 h-3.5 transform group-hover/btn:translate-x-1 transition-transform')}
                  </a>
                </div>
              </article>`;
        })
        .join('\n')
    : `
              <div style="grid-column: 1 / -1;" class="rounded-3xl bg-white border border-[#D0E4FA] p-10 sm:p-14 text-center max-w-2xl mx-auto space-y-5 shadow-sm">
                <div class="w-14 h-14 mx-auto rounded-2xl bg-[#E6F2FF] border border-[#70BDFF]/40 flex items-center justify-center text-[#2459A9]">
                  ${renderDownloadIconSvg('w-6 h-6')}
                </div>
                <h2 class="font-editorial-heading text-2xl sm:text-3xl font-bold text-[#102A56]">Resource Library Coming Soon</h2>
                <p class="font-body-editorial text-sm sm:text-base text-[#64748B] leading-relaxed">
                  New curated eBooks, guided workbooks, and emotional clarity frameworks by Raagesh Ambattu are currently being prepared. Check back shortly or explore our upcoming live workshops.
                </p>
                <div class="pt-2 flex flex-wrap justify-center gap-3">
                  <a href="/events" class="font-anek inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#102A56] hover:bg-[#2459A9] text-white text-xs font-bold uppercase tracking-wider shadow-sm btn-premium">
                    <span>Explore Live Events</span>
                    ${renderArrowRightSvg('w-3.5 h-3.5')}
                  </a>
                  <a href="/programs" class="font-anek inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#F7FAFE] hover:bg-[#E6F2FF] text-[#102A56] border border-[#D0E4FA] text-xs font-semibold">
                    <span>Browse Programs</span>
                  </a>
                </div>
              </div>`;

  const filterBarHtml = (categories.length > 1 || types.length > 1)
    ? `<div id="resources-filter-bar" class="flex flex-wrap items-center gap-2 pt-2">
        <button type="button" data-res-filter="all" class="res-filter-btn px-4 py-2 rounded-full font-anek text-xs font-bold bg-[#102A56] text-white border border-[#102A56] cursor-pointer transition-all">All Resources</button>
        ${types.map((t) => `<button type="button" data-res-filter="type:${escHtml(t.toLowerCase())}" class="res-filter-btn px-4 py-2 rounded-full font-anek text-xs font-semibold bg-white text-[#102A56] border border-[#D0E4FA] hover:border-[#2459A9] cursor-pointer transition-all">${escHtml(t)}</button>`).join('')}
        ${categories.map((c) => `<button type="button" data-res-filter="cat:${escHtml(c.toLowerCase())}" class="res-filter-btn px-4 py-2 rounded-full font-anek text-xs font-semibold bg-white text-[#64748B] border border-[#D0E4FA] hover:border-[#2459A9] cursor-pointer transition-all">${escHtml(c)}</button>`).join('')}
      </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/png" href="/assets/Logo/raagesh-ambattu.png" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
${renderAndroidWebViewGuard()}
    <title>Resource Library — Free eBooks, Guides &amp; Workbooks | Raagesh Ambattu</title>
    <meta name="title" content="Resource Library — Free eBooks, Guides &amp; Workbooks | Raagesh Ambattu" />
    <meta name="description" content="Explore free downloadable eBooks, PDF guides, and reflective workbooks created by Raagesh Ambattu for emotional clarity, subconscious alignment, and abundance." />
    <meta name="author" content="Raagesh Ambattu" />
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
    <link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" />
    <link rel="stylesheet" href="/css/main.css" />

    <script type="application/ld+json">
${safeJsonForScript(schemaGraph)}
    </script>
${renderTrackingHead()}
  </head>
  <body class="bg-[#F7FAFE] text-[#19263B] antialiased selection:bg-[#70BDFF] selection:text-[#102A56]">
    <div class="flex flex-col min-h-screen bg-[#F7FAFE] text-[#19263B] antialiased">
${renderGlobalHeader('resources')}
      <main class="flex-1">
        <!-- SECTION 1: RESOURCE INTRODUCTION -->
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
              <div class="flex items-center gap-2 bg-[#F7FAFE] px-3.5 py-1.5 rounded-full border border-[#D0E4FA]">${renderCheckIconSvg()}<span>Actionable PDF workbooks &amp; eBooks</span></div>
              <div class="flex items-center gap-2 bg-[#F7FAFE] px-3.5 py-1.5 rounded-full border border-[#D0E4FA]">${renderCheckIconSvg()}<span>Grounded emotional &amp; mindset tools</span></div>
              <div class="flex items-center gap-2 bg-[#F7FAFE] px-3.5 py-1.5 rounded-full border border-[#D0E4FA]">${renderCheckIconSvg()}<span>Instant digital download</span></div>
            </div>
          </div>
        </section>

        <!-- SECTION 2: RESOURCE LISTING -->
        <section class="py-18 sm:py-24 bg-[#F7FAFE] border-b border-[#D0E4FA]">
          <div class="max-w-7xl mx-auto px-6 sm:px-8 space-y-10">
            <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div class="text-left space-y-2.5 max-w-2xl">
                <div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">Curated Downloads</span></div>
                <h2 class="font-editorial-heading text-3xl sm:text-4xl font-bold text-[#102A56] tracking-tight">Available Resources</h2>
                <p class="font-body-editorial text-sm sm:text-base text-[#64748B]">Select any resource below to explore what is inside and unlock your free copy.</p>
              </div>
              ${filterBarHtml}
            </div>

            <div id="resources-grid" class="${published.length ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7 items-stretch' : 'w-full'}">
${cardsHtml}
            </div>
          </div>
        </section>

        <!-- SUPPORTING CTA -->
        <section class="py-20 sm:py-24 bg-gradient-to-b from-[#102A56] via-[#143568] to-[#0A1B38] text-white text-center relative overflow-hidden">
          <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[550px] h-[550px] bg-[#70BDFF]/10 rounded-full blur-3xl pointer-events-none"></div>
          <div class="max-w-3xl mx-auto px-6 sm:px-8 relative z-10 space-y-6">
            <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#70BDFF]/20 text-[#70BDFF] border border-[#70BDFF]/30 font-anek text-xs font-semibold uppercase tracking-wide"><span>LIVE GUIDANCE &amp; PROGRAMS</span></div>
            <h2 class="font-editorial-heading text-3xl sm:text-4xl font-bold text-white tracking-tight">Want Interactive Live Mentoring?</h2>
            <p class="font-body-editorial text-sm sm:text-base text-[#E6F2FF]/85 leading-relaxed">Complement your reading with upcoming live workshops and structured transformation cohorts led personally by Raagesh Ambattu.</p>
            <div class="flex flex-wrap justify-center gap-4 pt-2">
              <a href="/events" class="font-anek inline-flex items-center gap-2 px-7 py-3.5 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] font-bold text-sm shadow-lg btn-premium">
                <span>View Live Events</span>
                ${renderArrowRightSvg()}
              </a>
              <a href="/programs" class="font-anek inline-flex items-center gap-2 px-7 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm border border-white/20 btn-premium">
                <span>Explore Programs</span>
              </a>
            </div>
          </div>
        </section>
      </main>
${renderGlobalFooter()}
    </div>
    <script type="module" src="/js/main.js"></script>
    <script type="module" src="/js/scroll-reveal.js"></script>
    <script type="module" src="/resources/js/resources-listing.js"></script>
  </body>
</html>`;
}

/**
 * Render Individual Resource Landing Page (/resources/<slug>/index.html)
 */
export function renderResourceLandingHtml(resource, options = {}) {
  const isPreview = Boolean(options.isPreview);
  const canonicalUrl = `https://raageshambattu.com/resources/${resource.slug}`;
  const ogImagePath = resource.seo?.ogImage || resource.coverImage || '/assets/Images/RAAGESH-AMBATTU-24-1.png';
  const fullOgImage = ogImagePath.startsWith('http') ? ogImagePath : `https://raageshambattu.com${ogImagePath}`;

  const lc = resource.landingContent || {};
  const lf = resource.leadForm || {};
  const fields = lf.fields || {};
  const dl = resource.downloadConfig || {};
  const benefits = Array.isArray(lc.benefitsList) ? lc.benefitsList : [];
  const sizeLabel = formatBytes(dl.fileSizeBytes);

  const clientConfig = {
    resourceId: resource.id,
    resourceSlug: resource.slug,
    resourceTitle: resource.title,
    resourceType: resource.resourceType || 'eBook',
    isPreview,
    hasFile: Boolean(dl.storedFileName),
    thankYouUrl: isPreview
      ? `/resources/preview/${resource.slug}/thank-you`
      : `/resources/${resource.slug}/thank-you`,
    fields: {
      name: fields.name || { enabled: true, required: true, label: 'Full Name' },
      email: fields.email || { enabled: true, required: true, label: 'Email Address' },
      whatsapp: fields.whatsapp || { enabled: true, required: true, label: 'WhatsApp Number' },
      location: fields.location || { enabled: true, required: false, label: 'Location / City' },
    },
    webhookUrl: lf.webhookUrl || '',
    targetSheet: lf.targetSheet || '',
  };

  const previewBanner = isPreview
    ? `<div class="bg-[#102A56] text-white text-center py-2.5 px-4 font-anek text-xs font-semibold border-b border-[#70BDFF]/40 relative z-50">
        <span>PREVIEW MODE (${escHtml((resource.status || 'draft').toUpperCase())}) — Not publicly visible until published.</span>
        <a href="/admin#resources" class="underline text-[#70BDFF] ml-3">Return to Resource Admin</a>
      </div>`
    : '';

  const schemaGraph = {
    '@context': 'https://schema.org',
    '@type': 'DigitalDocument',
    name: resource.title,
    description: resource.shortDescription,
    url: canonicalUrl,
    image: fullOgImage,
    author: {
      '@type': 'Person',
      name: resource.author || 'Raagesh Ambattu',
    },
  };

  const nameCfg = fields.name || { enabled: true, required: true, label: 'Full Name', placeholder: 'Enter your full name' };
  const emailCfg = fields.email || { enabled: true, required: true, label: 'Email Address', placeholder: 'name@example.com' };
  const waCfg = fields.whatsapp || { enabled: true, required: true, label: 'WhatsApp Number', placeholder: 'WhatsApp number' };
  const locCfg = fields.location || { enabled: true, required: false, label: 'Location / City', placeholder: 'e.g., Kochi, Bengaluru, Dubai' };

  const formHtml = `
      <div class="space-y-2 mb-5">
        <div class="flex items-center justify-between gap-2">
          <span class="font-anek text-[11px] font-bold tracking-wider uppercase text-[#2459A9] bg-[#E6F2FF] px-2.5 py-1 rounded-full border border-[#70BDFF]/40">${escHtml(resource.resourceType || 'eBook')}</span>
          ${sizeLabel ? `<span class="font-anek text-xs font-semibold text-[#102A56]">Free · ${escHtml(sizeLabel)}</span>` : '<span class="font-anek text-xs font-semibold text-[#102A56]">Free Instant Download</span>'}
        </div>
        <h2 class="font-editorial-heading text-2xl sm:text-[26px] font-bold text-[#102A56] tracking-tight leading-tight pt-1">${escHtml(lf.heading || 'Get Instant Free Access')}</h2>
        ${lf.description ? `<p class="font-body-editorial text-xs sm:text-sm text-[#64748B] leading-relaxed">${escHtml(lf.description)}</p>` : ''}
      </div>

      <div id="res-form-alert" role="alert" aria-live="polite" class="hidden mb-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm"></div>

      <form id="resource-lead-form" novalidate class="space-y-4">
        <input type="text" name="website_url_check" class="hidden" tabindex="-1" autocomplete="off" style="display:none!important;" aria-hidden="true" />

        <div>
          <label for="res-fullName" class="font-anek text-xs font-semibold text-[#102A56] block mb-1">${escHtml(nameCfg.label || 'Full Name')} ${nameCfg.required !== false ? '<span class="text-rose-600">*</span>' : ''}</label>
          <input id="res-fullName" name="fullName" placeholder="${escHtml(nameCfg.placeholder || 'Enter your full name')}" aria-required="${nameCfg.required !== false ? 'true' : 'false'}" autocomplete="name" class="field-input font-anek w-full px-3.5 py-3 rounded-xl border text-sm text-[#19263B] placeholder-[#94A3B8] border-[#D0E4FA] bg-[#F7FAFE] focus:border-[#2459A9] focus:bg-white focus:ring-2 focus:ring-[#70BDFF]/20 min-h-[48px]" type="text" />
          <p id="fullName-error" class="hidden font-anek text-[11px] text-rose-600 mt-1 field-error-msg"></p>
        </div>

        <div>
          <label for="res-email" class="font-anek text-xs font-semibold text-[#102A56] block mb-1">${escHtml(emailCfg.label || 'Email Address')} ${emailCfg.required !== false ? '<span class="text-rose-600">*</span>' : ''}</label>
          <input id="res-email" name="email" placeholder="${escHtml(emailCfg.placeholder || 'name@example.com')}" aria-required="${emailCfg.required !== false ? 'true' : 'false'}" autocomplete="email" inputmode="email" class="field-input font-anek w-full px-3.5 py-3 rounded-xl border text-sm text-[#19263B] placeholder-[#94A3B8] border-[#D0E4FA] bg-[#F7FAFE] focus:border-[#2459A9] focus:bg-white focus:ring-2 focus:ring-[#70BDFF]/20 min-h-[48px]" type="email" />
          <p id="email-error" class="hidden font-anek text-[11px] text-rose-600 mt-1 field-error-msg"></p>
        </div>

        ${waCfg.enabled !== false ? `<div>
          <label for="res-whatsapp" class="font-anek text-xs font-semibold text-[#102A56] block mb-1">${escHtml(waCfg.label || 'WhatsApp Number')} ${waCfg.required !== false ? '<span class="text-rose-600">*</span>' : ''}</label>
          <div class="flex gap-2">
            <select id="res-countryCode" name="countryCode" aria-label="Country calling code" class="font-anek w-28 sm:w-32 px-2.5 py-3 rounded-xl border border-[#D0E4FA] bg-[#F7FAFE] text-xs font-medium text-[#102A56] focus:border-[#2459A9] focus:bg-white min-h-[48px] shrink-0">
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
            </select>
            <input id="res-whatsapp" name="whatsapp" placeholder="${escHtml(waCfg.placeholder || 'WhatsApp number')}" aria-required="${waCfg.required !== false ? 'true' : 'false'}" autocomplete="tel" inputmode="tel" class="field-input font-anek flex-1 px-3.5 py-3 rounded-xl border text-sm text-[#19263B] placeholder-[#94A3B8] border-[#D0E4FA] bg-[#F7FAFE] focus:border-[#2459A9] focus:bg-white focus:ring-2 focus:ring-[#70BDFF]/20 min-h-[48px]" type="tel" />
          </div>
          <p id="whatsapp-error" class="hidden font-anek text-[11px] text-rose-600 mt-1 field-error-msg"></p>
        </div>` : ''}

        ${locCfg.enabled !== false ? `<div>
          <label for="res-location" class="font-anek text-xs font-semibold text-[#102A56] block mb-1">${escHtml(locCfg.label || 'Location / City')} ${locCfg.required ? '<span class="text-rose-600">*</span>' : '<span class="text-[#64748B] font-normal">(Optional)</span>'}</label>
          <input id="res-location" name="location" placeholder="${escHtml(locCfg.placeholder || 'e.g., Kochi, Bengaluru, Dubai')}" aria-required="${locCfg.required ? 'true' : 'false'}" autocomplete="address-level2" class="field-input font-anek w-full px-3.5 py-3 rounded-xl border text-sm text-[#19263B] placeholder-[#94A3B8] border-[#D0E4FA] bg-[#F7FAFE] focus:border-[#2459A9] focus:bg-white focus:ring-2 focus:ring-[#70BDFF]/20 min-h-[48px]" type="text" />
          <p id="location-error" class="hidden font-anek text-[11px] text-rose-600 mt-1 field-error-msg"></p>
        </div>` : ''}

        ${(lf.customFields || []).map((cf) => {
          const cfId = `res-cf-${escHtml(cf.name)}`;
          const reqAttr = cf.required ? 'aria-required="true"' : 'aria-required="false"';
          const reqStar = cf.required ? ' <span class="text-rose-600">*</span>' : '';
          let control = `<input id="${cfId}" data-custom-field="${escHtml(cf.name)}" name="cf_${escHtml(cf.name)}" placeholder="${escHtml(cf.placeholder || '')}" ${reqAttr} class="field-input font-anek w-full px-3.5 py-3 rounded-xl border text-sm text-[#19263B] border-[#D0E4FA] bg-[#F7FAFE] focus:border-[#2459A9] focus:bg-white min-h-[48px]" type="${cf.type === 'number' ? 'number' : 'text'}" />`;
          if (cf.type === 'textarea') {
            control = `<textarea id="${cfId}" data-custom-field="${escHtml(cf.name)}" name="cf_${escHtml(cf.name)}" placeholder="${escHtml(cf.placeholder || '')}" ${reqAttr} class="field-input font-anek w-full px-3.5 py-3 rounded-xl border text-sm text-[#19263B] border-[#D0E4FA] bg-[#F7FAFE] focus:border-[#2459A9] focus:bg-white" rows="2"></textarea>`;
          } else if (cf.type === 'select') {
            control = `<select id="${cfId}" data-custom-field="${escHtml(cf.name)}" name="cf_${escHtml(cf.name)}" ${reqAttr} class="field-input font-anek w-full px-3.5 py-3 rounded-xl border text-sm text-[#19263B] border-[#D0E4FA] bg-[#F7FAFE] focus:border-[#2459A9] focus:bg-white min-h-[48px]"><option value="">Select...</option>${(cf.options || []).map((o) => `<option value="${escHtml(o)}">${escHtml(o)}</option>`).join('')}</select>`;
          }
          return `<div>
          <label for="${cfId}" class="font-anek text-xs font-semibold text-[#102A56] block mb-1">${escHtml(cf.label)}${reqStar}</label>
          ${control}
          <p id="cf_${escHtml(cf.name)}-error" class="hidden font-anek text-[11px] text-rose-600 mt-1 field-error-msg"></p>
        </div>`;
        }).join('\n        ')}

        <div class="pt-2 space-y-2.5">
          <button type="submit" class="w-full py-4 px-6 rounded-xl bg-[#102A56] hover:bg-[#2459A9] active:scale-[0.98] text-white font-bold text-xs sm:text-sm tracking-wider uppercase shadow-md shadow-[#102A56]/15 flex items-center justify-center gap-2 group cursor-pointer btn-premium min-h-[48px]">
            ${renderDownloadIconSvg('w-4 h-4 shrink-0')}
            <span>${escHtml(lf.submitButtonText || dl.downloadButtonText || 'Download Now')}</span>
          </button>
          ${lf.subNote ? `<p class="font-anek text-center text-xs text-[#2459A9] font-medium">${escHtml(lf.subNote)}</p>` : ''}
          <div class="pt-1 border-t border-[#D0E4FA]/60 flex items-center justify-center gap-1.5 text-center">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg>
            <p class="font-anek text-[11px] text-[#64748B]">Your details are kept strictly private. <a class="text-[#2459A9] underline hover:text-[#102A56]" href="/privacy">Privacy Policy</a></p>
          </div>
        </div>
      </form>`;

  const benefitsHtml = benefits.length
    ? `        <!-- SECTION 3: BENEFITS -->
        <section id="benefits" class="py-16 sm:py-24 bg-[#F7FAFE] border-b border-[#D0E4FA]">
          <div class="max-w-6xl mx-auto px-6 sm:px-8 text-left space-y-10">
            <div data-reveal="fade-up" class="space-y-3 max-w-2xl">
              <div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">Inside This Resource</span></div>
              <h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-[#102A56] tracking-tight">${escHtml(lc.benefitsHeading || 'Key Benefits & Takeaways')}</h2>
              ${lc.benefitsDescription ? `<p class="font-body-editorial text-sm sm:text-base text-[#64748B]">${escHtml(lc.benefitsDescription)}</p>` : ''}
            </div>
            <div data-stagger="80" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
              ${benefits
                .map(
                  (b, idx) => `
              <div class="rounded-2xl sm:rounded-3xl bg-white border border-[#D0E4FA] hover:border-[#2459A9] shadow-sm text-left p-6 sm:p-7 flex flex-col justify-between card-lift-hover group h-full">
                <div class="space-y-3">
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-anek text-xs font-bold px-3 py-1 rounded-full bg-[#102A56] text-[#70BDFF] border border-[#2459A9]/40">${escHtml(b.number || String(idx + 1).padStart(2, '0'))}</span>
                    ${renderCheckIconSvg('w-4 h-4 text-[#2459A9]')}
                  </div>
                  <h3 class="font-card-title text-lg sm:text-xl font-bold text-[#102A56] group-hover:text-[#2459A9] transition-colors leading-snug">${escHtml(b.title)}</h3>
                  ${b.description ? `<p class="font-body-editorial text-xs sm:text-sm text-[#64748B] leading-relaxed">${escHtml(b.description)}</p>` : ''}
                </div>
              </div>`
                )
                .join('')}
            </div>
          </div>
        </section>`
    : '';

  const aboutHtml = sanitizeRichHtml(lc.aboutContent || '') || `<p>${escHtml(resource.fullDescription || resource.shortDescription)}</p>`;

  return `<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/png" href="/assets/Logo/raagesh-ambattu.png" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
${renderAndroidWebViewGuard()}
    <title>${escHtml(resource.seo?.seoTitle || `${resource.title} | Resources — Raagesh Ambattu`)}</title>
    <meta name="title" content="${escHtml(resource.seo?.seoTitle || `${resource.title} | Resources — Raagesh Ambattu`)}" />
    <meta name="description" content="${escHtml(resource.seo?.metaDescription || resource.shortDescription)}" />
    <meta name="robots" content="${isPreview ? 'noindex, nofollow' : 'index, follow'}" />
    <meta name="theme-color" content="#102A56" />
    <link rel="canonical" href="${escHtml(canonicalUrl)}" />

    <meta property="og:type" content="article" />
    <meta property="og:url" content="${escHtml(canonicalUrl)}" />
    <meta property="og:title" content="${escHtml(resource.seo?.seoTitle || resource.title)}" />
    <meta property="og:description" content="${escHtml(resource.seo?.metaDescription || resource.shortDescription)}" />
    <meta property="og:image" content="${escHtml(fullOgImage)}" />

    <meta property="twitter:card" content="summary_large_image" />
    <meta property="twitter:url" content="${escHtml(canonicalUrl)}" />
    <meta property="twitter:title" content="${escHtml(resource.seo?.seoTitle || resource.title)}" />
    <meta property="twitter:description" content="${escHtml(resource.seo?.metaDescription || resource.shortDescription)}" />
    <meta property="twitter:image" content="${escHtml(fullOgImage)}" />

    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" />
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
${safeJsonForScript(schemaGraph)}
    </script>
${renderTrackingHead()}
  </head>
  <body class="bg-[#F7FAFE] text-[#19263B] antialiased selection:bg-[#70BDFF] selection:text-[#102A56]">
    <div class="flex flex-col min-h-screen bg-[#F7FAFE] text-[#19263B] antialiased">
${previewBanner}
${renderGlobalHeader('resources')}
      <main class="flex-1">
        <!-- SECTION 1: HERO + LEAD CAPTURE FORM -->
        <section id="resource-hero" class="relative pt-28 pb-16 sm:pt-32 sm:pb-20 lg:pt-36 lg:pb-24 border-b border-[#D0E4FA] overflow-hidden">
          <div class="absolute top-0 right-0 w-1/2 h-full blue-gradient-hero pointer-events-none opacity-50"></div>
          <div class="max-w-7xl mx-auto px-6 sm:px-8 relative z-10">
            <div class="hero-res-grid">
              <!-- LEFT COLUMN -->
              <div class="space-y-6 text-left">
                <div class="flex flex-wrap items-center gap-2">
                  <a href="/resources" class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white text-[#2459A9] border border-[#D0E4FA] font-anek text-xs font-semibold hover:bg-[#E6F2FF]">← Resources</a>
                  <span class="inline-flex items-center px-3 py-1 rounded-full bg-[#102A56] text-[#70BDFF] font-anek text-xs font-bold tracking-wider uppercase">${escHtml(resource.resourceType || 'eBook')}</span>
                  ${resource.category ? `<span class="inline-flex items-center px-3 py-1 rounded-full bg-[#E6F2FF] text-[#2459A9] border border-[#70BDFF]/40 font-anek text-xs font-bold">${escHtml(resource.category)}</span>` : ''}
                  ${resource.author ? `<span class="inline-flex items-center px-3 py-1 rounded-full bg-white text-[#64748B] border border-[#D0E4FA] font-anek text-xs font-semibold">By ${escHtml(resource.author)}</span>` : ''}
                </div>

                <h1 class="font-display-hero text-3xl sm:text-4xl lg:text-[46px] font-bold text-[#102A56] leading-[1.12] tracking-tight">
                  ${escHtml(lc.mainHeading || resource.title)}
                </h1>

                ${lc.subheading ? `<p class="font-card-title text-base sm:text-lg lg:text-xl font-semibold text-[#2459A9] leading-snug">${escHtml(lc.subheading)}</p>` : ''}

                ${lc.introduction ? `<p class="font-body-editorial text-sm sm:text-base text-[#19263B]/90 leading-relaxed max-w-2xl">${escHtml(lc.introduction)}</p>` : ''}

                ${resource.shortDescription && resource.shortDescription !== lc.introduction ? `<p class="font-body-editorial text-sm text-[#64748B] leading-relaxed max-w-2xl">${escHtml(resource.shortDescription)}</p>` : ''}

                <div class="w-full max-w-xl rounded-2xl overflow-hidden border border-[#D0E4FA] bg-[#102A56] shadow-md aspect-[16/9]">
                  <img src="${escHtml(resource.coverImage || '/assets/Logo/raagesh-ambattu.png')}" alt="${escHtml(resource.title)}" class="w-full h-full object-cover object-center" fetchpriority="high" />
                </div>

                <div class="pt-1 flex flex-wrap items-center gap-4">
                  <button type="button" data-scroll-to="resource-form" class="font-anek inline-flex items-center gap-2.5 px-7 py-3.5 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] font-bold text-sm uppercase tracking-wider shadow-md cursor-pointer btn-premium">
                    ${renderDownloadIconSvg('w-4 h-4')}
                    <span>${escHtml(lc.ctaButtonText || dl.downloadButtonText || 'Download Now')}</span>
                  </button>
                  <span class="font-anek text-xs text-[#64748B]">Instant access via our secure thank-you page</span>
                </div>
              </div>

              <!-- RIGHT COLUMN: LEAD CAPTURE FORM -->
              <div class="hero-res-form w-full">
                <div id="resource-form-card" class="scroll-mt-28 rounded-2xl sm:rounded-3xl bg-white border border-[#D0E4FA] shadow-[0_16px_48px_rgba(16,42,86,0.08)] p-6 sm:p-7 lg:p-8 text-left relative overflow-hidden">
                  <div class="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#102A56] via-[#2459A9] to-[#70BDFF]"></div>
                  ${formHtml}
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- SECTION 2: ABOUT THE RESOURCE -->
        <section id="about-resource" class="py-16 sm:py-24 bg-white border-b border-[#D0E4FA]">
          <div class="max-w-5xl mx-auto px-6 sm:px-8 text-left space-y-8">
            <div data-reveal="fade-up" class="space-y-3 max-w-3xl">
              <div class="flex items-center gap-2.5"><span class="w-6 h-px bg-[#2459A9]"></span><span class="font-anek text-xs font-semibold tracking-wider text-[#2459A9] uppercase">What You Will Discover</span></div>
              <h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-[#102A56] tracking-tight">${escHtml(lc.aboutHeading || 'About the Resource')}</h2>
            </div>
            <div data-reveal="fade-up" class="p-7 sm:p-10 rounded-3xl bg-[#F7FAFE] border border-[#D0E4FA] shadow-sm">
              <div class="resource-rich-content font-body-editorial text-sm sm:text-base text-[#475569] leading-relaxed">
                ${aboutHtml}
              </div>
            </div>
          </div>
        </section>

${benefitsHtml}

        <!-- SECTION 4: BOTTOM CTA (SMOOTH SCROLL TO FORM) -->
        <section id="resource-bottom-cta" class="py-20 sm:py-28 bg-gradient-to-b from-[#102A56] via-[#0E244B] to-[#0A1B38] text-white text-center relative overflow-hidden">
          <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[550px] h-[550px] bg-[#70BDFF]/10 rounded-full blur-3xl pointer-events-none"></div>
          <div class="max-w-3xl mx-auto px-6 sm:px-8 relative z-10 space-y-6">
            <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#70BDFF]/20 text-[#70BDFF] border border-[#70BDFF]/30 font-anek text-xs font-semibold uppercase tracking-wide">
              <span>FREE ${escHtml((resource.resourceType || 'RESOURCE').toUpperCase())} DOWNLOAD</span>
            </div>
            <h2 class="font-editorial-heading text-2xl sm:text-3xl lg:text-4xl font-bold text-white tracking-tight">${escHtml(lc.bottomCtaHeading || `Download ${resource.title}`)}</h2>
            ${lc.bottomCtaDescription ? `<p class="font-body-editorial text-sm sm:text-base text-[#E6F2FF]/85 max-w-xl mx-auto leading-relaxed">${escHtml(lc.bottomCtaDescription)}</p>` : ''}
            <div class="pt-4">
              <button type="button" data-scroll-to="resource-form" class="font-anek group inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#70BDFF] hover:bg-[#9AD1FF] text-[#102A56] shadow-lg shadow-[#70BDFF]/20 font-bold uppercase tracking-wider cursor-pointer px-9 py-4 text-sm sm:text-base btn-premium">
                ${renderDownloadIconSvg('w-4 h-4')}
                <span>${escHtml(lc.ctaButtonText || dl.downloadButtonText || 'Download Now')}</span>
              </button>
            </div>
          </div>
        </section>
      </main>
${renderGlobalFooter()}
    </div>
    <script>
      window.__RESOURCE_CONFIG__ = ${safeJsonForScript(clientConfig)};
    </script>
    <script type="module" src="/js/main.js"></script>
    <script type="module" src="/js/scroll-reveal.js"></script>
    <script type="module" src="/resources/js/resource-landing.js"></script>
  </body>
</html>`;
}

/**
 * Render Resource Thank-You Page (/resources/<slug>/thank-you/index.html)
 */
export function renderResourceThankYouHtml(resource, options = {}) {
  const isPreview = Boolean(options.isPreview);
  const canonicalUrl = `https://raageshambattu.com/resources/${resource.slug}/thank-you`;
  const dl = resource.downloadConfig || {};
  const hasFile = Boolean(dl.storedFileName);
  const downloadEndpoint = isPreview
    ? `/api/resources-admin/resources/${encodeURIComponent(resource.id)}/download`
    : `/api/resources/download?slug=${encodeURIComponent(resource.slug)}`;
  const sizeLabel = formatBytes(dl.fileSizeBytes);

  return `<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/png" href="/assets/Logo/raagesh-ambattu.png" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
${renderAndroidWebViewGuard()}
    <title>Download Ready | ${escHtml(resource.title)} — Raagesh Ambattu</title>
    <meta name="robots" content="noindex, nofollow" />
    <meta name="theme-color" content="#102A56" />
    <link rel="canonical" href="${escHtml(canonicalUrl)}" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700;800&family=Anek+Malayalam:wght@300;400;500;600;700;800&family=DM+Serif+Display:ital@0;1&display=swap" rel="stylesheet" />
    <link rel="stylesheet" href="/css/main.css" />
${renderTrackingHead()}
  </head>
  <body class="bg-[#F7FAFE] text-[#19263B] antialiased selection:bg-[#70BDFF] selection:text-[#102A56]">
    <div class="flex flex-col min-h-screen bg-[#F7FAFE] text-[#19263B] antialiased">
${isPreview ? '<div class="bg-[#102A56] text-white text-center py-2 px-4 font-anek text-xs font-semibold">PREVIEW MODE — RESOURCE THANK YOU PAGE</div>' : ''}
${renderGlobalHeader('resources')}
      <main class="flex-1 pt-28 pb-20 sm:pt-36 sm:pb-24">
        <div class="max-w-3xl mx-auto px-6 sm:px-8">
          <div class="rounded-3xl bg-white border border-[#D0E4FA] shadow-[0_16px_48px_rgba(16,42,86,0.08)] p-8 sm:p-12 text-center space-y-6 relative overflow-hidden">
            <div class="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#102A56] via-[#2459A9] to-[#70BDFF]"></div>
            <div class="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-anek text-xs font-bold uppercase tracking-wider">
              ${renderCheckIconSvg('w-4 h-4 text-emerald-600')}
              <span>Submission Confirmed</span>
            </div>

            <div class="space-y-3">
              <h1 id="ty-heading" class="font-display-hero text-3xl sm:text-4xl font-bold text-[#102A56] tracking-tight leading-tight">
                ${escHtml(dl.thankYouHeading || 'Thank You! Your Resource Is Ready')}
              </h1>
              <p id="ty-personal-greeting" class="font-anek text-sm font-semibold text-[#2459A9] hidden"></p>
              <p class="font-body-editorial text-sm sm:text-base text-[#64748B] max-w-xl mx-auto leading-relaxed">
                ${escHtml(dl.thankYouDescription || `Your copy of ${resource.title} is unlocked below.`)}
              </p>
            </div>

            <div class="rounded-2xl bg-[#F7FAFE] border border-[#D0E4FA] p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-5 text-left">
              <img src="${escHtml(resource.coverImage || '/assets/Logo/raagesh-ambattu.png')}" alt="${escHtml(resource.title)}" class="w-24 h-24 rounded-xl object-cover border border-[#D0E4FA] shrink-0" />
              <div class="space-y-1 flex-1 min-w-0 text-center sm:text-left">
                <div class="font-anek text-xs font-bold uppercase tracking-wider text-[#2459A9]">${escHtml(resource.resourceType || 'Digital Resource')} ${sizeLabel ? `· ${escHtml(sizeLabel)}` : ''}</div>
                <div class="font-card-title text-lg font-bold text-[#102A56]">${escHtml(resource.title)}</div>
                ${dl.fileName ? `<div class="font-anek text-xs text-[#64748B] truncate">${escHtml(dl.fileName)}</div>` : ''}
              </div>
            </div>

            <div id="ty-download-error" class="hidden p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-anek text-xs sm:text-sm"></div>

            ${hasFile
              ? `<div class="pt-2 flex flex-col sm:flex-row items-center justify-center gap-4">
                  <a id="btn-download-resource" href="${escHtml(downloadEndpoint)}" class="font-anek w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-4 rounded-xl bg-[#102A56] hover:bg-[#2459A9] text-white font-bold text-sm uppercase tracking-wider shadow-lg btn-premium">
                    ${renderDownloadIconSvg('w-5 h-5')}
                    <span>${escHtml(dl.thankYouButtonText || dl.downloadButtonText || 'Download Now')}</span>
                  </a>
                  <a href="/resources" class="font-anek inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#F7FAFE] hover:bg-[#E6F2FF] text-[#102A56] border border-[#D0E4FA] font-semibold text-xs sm:text-sm">
                    <span>← Back to All Resources</span>
                  </a>
                </div>`
              : `<div class="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-anek text-sm">
                  The downloadable file for this resource is currently being updated. Please check back shortly or contact us.
                </div>
                <div>
                  <a href="/resources" class="font-anek inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#102A56] text-white text-xs font-semibold">← Back to Resources</a>
                </div>`}

            <div class="pt-4 border-t border-[#D0E4FA] flex flex-wrap items-center justify-center gap-5 font-anek text-xs text-[#64748B]">
              <a href="/events" class="hover:text-[#2459A9] underline">Explore Live Webinars</a>
              <a href="/programs" class="hover:text-[#2459A9] underline">Browse Transformation Programs</a>
            </div>
          </div>
        </div>
      </main>
${renderGlobalFooter()}
    </div>
    <script>
      window.__RESOURCE_THANKYOU__ = ${safeJsonForScript({
        resourceId: resource.id,
        resourceSlug: resource.slug,
        resourceTitle: resource.title,
        isPreview,
        baseDownloadUrl: downloadEndpoint,
      })};
    </script>
    <script type="module" src="/js/main.js"></script>
    <script type="module" src="/resources/js/resource-thank-you.js"></script>
  </body>
</html>`;
}

function safeRemoveResourceSlugDirectory(slug) {
  if (!slug || !RESOURCE_SLUG_REGEX.test(slug) || RESOURCE_RESERVED_SLUGS.has(slug)) return;
  const targetDir = path.resolve(RESOURCES_DIR, slug);
  if (!targetDir.startsWith(RESOURCES_DIR + path.sep)) return;
  if (fs.existsSync(targetDir)) {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
}

function syncResourceSitemapXml(allResources) {
  try {
    if (!fs.existsSync(SITEMAP_PATH)) return;
    const raw = fs.readFileSync(SITEMAP_PATH, 'utf8');
    const urlMatches = raw.match(/<url>[\s\S]*?<\/url>/g) || [];
    const preservedUrls = urlMatches.filter(
      (block) => !block.includes('https://raageshambattu.com/resources/')
    );

    const today = new Date().toISOString().slice(0, 10);
    const resUrls = allResources
      .filter((r) => r.status === 'published')
      .map((r) => {
        const lastmod = (r.updatedAt || today).slice(0, 10);
        return `  <url>\n    <loc>https://raageshambattu.com/resources/${escHtml(r.slug)}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.85</priority>\n  </url>`;
      });

    const rebuilt = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...preservedUrls.map((u) => '  ' + u.trim()), ...resUrls].join('\n')}\n</urlset>\n`;
    fs.writeFileSync(SITEMAP_PATH, rebuilt, 'utf8');
  } catch (err) {
    console.warn('[Sitemap Sync] Failed updating resource URLs:', err.message);
  }
}

export function syncResourcesToDisk(allResources = [], options = {}) {
  const { previousSlug = null, deletedSlug = null } = options;
  fs.mkdirSync(RESOURCES_DIR, { recursive: true });

  if (previousSlug && !allResources.some((r) => r.slug === previousSlug)) {
    safeRemoveResourceSlugDirectory(previousSlug);
  }
  if (deletedSlug) {
    safeRemoveResourceSlugDirectory(deletedSlug);
  }

  for (const r of allResources) {
    if (!r.slug || !RESOURCE_SLUG_REGEX.test(r.slug) || RESOURCE_RESERVED_SLUGS.has(r.slug)) continue;
    if (r.status === 'published') {
      const rDir = path.join(RESOURCES_DIR, r.slug);
      const tyDir = path.join(rDir, 'thank-you');
      fs.mkdirSync(tyDir, { recursive: true });
      fs.writeFileSync(path.join(rDir, 'index.html'), renderResourceLandingHtml(r), 'utf8');
      fs.writeFileSync(path.join(tyDir, 'index.html'), renderResourceThankYouHtml(r), 'utf8');
    } else {
      safeRemoveResourceSlugDirectory(r.slug);
    }
  }

  fs.writeFileSync(
    path.join(RESOURCES_DIR, 'index.html'),
    renderResourcesListingHtml(allResources),
    'utf8'
  );
  syncResourceSitemapXml(allResources);
}
