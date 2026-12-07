import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();

test('1. Program Data Integrity (Phase 4 Requirements)', async (t) => {
  const programsContent = fs.readFileSync(path.join(ROOT_DIR, 'programs/index.html'), 'utf-8');

  // Verify all 9 programs exist with exact required attributes in production HTML
  const requiredPrograms = [
    {
      name: '21 Days Magic Manifestation',
      feeFormatted: '₹1,180',
      duration: 'Recurring course',
      imageFile: '21-days-magic-manifestation.webp',
    },
    {
      name: 'Advance Ho’Oponopono',
      feeFormatted: '₹4,999',
      duration: '11 days',
      imageFile: 'advance-hooponopono.webp',
    },
    {
      name: 'Awaken Your 7 Chakras to Manifest Best Life',
      feeFormatted: '₹4,999',
      duration: '7 days',
      imageFile: 'awaken-your-7-chakras-manifest-best-life.webp',
    },
    {
      name: 'Yin-Yang Energy Balance',
      feeFormatted: '₹2,999',
      duration: '2 days',
      imageFile: 'yin-yang-energy-balance.webp',
    },
    {
      name: 'Design Your Destiny with Feng Shui & LOA',
      feeFormatted: '₹2,999',
      duration: '2 days',
      imageFile: 'design-your-destiny-feng-shui-loa.webp',
    },
    {
      name: 'LOA Ultimate',
      feeFormatted: '₹10,000',
      duration: '2 months',
      imageFile: 'loa-ultimate.webp',
    },
    {
      name: 'Magic Money Manifestation',
      feeFormatted: '₹4,999',
      duration: '2 days',
      imageFile: 'magic-money-manifestation.webp',
    },
    {
      name: 'Manifestation Blueprint Bootcamp',
      feeFormatted: '₹1,499',
      duration: '5 days',
      imageFile: 'manifestation-blueprint-bootcamp.webp',
    },
    {
      name: 'Emotional Tapping with Raagesh Ambattu and Energy Healing',
      feeFormatted: '₹4,999',
      duration: '11 days',
      imageFile: 'emotional-tapping-energy-healing.webp',
    },
  ];

  await t.test('All 9 required programs are present in catalogue with exact details', () => {
    for (const prog of requiredPrograms) {
      const nameMatch =
        programsContent.includes(prog.name) ||
        programsContent.includes(prog.name.replace('&', '&amp;'));
      assert.ok(nameMatch, `Missing program: ${prog.name}`);
      assert.ok(
        programsContent.includes(prog.feeFormatted),
        `Missing formatted fee for ${prog.name}: ${prog.feeFormatted}`
      );
      assert.ok(
        programsContent.includes(prog.duration),
        `Missing duration for ${prog.name}: ${prog.duration}`
      );

      // Verify image exists on disk in assets/programs/
      const imgPath = path.join(ROOT_DIR, 'assets/programs', prog.imageFile);
      assert.ok(fs.existsSync(imgPath), `Image file does not exist on disk: ${imgPath}`);
      const stats = fs.statSync(imgPath);
      assert.ok(stats.size > 1000, `Image file is suspiciously small (${stats.size} bytes): ${imgPath}`);
    }
  });
});

test('2. Webinar Event Data Integrity (Phase 5 Requirements)', async (t) => {
  const webinarContent = fs.readFileSync(
    path.join(ROOT_DIR, 'events/awaken-your-7-chakras/index.html'),
    'utf-8'
  );

  await t.test('Awaken Your 7 Chakras event matches confirmed specifications', () => {
    assert.ok(webinarContent.includes('Awaken Your 7 Chakras to Manifest Your Best Life'));
    assert.ok(webinarContent.includes('08 NOV 2026'));
    assert.ok(webinarContent.includes('8:00–9:00 PM IST'));
    assert.ok(webinarContent.includes('Malayalam'));
    assert.ok(webinarContent.includes('FREE LIVE WEBINAR'));
  });

  await t.test('Event imagery assets exist on disk', () => {
    const bannerPath = path.join(ROOT_DIR, 'images/events/chakra-webinar-banner.png');
    assert.ok(fs.existsSync(bannerPath), 'Chakra banner does not exist at ' + bannerPath);

    const eventArtPath = path.join(ROOT_DIR, 'images/events/chakra-webinar-event.webp');
    assert.ok(fs.existsSync(eventArtPath), 'Chakra event artwork does not exist at ' + eventArtPath);
  });
});

test('3. Routing & Component Cleanliness (Phase 2 & 3 Requirements)', async (t) => {
  const serverContent = fs.readFileSync(path.join(ROOT_DIR, 'server.js'), 'utf-8');

  await t.test('server.js contains core routes and clean URL mapping', () => {
    assert.ok(serverContent.includes("'/': 'index.html'"));
    assert.ok(serverContent.includes("'/about': 'about/index.html'"));
    assert.ok(serverContent.includes("'/programs': 'programs/index.html'"));
    assert.ok(serverContent.includes("'/events': 'events/index.html'"));
    assert.ok(serverContent.includes("'/events/awaken-your-7-chakras': 'events/awaken-your-7-chakras/index.html'"));
    assert.ok(serverContent.includes("'/events/awaken-your-7-chakras/thank-you': 'events/awaken-your-7-chakras/thank-you/index.html'"));
    assert.ok(serverContent.includes("'/contact': 'contact/index.html'"));
    assert.ok(serverContent.includes("'/privacy': 'privacy/index.html'"));
    assert.ok(serverContent.includes("'/terms': 'terms/index.html'"));
    assert.ok(serverContent.includes("'/disclaimer': 'disclaimer/index.html'"));
    assert.ok(serverContent.includes('404.html'));
  });

  await t.test('Navbar Resources item links to internal /resources portal', () => {
    const homeContent = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf-8');
    assert.ok(homeContent.includes('href="/resources"'), 'Missing internal /resources link');
  });
});

