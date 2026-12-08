/**
 * Persistent JSON Store & Backup Manager for Events
 * Stores records in server/data/events.json and snapshots in server/data/backups/events/
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { normalizeAndValidateEvent, slugify } from './eventSchema.js';
import { ROOT_DIR } from '../envLoader.js';

export const EVENTS_DATA_FILE = path.join(ROOT_DIR, 'server', 'data', 'events.json');
export const EVENTS_BACKUP_DIR = path.join(ROOT_DIR, 'server', 'data', 'backups', 'events');

function getSeedEvents() {
  const now = new Date().toISOString();
  return [
    {
      id: 'ev-chakras-01',
      slug: 'awaken-your-7-chakras',
      status: 'published',
      featured: true,
      preserveStaticHtml: true,
      htmlLang: 'en',
      badgeText: 'FREE LIVE WEBINAR · IN MALAYALAM',
      title: 'Awaken Your 7 Chakras to Manifest Your Best Life',
      headline: 'Awaken Your 7 Chakras to Manifest Your Best Life',
      subtitle: '60-Minute Live Malayalam Transformation Webinar',
      description: 'Explore the traditional wisdom of the seven chakras and discover reflective practices that can help you approach your intentions, emotions and personal goals with greater awareness.',
      shortDescription: 'Explore the traditional wisdom of the seven chakras and discover reflective practices that can help you approach your intentions, emotions and personal goals with greater awareness.',
      bannerImage: '/images/events/chakra-webinar-banner.png',
      cardImage: '/images/events/chakra-webinar-event.webp',
      dateDisplay: 'Sunday, 8 November 2026',
      dateShort: '08 Nov 2026',
      timeDisplay: '8:00 PM–9:00 PM',
      timeShort: '8:00–9:00 PM',
      duration: '60 minutes',
      timezone: 'IST',
      language: 'Malayalam',
      format: 'Live online webinar',
      startDateISO: '2026-11-08T20:00:00+05:30',
      endDateISO: '2026-11-08T21:00:00+05:30',
      price: { amount: 0, currency: 'INR', label: '100% Free' },
      accessNote: 'Live Malayalam session · Zoom room link provided',
      benefits: [
        { number: '01', title: 'Chakra Awareness Framework', description: 'Understand how emotional blockages map to the seven energy centers.' },
        { number: '02', title: 'Reflective Alignment', description: 'Cultivate clarity around personal intentions and daily habits.' },
        { number: '03', title: 'Guided Meditation', description: 'Experience a grounded chakra awareness meditation live.' },
      ],
      topics: [
        { number: '01', focusLabel: 'Focus Area 01', title: 'Understanding the Seven Chakras', description: 'Explore the traditional framework of energy centers and emotional balance.', image: '/images/events/chakra-curriculum-seven-chakras.webp', footerNote: 'Explored live during the 60-minute session' },
        { number: '02', focusLabel: 'Focus Area 02', title: 'Recognizing Inner Patterns', description: 'Identify subconscious loops influencing confidence, health, and relationships.', image: '/images/events/chakra-curriculum-inner-patterns.webp', footerNote: 'Explored live during the 60-minute session' },
        { number: '03', focusLabel: 'Focus Area 03', title: 'Intention & Conscious Awareness', description: 'Align focused intention with grounded emotional presence.', image: '/images/events/chakra-curriculum-intention-awareness.webp', footerNote: 'Explored live during the 60-minute session' },
        { number: '04', focusLabel: 'Focus Area 04', title: 'Guided Meditation & Reflection', description: 'Live guided reflection practice led by Raagesh Ambattu.', image: '/images/events/chakra-curriculum-meditation-reflection.webp', footerNote: 'Explored live during the 60-minute session' },
      ],
      testimonials: [
        {
          theme: 'Emotional Freedom & Inner Peace',
          headline: 'I Am Very Much Free',
          quote: 'After years of carrying emotional weight and heavy expectations, the inner shift felt like breathing fresh air for the first time.',
          participant: 'Client Transformation Story',
          videoSrc: '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES.mp4',
          videoPoster: '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES.jpg',
        },
      ],
      relevanceSection: {
        eyebrow: 'Relevance & Focus',
        heading: 'Who Is This Session Designed For?',
        subheading: 'Seekers looking for grounded self-awareness and practical transformation in Malayalam.',
        items: [
          { title: 'Clarity Seekers', description: 'Individuals wanting deeper alignment in career, health, and relationships.' },
          { title: 'Beginners & Practitioners', description: 'No prior background in meditation or energy work is required.' },
        ],
      },
      faqs: [
        { question: 'Are Raagesh Ambattu\'s live webinars free to attend?', answer: 'Yes, this introductory live webinar is 100% free.' },
        { question: 'What language is the session delivered in?', answer: 'The webinar is delivered natively in Malayalam.' },
      ],
      registrationForm: {
        enabled: true,
        badgeText: 'FREE LIVE WEBINAR',
        scheduleText: '08 NOV 2026 · 8:00–9:00 PM IST',
        heading: 'Reserve Your Free Spot',
        subheading: '60-minute live Malayalam webinar on Zoom.',
        submitButtonText: 'Reserve My Free Spot',
        subNote: '100% Free Registration · 60 Minutes Live',
        targetSheet: '',
        webhookUrl: '',
        externalUrl: '',
      },
      zoom: {
        registrationUrl: '',
        meetingId: '',
        passcode: '',
        whatsappCommunityUrl: '',
        autoRedirectSeconds: 0,
      },
      seo: {
        metaTitle: 'Awaken Your 7 Chakras to Manifest Your Best Life — Free Live Malayalam Webinar | Raagesh Ambattu',
        metaDescription: 'Explore the traditional wisdom of the seven chakras and reflective practices for personal awareness and manifestation in Malayalam with Raagesh Ambattu.',
        keywords: 'Awaken Your 7 Chakras, Malayalam Webinar, Raagesh Ambattu',
        ogImage: '/images/events/chakra-webinar-event.webp',
      },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'ev-hooponopono-01',
      slug: 'hooponopono-eft-healing',
      status: 'published',
      featured: false,
      preserveStaticHtml: true,
      htmlLang: 'ml',
      badgeText: 'FREE LIVE WEBINAR · IN MALAYALAM',
      title: "Heal Your Life with Ho'oponopono & EFT",
      headline: 'മനസ്സിലെ ഭാരങ്ങളും ഉപബോധമനസ്സിലെ തടസ്സങ്ങളും മാറ്റി സമാധാനവും സമൃദ്ധിയും വീണ്ടെടുക്കൂ!',
      subtitle: "Heal Your Life with Ho'oponopono & EFT — 90 Minutes Live Transformation Session",
      description: "പുരാതന ഹവായിയൻ ക്ഷമാപണ വിദ്യയായ ഹോ'ഓപോനോപോനോയും EFT ടാപ്പിംഗും സമന്വയിപ്പിച്ചുകൊണ്ടുള്ള സൗജന്യ ലൈവ് വെബിനാർ. മനസ്സിലെ ഭാരങ്ങളും തടസ്സങ്ങളും മാറ്റി സമാധാനവും സമൃദ്ധിയും വീണ്ടെടുക്കൂ.",
      shortDescription: "പുരാതന ഹവായിയൻ ക്ഷമാപണ വിദ്യയായ ഹോ'ഓപോനോപോനോയും EFT ടാപ്പിംഗും സമന്വയിപ്പിച്ചുകൊണ്ടുള്ള സൗജന്യ ലൈവ് വെബിനാർ. മനസ്സിലെ ഭാരങ്ങളും തടസ്സങ്ങളും മാറ്റി സമാധാനവും സമൃദ്ധിയും വീണ്ടെടുക്കൂ.",
      bannerImage: '/images/events/hooponopono-webinar-banner.png',
      cardImage: '/images/events/hooponopono-webinar-event.webp',
      dateDisplay: 'Wednesday, 25 November 2026',
      dateShort: '25 Nov 2026',
      timeDisplay: '8:00 PM–9:30 PM',
      timeShort: '8:00–9:30 PM',
      duration: '90 minutes',
      timezone: 'IST',
      language: 'Malayalam',
      format: 'Live online webinar',
      startDateISO: '2026-11-25T20:00:00+05:30',
      endDateISO: '2026-11-25T21:30:00+05:30',
      price: { amount: 0, currency: 'INR', label: '100% Free' },
      accessNote: 'Live Malayalam session · Zoom room link provided',
      benefits: [
        { number: '01', title: 'ആന്തരിക ശുദ്ധീകരണം (Inner Cleansing)', description: "ഹോ'ഓപോനോപോനോ ക്ഷമാപണ വിദ്യയിലൂടെ മനസ്സിലെ കുറ്റബോധവും മുൻകാല കൈപ്പേറിയ അനുഭവങ്ങളും മായ്ച്ചുകളയുക." },
        { number: '02', title: 'വൈകാരിക വിമുക്തി (Emotional Freedom)', description: 'EFT അക്യുപ്രഷർ ടാപ്പിംഗ് പോയിന്റുകളിലൂടെ ശരീരത്തിലെയും മനസ്സിന്റെയും സ്ട്രെസ്സ് തൽക്ഷണം അയച്ചുവിടുക.' },
        { number: '03', title: 'സമൃദ്ധി ബോധം (Wealth & Harmony)', description: 'പണത്തോടും ബന്ധങ്ങളോടുമുള്ള ഉപബോധമനസ്സിലെ തെറ്റായ കാഴ്ചപ്പാടുകൾ മാറ്റി സമൃദ്ധി ആകർഷിക്കുക.' },
      ],
      topics: [
        { number: '01', focusLabel: 'Focus Area 01', title: "The 4 Sacred Healing Phrases (ഹോ'ഓപോനോപോനോ രഹസ്യം)", description: 'I am sorry, Please forgive me, Thank you, I love you — ഈ നാല് വാക്യങ്ങൾ എങ്ങനെയാണ് ഉപബോധമനസ്സിലെ മുൻകാല നെഗറ്റീവ് മെമ്മറികളെ ഡിലീറ്റ് ചെയ്യുന്നതെന്ന് മനസ്സിലാക്കുക.', image: '/images/events/chakra-curriculum-seven-chakras.webp', footerNote: 'Explored live during the 90-minute session' },
        { number: '02', focusLabel: 'Focus Area 02', title: 'Emotional Freedom Techniques (EFT എനർജി ടാപ്പിംഗ്)', description: 'ശരീരത്തിലെ നിർദ്ദിഷ്ട എനർജി മെറിഡിയനുകളിൽ വിരലുകളാൽ ടാപ്പ് ചെയ്തുകൊണ്ട് വർഷങ്ങളായി അടിഞ്ഞുകൂടിയ ഭയവും ദേഷ്യവും ഉത്കണ്ഠയും മിനിറ്റുകൾക്കുള്ളിൽ അയച്ചുവിടുന്ന വിദ്യ.', image: '/images/events/chakra-curriculum-inner-patterns.webp', footerNote: 'Explored live during the 90-minute session' },
        { number: '03', focusLabel: 'Focus Area 03', title: 'റിലേഷൻഷിപ്പ് & മണി ബ്ലോക്ക് മാറ്റിയെടുക്കൽ', description: 'പണവും ബന്ധങ്ങളും നമ്മിൽ നിന്ന് അകന്നുപോകുന്നത് ബാഹ്യ കാരണങ്ങളാലല്ല, മറിച്ച് ആന്തരിക ആവൃത്തിയിലെ ബ്ലോക്കുകൾ മൂലമാണ്.', image: '/images/events/chakra-curriculum-intention-awareness.webp', footerNote: 'Explored live during the 90-minute session' },
        { number: '04', focusLabel: 'Focus Area 04', title: 'ലൈവ് ഗൈഡഡ് ഹീലിംഗ് മെഡിറ്റേഷൻ (Live Guided Experience)', description: 'രാഗേഷ് അമ്പാട്ടു നേരിട്ട് നയിക്കുന്ന തത്സമയ ഹീലിംഗ് ധ്യാനം.', image: '/images/events/chakra-curriculum-meditation-reflection.webp', footerNote: 'Explored live during the 90-minute session' },
      ],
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
          quote: "My mind used to race endlessly. Learning this method gave me the internal pause button. The calm clarity I have now is priceless.",
          participant: 'Client Transformation Story',
          videoSrc: '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES-3.mp4',
          videoPoster: '/assets/Videos/RAAGESH-AMBATTU-SUCCESS-STORIES-3.jpg',
        },
      ],
      faqs: [
        { question: 'ഈ വെബിനാർ തികച്ചും സൗജന്യമാണോ?', answer: 'അതെ, ഈ ലൈവ് ഇൻട്രൊഡക്ടറി വെബിനാർ 100% സൗജന്യമാണ്.' },
        { question: 'ഏത് ഭാഷയിലാണ് വെബിനാർ നടക്കുന്നത്?', answer: 'സെഷൻ പൂർണ്ണമായും ശുദ്ധമായ മലയാളത്തിലാണ് നയിക്കപ്പെടുന്നത്.' },
      ],
      registrationForm: {
        enabled: true,
        badgeText: 'FREE LIVE WEBINAR',
        scheduleText: '25 NOV 2026 · 8:00–9:30 PM IST',
        heading: 'Reserve Your Free Spot',
        subheading: 'സൗജന്യ സീറ്റ് റിസർവ് ചെയ്യൂ. 90 മിനിറ്റ് ലൈവ് മലയാളം വെബിനാർ.',
        submitButtonText: 'സൗജന്യ സീറ്റ് റിസർവ് ചെയ്യൂ',
        subNote: 'സൗജന്യ രജിസ്ട്രേഷൻ · 90 മിനിറ്റ് ലൈവ് ട്രാൻസ്ഫോർമേഷൻ',
        targetSheet: 'Hooponopono Leads',
        webhookUrl: '',
        externalUrl: '',
      },
      zoom: {
        registrationUrl: 'https://zoom.us/meeting/register/v_kvzLfUR3qodutZTcVhrQ',
        meetingId: '939 7419 2273',
        passcode: '442293',
        whatsappCommunityUrl: 'https://chat.whatsapp.com/LHddIgUiTxlAWpZvc7lr1l',
        autoRedirectSeconds: 10,
      },
      seo: {
        metaTitle: "Heal Your Life with Ho'oponopono & EFT — Free Live Malayalam Webinar | Raagesh Ambattu",
        metaDescription: "പുരാതന ഹവായിയൻ ക്ഷമാപണ വിദ്യയായ ഹോ'ഓപോനോപോനോയും EFT ടാപ്പിംഗും സമന്വയിപ്പിച്ചുകൊണ്ടുള്ള സൗജന്യ ലൈവ് വെബിനാർ.",
        keywords: "Ho'oponopono Malayalam, EFT Tapping, Emotional Healing, Raagesh Ambattu",
        ogImage: '/images/events/hooponopono-webinar-event.webp',
      },
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function ensureEventsStorage() {
  const dataDir = path.dirname(EVENTS_DATA_FILE);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  }
  if (!fs.existsSync(EVENTS_BACKUP_DIR)) {
    fs.mkdirSync(EVENTS_BACKUP_DIR, { recursive: true, mode: 0o700 });
  }
  if (!fs.existsSync(EVENTS_DATA_FILE)) {
    const seed = getSeedEvents();
    fs.writeFileSync(EVENTS_DATA_FILE, JSON.stringify(seed, null, 2), { mode: 0o600 });
  }
}

export function createEventsBackup(reason = 'update') {
  try {
    ensureEventsStorage();
    if (!fs.existsSync(EVENTS_DATA_FILE)) return null;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeReason = reason.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    const backupFile = path.join(EVENTS_BACKUP_DIR, `events-${stamp}-${safeReason}.json`);
    fs.copyFileSync(EVENTS_DATA_FILE, backupFile);
    // Prune older backups beyond 40 files to keep disk tidy
    const files = fs
      .readdirSync(EVENTS_BACKUP_DIR)
      .filter((f) => f.endsWith('.json'))
      .sort();
    while (files.length > 40) {
      const oldest = files.shift();
      if (oldest) {
        fs.unlinkSync(path.join(EVENTS_BACKUP_DIR, oldest));
      }
    }
    return backupFile;
  } catch (err) {
    console.warn('[Events Backup] Failed to write backup:', err.message);
    return null;
  }
}

let _eventsCache = null;

export function getAllEvents() {
  try {
    ensureEventsStorage();
    const st = fs.statSync(EVENTS_DATA_FILE);
    if (_eventsCache && _eventsCache.mtimeMs === st.mtimeMs && _eventsCache.size === st.size) {
      return _eventsCache.data;
    }
    const raw = fs.readFileSync(EVENTS_DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : [];
    _eventsCache = { mtimeMs: st.mtimeMs, size: st.size, data: list };
    return list;
  } catch (err) {
    console.error('[Events Store] Error reading events.json:', err);
    return [];
  }
}

export function saveAllEvents(events, reason = 'save') {
  ensureEventsStorage();
  createEventsBackup(reason);
  const rand = Math.random().toString(36).slice(2, 7);
  const tmpFile = `${EVENTS_DATA_FILE}.${process.pid}.${Date.now()}.${rand}.tmp`;
  const payload = JSON.stringify(events, null, 2);
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      fs.writeFileSync(tmpFile, payload, { mode: 0o600 });
      fs.renameSync(tmpFile, EVENTS_DATA_FILE);
      break;
    } catch (err) {
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      } catch {}
      if (!err || !['UNKNOWN', 'EBUSY', 'EPERM', 'EACCES'].includes(err.code) || attempt === 3) {
        fs.writeFileSync(EVENTS_DATA_FILE, payload, { mode: 0o600 });
        break;
      }
    }
  }
  try {
    const st = fs.statSync(EVENTS_DATA_FILE);
    _eventsCache = { mtimeMs: st.mtimeMs, size: st.size, data: events };
  } catch {
    _eventsCache = null;
  }
}

export function getEventByIdOrSlug(idOrSlug) {
  if (!idOrSlug) return null;
  const target = String(idOrSlug).trim().toLowerCase();
  const events = getAllEvents();
  return events.find(
    (ev) => ev.id.toLowerCase() === target || ev.slug.toLowerCase() === target
  ) || null;
}

export function generateUniqueEventId(slug) {
  const short = slug.replace(/[^a-z0-9]/g, '').slice(0, 12) || 'event';
  const rand = crypto.randomBytes(3).toString('hex');
  return `ev-${short}-${rand}`;
}

export function createEventRecord(rawInput) {
  const existing = getAllEvents();
  const validation = normalizeAndValidateEvent(rawInput, existing, null);
  if (!validation.valid) {
    return {
      ok: false,
      statusCode: validation.errors.slug && validation.errors.slug.includes('Duplicate') ? 409 : 422,
      errors: validation.errors,
    };
  }

  const now = new Date().toISOString();
  const event = {
    ...validation.event,
    id: validation.event.id || generateUniqueEventId(validation.event.slug),
    preserveStaticHtml: false,
    createdAt: now,
    updatedAt: now,
  };

  // Ensure featured uniqueness if this event is marked featured
  const nextList = existing.map((ev) => (event.featured ? { ...ev, featured: false } : ev));
  nextList.push(event);
  saveAllEvents(nextList, `create-${event.slug}`);

  return { ok: true, statusCode: 201, event };
}

export function updateEventRecord(idOrSlug, rawInput) {
  const existing = getAllEvents();
  const idx = existing.findIndex(
    (ev) => ev.id === idOrSlug || ev.slug === idOrSlug
  );
  if (idx === -1) {
    return { ok: false, statusCode: 404, errors: { _root: 'Event not found.' } };
  }

  const current = existing[idx];
  const mergedInput = {
    ...current,
    ...rawInput,
    id: current.id,
    preserveStaticHtml: false,
  };

  const validation = normalizeAndValidateEvent(mergedInput, existing, current.id);
  if (!validation.valid) {
    return {
      ok: false,
      statusCode: validation.errors.slug && validation.errors.slug.includes('Duplicate') ? 409 : 422,
      errors: validation.errors,
    };
  }

  const updated = {
    ...validation.event,
    id: current.id,
    preserveStaticHtml: false,
    createdAt: current.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  let nextList = existing.map((ev, i) => (i === idx ? updated : ev));
  if (updated.featured) {
    nextList = nextList.map((ev) => (ev.id === updated.id ? ev : { ...ev, featured: false }));
  }

  saveAllEvents(nextList, `update-${updated.slug}`);
  return { ok: true, statusCode: 200, event: updated, previousSlug: current.slug };
}

export function updateEventStatusRecord(idOrSlug, newStatus) {
  if (!['draft', 'published', 'completed'].includes(newStatus)) {
    return { ok: false, statusCode: 422, errors: { status: 'Invalid status value.' } };
  }
  const existing = getAllEvents();
  const idx = existing.findIndex((ev) => ev.id === idOrSlug || ev.slug === idOrSlug);
  if (idx === -1) {
    return { ok: false, statusCode: 404, errors: { _root: 'Event not found.' } };
  }

  const current = existing[idx];
  const updated = {
    ...current,
    status: newStatus,
    updatedAt: new Date().toISOString(),
  };

  // If unpublishing a static-preserved event, we must allow renderer/cleanup to handle it
  if (newStatus === 'draft') {
    updated.preserveStaticHtml = false;
  }

  existing[idx] = updated;
  saveAllEvents(existing, `status-${updated.slug}-${newStatus}`);
  return { ok: true, statusCode: 200, event: updated };
}

export function duplicateEventRecord(idOrSlug) {
  const existing = getAllEvents();
  const source = existing.find((ev) => ev.id === idOrSlug || ev.slug === idOrSlug);
  if (!source) {
    return { ok: false, statusCode: 404, errors: { _root: 'Source event not found.' } };
  }

  let baseSlug = slugify(`${source.slug}-copy`);
  let candidateSlug = baseSlug;
  let counter = 2;
  while (existing.some((ev) => ev.slug.toLowerCase() === candidateSlug.toLowerCase())) {
    candidateSlug = `${baseSlug}-${counter}`;
    counter += 1;
  }

  const now = new Date().toISOString();
  const cloned = {
    ...JSON.parse(JSON.stringify(source)),
    id: generateUniqueEventId(candidateSlug),
    slug: candidateSlug,
    title: `${source.title} (Copy)`,
    status: 'draft',
    featured: false,
    preserveStaticHtml: false,
    createdAt: now,
    updatedAt: now,
  };

  existing.push(cloned);
  saveAllEvents(existing, `duplicate-${cloned.slug}`);
  return { ok: true, statusCode: 201, event: cloned };
}

export function deleteEventRecord(idOrSlug) {
  const existing = getAllEvents();
  const target = existing.find((ev) => ev.id === idOrSlug || ev.slug === idOrSlug);
  if (!target) {
    return { ok: false, statusCode: 404, errors: { _root: 'Event not found.' } };
  }
  const filtered = existing.filter((ev) => ev.id !== target.id);
  saveAllEvents(filtered, `delete-${target.slug}`);
  return { ok: true, statusCode: 200, deleted: target };
}
