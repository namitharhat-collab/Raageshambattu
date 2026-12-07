/**
 * Resource Schema, Sanitization, Validation & Sample Builder Template
 * Reuses common sanitization & slug helpers from server/events/eventSchema.js.
 */
import {
  slugify,
  sanitizeText,
  sanitizeRichHtml,
  sanitizeUrl,
} from '../events/eventSchema.js';

export { slugify, sanitizeText, sanitizeRichHtml, sanitizeUrl };

export const ALLOWED_RESOURCE_STATUSES = new Set(['draft', 'published', 'unpublished']);
export const ALLOWED_RESOURCE_TYPES = [
  'eBook',
  'PDF',
  'Guide',
  'Workbook',
  'Checklist',
  'Audio Guide',
  'Toolkit',
];
export const RESOURCE_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const RESOURCE_RESERVED_SLUGS = new Set([
  'admin',
  'api',
  'js',
  'css',
  'preview',
  'uploads',
  'assets',
  'download',
  'thank-you',
]);

export function getDefaultLeadFormConfig() {
  return {
    heading: 'Get Instant Free Access',
    description: 'Enter your details below to unlock immediate download access.',
    submitButtonText: 'Download Now',
    subNote: '100% Free Digital Download · Instant Access',
    fields: {
      name: {
        enabled: true,
        required: true,
        label: 'Full Name',
        placeholder: 'Enter your full name',
      },
      email: {
        enabled: true,
        required: true,
        label: 'Email Address',
        placeholder: 'name@example.com',
      },
      whatsapp: {
        enabled: true,
        required: true,
        label: 'WhatsApp Number',
        placeholder: 'WhatsApp number',
      },
      location: {
        enabled: true,
        required: false,
        label: 'Location / City',
        placeholder: 'e.g., Kochi, Bengaluru, Dubai',
      },
    },
    customFields: [],
    targetSheet: '',
    webhookUrl: '',
  };
}

function normalizeFormField(rawField, fallback, forceEnabled = false) {
  const src = rawField && typeof rawField === 'object' ? rawField : {};
  const enabled = forceEnabled ? true : src.enabled !== false;
  return {
    enabled,
    required: enabled ? (src.required !== undefined ? Boolean(src.required) : fallback.required) : false,
    label: sanitizeText(src.label || fallback.label, 80) || fallback.label,
    placeholder: sanitizeText(src.placeholder || fallback.placeholder, 120) || fallback.placeholder,
  };
}

function normalizeCustomFields(items) {
  if (!Array.isArray(items)) return [];
  const allowedTypes = new Set(['text', 'textarea', 'select', 'number']);
  return items
    .slice(0, 15)
    .map((cf, idx) => {
      if (!cf || typeof cf !== 'object') return null;
      const label = sanitizeText(cf.label || cf.name, 80);
      if (!label) return null;
      const safeName = slugify(cf.name || label).replace(/-/g, '_') || `field_${idx + 1}`;
      const type = allowedTypes.has(cf.type) ? cf.type : 'text';
      const options = Array.isArray(cf.options)
        ? cf.options.map((o) => sanitizeText(o, 80)).filter(Boolean).slice(0, 20)
        : typeof cf.options === 'string'
        ? cf.options.split(',').map((o) => sanitizeText(o, 80)).filter(Boolean).slice(0, 20)
        : [];
      return {
        name: safeName,
        label,
        type,
        required: Boolean(cf.required),
        placeholder: sanitizeText(cf.placeholder || '', 120),
        options,
      };
    })
    .filter(Boolean);
}

function normalizeBenefitsList(items) {
  if (!Array.isArray(items)) return [];
  return items
    .slice(0, 12)
    .map((item, idx) => {
      if (!item) return null;
      if (typeof item === 'string') {
        const title = sanitizeText(item, 200);
        if (!title) return null;
        return { number: String(idx + 1).padStart(2, '0'), title, description: '' };
      }
      const title = sanitizeText(item.title || item.heading, 200);
      const description = sanitizeText(item.description || '', 500);
      if (!title && !description) return null;
      return {
        number: sanitizeText(item.number || String(idx + 1).padStart(2, '0'), 10),
        title: title || `Benefit ${idx + 1}`,
        description,
      };
    })
    .filter(Boolean);
}

