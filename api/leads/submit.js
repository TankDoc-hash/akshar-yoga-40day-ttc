/**
 * POST /api/leads/submit
 * Unified Lead Ingestion endpoint for:
 *   - 1-Hour Live Masterclass Bookings (webinar.html)
 *   - Admissions Callback Requests (index.html modal)
 *   - Checkout Initiated / Dismissed / Payment Failed Events (checkout.html)
 *
 * Syncs automatically to Zoho CRM v6 Leads (and falls back cleanly if Zoho keys are not yet set).
 */

const { upsertZohoLead } = require('../zoho/client');

const STATUS_MAP = {
  webinar_booked: {
    leadSource: '200hr Online TTC - 1-Hr Masterclass',
    leadStatus: 'Masterclass Booked'
  },
  callback_requested: {
    leadSource: '200hr Online TTC - Callback Request',
    leadStatus: 'Callback Requested'
  },
  checkout_initiated: {
    leadSource: '200hr Online TTC - Checkout',
    leadStatus: 'Checkout Initiated'
  },
  checkout_dismissed: {
    leadSource: '200hr Online TTC - Checkout',
    leadStatus: 'Checkout Abandoned'
  },
  checkout_failed: {
    leadSource: '200hr Online TTC - Checkout',
    leadStatus: 'Payment Failed - Follow Up'
  },
  checkout_pending: {
    leadSource: '200hr Online TTC - Checkout',
    leadStatus: 'Payment Verification Pending'
  }
};

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    if (!body.fullName && !body.callbackName && !body.email && !body.phone && !body.callbackPhone) {
      return res.status(400).json({ error: 'Missing required lead details.' });
    }

    const mapping = STATUS_MAP[body.eventType] || {
      leadSource: '200hr Online TTC Landing Page',
      leadStatus: 'New Lead'
    };

    const result = await upsertZohoLead({
      ...body,
      fullName: body.fullName || body.callbackName,
      phone: body.phone || body.callbackPhone,
      leadSource: body.utm_source ? `${mapping.leadSource} (${body.utm_source})` : mapping.leadSource,
      leadStatus: mapping.leadStatus
    });

    return res.status(200).json({ ok: true, zoho: result });
  } catch (err) {
    console.error('[Zoho Lead Sync Error]', err.message);
    return res.status(200).json({ ok: true, zoho: { synced: false, error: err.message } });
  }
};
