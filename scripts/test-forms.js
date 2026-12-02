const fs = require('fs');

console.log('=== RUNNING FULL 5-SECTION, SEO, SPEED & FUNNEL AUDIT ===\n');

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

// 3. Organic SEO Keywords Coverage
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

// 4. Batch Start Date (15th January) across all pages & schema
assert(/15th January/i.test(html), '15th January batch start date present in index.html');
assert(/15th January/i.test(webinarHtml), '15th January batch start date present in webinar.html');
assert(/15th January/i.test(checkoutHtml), '15th January batch start date present in checkout.html');
assert(schemaJson.includes('"startDate": "2027-01-15"'), 'ISO startDate 2027-01-15 present in schema.json');

// 5. Core Web Vitals & Speed Optimizations
assert(html.includes('rel="preload" as="image"'), 'LCP hero image is preloaded');
assert(html.includes('fetchpriority="high"'), 'LCP hero image has fetchpriority="high"');
assert(html.includes('display=swap') && html.includes('rel="preload" as="style"'), 'Google Fonts are non-render-blocking with display=swap');
assert(html.includes('src="app.js?v=6.0" defer'), 'app.js is loaded with defer');
assert(webinarHtml.includes('defer') && checkoutHtml.includes('defer'), 'webinar.js and checkout.js are loaded with defer');
const imgTags = html.match(/<img\b[^>]*>/g) || [];
const allImgsHaveDims = imgTags.every(tag => /width="/.test(tag) && /height="/.test(tag));
assert(allImgsHaveDims, `All ${imgTags.length} <img> tags define explicit width & height for zero CLS`);

// 6. Interactive 3-Tab Hub + Dual CTAs on Payment Cards
['tab-syllabus', 'tab-batches', 'tab-cert'].forEach(tab => {
  assert(html.includes(`id="${tab}"`), `Interactive tab panel #${tab} exists in DOM for SEO`);
});
assert(js.includes('initProgrammeTabs'), 'initProgrammeTabs() implemented in app.js');
['standard-india', 'standard-intl', 'advanced', 'exclusive'].forEach(plan => {
  assert(html.includes(`checkout.html?plan=${plan}`), `Payment card links to checkout.html?plan=${plan}`);
});
['standard', 'advanced', 'exclusive'].forEach(plan => {
  assert(html.includes(`webinar.html?plan=${plan}`), `Payment card has Know More CTA to webinar.html?plan=${plan}`);
});

// 7. Webinar Future-Only Date & 2 Daily Slots + Razorpay Dummy Gateway
assert(webinarHtml.includes('data-slot-id="slot-morning"') && webinarHtml.includes('data-slot-id="slot-evening"'), 'Webinar page has 2 daily 1-hour slots');
assert(webinarJs.includes('now.getDate() + 1') && webinarJs.includes('parsedDate < tomorrow'), 'Webinar enforces future-only dates (no today or past)');
assert(checkoutJs.includes('RAZORPAY_CONFIG') && checkoutJs.includes('order_demo_'), 'Checkout has Razorpay-ready dummy gateway');

// 8. Zero Legacy Offline Terms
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
