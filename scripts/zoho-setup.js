/**
 * Zoho CRM India (.in) Self Client Setup & Lead Field Inspector
 * Usage:
 *   node scripts/zoho-setup.js --client-id="1000.XXX" --client-secret="YYY" --code="1000.ZZZ" [--write-env] [--dc=in|com]
 */

const fs = require('fs');
const path = require('path');

function parseArgs(argv) {
  const args = {};
  argv.forEach(arg => {
    if (arg === '--write-env') {
      args.writeEnv = true;
    } else if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        args[arg.slice(2, eq)] = arg.slice(eq + 1);
      }
    }
  });
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const dc = args.dc === 'com' ? 'com' : 'in';
  const accountsDomain = `https://accounts.zoho.${dc}`;
  const apiDomain = `https://www.zohoapis.${dc}`;

  const clientId = args['client-id'];
  const clientSecret = args['client-secret'];
  const code = args.code;

  if (!clientId || !clientSecret || !code) {
    console.error('Usage: node scripts/zoho-setup.js --client-id="1000.XXX" --client-secret="YYY" --code="1000.ZZZ" [--write-env]');
    process.exit(1);
  }

  console.log(`\n1. Exchanging Self Client grant token at ${accountsDomain}/oauth/v2/token ...`);
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: clientId,
    client_secret: clientSecret,
    code
  });

  const tokenRes = await fetch(`${accountsDomain}/oauth/v2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });

  const tokenData = await tokenRes.json();
  if (!tokenRes.ok || !tokenData.refresh_token) {
    console.error('Token exchange failed:', JSON.stringify(tokenData, null, 2));
    process.exit(1);
  }

  console.log('\n✓ Refresh token generated successfully!');
  console.log('\nAdd these Environment Variables in Vercel:');
  console.log(`ZOHO_CLIENT_ID=${clientId}`);
  console.log(`ZOHO_CLIENT_SECRET=${clientSecret}`);
  console.log(`ZOHO_REFRESH_TOKEN=${tokenData.refresh_token}`);
  console.log(`ZOHO_ACCOUNTS_DOMAIN=${accountsDomain}`);
  console.log(`ZOHO_API_DOMAIN=${apiDomain}`);

  if (args.writeEnv) {
    const envPath = path.join(__dirname, '..', '.env');
    const envContent = [
      `ZOHO_CLIENT_ID=${clientId}`,
      `ZOHO_CLIENT_SECRET=${clientSecret}`,
      `ZOHO_REFRESH_TOKEN=${tokenData.refresh_token}`,
      `ZOHO_ACCOUNTS_DOMAIN=${accountsDomain}`,
      `ZOHO_API_DOMAIN=${apiDomain}`,
      ''
    ].join('\n');
    fs.writeFileSync(envPath, envContent, 'utf8');
    console.log(`\n✓ Saved locally to .env (git-ignored).`);
  }

  if (tokenData.access_token) {
    console.log('\n2. Inspecting Leads module mandatory & custom fields ...');
    const fieldsRes = await fetch(`${apiDomain}/crm/v6/settings/fields?module=Leads`, {
      headers: { Authorization: `Zoho-oauthtoken ${tokenData.access_token}` }
    });
    const fieldsJson = await fieldsRes.json();
    if (fieldsRes.ok && Array.isArray(fieldsJson.fields)) {
      const mandatory = fieldsJson.fields.filter(f => f.system_mandatory || f.required);
      const custom = fieldsJson.fields.filter(f => f.custom_field);
      console.log('\nMandatory Lead Fields:');
      mandatory.forEach(f => console.log(`  - ${f.api_name} (${f.field_label}, ${f.data_type})`));
      console.log(`\nCustom Lead Fields (${custom.length} found):`);
      custom.slice(0, 25).forEach(f => console.log(`  - ${f.api_name} (${f.field_label}, ${f.data_type}${f.required ? ', REQUIRED' : ''})`));
    } else {
      console.log('Could not read Leads fields metadata (ensure ZohoCRM.settings.fields.READ scope was included):', fieldsJson.message || fieldsRes.status);
    }
  }
}

main().catch(err => {
  console.error('Setup error:', err);
  process.exit(1);
});