test('4. Backend Persistence Store (Phase 5 Requirements)', async (t) => {
  const dataFile = path.join(ROOT_DIR, 'server/data/registrations.json');

  await t.test('registrations.json exists and contains valid JSON array', () => {
    assert.ok(fs.existsSync(dataFile), 'registrations.json does not exist');
    const content = fs.readFileSync(dataFile, 'utf-8');
    const parsed = JSON.parse(content);
    assert.ok(Array.isArray(parsed), 'registrations.json must be an array');
    assert.ok(parsed.length > 0, 'registrations.json must contain registered entries');

    // Verify first registration structure
    const first = parsed[0];
    assert.ok(first.registrationId, 'Missing registrationId');
    assert.ok(first.fullName, 'Missing fullName');
    assert.ok(first.email, 'Missing email');
    assert.ok(first.whatsapp, 'Missing whatsapp');
    assert.ok(first.city, 'Missing city');
    assert.ok(first.registeredAt, 'Missing registeredAt');
    assert.strictEqual(first.status, 'confirmed');
  });
});

test('5. SEO and Production Meta (Phase 12 Requirements)', async (t) => {
  const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf-8');

  await t.test('index.html contains valid viewport, title, robots and structured event schema', () => {
    assert.ok(indexHtml.includes('name="viewport" content="width=device-width, initial-scale=1.0"'));
    assert.ok(indexHtml.includes('<title>Raagesh Ambattu'));
    assert.ok(indexHtml.includes('name="robots" content="index, follow"'));
    assert.ok(indexHtml.includes('"@type": "Event"'));
    assert.ok(indexHtml.includes('Awaken Your 7 Chakras to Manifest Your Best Life'));
    assert.ok(indexHtml.includes('2026-11-08T20:00:00+05:30'));
  });

  await t.test('sitemap.xml and robots.txt exist and are populated', () => {
    const sitemap = fs.readFileSync(path.join(ROOT_DIR, 'sitemap.xml'), 'utf-8');
    assert.ok(sitemap.includes('https://raageshambattu.com/'));
    assert.ok(sitemap.includes('https://raageshambattu.com/events/awaken-your-7-chakras'));

    const robots = fs.readFileSync(path.join(ROOT_DIR, 'robots.txt'), 'utf-8');
    assert.ok(robots.includes('Allow: /'));
    assert.ok(robots.includes('Sitemap: https://raageshambattu.com/sitemap.xml'));
  });
});

test('6. Home Page Section 2 Card Layout Regression Prevention', async (t) => {
  const homeContent = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf-8');

  await t.test('Section 2 uses balanced 3-column responsive grid and avoids grid-cols-12 collapse', () => {
    assert.ok(
      homeContent.includes('grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 items-stretch'),
      'Section 2 must use balanced 3-column responsive grid'
    );
    const sec2Start = homeContent.indexOf('Ever Felt Capable of More');
    const sec2End = homeContent.indexOf('</section>', sec2Start);
    const sec2Snippet = homeContent.slice(sec2Start, sec2End);
    assert.ok(!sec2Snippet.includes('lg:grid-cols-12'), 'Section 2 must not use collapsed lg:grid-cols-12 grid');
  });
});

test('7. Webinar Curriculum Exploration Assets & Data Integrity', async (t) => {
  const landingPageContent = fs.readFileSync(
    path.join(ROOT_DIR, 'events/awaken-your-7-chakras/index.html'),
    'utf-8'
  );

  await t.test('WebinarLandingPage CURRICULUM_MODULES uses dedicated curriculum assets', () => {
    const expectedModules = [
      'chakra-curriculum-seven-chakras.webp',
      'chakra-curriculum-inner-patterns.webp',
      'chakra-curriculum-intention-awareness.webp',
      'chakra-curriculum-meditation-reflection.webp',
    ];

    for (const mod of expectedModules) {
      assert.ok(
        landingPageContent.includes(`/images/events/${mod}`),
        `Missing curriculum image path for ${mod}`
      );

      const filePath = path.join(ROOT_DIR, 'images/events', mod);
      assert.ok(fs.existsSync(filePath), `Curriculum image missing on disk: ${filePath}`);
      const stats = fs.statSync(filePath);
      assert.ok(stats.size > 5000, `Curriculum image too small (${stats.size} bytes): ${filePath}`);
    }
  });

  await t.test('WebinarLandingPage contains zero references to unrelated program banners', () => {
    assert.ok(
      !landingPageContent.includes('/assets/programs/'),
      'WebinarLandingPage must not reference /assets/programs/'
    );
  });
});
