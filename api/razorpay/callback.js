/**
 * POST /api/razorpay/callback
 * Redirect fallback handler (callback_url) for in-app browsers (Meta/Instagram/Facebook WebViews)
 * where Razorpay modal overlays cannot be opened reliably.
 */

const crypto = require('crypto');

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
    res.writeHead(302, { Location: '/checkout.html' });
    return res.end();
  }

  const body = typeof req.body === 'string'
    ? Object.fromEntries(new URLSearchParams(req.body))
    : (req.body || {});

  const {
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature
  } = body;

  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  const isValid = verifySignature(razorpay_order_id, razorpay_payment_id, razorpay_signature, keySecret);

  if (isValid) {
    const target = `/checkout.html?status=success&order_id=${encodeURIComponent(razorpay_order_id)}&payment_id=${encodeURIComponent(razorpay_payment_id)}`;
    res.writeHead(303, { Location: target });
    return res.end();
  }

  const errDesc = body['error[description]'] || 'Payment verification failed or was cancelled.';
  const errCode = body['error[code]'] || 'CALLBACK_FAILED';
  const failTarget = `/checkout.html?status=failed&order_id=${encodeURIComponent(razorpay_order_id || 'N/A')}&code=${encodeURIComponent(errCode)}&reason=${encodeURIComponent(errDesc)}`;
  res.writeHead(303, { Location: failTarget });
  return res.end();
};
