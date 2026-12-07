import http from 'node:http';

const PABBLY_WEBHOOK_URL =
  process.env.PABBLY_CONTACT_WEBHOOK_URL ||
  'https://connect.pabbly.com/webhook-listener/webhook/IjU3NjYwNTZjMDYzMzA0MzA1MjZlNTUzNyI_3D_pc/IjU3NjcwNTY4MDYzZjA0MzE1MjY0NTUzYzUxMzEi_pc';

// In-memory rate limiting map: ip -> { count, resetAt }
const rateLimitMap = new Map();
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const MAX_REQUESTS_PER_WINDOW = 10;

function isRateLimited(ip) {
  if (process.env.NODE_ENV === 'test' || ip === '127.0.0.1' || ip === '::1') {
    return false;
  }

  const now = Date.now();
  const entry = rateLimitMap.get(ip);

  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }

  if (entry.count >= MAX_REQUESTS_PER_WINDOW) {
    return true;
  }

  entry.count++;
  return false;
}

// Clean up expired rate limit entries every 10 minutes
setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of rateLimitMap.entries()) {
    if (now > entry.resetAt) {
      rateLimitMap.delete(ip);
    }
  }
}, 10 * 60 * 1000).unref();

function sanitize(input, maxLength = 200) {
  if (typeof input !== 'string') return '';
  return input
    .trim()
    .replace(/[<>]/g, '')
    .slice(0, maxLength);
}

function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return typeof email === 'string' && emailRegex.test(email) && email.length <= 150;
}

function sendJson(res, statusCode, data) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(data));
}

/**
 * Handle incoming Contact Form API requests (/api/contact)
 */
export async function handleContactRequest(req, res) {
  // CORS Preflight
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400');
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { status: 'error', message: 'Method Not Allowed' });
    return;
  }

  // Rate Limiting
  const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress || '127.0.0.1';
  if (isRateLimited(ip)) {
    sendJson(res, 429, {
      status: 'error',
      message: 'Too many requests. Please wait a few minutes before trying again.',
    });
    return;
  }

  // Read Body with strict 16KB limit
  let body = '';
  req.on('data', (chunk) => {
    body += chunk;
    if (body.length > 16384) {
      req.destroy();
    }
  });

  req.on('end', async () => {
    try {
      if (!body) {
        sendJson(res, 400, { status: 'error', message: 'Empty request body.' });
        return;
      }

      const parsed = JSON.parse(body);

      // Anti-bot honeypot check: drop bot submissions silently
      if (parsed.website_url_check) {
        sendJson(res, 200, {
          status: 'success',
          message: 'Message delivered successfully.',
        });
        return;
      }

      const name = sanitize(parsed.name, 100);
      const email = sanitize(parsed.email, 150);
      const subject = sanitize(parsed.subject, 150) || 'General Enquiry';
      const message = sanitize(parsed.message, 5000);
      const submittedAt = parsed.submittedAt || new Date().toISOString();

      // Validation
      if (!name) {
        sendJson(res, 400, { status: 'error', message: 'Name is required.' });
        return;
      }
      if (!isValidEmail(email)) {
        sendJson(res, 400, { status: 'error', message: 'A valid email address is required.' });
        return;
      }
      if (!message) {
        sendJson(res, 400, { status: 'error', message: 'Message is required.' });
        return;
      }

      // Payload strictly matches existing form fields
      const payload = {
        name,
        email,
        subject,
        message,
        submittedAt,
      };

      // Forward to Pabbly Webhook
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const webhookResponse = await fetch(PABBLY_WEBHOOK_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!webhookResponse.ok) {
        const errorText = await webhookResponse.text();
        console.error(`[Contact Webhook] Pabbly returned HTTP ${webhookResponse.status}: ${errorText.slice(0, 200)}`);
        sendJson(res, 502, {
          status: 'error',
          message: 'Unable to deliver message to webhook provider. Please try again shortly.',
        });
        return;
      }

      const responseData = await webhookResponse.json().catch(() => ({ status: 'success' }));
      sendJson(res, 200, {
        status: 'success',
        message: 'Message delivered successfully.',
        message_id: responseData.message_id || undefined,
        submittedAt,
      });
    } catch (err) {
      if (err.name === 'AbortError') {
        console.error('[Contact Webhook] Timeout delivering to Pabbly webhook');
        sendJson(res, 504, { status: 'error', message: 'Webhook request timed out. Please try again.' });
      } else {
        console.error('[Contact Webhook] Unexpected error:', err.message);
        sendJson(res, 500, { status: 'error', message: 'Internal server error while processing request.' });
      }
    }
  });

  req.on('error', (err) => {
    console.error('[Contact Webhook] Request stream error:', err.message);
    sendJson(res, 400, { status: 'error', message: 'Failed to read request stream.' });
  });
}
