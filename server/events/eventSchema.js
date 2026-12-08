/**
 * Event Schema, Sanitization, Validation & Sample Template
 * Isolated exclusively to the Events Management System.
 */

export const ALLOWED_STATUSES = new Set(['draft', 'published', 'completed']);
export const ALLOWED_EVENT_TYPES = ['Webinar', 'Workshop', 'Course'];
export const ALLOWED_MODES = ['Online', 'Offline'];
export const ALLOWED_REG_STATUSES = ['open', 'closed'];
export const ALLOWED_PAYMENT_TYPES = ['free', 'paid'];
export const ALLOWED_PAYMENT_GATEWAYS = ['razorpay', 'other'];
export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const RESERVED_SLUGS = new Set(['admin', 'js', 'api', 'preview', 'uploads', 'assets']);

export function isValidHttpUrl(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function slugify(text) {
  if (typeof text !== 'string') return '';
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

export function sanitizeText(value, maxLength = 500) {
  if (value === null || value === undefined) return '';
  return String(value)
    .trim()
    .replace(/<\s*\/?\s*script[^>]*>/gi, '')
    .replace(/[<>]/g, '')
    .slice(0, maxLength);
}

/**
 * Sanitize About-the-Event rich text HTML while preserving safe structural tags.
 */
export function sanitizeRichHtml(value, maxLength = 10000) {
  if (value === null || value === undefined) return '';
  let html = String(value).trim();
  if (!html) return '';
  // Remove dangerous containers and scripts entirely
  html = html
    .replace(/<\s*(script|style|iframe|object|embed|svg|form|input|textarea|button)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*\/?\s*(script|style|iframe|object|embed|svg|form|input|textarea|button)[^>]*>/gi, '');

  const allowedTags = new Set(['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'ul', 'ol', 'li', 'h2', 'h3', 'h4', 'blockquote', 'a', 'div']);
  html = html.replace(/<(\/?)([a-zA-Z0-9]+)([^>]*)>/g, (full, slash, tagRaw, attrs) => {
    const tag = tagRaw.toLowerCase();
    if (!allowedTags.has(tag)) return '';
    if (slash) return `</${tag === 'div' ? 'p' : tag}>`;
    if (tag === 'a') {
      const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const rawHref = hrefMatch ? (hrefMatch[1] || hrefMatch[2] || hrefMatch[3] || '') : '';
      const safeHref = sanitizeUrl(rawHref);
      return safeHref ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">` : '<a>';
    }
    if (tag === 'div') return '<p>';
    return `<${tag}>`;
  });

  return html.slice(0, maxLength).trim();
}

export function evaluateRegistrationAvailability(event, currentCount = 0) {
  if (!event || event.status === 'draft') {
    return { isOpen: false, reason: 'This event is not published yet.' };
  }
  if (event.status === 'completed') {
    return { isOpen: false, reason: 'This live event has concluded.' };
  }
  if (String(event.registrationStatus || 'open').toLowerCase() === 'closed') {
    return { isOpen: false, reason: 'Registration for this event is currently closed.' };
  }
  if (event.registrationDeadline) {
    const dlMs = Date.parse(event.registrationDeadline);
    if (!Number.isNaN(dlMs) && Date.now() > dlMs) {
      return { isOpen: false, reason: 'The registration deadline for this event has passed.' };
    }
  }
  const maxP = Number(event.maxParticipants || 0);
  if (Number.isFinite(maxP) && maxP > 0 && currentCount >= maxP) {
    return { isOpen: false, reason: 'Maximum participant capacity has been reached for this event.' };
  }
  return { isOpen: true, reason: '' };
}

export function sanitizeUrl(value, allowEmpty = true) {
  if (value === null || value === undefined) return '';
  const trimmed = String(value).trim();
  if (!trimmed) return allowEmpty ? '' : '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed.replace(/[\s"'<>]/g, '');
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function normalizeArrayOfObjects(items, mapper, maxItems = 25) {
  if (!Array.isArray(items)) return [];
  return items
    .slice(0, maxItems)
    .map((item, idx) => mapper(item, idx))
    .filter(Boolean);
}

export function getDefaultMentor() {
  return {
    eyebrow: 'Your Mentor',
    headingPrefix: 'Meet Raagesh Ambattu — ',
    headingHighlight: 'The Inner Awakener',
    name: 'Raagesh Ambattu',
    subtitle: 'The Inner Awakener',
    roleLine: 'Led by Raagesh Ambattu — The Inner Awakener & Transformation Guide.',
    badgeTitle: 'Official Live Mentoring Experience',
    image: '/assets/Images/raagesh-story-portrait.png',
    avatarImage: '/assets/Images/RAAGESH-AMBATTU-24-1.png',
    quote: 'You don’t attract what you want. You attract what you internally believe you deserve.',
    bioParagraphs: [
      'Over two decades of corporate leadership and transformation mentoring, helping thousands overcome subconscious limitations.',
      'Translating deep spiritual and subconscious principles into practical daily exercises for inner peace, clarity, and abundance.',
    ],
  };
}

export function getDefaultSessionStandards() {
  return {
    eyebrow: 'Subconscious Awareness',
    heading: 'Why This Live Experience Matters',
    paragraphs: [
      'Most repetitive blocks in career, relationships, health, or abundance originate in subconscious conditioning rather than conscious effort.',
      'This guided live session gives you practical awareness and structured exercises you can integrate immediately into daily life.',
    ],
  };
}

export function normalizeAndValidateEvent(rawInput, existingEvents = [], editingId = null) {
  const errors = {};

  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    return {
      valid: false,
      errors: { _root: 'Event payload must be a valid JSON object.' },
      event: null,
    };
  }

  const title = sanitizeText(rawInput.title, 200);
  if (title.length < 3) {
    errors.title = 'Event title is required (minimum 3 characters).';
  }

  let slug = typeof rawInput.slug === 'string' && rawInput.slug.trim()
    ? slugify(rawInput.slug)
    : slugify(title);

  if (!slug || slug.length < 2 || !SLUG_REGEX.test(slug)) {
    errors.slug = 'A valid URL slug (lowercase letters, numbers, hyphens) is required.';
  } else if (RESERVED_SLUGS.has(slug)) {
    errors.slug = `Slug "${slug}" is reserved and cannot be used.`;
  } else {
    const duplicate = existingEvents.find(
      (ev) => ev.slug.toLowerCase() === slug.toLowerCase() && ev.id !== editingId
    );
    if (duplicate) {
      errors.slug = `Duplicate slug "${slug}" already exists (used by "${duplicate.title}").`;
    }
  }

  const description = sanitizeText(rawInput.description, 2000);
  if (description.length < 10) {
    errors.description = 'Event description is required (minimum 10 characters).';
  }

  const statusRaw = sanitizeText(rawInput.status || 'draft', 20).toLowerCase();
  const status = ALLOWED_STATUSES.has(statusRaw) ? statusRaw : '';
  if (!status) {
    errors.status = 'Status must be one of: draft, published, completed.';
  }

  const dateDisplay = sanitizeText(rawInput.dateDisplay || rawInput.date || '', 120);
  if (!dateDisplay) {
    errors.dateDisplay = 'Event display date is required (e.g., Sunday, 20 December 2026).';
  }

  const timeDisplay = sanitizeText(rawInput.timeDisplay || rawInput.time || '', 120);
  if (!timeDisplay) {
    errors.timeDisplay = 'Event display time is required (e.g., 8:00 PM–9:30 PM).';
  }

  const duration = sanitizeText(rawInput.duration || '90 Minutes', 80);
  const timezone = sanitizeText(rawInput.timezone || 'IST', 40) || 'IST';
  const language = sanitizeText(rawInput.language || 'Malayalam', 80);
  const rawType = sanitizeText(rawInput.eventType || 'Webinar', 40);
  const eventType = ALLOWED_EVENT_TYPES.find((t) => t.toLowerCase() === rawType.toLowerCase()) || 'Webinar';
  const rawMode = sanitizeText(rawInput.mode || (String(rawInput.format || '').toLowerCase().includes('offline') ? 'Offline' : 'Online'), 30);
  const mode = ALLOWED_MODES.find((m) => m.toLowerCase() === rawMode.toLowerCase()) || 'Online';
  const platform = mode === 'Online' ? sanitizeText(rawInput.platform || 'Zoom', 60) : '';
  const location = mode === 'Offline' ? sanitizeText(rawInput.location || '', 240) : '';
  if (mode === 'Offline' && rawInput.mode === 'Offline' && !location) {
    errors.location = 'Location / venue address is required when Event Mode is Offline.';
  }
  const format = sanitizeText(
    rawInput.format || (mode === 'Offline' ? `Offline ${eventType}` : `Live Online ${eventType}`),
    100
  );
  const category = sanitizeText(rawInput.category || 'Inner Transformation', 100);
  const shortTagline = sanitizeText(rawInput.shortTagline || rawInput.subtitle || '', 240);

  const regStatusRaw = sanitizeText(rawInput.registrationStatus || (status === 'completed' ? 'closed' : 'open'), 20).toLowerCase();
  const registrationStatus = ALLOWED_REG_STATUSES.includes(regStatusRaw) ? regStatusRaw : 'open';
  const showOnListing = rawInput.showOnListing !== false;

  let maxParticipants = null;
  if (rawInput.maxParticipants !== undefined && rawInput.maxParticipants !== null && String(rawInput.maxParticipants).trim() !== '') {
    const parsedMax = Number(rawInput.maxParticipants);
    if (!Number.isFinite(parsedMax) || parsedMax < 1) {
      errors.maxParticipants = 'Maximum participants must be a positive whole number.';
    } else {
      maxParticipants = Math.round(parsedMax);
    }
  }

  const registrationDeadline = sanitizeText(rawInput.registrationDeadline || '', 60);
  if (registrationDeadline && Number.isNaN(Date.parse(registrationDeadline))) {
    errors.registrationDeadline = 'Registration deadline must be a valid date and time.';
  }

  const startDateISO = sanitizeText(rawInput.startDateISO || '', 60);
  const endDateISO = sanitizeText(rawInput.endDateISO || '', 60);
  const startMs = startDateISO ? Date.parse(startDateISO) : NaN;
  const endMs = endDateISO ? Date.parse(endDateISO) : NaN;

  if (startDateISO && Number.isNaN(startMs)) {
    errors.startDateISO = 'startDateISO must be a valid ISO-8601 date string (e.g., 2026-12-20T20:00:00+05:30).';
  }
  if (endDateISO && Number.isNaN(endMs)) {
    errors.endDateISO = 'endDateISO must be a valid ISO-8601 date string.';
  }
  if (startDateISO && endDateISO && !Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs < startMs) {
    errors.endDateISO = 'End date and time cannot be earlier than the start date and time.';
  }

  // Price & Payment handling
  let priceAmount = 0;
  let priceCurrency = 'INR';
  let priceLabel = '100% Free';
  if (rawInput.price !== undefined && rawInput.price !== null) {
    if (typeof rawInput.price === 'object') {
      const parsedAmount = Number(rawInput.price.amount ?? 0);
      if (Number.isNaN(parsedAmount) || parsedAmount < 0) {
        errors.price = 'Price amount must be a non-negative number.';
      } else {
        priceAmount = parsedAmount;
      }
      priceCurrency = sanitizeText(rawInput.price.currency || 'INR', 10).toUpperCase() || 'INR';
      priceLabel = sanitizeText(
        rawInput.price.label || (priceAmount === 0 ? '100% Free' : `${priceCurrency === 'INR' ? '₹' : priceCurrency + ' '}${priceAmount}`),
        60
      );
    } else if (typeof rawInput.price === 'number') {
      if (rawInput.price < 0 || Number.isNaN(rawInput.price)) {
        errors.price = 'Price must be a non-negative number.';
      } else {
        priceAmount = rawInput.price;
        priceLabel = priceAmount === 0 ? '100% Free' : `₹${priceAmount}`;
      }
    } else {
      const strPrice = sanitizeText(rawInput.price, 60);
      const numMatch = strPrice.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
      priceAmount = numMatch ? Number(numMatch[1]) : 0;
      priceLabel = strPrice || '100% Free';
    }
  }

  const rawPayment = rawInput.payment && typeof rawInput.payment === 'object' ? rawInput.payment : {};
  const rawPayType = sanitizeText(rawPayment.type || rawInput.paymentType || '', 20).toLowerCase();
  let paymentType = ALLOWED_PAYMENT_TYPES.includes(rawPayType)
    ? rawPayType
    : (rawInput.isPaid === true || priceAmount > 0 ? 'paid' : 'free');
  if (rawPayType === '' && priceAmount > 0) {
    paymentType = 'paid';
  }
  const isPaid = paymentType === 'paid';
  if (!isPaid) {
    priceAmount = 0;
    if (!rawInput.price?.label || rawInput.price.label === 'Paid') {
      priceLabel = '100% Free';
    }
  } else if (priceAmount === 0 && (!priceLabel || priceLabel === '100% Free')) {
    priceLabel = 'Paid Event';
  }

  const rawGateway = sanitizeText(rawPayment.gateway || rawInput.paymentGateway || 'razorpay', 30).toLowerCase();
  const paymentGateway = ALLOWED_PAYMENT_GATEWAYS.includes(rawGateway) ? rawGateway : 'razorpay';

  const rawPaymentUrl = String(rawPayment.pageUrl ?? rawInput.paymentPageUrl ?? '').trim();
  let paymentPageUrl = '';
  if (rawPaymentUrl) {
    if (!isValidHttpUrl(rawPaymentUrl)) {
      errors['payment.pageUrl'] = 'Payment Page URL must be a valid http:// or https:// URL (e.g., Razorpay Payment Link).';
    } else {
      paymentPageUrl = sanitizeUrl(rawPaymentUrl);
    }
  }

  const paymentRedirectEnabled = rawPayment.redirectEnabled !== undefined
    ? Boolean(rawPayment.redirectEnabled)
    : (rawInput.paymentRedirect !== undefined ? Boolean(rawInput.paymentRedirect) : true);

  const payment = {
    type: paymentType,
    gateway: paymentGateway,
    pageUrl: paymentPageUrl,
    redirectEnabled: isPaid ? paymentRedirectEnabled : false,
  };

  // Images
  const bannerImageInput = rawInput.bannerImage || rawInput.banner || '';
  const cardImageInput = rawInput.cardImage || rawInput.thumbnail || bannerImageInput || '';
  const bannerImage = sanitizeUrl(bannerImageInput) || '/images/events/hooponopono-webinar-banner.png';
  const cardImage = sanitizeUrl(cardImageInput) || '/images/events/hooponopono-webinar-event.webp';

  if (bannerImageInput && !sanitizeUrl(bannerImageInput)) {
    errors.bannerImage = 'Banner image must be a valid relative path (/...) or http(s) URL.';
  }
  if (cardImageInput && !sanitizeUrl(cardImageInput)) {
    errors.cardImage = 'Card image must be a valid relative path (/...) or http(s) URL.';
  }

  // Benefits (pillars)
  const benefits = normalizeArrayOfObjects(rawInput.benefits, (item, idx) => {
    if (typeof item === 'string') {
      const t = sanitizeText(item, 200);
      return t ? { number: String(idx + 1).padStart(2, '0'), title: t, description: '' } : null;
    }
    if (!item || typeof item !== 'object') return null;
    const bTitle = sanitizeText(item.title, 200);
    const bDesc = sanitizeText(item.description, 600);
    if (!bTitle && !bDesc) return null;
    return {
      number: sanitizeText(item.number || String(idx + 1).padStart(2, '0'), 10),
      title: bTitle || `Benefit ${idx + 1}`,
      description: bDesc,
    };
  });

  // Topics (curriculum)
  const topics = normalizeArrayOfObjects(rawInput.topics, (item, idx) => {
    if (typeof item === 'string') {
      const t = sanitizeText(item, 220);
      return t
        ? {
            number: String(idx + 1).padStart(2, '0'),
            focusLabel: `Focus Area ${String(idx + 1).padStart(2, '0')}`,
            title: t,
            description: '',
            image: '/images/events/chakra-curriculum-seven-chakras.webp',
            footerNote: `Explored live during the ${duration} session`,
          }
        : null;
    }
    if (!item || typeof item !== 'object') return null;
    const tTitle = sanitizeText(item.title, 220);
    const tDesc = sanitizeText(item.description, 700);
    if (!tTitle && !tDesc) return null;
    const defaultImgs = [
      '/images/events/chakra-curriculum-seven-chakras.webp',
      '/images/events/chakra-curriculum-inner-patterns.webp',
      '/images/events/chakra-curriculum-intention-awareness.webp',
      '/images/events/chakra-curriculum-meditation-reflection.webp',
    ];
    return {
      number: sanitizeText(item.number || String(idx + 1).padStart(2, '0'), 10),
      focusLabel: sanitizeText(item.focusLabel || `Focus Area ${String(idx + 1).padStart(2, '0')}`, 60),
      title: tTitle || `Topic ${idx + 1}`,
      description: tDesc,
      image: sanitizeUrl(item.image) || defaultImgs[idx % defaultImgs.length],
      footerNote: sanitizeText(item.footerNote || `Explored live during the ${duration} session`, 120),
    };
  });

  // Relevance / Who is this for
  const relevanceItems = normalizeArrayOfObjects(
    rawInput.relevanceItems || rawInput.audience || rawInput.relevanceSection?.items,
    (item) => {
      if (typeof item === 'string') {
        const t = sanitizeText(item, 200);
        return t ? { title: t, description: '' } : null;
      }
      if (!item || typeof item !== 'object') return null;
      const rTitle = sanitizeText(item.title, 200);
      const rDesc = sanitizeText(item.description, 500);
      return rTitle || rDesc ? { title: rTitle, description: rDesc } : null;
    }
  );

  // Testimonials
  const testimonials = normalizeArrayOfObjects(rawInput.testimonials, (item) => {
    if (!item || typeof item !== 'object') return null;
    const quote = sanitizeText(item.quote, 600);
    const headline = sanitizeText(item.headline, 180);
    if (!quote && !headline) return null;
    return {
      theme: sanitizeText(item.theme || 'Transformation Story', 100),
      headline: headline || 'Participant Reflection',
      quote,
      participant: sanitizeText(item.participant || 'Community Member', 120),
      videoSrc: sanitizeUrl(item.videoSrc),
      videoPoster: sanitizeUrl(item.videoPoster),
    };
  });

  // FAQs
  const faqs = normalizeArrayOfObjects(rawInput.faqs, (item) => {
    if (!item || typeof item !== 'object') return null;
    const question = sanitizeText(item.question, 300);
    const answer = sanitizeText(item.answer, 1200);
    if (!question || !answer) return null;
    return { question, answer };
  });

  // Zoom & WhatsApp details
  const rawZoom = rawInput.zoom && typeof rawInput.zoom === 'object' ? rawInput.zoom : {};
  const zoomRegUrl = rawZoom.registrationUrl ? sanitizeUrl(rawZoom.registrationUrl) : '';
  if (rawZoom.registrationUrl && !zoomRegUrl) {
    errors['zoom.registrationUrl'] = 'Zoom registration URL must be a valid http(s) URL.';
  }
  const whatsappUrl = rawZoom.whatsappCommunityUrl ? sanitizeUrl(rawZoom.whatsappCommunityUrl) : '';
  if (rawZoom.whatsappCommunityUrl && !whatsappUrl) {
    errors['zoom.whatsappCommunityUrl'] = 'WhatsApp community URL must be a valid http(s) URL.';
  }

  const autoRedirectRaw = Number(rawZoom.autoRedirectSeconds ?? 10);
  const autoRedirectSeconds = Number.isFinite(autoRedirectRaw) && autoRedirectRaw >= 0 && autoRedirectRaw <= 60
    ? Math.round(autoRedirectRaw)
    : 10;

  const zoom = {
    registrationUrl: zoomRegUrl,
    meetingId: sanitizeText(rawZoom.meetingId || '', 60),
    passcode: sanitizeText(rawZoom.passcode || '', 60),
    whatsappCommunityUrl: whatsappUrl,
    autoRedirectSeconds,
    thankYouHeadline: sanitizeText(rawZoom.thankYouHeadline || 'You’re In! Complete Your Joining Steps', 180),
    thankYouSubheading: sanitizeText(rawZoom.thankYouSubheading || `Thank you for registering for ${title}.`, 300),
  };

  // Registration Form config
  const rawReg = rawInput.registrationForm && typeof rawInput.registrationForm === 'object'
    ? rawInput.registrationForm
    : {};
  const externalRegUrl = rawReg.externalUrl ? sanitizeUrl(rawReg.externalUrl) : '';
  if (rawReg.externalUrl && !externalRegUrl) {
    errors['registrationForm.externalUrl'] = 'External registration URL must be a valid http(s) URL.';
  }
  const customWebhookUrl = rawReg.webhookUrl ? sanitizeUrl(rawReg.webhookUrl) : '';
  if (rawReg.webhookUrl && !customWebhookUrl) {
    errors['registrationForm.webhookUrl'] = 'Webhook URL must be a valid http(s) URL.';
  }

  const customFields = normalizeArrayOfObjects(rawReg.customFields, (cf, idx) => {
    if (!cf || typeof cf !== 'object') return null;
    const cfLabel = sanitizeText(cf.label, 100);
    const cfName = slugify(cf.name || cfLabel || `field_${idx + 1}`).replace(/-/g, '_');
    if (!cfLabel || !cfName) return null;
    const cfType = ['text', 'textarea', 'select', 'number'].includes(cf.type) ? cf.type : 'text';
    const cfOptions = Array.isArray(cf.options)
      ? cf.options.slice(0, 20).map((o) => sanitizeText(o, 100)).filter(Boolean)
      : [];
    return {
      name: cfName,
      label: cfLabel,
      type: cfType,
      required: Boolean(cf.required),
      placeholder: sanitizeText(cf.placeholder || '', 120),
      options: cfOptions,
    };
  }, 15);

  const registrationForm = {
    enabled: rawReg.enabled !== false && registrationStatus !== 'closed',
    redirectAfterRegistration: rawReg.redirectAfterRegistration !== false,
    badgeText: sanitizeText(rawReg.badgeText || (!isPaid ? 'FREE LIVE WEBINAR' : 'LIVE SESSION'), 60),
    scheduleText: sanitizeText(rawReg.scheduleText || `${dateDisplay} · ${timeDisplay} ${timezone}`, 120),
    heading: sanitizeText(rawReg.heading || (!isPaid ? 'Reserve Your Free Spot' : 'Reserve Your Seat'), 120),
    subheading: sanitizeText(rawReg.subheading || `Confirm your seat for this ${duration} ${language} session.`, 240),
    submitButtonText: sanitizeText(rawReg.submitButtonText || (!isPaid ? 'Reserve My Free Spot' : 'Complete Registration'), 80),
    subNote: sanitizeText(rawReg.subNote || `${priceLabel} · ${duration} Live Experience`, 140),
    fullNameLabel: sanitizeText(rawReg.fullNameLabel || 'Full Name', 80),
    emailLabel: sanitizeText(rawReg.emailLabel || 'Email Address', 80),
    whatsappLabel: sanitizeText(rawReg.whatsappLabel || 'WhatsApp Number', 80),
    cityLabel: sanitizeText(rawReg.cityLabel || 'City / Place', 80),
    whatsappConsentLabel: sanitizeText(rawReg.whatsappConsentLabel || 'Send me the Zoom link and event reminders via WhatsApp.', 200),
    showCity: rawReg.showCity !== false,
    showWhatsappConsent: rawReg.showWhatsappConsent !== false,
    targetSheet: sanitizeText(rawReg.targetSheet || '', 120),
    webhookUrl: customWebhookUrl,
    externalUrl: externalRegUrl,
    customFields,
  };

  // CTA Sections
  const rawCta = rawInput.ctaSections && typeof rawInput.ctaSections === 'object' ? rawInput.ctaSections : {};
  const ctaSections = {
    awarenessButtonText: sanitizeText(rawCta.awarenessButtonText || 'RESERVE MY SPOT', 80),
    curriculumButtonText: sanitizeText(rawCta.curriculumButtonText || 'SAVE MY SEAT', 80),
    testimonialsButtonText: sanitizeText(rawCta.testimonialsButtonText || 'SAVE MY SPOT', 80),
    relevanceButtonText: sanitizeText(rawCta.relevanceButtonText || 'YES, I WANT TO JOIN', 80),
    mentorButtonText: sanitizeText(rawCta.mentorButtonText || 'JOIN RAAGESH LIVE', 80),
    specificsButtonText: sanitizeText(rawCta.specificsButtonText || 'SAVE MY SPOT', 80),
    faqButtonText: sanitizeText(rawCta.faqButtonText || 'RESERVE MY SPOT', 80),
    finalBadge: sanitizeText(rawCta.finalBadge || 'JOIN THE LIVE EXPERIENCE', 80),
    finalTitle: sanitizeText(rawCta.finalTitle || 'Take the Next Step in Your Inner Transformation Journey', 180),
    finalDescription: sanitizeText(rawCta.finalDescription || description, 400),
    finalButtonText: sanitizeText(rawCta.finalButtonText || 'RESERVE MY SPOT', 80),
    stickyMobileLabel: sanitizeText(rawCta.stickyMobileLabel || `${format} · ${dateDisplay}`, 120),
    stickyMobileButtonText: sanitizeText(rawCta.stickyMobileButtonText || 'RESERVE SPOT', 40),
  };

  // Mentor & Awareness Section
  const defMentor = getDefaultMentor();
  const rawMentor = rawInput.mentor && typeof rawInput.mentor === 'object' ? rawInput.mentor : {};
  const mentor = {
    eyebrow: sanitizeText(rawMentor.eyebrow || defMentor.eyebrow, 60),
    headingPrefix: sanitizeText(rawMentor.headingPrefix || defMentor.headingPrefix, 120),
    headingHighlight: sanitizeText(rawMentor.headingHighlight || defMentor.headingHighlight, 120),
    name: sanitizeText(rawMentor.name || defMentor.name, 100),
    subtitle: sanitizeText(rawMentor.subtitle || defMentor.subtitle, 100),
    roleLine: sanitizeText(rawMentor.roleLine || defMentor.roleLine, 200),
    badgeTitle: sanitizeText(rawMentor.badgeTitle || defMentor.badgeTitle, 120),
    image: sanitizeUrl(rawMentor.image) || defMentor.image,
    avatarImage: sanitizeUrl(rawMentor.avatarImage) || defMentor.avatarImage,
    quote: sanitizeText(rawMentor.quote || defMentor.quote, 320),
    bioParagraphs: Array.isArray(rawMentor.bioParagraphs) && rawMentor.bioParagraphs.length
      ? rawMentor.bioParagraphs.slice(0, 5).map((p) => sanitizeText(p, 800)).filter(Boolean)
      : defMentor.bioParagraphs,
  };

  const defAwareness = getDefaultSessionStandards();
  const rawAwareness = rawInput.awarenessSection && typeof rawInput.awarenessSection === 'object'
    ? rawInput.awarenessSection
    : {};
  const awarenessSection = {
    eyebrow: sanitizeText(rawAwareness.eyebrow || defAwareness.eyebrow, 80),
    heading: sanitizeText(rawAwareness.heading || defAwareness.heading, 200),
    paragraphs: Array.isArray(rawAwareness.paragraphs) && rawAwareness.paragraphs.length
      ? rawAwareness.paragraphs.slice(0, 5).map((p) => sanitizeText(p, 900)).filter(Boolean)
      : defAwareness.paragraphs,
  };

  const rawRelevance = rawInput.relevanceSection && typeof rawInput.relevanceSection === 'object'
    ? rawInput.relevanceSection
    : {};
  const relevanceSection = {
    eyebrow: sanitizeText(rawRelevance.eyebrow || 'Relevance & Focus', 80),
    heading: sanitizeText(rawRelevance.heading || 'Who Is This Session For?', 180),
    subheading: sanitizeText(rawRelevance.subheading || 'Designed for individuals seeking practical inner clarity, emotional balance, and sustainable growth.', 400),
    items: relevanceItems,
  };

  // SEO
  const rawSeo = rawInput.seo && typeof rawInput.seo === 'object' ? rawInput.seo : {};
  const seo = {
    metaTitle: sanitizeText(rawSeo.metaTitle || `${title} | Raagesh Ambattu`, 180),
    metaDescription: sanitizeText(rawSeo.metaDescription || description.slice(0, 160), 320),
    keywords: sanitizeText(rawSeo.keywords || `Raagesh Ambattu, The Inner Awakener, ${title}, ${language} Webinar`, 400),
    ogImage: sanitizeUrl(rawSeo.ogImage) || cardImage,
  };

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors, event: null };
  }

  const rawLearningSource = Array.isArray(rawInput.learningCards) && rawInput.learningCards.length
    ? rawInput.learningCards
    : topics.length
    ? topics
    : benefits;
  const learningCards = normalizeArrayOfObjects(
    rawLearningSource,
    (item, idx) => {
      if (!item || typeof item !== 'object') return null;
      const cTitle = sanitizeText(item.title || '', 180);
      const cDesc = sanitizeText(item.description || '', 500);
      if (!cTitle && !cDesc) return null;
      return {
        number: String(idx + 1).padStart(2, '0'),
        title: cTitle || `Key Insight ${idx + 1}`,
        description: cDesc,
      };
    },
    5
  );

  const rawAboutHtml = sanitizeRichHtml(rawInput.aboutHtml || '', 10000);
  const fallbackAboutParagraphs = awarenessSection.paragraphs?.length ? awarenessSection.paragraphs : [description];
  const aboutHtml = rawAboutHtml || fallbackAboutParagraphs.map((p) => `<p>${sanitizeText(p, 1500)}</p>`).join('\n');

  const htmlLang = sanitizeText(rawInput.htmlLang || (language.toLowerCase().includes('malayalam') ? 'ml' : 'en'), 10) || 'en';

  const normalized = {
    id: sanitizeText(rawInput.id || '', 60),
    slug,
    status,
    registrationStatus,
    maxParticipants,
    registrationDeadline,
    showOnListing,
    featured: Boolean(rawInput.featured),
    preserveStaticHtml: Boolean(rawInput.preserveStaticHtml),
    htmlLang,
    badgeText: sanitizeText(rawInput.badgeText || `${!isPaid ? 'FREE ' : ''}${eventType.toUpperCase()} · ${mode.toUpperCase()}`, 100),
    title,
    shortTagline,
    subtitle: shortTagline || sanitizeText(rawInput.subtitle || `${title} — ${duration} ${format}`, 240),
    headline: sanitizeText(rawInput.headline || title, 280),
    description,
    shortDescription: sanitizeText(rawInput.shortDescription || description.slice(0, 260), 320),
    aboutHtml,
    eventType,
    mode,
    platform,
    location,
    category,
    learningCards,
    bannerImage,
    cardImage,
    dateDisplay,
    dateShort: sanitizeText(rawInput.dateShort || dateDisplay, 60),
    timeDisplay,
    timeShort: sanitizeText(rawInput.timeShort || timeDisplay, 60),
    duration,
    timezone,
    language,
    format,
    startDateISO,
    endDateISO,
    price: {
      amount: priceAmount,
      currency: priceCurrency,
      label: priceLabel,
    },
    payment,
    accessNote: sanitizeText(rawInput.accessNote || `Live ${language} session · Zoom room link provided`, 160),
    awarenessSection,
    benefitsTitle: sanitizeText(rawInput.benefitsTitle || 'What We Unpack Together', 120),
    benefitsEyebrow: sanitizeText(rawInput.benefitsEyebrow || 'Core Reflective Pillars', 80),
    benefits,
    topicsEyebrow: sanitizeText(rawInput.topicsEyebrow || 'Curricular Exploration', 80),
    topicsHeading: sanitizeText(rawInput.topicsHeading || "What You'll Discover During the Session", 180),
    topicsSubheading: sanitizeText(rawInput.topicsSubheading || 'Structured experiential modules guided live by Raagesh Ambattu.', 320),
    topics,
    testimonialsEyebrow: sanitizeText(rawInput.testimonialsEyebrow || 'Community Reflections', 80),
    testimonialsHeading: sanitizeText(rawInput.testimonialsHeading || 'Real Experiences. Personal Journeys.', 180),
    testimonialsSubheading: sanitizeText(rawInput.testimonialsSubheading || 'Explore the experiences shared by people from our transformation community.', 320),
    testimonials,
    relevanceSection,
    mentor,
    faqs,
    ctaSections,
    registrationForm,
    zoom,
    seo,
  };

  return { valid: true, errors: {}, event: normalized };
}

