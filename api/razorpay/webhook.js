/**
 * POST /api/razorpay/webhook
 * Asynchronous Razorpay Webhook receiver (order.paid, payment.captured, payment.failed).
 * Automatically reconciles Lead status in Zoho CRM even if the candidate's browser closed.
 */

const crypto = require('crypto');
const { upsertZohoLead } = require('../zoho/client');

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    if (typeof req.rawBody === 'string') {
      resolve(req.rawBody);
      return;
    }
    if (Buffer.isBuffer(req.rawBody)) {
      resolve(req.rawBody.toString('utf8'));
      return;
    }
    if (typeof req.body === 'string') {
      resolve(req.body);
      return;
    }
    if (Buffer.isBuffer(req.body)) {
      resolve(req.body.toString('utf8'));
      return;
    }
    if (req.readableEnded || (req.body && typeof req.body === 'object')) {
      resolve(JSON.stringify(req.body || {}));
      return;
    }
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return res.status(503).json({ error: 'RAZORPAY_WEBHOOK_SECRET is not configured.' });
  }

  try {
    const rawBody = await readRawBody(req);
    const payloadStr = rawBody || JSON.stringify(req.body || {});
    const signature = req.headers['x-razorpay-signature'];
    if (!signature) {
      return res.status(400).json({ error: 'Missing x-razorpay-signature header.' });
    }

    const expected = crypto
      .createHmac('sha256', webhookSecret)
      .update(payloadStr)
      .digest('hex');

    const expectedBuf = Buffer.from(expected, 'utf8');
    const providedBuf = Buffer.from(String(signature), 'utf8');
    if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
      return res.status(401).json({ error: 'Invalid webhook signature.' });
    }

    const event = JSON.parse(payloadStr);
    const eventType = event.event;
    const paymentEntity = event.payload?.payment?.entity;
    const orderEntity = event.payload?.order?.entity;

    const orderId = orderEntity?.id || paymentEntity?.order_id;
    const paymentId = paymentEntity?.id;
    const notes = paymentEntity?.notes || orderEntity?.notes || {};
    const email = paymentEntity?.email || notes.email;
    const phone = paymentEntity?.contact || notes.phone;

    if (eventType === 'order.paid' || eventType === 'payment.captured') {
      await upsertZohoLead({
        fullName: notes.fullName || 'Online TTC Student',
        email,
        phone,
        country: notes.country,
        planKey: notes.planKey,
        planName: notes.planLabel,
        preferredBatch: notes.preferredBatch,
        orderId,
        paymentId,
        amountDisplay: paymentEntity?.amount ? `${paymentEntity.currency} ${(paymentEntity.amount / 100).toFixed(2)}` : undefined,
        eventType: `webhook_${eventType}`,
        leadSource: '200hr Online TTC - Razorpay Webhook',
        leadStatus: 'Enrolled - Paid'
      }).catch(err => console.warn('[Zoho Webhook Paid Sync Warn]', err.message));
    } else if (eventType === 'payment.failed') {
      await upsertZohoLead({
        fullName: notes.fullName || 'Online TTC Applicant',
        email,
        phone,
        country: notes.country,
        planKey: notes.planKey,
        planName: notes.planLabel,
        preferredBatch: notes.preferredBatch,
        orderId,
        paymentId,
        errorCode: paymentEntity?.error_code,
        errorDescription: paymentEntity?.error_description,
        eventType: 'webhook_payment_failed',
        leadSource: '200hr Online TTC - Razorpay Webhook',
        leadStatus: 'Payment Failed - Follow Up'
      }).catch(err => console.warn('[Zoho Webhook Failed Sync Warn]', err.message));
    }

    return res.status(200).json({ received: true, event: eventType, orderId, paymentId });
  } catch (err) {
    return res.status(400).json({ error: 'Invalid webhook payload.' });
  }
};

module.exports.config = {
  api: {
    bodyParser: false
  }
};
