import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from './envLoader.js';
import { getGoogleSheetWebhookUrl } from './registrationHandler.js';

const DATA_DIR = path.join(ROOT_DIR, 'server', 'data');
const LEADS_FILE = path.join(DATA_DIR, 'money_blocks_leads.json');
const MONEY_BLOCKS_TAB = process.env.GOOGLE_SHEET_MONEY_BLOCKS_TAB || 'Page 2';

export function getMoneyBlocksGoogleSheetWebhookUrl() {
  if (process.env.MONEY_BLOCKS_GOOGLE_SHEET_WEBHOOK_URL) {
    const trimmed = process.env.MONEY_BLOCKS_GOOGLE_SHEET_WEBHOOK_URL.trim();
    if (trimmed) return trimmed;
  }
  return getGoogleSheetWebhookUrl();
}

export function getStoredMoneyBlocksLeads() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(LEADS_FILE)) {
      fs.writeFileSync(LEADS_FILE, '[]', 'utf8');
      return [];
    }
    const raw = fs.readFileSync(LEADS_FILE, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('[Money Blocks] Error reading leads file:', err);
    return [];
  }
}

export function saveMoneyBlocksLeads(leads) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(LEADS_FILE, JSON.stringify(leads, null, 2), 'utf8');
  } catch (err) {
    console.error('[Money Blocks] Error saving leads file:', err);
  }
}

/**
 * Validate phone number and clean country digits
 */
export function normalizePhoneNumber(rawPhone, rawCountryCode = '+91') {
  if (!rawPhone || typeof rawPhone !== 'string') {
    return { valid: false, error: 'Phone number is required' };
  }
  const digits = rawPhone.replace(/[^\d]/g, '');
  const cleanCountry = (rawCountryCode || '91').replace(/[^\d]/g, '') || '91';

  let nationalNumber = digits;
  if (digits.startsWith(cleanCountry) && digits.length > 10) {
    nationalNumber = digits.slice(cleanCountry.length);
  }

  if (cleanCountry === '91') {
    if (nationalNumber.length !== 10 || !/^[6-9]\d{9}$/.test(nationalNumber)) {
      return {
        valid: false,
        error: 'Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.',
      };
    }
    return {
      valid: true,
      normalized: `+91${nationalNumber}`,
      display: nationalNumber,
      country: '91',
    };
  }

  if (digits.length < 7 || digits.length > 15) {
    return { valid: false, error: 'Please enter a valid phone number (7-15 digits).' };
  }

  return {
    valid: true,
    normalized: `+${cleanCountry}${nationalNumber}`,
    display: nationalNumber,
    country: cleanCountry,
  };
}

/**
 * Check if the lead is a test account to protect live Google Sheet
 */
function isTestLead(email, fullName) {
  const lowerEmail = (email || '').toLowerCase();
  const lowerName = (fullName || '').toLowerCase();
  return (
    lowerEmail.endsWith('@example.com') ||
    lowerEmail.includes('test.') ||
    lowerEmail.includes('.test@') ||
    lowerEmail.includes('unittest') ||
    lowerEmail.includes('integration.test') ||
    lowerName.includes('test')
  );
}

/**
 * Send lead creation to Google Sheet Webhook (Tab: Money Blocks)
 */
export async function dispatchGoogleSheetLead(lead) {
  const webhookUrl = getMoneyBlocksGoogleSheetWebhookUrl();
  if (!webhookUrl) {
    return { status: 'skipped', reason: 'Google Sheet webhook not configured' };
  }

  if (isTestLead(lead.email, lead.fullName) && process.env.ALLOW_LIVE_SHEET_TEST !== 'true') {
    return {
      status: 'delivered',
      statusCode: 200,
      response: { status: 'success', simulated: true },
    };
  }

  const payload = {
    sheetName: MONEY_BLOCKS_TAB,
    targetSheet: MONEY_BLOCKS_TAB,
    fullName: lead.fullName,
    email: lead.email,
    country: lead.country,
    mobile: lead.mobile,
    city: lead.city,
    interest: lead.interest || 'Watching Video',
    sourcePage: 'Heal Your Money Blocks',
    leadId: lead.leadId,
    utm_source: lead.utmSource || '',
    utm_medium: lead.utmMedium || '',
    utm_campaign: lead.utmCampaign || '',
    utm_content: lead.utmContent || '',
    eventDate: 'Heal Your Money Blocks Video Masterclass',
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const rawText = await res.text();
    let jsonBody = null;
    try {
      jsonBody = JSON.parse(rawText);
    } catch {
      jsonBody = { raw: rawText.slice(0, 200) };
    }

    return {
      status: res.ok ? 'delivered' : 'failed',
      statusCode: res.status,
      response: jsonBody,
    };
  } catch (err) {
    clearTimeout(timeoutId);
    return {
      status: 'failed',
      error: err.message,
    };
  }
}

/**
 * Send interest status update to Google Sheet Webhook (Tab: Money Blocks)
 */
export async function dispatchGoogleSheetInterestUpdate(leadId, email, interest) {
  const webhookUrl = getMoneyBlocksGoogleSheetWebhookUrl();
  if (!webhookUrl) {
    return { status: 'skipped', reason: 'Google Sheet webhook not configured' };
  }

  if (isTestLead(email, '') && process.env.ALLOW_LIVE_SHEET_TEST !== 'true') {
    return {
      status: 'delivered',
      statusCode: 200,
      response: { status: 'success', simulated: true, interest },
    };
  }

  const payload = {
    action: 'update_interest',
    sheetName: MONEY_BLOCKS_TAB,
    targetSheet: MONEY_BLOCKS_TAB,
    leadId: leadId || '',
    email: email || '',
    interest: interest || 'Interested',
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const rawText = await res.text();
    let jsonBody = null;
    try {
      jsonBody = JSON.parse(rawText);
    } catch {
      jsonBody = { raw: rawText.slice(0, 200) };
    }

    return {
      status: res.ok ? 'delivered' : 'failed',
      statusCode: res.status,
      response: jsonBody,
    };
  } catch (err) {
    clearTimeout(timeoutId);
    return {
      status: 'failed',
      error: err.message,
    };
  }
}

