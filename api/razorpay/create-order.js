/**
 * POST /api/razorpay/create-order
 * Server-side authoritative Razorpay Order creation + Zoho CRM Checkout Initiated sync.
 */

const { upsertZohoLead } = require('../zoho/client');

const AUTHORITATIVE_PRICES = {
  'standard-india': { currency: 'INR', amountMinor: 4130000, label: 'Standard Online Programme (India incl. 18% GST)' },
  'standard-intl': { currency: 'USD', amountMinor: 49700, label: 'Standard International Programme' },
  'advanced': { currency: 'USD', amountMinor: 99700, label: 'Advanced Online Programme' },
  'exclusive': { currency: 'USD', amountMinor: 199700, label: 'Exclusive 1-on-1 Programme' }
};

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    return res.status(503).json({
      error: 'Razorpay API keys are not configured on the server yet.'
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const plan = AUTHORITATIVE_PRICES[body.planKey];
    if (!plan) {
      return res.status(400).json({ error: 'Invalid programme plan selected.' });
    }

    const receipt = `AY_${body.planKey}_${Date.now()}`.slice(0, 40);
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        amount: plan.amountMinor,
        currency: plan.currency,
        receipt,
        notes: {
          planKey: body.planKey,
          planLabel: plan.label,
          fullName: String(body.fullName || '').slice(0, 120),
          email: String(body.email || '').slice(0, 120),
          phone: String(body.fullPhone || '').slice(0, 40),
          country: String(body.country || '').slice(0, 60),
          preferredBatch: String(body.preferredBatch || '').slice(0, 120),
          batchStart: '15th January'
        }
      })
    });

    const data = await rzpRes.json();
    if (!rzpRes.ok) {
      return res.status(rzpRes.status).json({ error: data.error?.description || 'Failed to create Razorpay order.' });
    }

    // Non-blocking sync to Zoho CRM as Checkout Initiated
    await upsertZohoLead({
      ...body,
      orderId: data.id,
      planName: plan.label,
      eventType: 'checkout_initiated',
      leadSource: body.utm_source ? `200hr Online TTC - Checkout (${body.utm_source})` : '200hr Online TTC - Checkout',
      leadStatus: 'Checkout Initiated'
    }).catch(err => console.warn('[Zoho Checkout Initiated Sync Warn]', err.message));

    return res.status(200).json({
      id: data.id,
      amount: data.amount,
      currency: data.currency,
      receipt: data.receipt,
      keyId
    });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error creating Razorpay order.' });
  }
};
