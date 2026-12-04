/**
 * POST /api/razorpay/verify-payment
 * Verifies Razorpay HMAC-SHA256 payment signature on the backend and marks Lead as Enrolled - Paid in Zoho CRM.
 */

const crypto = require('crypto');
const { upsertZohoLead } = require('../zoho/client');

function verifySignature(orderId, paymentId, signature, secret) {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(String(signature), 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keySecret) {
    return res.status(503).json({ verified: false, error: 'RAZORPAY_KEY_SECRET is not configured.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = body;

    const isValid = verifySignature(razorpay_order_id, razorpay_payment_id, razorpay_signature, keySecret);
    if (!isValid) {
      return res.status(400).json({ verified: false, error: 'Invalid payment signature.' });
    }

    const zohoResult = await upsertZohoLead({
      ...body,
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      eventType: 'payment_verified',
      leadSource: body.utm_source ? `200hr Online TTC - Enrolled (${body.utm_source})` : '200hr Online TTC - Enrolled',
      leadStatus: 'Enrolled - Paid'
    }).catch(err => ({ synced: false, error: err.message }));

    return res.status(200).json({
      verified: true,
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      zoho: zohoResult
    });
  } catch (err) {
    return res.status(500).json({ verified: false, error: 'Signature verification failed.' });
  }
};