export function normalizeAndValidateResource(rawInput, existingResources = [], editingId = null) {
  const errors = {};
  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    return {
      valid: false,
      errors: { _root: 'Resource payload must be a valid JSON object.' },
      resource: null,
    };
  }

  const title = sanitizeText(rawInput.title, 200);
  if (title.length < 3) {
    errors.title = 'Resource Title is required (minimum 3 characters).';
  }

  let slug = typeof rawInput.slug === 'string' && rawInput.slug.trim()
    ? slugify(rawInput.slug)
    : slugify(title);

  if (!slug || slug.length < 2 || !RESOURCE_SLUG_REGEX.test(slug)) {
    errors.slug = 'A valid Resource URL slug (lowercase letters, numbers, hyphens) is required.';
  } else if (RESOURCE_RESERVED_SLUGS.has(slug)) {
    errors.slug = `Slug "${slug}" is reserved and cannot be used.`;
  } else {
    const duplicate = existingResources.find(
      (r) => r.slug.toLowerCase() === slug.toLowerCase() && r.id !== editingId
    );
    if (duplicate) {
      errors.slug = `Duplicate slug "${slug}" already exists (used by "${duplicate.title}").`;
    }
  }

  const shortDescription = sanitizeText(rawInput.shortDescription || '', 800);
  if (shortDescription.length < 10) {
    errors.shortDescription = 'Short Description is required (minimum 10 characters).';
  }

  const statusRaw = sanitizeText(rawInput.status || 'draft', 20).toLowerCase();
  const status = ALLOWED_RESOURCE_STATUSES.has(statusRaw) ? statusRaw : '';
  if (!status) {
    errors.status = 'Status must be draft, published, or unpublished.';
  }

  const rawType = sanitizeText(rawInput.resourceType || 'eBook', 60) || 'eBook';
  const matchedType = ALLOWED_RESOURCE_TYPES.find((t) => t.toLowerCase() === rawType.toLowerCase());
  const resourceType = matchedType || rawType;
  const category = sanitizeText(rawInput.category || 'Inner Transformation', 100);
  const shortTagline = sanitizeText(rawInput.shortTagline || '', 240);
  const fullDescription = sanitizeText(rawInput.fullDescription || shortDescription, 5000);
  const author = sanitizeText(rawInput.author || '', 120);

  const coverImage = sanitizeUrl(rawInput.coverImage || '/assets/Logo/raagesh-ambattu.png') || '/assets/Logo/raagesh-ambattu.png';

  const rawLc = rawInput.landingContent && typeof rawInput.landingContent === 'object' ? rawInput.landingContent : {};
  const aboutHtmlRaw = rawLc.aboutContent || rawLc.aboutHtml || '';
  const aboutContent = sanitizeRichHtml(aboutHtmlRaw, 15000) ||
    `<p>${sanitizeText(fullDescription || shortDescription, 3000)}</p>`;

  const landingContent = {
    mainHeading: sanitizeText(rawLc.mainHeading || title, 240) || title,
    subheading: sanitizeText(rawLc.subheading || shortTagline, 300),
    introduction: sanitizeText(rawLc.introduction || shortDescription, 1500),
    aboutHeading: sanitizeText(rawLc.aboutHeading || 'About the Resource', 160) || 'About the Resource',
    aboutContent,
    benefitsHeading: sanitizeText(rawLc.benefitsHeading || 'Key Benefits & Takeaways', 160) || 'Key Benefits & Takeaways',
    benefitsDescription: sanitizeText(rawLc.benefitsDescription || '', 600),
    benefitsList: normalizeBenefitsList(rawLc.benefitsList),
    bottomCtaHeading: sanitizeText(rawLc.bottomCtaHeading || `Download ${title || 'This Resource'} Free`, 220),
    bottomCtaDescription: sanitizeText(rawLc.bottomCtaDescription || 'Get instant digital access delivered straight to your screen.', 500),
    ctaButtonText: sanitizeText(rawLc.ctaButtonText || 'Download Now', 60) || 'Download Now',
  };

  const rawDl = rawInput.downloadConfig && typeof rawInput.downloadConfig === 'object' ? rawInput.downloadConfig : {};
  const downloadConfig = {
    storedFileName: sanitizeText(rawDl.storedFileName || '', 180),
    fileName: sanitizeText(rawDl.fileName || '', 180),
    fileMime: sanitizeText(rawDl.fileMime || '', 120),
    fileSizeBytes: Number.isFinite(Number(rawDl.fileSizeBytes)) ? Math.max(0, Math.round(Number(rawDl.fileSizeBytes))) : 0,
    downloadButtonText: sanitizeText(rawDl.downloadButtonText || landingContent.ctaButtonText || 'Download Now', 60) || 'Download Now',
    thankYouHeading: sanitizeText(rawDl.thankYouHeading || 'Thank You! Your Resource Is Ready', 200) || 'Thank You! Your Resource Is Ready',
    thankYouDescription: sanitizeText(rawDl.thankYouDescription || `Thank you for downloading ${title || 'this resource'}. Click the button below to save your copy immediately.`, 1000),
    thankYouButtonText: sanitizeText(rawDl.thankYouButtonText || 'Download Resource Now', 70) || 'Download Resource Now',
  };

  if (status === 'published' && !downloadConfig.storedFileName) {
    errors.downloadFile = 'Please upload a downloadable file (e.g., PDF or eBook) before publishing.';
  }

  const defaults = getDefaultLeadFormConfig();
  const rawLf = rawInput.leadForm && typeof rawInput.leadForm === 'object' ? rawInput.leadForm : {};
  const rawFields = rawLf.fields && typeof rawLf.fields === 'object' ? rawLf.fields : {};

  const leadForm = {
    heading: sanitizeText(rawLf.heading || defaults.heading, 160) || defaults.heading,
    description: sanitizeText(rawLf.description || defaults.description, 400),
    submitButtonText: sanitizeText(rawLf.submitButtonText || downloadConfig.downloadButtonText || defaults.submitButtonText, 60) || defaults.submitButtonText,
    subNote: sanitizeText(rawLf.subNote || defaults.subNote, 200),
    fields: {
      name: normalizeFormField(rawFields.name, defaults.fields.name, true),
      email: normalizeFormField(rawFields.email, defaults.fields.email, true),
      whatsapp: normalizeFormField(rawFields.whatsapp, defaults.fields.whatsapp, false),
      location: normalizeFormField(rawFields.location, defaults.fields.location, false),
    },
    customFields: normalizeCustomFields(rawLf.customFields),
    targetSheet: sanitizeText(rawLf.targetSheet || '', 120),
    webhookUrl: sanitizeUrl(rawLf.webhookUrl || ''),
  };

  const rawSeo = rawInput.seo && typeof rawInput.seo === 'object' ? rawInput.seo : {};
  const seo = {
    seoTitle: sanitizeText(rawSeo.seoTitle || `${title} | Resources — Raagesh Ambattu`, 180),
    metaDescription: sanitizeText(rawSeo.metaDescription || shortDescription, 320),
    ogImage: sanitizeUrl(rawSeo.ogImage || coverImage) || coverImage,
  };

  const normalized = {
    id: sanitizeText(rawInput.id || '', 80) || undefined,
    slug,
    status,
    featured: Boolean(rawInput.featured),
    showOnListing: rawInput.showOnListing !== false,
    title,
    shortTagline,
    shortDescription,
    fullDescription,
    category,
    resourceType,
    coverImage,
    author,
    landingContent,
    downloadConfig,
    leadForm,
    seo,
  };

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    resource: normalized,
  };
}

