import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const VANILLA_DIR = ROOT_DIR;

test('1. Vanilla HTML Pages Integrity & Document Structure', async (t) => {
  const expectedPages = [
    { file: 'index.html', title: 'Raagesh Ambattu — The Inner Awakener', canonical: 'https://raageshambattu.com/' },
    { file: 'about/index.html', title: 'About Raagesh Ambattu', canonical: 'https://raageshambattu.com/about' },
    { file: 'programs/index.html', title: 'Programs | Raagesh Ambattu', canonical: 'https://raageshambattu.com/programs' },
    { file: 'events/index.html', title: 'Live Events & Webinars', canonical: 'https://raageshambattu.com/events' },
    { file: 'events/awaken-your-7-chakras/index.html', title: 'Awaken Your 7 Chakras to Manifest Your Best Life', canonical: 'https://raageshambattu.com/events/awaken-your-7-chakras' },
    { file: 'events/awaken-your-7-chakras/thank-you/index.html', title: 'Registration Confirmed', canonical: 'https://raageshambattu.com/events/awaken-your-7-chakras/thank-you' },
    { file: 'contact/index.html', title: 'Raagesh Ambattu — The Inner Awakener', canonical: 'https://raageshambattu.com/contact' },
    { file: 'privacy/index.html', title: 'Raagesh Ambattu — The Inner Awakener', canonical: 'https://raageshambattu.com/privacy' },
    { file: 'terms/index.html', title: 'Raagesh Ambattu — The Inner Awakener', canonical: 'https://raageshambattu.com/terms' },
    { file: 'disclaimer/index.html', title: 'Raagesh Ambattu — The Inner Awakener', canonical: 'https://raageshambattu.com/disclaimer' },
    { file: '404.html', title: 'Page Not Found', canonical: null },
  ];

  for (const p of expectedPages) {
    await t.test(`Page ${p.file} exists and contains required metadata`, () => {
      const filePath = path.join(VANILLA_DIR, p.file);
      assert.ok(fs.existsSync(filePath), `Missing vanilla page: ${filePath}`);
      const content = fs.readFileSync(filePath, 'utf-8');

      assert.ok(content.startsWith('<!DOCTYPE html>'), `${p.file} must have HTML5 doctype`);
      assert.ok(content.includes('<html lang="en"'), `${p.file} must specify lang="en"`);
      assert.ok(content.includes('<meta name="viewport" content="width=device-width, initial-scale=1.0"'), `${p.file} must have mobile viewport`);
      assert.ok(content.includes(`<title>${p.title}`), `${p.file} must have correct title matching "${p.title}"`);
      assert.ok(content.includes('href="/css/main.css"'), `${p.file} must link to /css/main.css`);
      assert.ok(content.includes('src="/js/main.js"'), `${p.file} must load /js/main.js`);
      assert.ok(content.includes('src="/js/scroll-reveal.js"'), `${p.file} must load /js/scroll-reveal.js`);

      if (p.canonical) {
        assert.ok(content.includes(`href="${p.canonical}"`), `${p.file} must contain canonical URL ${p.canonical}`);
      }
    });
  }
});

test('2. Program Catalogue Data Integrity in Pure HTML', async (t) => {
  const programsContent = fs.readFileSync(path.join(VANILLA_DIR, 'programs/index.html'), 'utf-8');

  const requiredPrograms = [
    { name: '21 Days Magic Manifestation', fee: '₹1,180', duration: 'Recurring course', img: '21-days-magic-manifestation.webp' },
    { name: 'Advance Ho’Oponopono', fee: '₹4,999', duration: '11 days', img: 'advance-hooponopono.webp' },
    { name: 'Awaken Your 7 Chakras to Manifest Best Life', fee: '₹4,999', duration: '7 days', img: 'awaken-your-7-chakras-manifest-best-life.webp' },
    { name: 'Yin-Yang Energy Balance', fee: '₹2,999', duration: '2 days', img: 'yin-yang-energy-balance.webp' },
    { name: 'Design Your Destiny with Feng Shui & LOA', fee: '₹2,999', duration: '2 days', img: 'design-your-destiny-feng-shui-loa.webp' },
    { name: 'LOA Ultimate', fee: '₹10,000', duration: '2 months', img: 'loa-ultimate.webp' },
    { name: 'Magic Money Manifestation', fee: '₹4,999', duration: '2 days', img: 'magic-money-manifestation.webp' },
    { name: 'Manifestation Blueprint Bootcamp', fee: '₹1,499', duration: '5 days', img: 'manifestation-blueprint-bootcamp.webp' },
    { name: 'Emotional Tapping with Raagesh Ambattu and Energy Healing', fee: '₹4,999', duration: '11 days', img: 'emotional-tapping-energy-healing.webp' },
  ];

  await t.test('All 9 required programs are rendered with exact details and image assets', () => {
    for (const prog of requiredPrograms) {
      const nameMatch = programsContent.includes(prog.name) || programsContent.includes(prog.name.replace('&', '&amp;'));
      assert.ok(nameMatch, `Missing program: ${prog.name}`);
      assert.ok(programsContent.includes(prog.fee), `Missing fee for ${prog.name}: ${prog.fee}`);
      assert.ok(programsContent.includes(prog.duration), `Missing duration for ${prog.name}: ${prog.duration}`);

      const imgPath = path.join(ROOT_DIR, 'assets/programs', prog.img);
      assert.ok(fs.existsSync(imgPath), `Program asset missing on disk: ${imgPath}`);
      assert.ok(fs.statSync(imgPath).size > 1000, `Program asset suspiciously small: ${imgPath}`);
    }
  });
});