export function getSampleEventJson() {
  return {
    slug: 'subconscious-abundance-workshop',
    status: 'draft',
    featured: false,
    htmlLang: 'en',
    badgeText: 'FREE LIVE WEBINAR · IN MALAYALAM',
    title: 'Subconscious Abundance & Emotional Clarity Workshop',
    headline: 'Rewire Your Subconscious Blueprint for Peace & Abundance',
    subtitle: '90-Minute Live Interactive Session with Raagesh Ambattu',
    description: 'Join Raagesh Ambattu for an interactive live session exploring how subconscious beliefs shape your daily clarity, emotional peace, and abundance.',
    bannerImage: '/images/events/hooponopono-webinar-banner.png',
    cardImage: '/images/events/hooponopono-webinar-event.webp',
    dateDisplay: 'Sunday, 20 December 2026',
    dateShort: '20 Dec 2026',
    timeDisplay: '8:00 PM–9:30 PM',
    timeShort: '8:00–9:30 PM',
    duration: '90 Minutes',
    timezone: 'IST',
    language: 'Malayalam',
    format: 'Live Online Webinar',
    startDateISO: '2026-12-20T20:00:00+05:30',
    endDateISO: '2026-12-20T21:30:00+05:30',
    price: {
      amount: 0,
      currency: 'INR',
      label: '100% Free',
    },
    payment: {
      type: 'free',
      gateway: 'razorpay',
      pageUrl: '',
      redirectEnabled: false,
    },
    benefits: [
      {
        number: '01',
        title: 'Identify Hidden Subconscious Loops',
        description: 'Recognize automatic emotional reactions and limiting beliefs holding back daily clarity.',
      },
      {
        number: '02',
        title: 'Guided Inner Reset Practice',
        description: 'Experience a structured live calming and subconscious alignment practice.',
      },
      {
        number: '03',
        title: 'Actionable Daily Framework',
        description: 'Take away simple 10-minute routines for consistent emotional resilience.',
      },
    ],
    topics: [
      {
        number: '01',
        focusLabel: 'Focus Area 01',
        title: 'Root Beliefs & Emotional Patterns',
        description: 'Understand how early conditioning influences present decisions and peace of mind.',
        image: '/images/events/chakra-curriculum-seven-chakras.webp',
      },
      {
        number: '02',
        focusLabel: 'Focus Area 02',
        title: 'Somatic Release & Nervous System Calm',
        description: 'Practical techniques to release accumulated stress and mental noise.',
        image: '/images/events/chakra-curriculum-inner-patterns.webp',
      },
    ],
    relevanceSection: {
      eyebrow: 'Relevance & Focus',
      heading: 'Who Should Attend This Live Session?',
      subheading: 'Ideal for professionals, homemakers, and seekers ready for grounded inner clarity.',
      items: [
        {
          title: 'Overwhelmed Professionals',
          description: 'Seeking calm decision-making without burnout or constant overthinking.',
        },
        {
          title: 'Personal Growth Seekers',
          description: 'Looking for practical, non-dogmatic subconscious reprogramming tools.',
        },
      ],
    },
    testimonials: [
      {
        theme: 'Emotional Freedom & Inner Peace',
        headline: 'I Am Very Much Free',
        quote: 'After years of carrying emotional weight, the inner shift felt like breathing fresh air for the first time.',
        participant: 'Client Transformation Story',
        videoSrc: '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES.mp4',
        videoPoster: '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES.jpg',
      },
    ],
    faqs: [
      {
        question: 'Is this live session free to attend?',
        answer: 'Yes, registration for this introductory live session is 100% free.',
      },
      {
        question: 'How will I receive the Zoom link?',
        answer: 'Immediately after registering, you will see the Zoom pre-registration pass and WhatsApp community link on the confirmation page.',
      },
    ],
    registrationForm: {
      enabled: true,
      heading: 'Reserve Your Free Spot',
      subheading: 'Complete the form below to confirm your seat.',
      submitButtonText: 'Reserve My Free Spot',
      targetSheet: 'Event Leads',
    },
    zoom: {
      registrationUrl: 'https://zoom.us/meeting/register/example',
      meetingId: '939 7419 2273',
      passcode: '442293',
      whatsappCommunityUrl: 'https://chat.whatsapp.com/example',
      autoRedirectSeconds: 10,
    },
    ctaSections: {
      finalBadge: 'JOIN THE LIVE EXPERIENCE',
      finalTitle: 'Reserve Your Seat Before Registration Closes',
      finalButtonText: 'RESERVE MY FREE SPOT',
    },
    seo: {
      metaTitle: 'Subconscious Abundance Workshop | Raagesh Ambattu',
      metaDescription: 'Free 90-minute live Malayalam workshop with Raagesh Ambattu on subconscious clarity and inner abundance.',
      keywords: 'Raagesh Ambattu, Live Webinar, Subconscious Workshop, Malayalam',
    },
  };
}
