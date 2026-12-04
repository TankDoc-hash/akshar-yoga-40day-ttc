/**
 * ZOHO CRM v6 REST API CLIENT (OAuth 2.0 Refresh Token + Lead Upsert)
 * Works out-of-the-box with Zoho CRM standard Lead fields and triggers
 * Zoho Workflows / Blueprints automatically on insert or update.
 *
 * Environment Variables:
 *   - ZOHO_CLIENT_ID
 *   - ZOHO_CLIENT_SECRET
 *   - ZOHO_REFRESH_TOKEN
 *   - ZOHO_ACCOUNTS_DOMAIN (optional, defaults to https://accounts.zoho.in; use https://accounts.zoho.com for US/Global DC)
 *   - ZOHO_API_DOMAIN      (optional, defaults to https://www.zohoapis.in; use https://www.zohoapis.com for US/Global DC)
 */

let cachedToken = null;
let cachedTokenExpiresAt = 0;

function getZohoConfig() {
  return {
    clientId: process.env.ZOHO_CLIENT_ID || '',
    clientSecret: process.env.ZOHO_CLIENT_SECRET || '',
    refreshToken: process.env.ZOHO_REFRESH_TOKEN || '',
    accountsDomain: (process.env.ZOHO_ACCOUNTS_DOMAIN || 'https://accounts.zoho.in').replace(/\/$/, ''),
    apiDomain: (process.env.ZOHO_API_DOMAIN || 'https://www.zohoapis.in').replace(/\/$/, '')
  };
}

function isZohoConfigured() {
  const cfg = getZohoConfig();
  return Boolean(cfg.clientId && cfg.clientSecret && cfg.refreshToken);
}

async function getAccessToken() {
  const now = Date.now();
  if (cachedToken && now < cachedTokenExpiresAt) {
    return cachedToken;
  }

  const cfg = getZohoConfig();
  const params = new URLSearchParams({
    refresh_token: cfg.refreshToken,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    grant_type: 'refresh_token'
  });

  const tokenRes = await fetch(`${cfg.accountsDomain}/oauth/v2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString()
  });

  const tokenData = await tokenRes.json();
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(tokenData.error || 'Failed to refresh Zoho CRM access token.');
  }

  const expiresInSec = Number(tokenData.expires_in_sec || tokenData.expires_in || 3600);
  cachedToken = tokenData.access_token;
  cachedTokenExpiresAt = now + Math.max(60, expiresInSec - 300) * 1000;
  return cachedToken;
}

function splitName(fullName) {
  const cleaned = String(fullName || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return { First_Name: '', Last_Name: 'Online TTC Applicant' };
  }
  const parts = cleaned.split(' ');
  if (parts.length === 1) {
    return { First_Name: '', Last_Name: parts[0].slice(0, 80) };
  }
  const lastName = parts.pop().slice(0, 80);
  const firstName = parts.join(' ').slice(0, 40);
  return { First_Name: firstName, Last_Name: lastName };
}

function buildDescription(input) {
  const lines = [
    `Programme: Akshar Yoga Kendraa 200-Hour Online Yoga Teacher Training (Batch Starts 15th January)`,
    input.eventType ? `Funnel Event: ${input.eventType}` : null,
    input.planName || input.planKey ? `Package: ${input.planName || input.planKey}` : null,
    input.totalDisplay || input.amountDisplay ? `Amount: ${input.totalDisplay || input.amountDisplay}` : null,
    input.preferredBatch ? `Preferred Live Batch: ${input.preferredBatch}` : null,
    input.webinarDate ? `1-Hr Masterclass Date: ${input.webinarDateReadable || input.webinarDate}` : null,
    input.webinarSlot ? `1-Hr Masterclass Slot: ${input.webinarSlot}` : null,
    input.primaryInterest ? `Primary Topic / Question: ${input.primaryInterest}` : null,
    input.callbackTime ? `Best Time to Call: ${input.callbackTime}` : null,
    input.orderId ? `Razorpay Order ID: ${input.orderId}` : null,
    input.paymentId ? `Razorpay Payment ID: ${input.paymentId}` : null,
    input.errorCode ? `Gateway Error: ${input.errorCode} (${input.errorDescription || ''})` : null,
    input.utm_source ? `UTM Source: ${input.utm_source}` : null,
    input.utm_medium ? `UTM Medium: ${input.utm_medium}` : null,
    input.utm_campaign ? `UTM Campaign: ${input.utm_campaign}` : null,
    input.utm_content ? `UTM Content: ${input.utm_content}` : null,
    input.utm_term ? `UTM Term: ${input.utm_term}` : null,
    input.gclid ? `GCLID: ${input.gclid}` : null,
    input.fbclid ? `FBCLID: ${input.fbclid}` : null,
    `Updated At: ${new Date().toISOString()}`
  ].filter(Boolean);

  return lines.join('\n').slice(0, 32000);
}

/**
 * Insert or Update a Lead in Zoho CRM v6.
 * Uses Email as duplicate_check_fields when email is present; falls back to direct insert otherwise.
 */
async function upsertZohoLead(leadInput) {
  if (!isZohoConfigured()) {
    return { synced: false, reason: 'zoho_not_configured' };
  }

  const cfg = getZohoConfig();
  const accessToken = await getAccessToken();
  const { First_Name, Last_Name } = splitName(leadInput.fullName);

  const leadRecord = {
    First_Name,
    Last_Name,
    Lead_Source: leadInput.leadSource || leadInput.utm_source || '200hr Online TTC Landing Page',
    Lead_Status: leadInput.leadStatus || 'New Lead',
    Description: buildDescription(leadInput)
  };

  if (leadInput.email && String(leadInput.email).includes('@')) {
    leadRecord.Email = String(leadInput.email).trim().slice(0, 100);
  }
  if (leadInput.fullPhone || leadInput.phone) {
    leadRecord.Phone = String(leadInput.fullPhone || leadInput.phone).trim().slice(0, 30);
  }
  if (leadInput.country) {
    leadRecord.Country = String(leadInput.country).trim().slice(0, 100);
  }

  const hasEmail = Boolean(leadRecord.Email);
  const endpoint = hasEmail
    ? `${cfg.apiDomain}/crm/v6/Leads/upsert`
    : `${cfg.apiDomain}/crm/v6/Leads`;

  const payload = hasEmail
    ? {
        duplicate_check_fields: ['Email'],
        data: [leadRecord],
        trigger: ['approval', 'workflow', 'blueprint']
      }
    : {
        data: [leadRecord],
        trigger: ['approval', 'workflow', 'blueprint']
      };

  const zohoRes = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Authorization': `Zoho-oauthtoken ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  const zohoJson = await zohoRes.json();
  if (!zohoRes.ok) {
    throw new Error(zohoJson.message || 'Zoho CRM Leads API request failed.');
  }

  const firstResult = Array.isArray(zohoJson.data) ? zohoJson.data[0] : null;
  return {
    synced: true,
    action: firstResult?.action || 'insert',
    code: firstResult?.code || 'SUCCESS',
    zohoId: firstResult?.details?.id || null
  };
}

module.exports = {
  isZohoConfigured,
  upsertZohoLead
};
