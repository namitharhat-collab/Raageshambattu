#!/usr/bin/env node
/**
 * Sync / Backfill Registrations to New Google Sheet
 * Usage:
 *   node scripts/sync_to_new_google_sheet.js         (Dry run preview)
 *   node scripts/sync_to_new_google_sheet.js --live  (Dispatches real records to Google Sheet)
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  getGoogleSheetWebhookUrl,
  buildPabblyPayload,
} from '../server/registrationHandler.js';

const DATA_FILE = path.resolve(process.cwd(), 'server', 'data', 'registrations.json');
const isLive = process.argv.includes('--live');

async function main() {
  console.log('\n=============================================================');
  console.log('  RAAGESH AMBATTU — SYNC LEADS TO NEW GOOGLE SHEET');
  console.log('=============================================================');

  if (!fs.existsSync(DATA_FILE)) {
    console.log('No registrations file found at:', DATA_FILE);
    return;
  }

  const records = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
  console.log(`Total registrations on disk: ${records.length}`);
  console.log(`Mode: ${isLive ? '🔴 LIVE DISPATCH' : '🟡 DRY RUN (Pass --live to push to Google Sheet)'}`);

  const eligible = records.filter((r) => {
    const email = (r.email || '').toLowerCase();
    const name = (r.fullName || '').toLowerCase();
    const isSyntheticTest =
      email.endsWith('@example.com') ||
      email.includes('test.') ||
      email.includes('.test@') ||
      email.includes('unittest') ||
      name.includes('test');
    return !isSyntheticTest;
  });

  console.log(`Real/Eligible non-test attendees to sync: ${eligible.length}\n`);

  if (eligible.length === 0) {
    console.log('No eligible non-test registrations found to push.');
    return;
  }

  for (let i = 0; i < eligible.length; i++) {
    const reg = eligible[i];
    const webhookUrl = getGoogleSheetWebhookUrl(reg);
    const payload = buildPabblyPayload(reg);

    console.log(`[${i + 1}/${eligible.length}] ${reg.registrationId} | ${reg.fullName} | ${reg.email} | Tab: ${payload.targetSheet || 'Default'}`);

    if (isLive) {
      try {
        const res = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const resText = await res.text();
        console.log(`   -> Status ${res.status}: ${resText.slice(0, 120)}`);
      } catch (err) {
        console.error(`   -> Error dispatching: ${err.message}`);
      }
      // Small pause to be courteous to Google Apps Script rate limits
      await new Promise((r) => setTimeout(r, 600));
    }
  }

  console.log('\n=============================================================');
  if (isLive) {
    console.log('✅ Live sync to Google Sheet completed!');
  } else {
    console.log('💡 Dry run completed. To push these records live, run:');
    console.log('   node scripts/sync_to_new_google_sheet.js --live');
  }
  console.log('=============================================================\n');
}

main();