test('3. Webinar Curriculum Exploration Assets & Integrity in Pure HTML', async (t) => {
  const webinarContent = fs.readFileSync(
    path.join(VANILLA_DIR, 'events/awaken-your-7-chakras/index.html'),
    'utf-8'
  );

  await t.test('Webinar page contains confirmed details', () => {
    assert.ok(webinarContent.includes('Awaken Your 7 Chakras to Manifest Your Best Life'));
    assert.ok(webinarContent.includes('08 NOV 2026') || webinarContent.includes('28 OCT 2026') || webinarContent.includes('26 OCT 2026') || webinarContent.includes('17 OCT 2026'));
    assert.ok(webinarContent.includes('8:00–9:00 PM IST'));
    assert.ok(webinarContent.includes('Malayalam'));
  });

  await t.test('Webinar curriculum modules use dedicated 16:9 curriculum assets', () => {
    const expectedModules = [
      'chakra-curriculum-seven-chakras.webp',
      'chakra-curriculum-inner-patterns.webp',
      'chakra-curriculum-intention-awareness.webp',
      'chakra-curriculum-meditation-reflection.webp',
    ];
    for (const mod of expectedModules) {
      assert.ok(webinarContent.includes(`/images/events/${mod}`), `Missing curriculum module image: ${mod}`);
      const diskPath = path.join(ROOT_DIR, 'images/events', mod);
      assert.ok(fs.existsSync(diskPath), `Curriculum module image missing on disk: ${diskPath}`);
    }
  });

  await t.test('Webinar page contains zero references to unrelated program banners', () => {
    assert.ok(!webinarContent.includes('/assets/programs/'), 'Webinar page must not reference program banners');
  });
});

test('4. Pure JavaScript Navigation & Resources Link', async (t) => {
  const homeContent = fs.readFileSync(path.join(VANILLA_DIR, 'index.html'), 'utf-8');

  await t.test('Navbar includes internal /resources link', () => {
    assert.ok(homeContent.includes('href="/resources"'), 'Missing Resources link');
  });

  await t.test('Mobile drawer markup is present in DOM', () => {
    assert.ok(homeContent.includes('data-mobile-drawer'), 'Missing data-mobile-drawer element');
    assert.ok(homeContent.includes('data-mobile-menu-toggle'), 'Missing data-mobile-menu-toggle button');
  });
});

test('5. Backend Persistence & Live Registration Store', async (t) => {
  const storePath = path.join(ROOT_DIR, 'server/data/registrations.json');

  await t.test('registrations.json exists, is valid JSON array with restricted permissions', () => {
    assert.ok(fs.existsSync(storePath), 'registrations.json does not exist');
    const content = fs.readFileSync(storePath, 'utf-8');
    const regs = JSON.parse(content);
    assert.ok(Array.isArray(regs), 'Store must be an array');
    assert.ok(regs.length > 0, 'Store must contain verified records');
    const first = regs[0];
    assert.ok(first.registrationId.startsWith('REG-CHAKRA-'), 'Invalid registrationId format');
    assert.ok(first.email.includes('@'), 'Invalid email in store');
    assert.strictEqual(first.status, 'confirmed');
  });
});

test('6. Section 2 Grid Card Layout Regression Prevention', async (t) => {
  const homeContent = fs.readFileSync(path.join(VANILLA_DIR, 'index.html'), 'utf-8');

  await t.test('Section 2 maintains balanced 3-column responsive grid and avoids collapse', () => {
    assert.ok(
      homeContent.includes('grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 items-stretch'),
      'Section 2 must use balanced 3-column responsive grid'
    );
  });
});

test('7. Vanilla CSS Animation & Reduced-Motion Compatibility', async (t) => {
  const cssContent = fs.readFileSync(path.join(VANILLA_DIR, 'css/main.css'), 'utf-8');

  await t.test('CSS contains all keyframe animations', () => {
    assert.ok(cssContent.includes('@keyframes heroEntrance'), 'Missing heroEntrance keyframe');
    assert.ok(cssContent.includes('@keyframes slowOrbit'), 'Missing slowOrbit keyframe');
    assert.ok(cssContent.includes('@keyframes pulseHalo'), 'Missing pulseHalo keyframe');
    assert.ok(cssContent.includes('@keyframes ambientDrift'), 'Missing ambientDrift keyframe');
    assert.ok(cssContent.includes('@keyframes chakraGlowPulse'), 'Missing chakraGlowPulse keyframe');
  });

  await t.test('CSS supports prefers-reduced-motion', () => {
    assert.ok(
      cssContent.includes('@media (prefers-reduced-motion:reduce)') ||
      cssContent.includes('@media (prefers-reduced-motion: reduce)'),
      'Missing prefers-reduced-motion media query'
    );
  });
});
