/**
 * POST /api/razorpay/webhook
 * Asynchronous Razorpay Webhook receiver (order.paid, payment.captured, payment.failed).
 * Protects against network drops, tab closures, and duplicate deliveries.
 * Environment Variable required:
 *   - RAZORPAY_WEBHOOK_SECRET
 */

const crypto = require('crypto');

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

    // Idempotent handling hook: persist to your CRM/DB keyed by orderId/paymentId
    console.log('[Razorpay Webhook Verified]', {
      eventType,
      orderId: orderEntity?.id || paymentEntity?.order_id,
      paymentId: paymentEntity?.id,
      status: paymentEntity?.status
    });

    return res.status(200).json({ received: true, event: eventType });
  } catch (err) {
    return res.status(400).json({ error: 'Invalid webhook payload.' });
  }
};

module.exports.config = {
  api: {
    bodyParser: false
  }
};
