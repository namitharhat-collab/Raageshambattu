import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const PROGRAMS_HTML_PATH = path.join(ROOT_DIR, 'programs/index.html');
const MAIN_CSS_PATH = path.join(ROOT_DIR, 'css/main.css');

test('Program Card Alignment & Visual Uniformity Test Suite', async (t) => {
  const html = fs.readFileSync(PROGRAMS_HTML_PATH, 'utf-8');
  const css = fs.readFileSync(MAIN_CSS_PATH, 'utf-8');

  await t.test('1. main.css defines card alignment classes and mt-auto utility', () => {
    assert.ok(css.includes('.program-card-item'), 'Missing .program-card-item in main.css');
    assert.ok(css.includes('.program-card-inner'), 'Missing .program-card-inner in main.css');
    assert.ok(css.includes('.program-card-content'), 'Missing .program-card-content in main.css');
    assert.ok(css.includes('.program-card-meta'), 'Missing .program-card-meta in main.css');
    assert.ok(css.includes('.program-card-footer'), 'Missing .program-card-footer in main.css');
    assert.ok(css.includes('.mt-auto'), 'Missing .mt-auto utility in main.css');
  });

  await t.test('2. All 9 program cards implement the unified flex structure', () => {
    const cardItems = html.match(/class="[^"]*program-card-item[^"]*"/g) || [];
    assert.equal(cardItems.length, 9, 'All 9 cards must have program-card-item class');

    const cardInners = html.match(/class="[^"]*program-card-inner[^"]*"/g) || [];
    assert.equal(cardInners.length, 9, 'All 9 cards must have program-card-inner class with h-full');

    const cardContents = html.match(/class="[^"]*program-card-content[^"]*"/g) || [];
    assert.equal(cardContents.length, 9, 'All 9 cards must have program-card-content class');

    const cardMetas = html.match(/class="[^"]*program-card-meta[^"]*"/g) || [];
    assert.equal(cardMetas.length, 9, 'All 9 cards must have program-card-meta with mt-auto');

    const cardFooters = html.match(/class="[^"]*program-card-footer[^"]*"/g) || [];
    assert.equal(cardFooters.length, 9, 'All 9 cards must have program-card-footer with mt-auto');
  });

  await t.test('3. Card images use aspect-[4/3] and shrink-0 to prevent distortion', () => {
    const images = html.match(/class="relative aspect-\[4\/3\] w-full shrink-0 overflow-hidden bg-\[#102A56\]"/g) || [];
    assert.equal(images.length, 9, 'All 9 cards must have aspect-[4/3] shrink-0 image wrappers');
  });

  await t.test('4. All 9 program CTA buttons and fees are preserved with correct links', () => {
    const expectedPrograms = [
      { name: '21 Days Magic Manifestation', subject: '21-Days-Magic-Manifestation', fee: '₹1,180' },
      { name: 'Advance Ho’Oponopono', subject: 'Advance-Hooponopono', fee: '₹4,999' },
      { name: 'Awaken Your 7 Chakras to Manifest Best Life', subject: 'Awaken-Your-7-Chakras', fee: '₹4,999' },
      { name: 'Yin-Yang Energy Balance', subject: 'Yin-Yang-Energy-Balance', fee: '₹2,999' },
      { name: 'Design Your Destiny with Feng Shui &amp; LOA', subject: 'Design-Your-Destiny-Feng-Shui-LOA', fee: '₹2,999' },
      { name: 'LOA Ultimate', subject: 'LOA-Ultimate', fee: '₹10,000' },
      { name: 'Magic Money Manifestation', subject: 'Magic-Money-Manifestation', fee: '₹4,999' },
      { name: 'Manifestation Blueprint Bootcamp', subject: 'Manifestation-Blueprint-Bootcamp', fee: '₹1,499' },
      { name: 'Emotional Tapping with Raagesh Ambattu and Energy Healing', subject: 'Emotional-Tapping-and-Energy-Healing', fee: '₹4,999' }
    ];

    for (const prog of expectedPrograms) {
      assert.ok(html.includes(prog.name), `Missing program title: ${prog.name}`);
      assert.ok(html.includes(prog.fee), `Missing program fee: ${prog.fee}`);
      assert.ok(html.includes(`/contact?subject=${prog.subject}`), `Missing contact CTA link for: ${prog.name}`);
    }
  });
});