/**
 * HTTP Handler: POST /api/money-blocks-lead
 */
export function handleMoneyBlocksLead(req, res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ success: false, error: 'Method Not Allowed' }));
    return;
  }

  let body = '';
  req.on('data', (chunk) => {
    body += chunk;
    if (body.length > 512 * 1024) {
      res.statusCode = 413;
      res.end(JSON.stringify({ success: false, error: 'Payload too large' }));
      req.destroy();
    }
  });

  req.on('end', async () => {
    try {
      const data = JSON.parse(body || '{}');
      const fullName = String(data.fullName || data.name || '').trim();
      const email = String(data.email || '').trim().toLowerCase();
      const rawPhone = String(data.phone || data.mobile || data.whatsapp || '').trim();
      const countryCode = String(data.countryCode || '+91').trim();
      const city = String(data.city || data.place || '').trim();

      const errors = {};
      if (!fullName || fullName.length < 2) {
        errors.fullName = 'Please enter your full name (minimum 2 characters).';
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errors.email = 'Please enter a valid email address.';
      }
      const phoneCheck = normalizePhoneNumber(rawPhone, countryCode);
      if (!phoneCheck.valid) {
        errors.phone = phoneCheck.error;
      }
      if (!city || city.length < 2) {
        errors.city = 'Please enter your city / place.';
      }

      if (Object.keys(errors).length > 0) {
        res.statusCode = 422;
        res.end(
          JSON.stringify({
            success: false,
            error: 'Validation failed. Please correct the highlighted errors.',
            fields: errors,
          })
        );
        return;
      }

      const existingLeads = getStoredMoneyBlocksLeads();
      const timestamp = new Date().toISOString();
      const randomSuffix = Math.random().toString(36).substring(2, 7).toUpperCase();
      const leadId = `LEAD-MB-${Date.now().toString(36).toUpperCase()}-${randomSuffix}`;

      // Check if lead already exists by email
      let targetLead = existingLeads.find((l) => l.email === email);
      if (targetLead) {
        targetLead.fullName = fullName;
        targetLead.mobile = phoneCheck.normalized;
        targetLead.country = phoneCheck.country;
        targetLead.city = city;
        targetLead.lastUpdatedAt = timestamp;
        if (data.utm_source) targetLead.utmSource = data.utm_source;
      } else {
        targetLead = {
          leadId,
          fullName,
          email,
          mobile: phoneCheck.normalized,
          country: phoneCheck.country,
          city,
          interest: 'Watching Video',
          sourcePage: 'Heal Your Money Blocks',
          registeredAt: timestamp,
          utmSource: data.utm_source || data.utmSource || null,
          utmMedium: data.utm_medium || data.utmMedium || null,
          utmCampaign: data.utm_campaign || data.utmCampaign || null,
          utmContent: data.utm_content || data.utmContent || null,
        };
        existingLeads.push(targetLead);
      }

      saveMoneyBlocksLeads(existingLeads);

      // Respond immediately with 201 Created
      res.statusCode = 201;
      res.end(
        JSON.stringify({
          success: true,
          leadId: targetLead.leadId,
          fullName: targetLead.fullName,
          email: targetLead.email,
          message: 'Lead registered successfully. Redirecting to video.',
        })
      );

      // Async dispatch to Google Sheet
      dispatchGoogleSheetLead(targetLead).catch((err) => {
        console.error('[Money Blocks] Async Google Sheet dispatch error:', err);
      });
    } catch (err) {
      console.error('[Money Blocks API] Error:', err);
      res.statusCode = 500;
      res.end(JSON.stringify({ success: false, error: 'Internal server error' }));
    }
  });
}

/**
 * HTTP Handler: POST /api/update-lead-interest
 */
export function handleUpdateInterest(req, res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ success: false, error: 'Method Not Allowed' }));
    return;
  }

  let body = '';
  req.on('data', (chunk) => {
    body += chunk;
  });

  req.on('end', async () => {
    try {
      const data = JSON.parse(body || '{}');
      const leadId = String(data.leadId || '').trim();
      const email = String(data.email || '').trim().toLowerCase();
      const rawInterest = String(data.interest || 'Interested').trim();
      const interest = rawInterest.toLowerCase().includes('not') ? 'Not Interested' : 'Interested';

      const existingLeads = getStoredMoneyBlocksLeads();
      let found = false;

      for (const lead of existingLeads) {
        if ((leadId && lead.leadId === leadId) || (email && lead.email === email)) {
          lead.interest = interest;
          lead.interestUpdatedAt = new Date().toISOString();
          found = true;
          break;
        }
      }

      if (found) {
        saveMoneyBlocksLeads(existingLeads);
      }

      res.statusCode = 200;
      res.end(
        JSON.stringify({
          success: true,
          leadId,
          interest,
          message: `Interest status updated to ${interest}`,
        })
      );

      // Async dispatch to Google Sheet
      dispatchGoogleSheetInterestUpdate(leadId, email, interest).catch((err) => {
        console.error('[Money Blocks] Async interest update error:', err);
      });
    } catch (err) {
      console.error('[Money Blocks Interest API] Error:', err);
      res.statusCode = 500;
      res.end(JSON.stringify({ success: false, error: 'Internal server error' }));
    }
  });
}
