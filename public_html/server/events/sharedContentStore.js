/**
 * Persistent Global / Shared Content Store for Events
 * Manages global Speaker Profile & Testimonials shared across all dynamic event pages.
 * Storage: server/data/events_shared_content.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { sanitizeText, sanitizeUrl, getDefaultMentor } from './eventSchema.js';

const ROOT_DIR = process.cwd().endsWith('public_html')
  ? process.cwd()
  : path.join(process.cwd(), 'public_html');

export const SHARED_CONTENT_FILE = path.join(ROOT_DIR, 'server', 'data', 'events_shared_content.json');
export const SHARED_BACKUP_DIR = path.join(ROOT_DIR, 'server', 'data', 'backups', 'shared');

export function getDefaultSharedContent() {
  const m = getDefaultMentor();
  return {
    speaker: {
      eyebrow: 'About the Speaker',
      name: m.name,
      subtitle: m.subtitle,
      roleLine: m.roleLine,
      badgeTitle: m.badgeTitle,
      image: '/assets/Images/RAAGESH-AMBATTU-24-1.png',
      avatarImage: m.avatarImage,
      quote: m.quote,
      bioParagraphs: m.bioParagraphs,
    },
    testimonials: [
      {
        theme: 'Emotional Freedom & Inner Peace',
        headline: 'I Am Very Much Free',
        quote: "After years of carrying emotional weight, learning Ho'oponopono and subconscious clearing felt like breathing fresh air for the first time.",
        participant: 'Client Transformation Story',
        videoSrc: '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES.mp4',
        videoPoster: '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES.jpg',
      },
      {
        theme: 'Subconscious Healing',
        headline: 'The Heavy Cloud Has Lifted',
        quote: "I lived with chronic heaviness for years. Applying Raagesh's emotional tapping techniques broke the repetitive cycle completely.",
        participant: 'Client Transformation Story',
        videoSrc: '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES-2.mp4',
        videoPoster: '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES-2.jpg',
      },
      {
        theme: 'Calming Inner Dialogue',
        headline: 'Overthinking Decreased',
        quote: 'My mind used to race endlessly. Learning this method gave me the internal pause button. The calm clarity I have now is priceless.',
        participant: 'Client Transformation Story',
        videoSrc: '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES-3.mp4',
        videoPoster: '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES-3.jpg',
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

function ensureSharedStorage() {
  const dir = path.dirname(SHARED_CONTENT_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(SHARED_BACKUP_DIR)) fs.mkdirSync(SHARED_BACKUP_DIR, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(SHARED_CONTENT_FILE)) {
    fs.writeFileSync(SHARED_CONTENT_FILE, JSON.stringify(getDefaultSharedContent(), null, 2), { mode: 0o600 });
  }
}

export function normalizeSharedContent(raw = {}) {
  const defaults = getDefaultSharedContent();
  const sIn = raw.speaker && typeof raw.speaker === 'object' ? raw.speaker : {};
  const speakerName = sanitizeText(sIn.name || defaults.speaker.name, 120);
  const errors = {};
  if (speakerName.length < 2) {
    errors.speakerName = 'Speaker name is required (minimum 2 characters).';
  }

  const bioArr = Array.isArray(sIn.bioParagraphs)
    ? sIn.bioParagraphs.slice(0, 8).map((p) => sanitizeText(p, 1000)).filter(Boolean)
    : typeof sIn.bio === 'string'
    ? sIn.bio.split(/\n+/).map((p) => sanitizeText(p, 1000)).filter(Boolean)
    : defaults.speaker.bioParagraphs;

  const speaker = {
    eyebrow: sanitizeText(sIn.eyebrow || 'About the Speaker', 60),
    headingPrefix: sanitizeText(sIn.headingPrefix || 'Meet ', 60),
    name: speakerName,
    subtitle: sanitizeText(sIn.subtitle || defaults.speaker.subtitle, 100),
    roleLine: sanitizeText(sIn.roleLine || defaults.speaker.roleLine, 220),
    badgeTitle: sanitizeText(sIn.badgeTitle || defaults.speaker.badgeTitle, 120),
    image: sanitizeUrl(sIn.image) || defaults.speaker.image,
    avatarImage: sanitizeUrl(sIn.avatarImage || sIn.image) || defaults.speaker.avatarImage,
    quote: sanitizeText(sIn.quote || defaults.speaker.quote, 360),
    bioParagraphs: bioArr.length ? bioArr : defaults.speaker.bioParagraphs,
  };

  const tIn = Array.isArray(raw.testimonials) ? raw.testimonials : defaults.testimonials;
  const testimonials = tIn
    .slice(0, 20)
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const headline = sanitizeText(item.headline || '', 180);
      const quote = sanitizeText(item.quote || '', 800);
      if (!headline && !quote) return null;
      return {
        theme: sanitizeText(item.theme || 'Transformation Story', 100),
        headline: headline || 'Participant Reflection',
        quote,
        participant: sanitizeText(item.participant || 'Verified Participant', 120),
        videoSrc: sanitizeUrl(item.videoSrc || ''),
        videoPoster: sanitizeUrl(item.videoPoster || ''),
      };
    })
    .filter(Boolean);

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors, content: null };
  }

  return {
    valid: true,
    errors: {},
    content: {
      speaker,
      testimonials,
      updatedAt: new Date().toISOString(),
    },
  };
}

let _sharedCache = null;

export function getSharedContent() {
  ensureSharedStorage();
  try {
    const st = fs.statSync(SHARED_CONTENT_FILE);
    if (_sharedCache && _sharedCache.mtimeMs === st.mtimeMs && _sharedCache.size === st.size) {
      return _sharedCache.data;
    }
    const raw = JSON.parse(fs.readFileSync(SHARED_CONTENT_FILE, 'utf8'));
    const norm = normalizeSharedContent(raw);
    const content = norm.valid ? norm.content : getDefaultSharedContent();
    _sharedCache = { mtimeMs: st.mtimeMs, size: st.size, data: content };
    return content;
  } catch {
    return getDefaultSharedContent();
  }
}

export function saveSharedContent(input) {
  ensureSharedStorage();
  const norm = normalizeSharedContent(input);
  if (!norm.valid) {
    return { ok: false, statusCode: 422, errors: norm.errors };
  }
  try {
    if (fs.existsSync(SHARED_CONTENT_FILE)) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      fs.copyFileSync(SHARED_CONTENT_FILE, path.join(SHARED_BACKUP_DIR, `shared-${stamp}.json`));
    }
  } catch {}
  fs.writeFileSync(SHARED_CONTENT_FILE, JSON.stringify(norm.content, null, 2), { mode: 0o600 });
  try {
    const st = fs.statSync(SHARED_CONTENT_FILE);
    _sharedCache = { mtimeMs: st.mtimeMs, size: st.size, data: norm.content };
  } catch {
    _sharedCache = null;
  }
  return { ok: true, statusCode: 200, content: norm.content };
}