export function getSampleResourceTemplate() {
  return {
    title: '7-Day Subconscious Clarity Workbook',
    slug: '7-day-subconscious-clarity-workbook',
    shortTagline: 'A practical daily reflection and emotional release guide',
    shortDescription: 'Discover a structured 7-day framework for identifying subconscious emotional patterns and cultivating daily calm and clarity.',
    fullDescription: 'Designed by Raagesh Ambattu, this printable digital workbook blends reflective journaling prompts with foundational emotional alignment techniques.',
    category: 'Inner Transformation',
    resourceType: 'Workbook',
    coverImage: '/assets/Logo/raagesh-ambattu.png',
    author: 'Raagesh Ambattu',
    status: 'draft',
    landingContent: {
      mainHeading: '7-Day Subconscious Clarity Workbook',
      subheading: 'Release mental noise and reconnect with calm daily clarity',
      introduction: 'A step-by-step guided workbook to observe inner patterns, shift limiting narratives, and establish a restorative daily practice in 15 minutes a day.',
      aboutHeading: 'About This Workbook',
      aboutContent: '<p>Most inner overwhelm stems from unexamined subconscious loops running beneath daily awareness. This concise 7-day guide walks you through gentle inquiry prompts you can revisit anytime.</p>',
      benefitsHeading: 'What You Will Gain Inside',
      benefitsDescription: 'Each daily exercise is designed to be clear, practical, and easy to integrate.',
      benefitsList: [
        { number: '01', title: 'Pattern Recognition Prompts', description: 'Identify recurring emotional triggers calmly without self-judgment.' },
        { number: '02', title: 'Morning & Evening Reset', description: 'Practical 5-minute rituals for grounding your nervous system.' },
        { number: '03', title: 'Abundance & Self-Worth Shifts', description: 'Reframe subconscious scarcity beliefs with clarity.' },
      ],
      bottomCtaHeading: 'Ready to Begin Your 7-Day Clarity Practice?',
      bottomCtaDescription: 'Request instant free access above and download the full workbook in seconds.',
      ctaButtonText: 'Download Free Workbook',
    },
    downloadConfig: {
      downloadButtonText: 'Download Now',
      thankYouHeading: 'Thank You! Your Workbook Is Ready',
      thankYouDescription: 'Your copy of the 7-Day Subconscious Clarity Workbook is unlocked below.',
      thankYouButtonText: 'Download Workbook (PDF)',
    },
    leadForm: getDefaultLeadFormConfig(),
  };
}
