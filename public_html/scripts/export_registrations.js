import fs from 'node:fs';
import path from 'node:path';

const DATA_FILE = path.resolve(process.cwd(), 'server', 'data', 'registrations.json');

function main() {
  if (!fs.existsSync(DATA_FILE)) {
    console.log('No registrations file found yet. File location:', DATA_FILE);
    return;
  }

  const raw = fs.readFileSync(DATA_FILE, 'utf-8');
  const registrations = JSON.parse(raw);

  console.log(`\n======================================================`);
  console.log(`  RAAGESH AMBATTU — WEBINAR REGISTRATIONS EXPORT`);
  console.log(`  Database File: ${DATA_FILE}`);
  console.log(`  Total Registrations: ${registrations.length}`);
  console.log(`======================================================\n`);

  if (registrations.length === 0) {
    console.log('No participants registered yet.');
    return;
  }

  // Display summary table in CLI
  console.table(
    registrations.map((r, i) => ({
      '#': i + 1,
      ID: r.registrationId,
      Name: r.fullName,
      Email: r.email,
      WhatsApp: r.whatsapp,
      City: r.city,
      Consent: r.whatsappConsent ? 'YES' : 'NO',
      Date: r.registeredAt,
    }))
  );

  // Generate CSV export
  const csvHeaders = 'RegistrationId,FullName,Email,WhatsApp,City,WhatsAppConsent,RegisteredAt,EventTitle\n';
  const csvRows = registrations
    .map(
      (r) =>
        `"${r.registrationId}","${r.fullName.replace(/"/g, '""')}","${r.email}","${r.whatsapp}","${r.city.replace(
          /"/g,
          '""'
        )}","${r.whatsappConsent ? 'true' : 'false'}","${r.registeredAt}","${r.eventTitle}"`
    )
    .join('\n');

  const exportPath = path.resolve(process.cwd(), 'server', 'data', 'registrations_export.csv');
  fs.writeFileSync(exportPath, csvHeaders + csvRows, { mode: 0o600 });
  console.log(`\n[Export Success] CSV exported to: ${exportPath}\n`);
}

main();
