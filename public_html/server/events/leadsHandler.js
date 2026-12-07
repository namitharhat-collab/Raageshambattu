/**
 * Authenticated HTTP Handlers for Events Lead Management CRM & Analytics
 * Mounted inside eventsHandler.js behind admin session authentication.
 */
import {
  LEAD_STATUSES,
  PAYMENT_STATUSES,
  ATTENDANCE_STATUSES,
  listLeads,
  getLeadById,
  createManualLead,
  updateLead,
  deleteLead,
  bulkLeadAction,
  computeLeadAnalytics,
  exportLeadsToCsv,
} from './leadStore.js';

export async function handleLeadsAndAnalyticsAdmin(req, res, subPath, parsedUrl, admin, helpers) {
  const { sendJson, readJsonBody } = helpers;

  // 1. Analytics Endpoint
  if (subPath === 'analytics' && req.method === 'GET') {
    const eventId = (parsedUrl.searchParams.get('eventId') || '').trim();
    const analytics = computeLeadAnalytics({ eventId });
    sendJson(res, 200, {
      success: true,
      statuses: LEAD_STATUSES,
      paymentStatuses: PAYMENT_STATUSES,
      attendanceStatuses: ATTENDANCE_STATUSES,
      ...analytics,
    });
    return true;
  }

  // 2. CSV Export Endpoint
  if (subPath === 'leads/export' && req.method === 'GET') {
    const params = parsedUrl.searchParams;
    const filters = {
      eventId: params.get('eventId') || '',
      status: params.get('status') || '',
      paymentStatus: params.get('paymentStatus') || '',
      attendanceStatus: params.get('attendanceStatus') || '',
      source: params.get('source') || '',
      followUpStatus: params.get('followUpStatus') || '',
      duplicatesOnly: params.get('duplicatesOnly') || '',
      dateFrom: params.get('dateFrom') || '',
      dateTo: params.get('dateTo') || '',
      q: params.get('q') || '',
      sort: params.get('sort') || 'newest',
    };
    let leads = listLeads(filters);
    const idsParam = params.get('ids');
    if (idsParam) {
      const idSet = new Set(idsParam.split(',').map((s) => s.trim()).filter(Boolean));
      leads = leads.filter((l) => idSet.has(l.id));
    }

    const csv = exportLeadsToCsv(leads);
    const stamp = new Date().toISOString().slice(0, 10);
    const fileTag = filters.eventId ? filters.eventId.replace(/[^a-zA-Z0-9_-]/g, '_') : 'all-events';
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="leads-${fileTag}-${stamp}.csv"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.end(csv);
    return true;
  }

  // 3. Bulk Actions Endpoint
  if (subPath === 'leads/bulk' && req.method === 'POST') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { success: false, error: 'Invalid JSON request body.' });
      return true;
    }
    const result = bulkLeadAction(body, admin.user);
    if (!result.ok) {
      sendJson(res, result.statusCode, {
        success: false,
        error: Object.values(result.errors)[0] || 'Bulk action failed.',
        errors: result.errors,
      });
      return true;
    }
    sendJson(res, 200, { success: true, affected: result.affected });
    return true;
  }

  // 4. Collection: GET / POST /leads
  if (subPath === 'leads') {
    if (req.method === 'GET') {
      const params = parsedUrl.searchParams;
      const leads = listLeads({
        eventId: params.get('eventId') || '',
        status: params.get('status') || '',
        paymentStatus: params.get('paymentStatus') || '',
        attendanceStatus: params.get('attendanceStatus') || '',
        source: params.get('source') || '',
        followUpStatus: params.get('followUpStatus') || '',
        duplicatesOnly: params.get('duplicatesOnly') || '',
        dateFrom: params.get('dateFrom') || '',
        dateTo: params.get('dateTo') || '',
        q: params.get('q') || '',
        sort: params.get('sort') || 'newest',
      });
      sendJson(res, 200, {
        success: true,
        leads,
        statuses: LEAD_STATUSES,
        paymentStatuses: PAYMENT_STATUSES,
        attendanceStatuses: ATTENDANCE_STATUSES,
      });
      return true;
    }

    if (req.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        sendJson(res, 400, { success: false, error: 'Invalid JSON request body.' });
        return true;
      }
      const result = createManualLead(body, admin.user);
      if (!result.ok) {
        sendJson(res, result.statusCode, {
          success: false,
          error: Object.values(result.errors)[0] || 'Validation failed.',
          errors: result.errors,
        });
        return true;
      }
      sendJson(res, 201, { success: true, lead: result.lead });
      return true;
    }
  }

  // 5. Item: GET / PUT / PATCH / DELETE /leads/:id
  const leadMatch = subPath.match(/^leads\/([^/]+)$/);
  if (leadMatch) {
    const id = decodeURIComponent(leadMatch[1]);
    if (req.method === 'GET') {
      const lead = getLeadById(id);
      if (!lead) {
        sendJson(res, 404, { success: false, error: 'Lead not found.' });
        return true;
      }
      sendJson(res, 200, { success: true, lead });
      return true;
    }

    if (req.method === 'PUT' || req.method === 'PATCH') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        sendJson(res, 400, { success: false, error: 'Invalid JSON request body.' });
        return true;
      }
      const result = updateLead(id, body, admin.user);
      if (!result.ok) {
        sendJson(res, result.statusCode, {
          success: false,
          error: Object.values(result.errors)[0] || 'Validation failed.',
          errors: result.errors,
        });
        return true;
      }
      sendJson(res, 200, { success: true, lead: result.lead });
      return true;
    }

    if (req.method === 'DELETE') {
      const result = deleteLead(id);
      if (!result.ok) {
        sendJson(res, result.statusCode, { success: false, error: 'Lead not found.' });
        return true;
      }
      sendJson(res, 200, { success: true, deletedId: result.deletedId });
      return true;
    }
  }

  return false;
}
