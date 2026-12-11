const fs = require('fs');

console.log('=== RUNNING FULL 5-SECTION, SEO, SPEED, RAZORPAY KYC & FALLBACK AUDIT ===\n');

const html = fs.readFileSync('index.html', 'utf8');
const js = fs.readFileSync('app.js', 'utf8');
const webinarHtml = fs.readFileSync('webinar.html', 'utf8');
const webinarJs = fs.readFileSync('webinar.js', 'utf8');
const checkoutHtml = fs.readFileSync('checkout.html', 'utf8');
const checkoutJs = fs.readFileSync('checkout.js', 'utf8');
const schemaJson = fs.readFileSync('schema.json', 'utf8');

let errors = [];
let passes = [];

function assert(condition, message) {
  if (condition) {
    passes.push('✓ ' + message);
  } else {
    errors.push('✗ ' + message);
  }
}

// 1. Strict 5-Section Limit Check
const mainMatch = html.match(/<main[\s\S]*?<\/main>/);
const sectionCount = mainMatch ? (mainMatch[0].match(/<section\b/g) || []).length : 0;
assert(sectionCount > 0 && sectionCount <= 5, `Main LP has strictly <= 5 sections (found ${sectionCount})`);

// 2. Strict Single H1 & Heading SEO Hierarchy
const h1Count = (html.match(/<h1\b/g) || []).length;
assert(h1Count === 1, `Main LP has exactly 1 <h1> tag (found ${h1Count})`);
assert((webinarHtml.match(/<h1\b/g) || []).length === 1, 'webinar.html has exactly 1 <h1> tag');
assert((checkoutHtml.match(/<h1\b/g) || []).length === 1, 'checkout.html has exactly 1 <h1> tag');

// 3. Razorpay Business Website Details Compliance Pages & Footer Links
['contact.html', 'terms.html', 'privacy.html', 'refund-policy.html'].forEach(file => {
  assert(fs.existsSync(file), `Razorpay compliance page exists: ${file}`);
  assert(html.includes(`href="${file}"`), `Main LP footer links to ${file}`);
  assert(checkoutHtml.includes(`href="${file}"`), `Checkout footer/consent links to ${file}`);
  assert(webinarHtml.includes(`href="${file}"`), `Webinar footer links to ${file}`);
});

// 4. Organic SEO Keywords Coverage
const targetKeywords = [
  'Akshar Yoga',
  'Teacher Training Program',
  '200hr Teacher Training Program',
  'professional yoga classes',
  'online yoga classes',
  'Hatha yoga',
  'Yoga Teacher Training'
];
targetKeywords.forEach(kw => {
  const re = new RegExp(kw, 'i');
  assert(re.test(html), `Organic keyword present in index.html: "${kw}"`);
});

// 5. Batch Start Date (15th January) across all pages & schema
assert(/15th January/i.test(html), '15th January batch start date present in index.html');
assert(/15th January/i.test(webinarHtml), '15th January batch start date present in webinar.html');
assert(/15th January/i.test(checkoutHtml), '15th January batch start date present in checkout.html');
assert(schemaJson.includes('"startDate": "2027-01-15"'), 'ISO startDate 2027-01-15 present in schema.json');

// 6. Core Web Vitals & Speed Optimizations
assert(html.includes('rel="preload" as="image"'), 'LCP hero image is preloaded');
assert(html.includes('fetchpriority="high"'), 'LCP hero image has fetchpriority="high"');
assert(html.includes('display=swap') && html.includes('rel="preload" as="style"'), 'Google Fonts are non-render-blocking with display=swap');
assert(html.includes('src="app.js?v=6.0" defer'), 'app.js is loaded with defer');
assert(webinarHtml.includes('defer') && checkoutHtml.includes('defer'), 'webinar.js and checkout.js are loaded with defer');
const imgTags = html.match(/<img\b[^>]*>/g) || [];
const allImgsHaveDims = imgTags.every(tag => /width="/.test(tag) && /height="/.test(tag));
assert(allImgsHaveDims, `All ${imgTags.length} <img> tags define explicit width & height for zero CLS`);

// 7. Interactive 3-Tab Hub + Dual CTAs on Payment Cards
['tab-syllabus', 'tab-batches', 'tab-cert'].forEach(tab => {
  assert(html.includes(`id="${tab}"`), `Interactive tab panel #${tab} exists in DOM for SEO`);
});
assert(js.includes('initProgrammeTabs'), 'initProgrammeTabs() implemented in app.js');
['standard-india', 'standard-intl'].forEach(plan => {
  assert(html.includes(`checkout.html?plan=${plan}`), `Payment card links to checkout.html?plan=${plan}`);
});
['advanced', 'exclusive'].forEach(plan => {
  assert(
    html.includes(`class="btn btn-cta-locked" disabled aria-disabled="true" data-plan="${plan}"`),
    `Payment card CTA is locked for ${plan}`
  );
});
['standard', 'advanced', 'exclusive'].forEach(plan => {
  assert(html.includes(`webinar.html?plan=${plan}`), `Payment card has Know More CTA to webinar.html?plan=${plan}`);
});

// 8. Webinar Future-Only Date & 2 Daily Slots
assert(webinarHtml.includes('data-slot-id="slot-morning"') && webinarHtml.includes('data-slot-id="slot-evening"'), 'Webinar page has 2 daily 1-hour slots');
assert(webinarJs.includes('now.getDate() + 1') && webinarJs.includes('parsedDate < tomorrow'), 'Webinar enforces future-only dates (no today or past)');

// 9. Complete Razorpay Gateway + Failure / Dismissal / Redirect / Pending Fallbacks
['checkout-failed-view', 'checkout-pending-view', 'checkout-dismissed-notice', 'btn-retry-same-order', 'btn-reverify-payment', 'failed-whatsapp-fallback'].forEach(id => {
  assert(checkoutHtml.includes(`id="${id}"`), `Checkout fallback UI element #${id} exists`);
});
assert(checkoutJs.includes("rzp.on('payment.failed'") && checkoutJs.includes('ondismiss'), 'Checkout handles payment.failed and modal.ondismiss');
assert(checkoutJs.includes('shouldUseRedirectFallback') && checkoutJs.includes('callback_url'), 'Checkout implements redirect callback_url fallback for in-app browsers');
assert(checkoutJs.includes('verifyServerSignature'), 'Checkout verifies HMAC signature on backend');
['api/razorpay/create-order.js', 'api/razorpay/verify-payment.js', 'api/razorpay/callback.js', 'api/razorpay/webhook.js', 'api/zoho/client.js', 'api/leads/submit.js'].forEach(apiFile => {
  assert(fs.existsSync(apiFile), `Backend endpoint/client exists: ${apiFile}`);
});
assert(webinarJs.includes('/api/leads/submit') && appJsCheck(), 'Webinar & callback forms sync to /api/leads/submit');

function appJsCheck() {
  return js.includes('/api/leads/submit') && checkoutJs.includes('/api/leads/submit');
}

// 10. Zero Legacy Offline Terms
['40-Day', '40 Days', 'Purantha', 'CSE Residences', 'residential', '₹1.75', '₹3.5', '₹5 Lakh'].forEach(term => {
  const re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  assert(!re.test(html), `index.html has zero legacy offline term: "${term}"`);
});

console.log('RESULTS:');
passes.forEach(p => console.log(p));
if (errors.length > 0) {
  console.error('\nERRORS FOUND:');
  errors.forEach(e => console.error(e));
  process.exit(1);
} else {
  console.log(`\n>>> ALL ${passes.length} CHECKS PASSED FLAWLESSLY! <<<`);
}
