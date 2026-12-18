// Vercel runs this instead of "npm run build" (package.json "vercel-build").
//
// The database is Cloudflare D1, reached through the gateway Worker
// (cloudflare/d1-worker) with D1_GATEWAY_URL + D1_GATEWAY_TOKEN. Its schema is
// changed with Wrangler (prisma/d1/migrations), never from a Vercel build, so
// this only:
//   1. generates the Prisma client,
//   2. builds the site,
//   3. on the production deployment, points the Telegram bot at this site
//      (setWebhook), so the bot works without the helper on the owner's PC.
import { execSync } from 'node:child_process';

const env = process.env;
const preview = env.PREVIEW_MODE === '1' || env.DEV_FIXTURE_DATA === '1';
const hasDb = !!env.D1_GATEWAY_URL && !!env.D1_GATEWAY_TOKEN && !preview;

function run(cmd, extraEnv = {}) {
  console.log(`\n[vercel-build] ${cmd}`);
  execSync(cmd, { stdio: 'inherit', env: { ...env, ...extraEnv } });
}

run('node node_modules/prisma/build/index.js generate');
console.log(`[vercel-build] database: ${hasDb ? 'Cloudflare D1 gateway configured' : 'not configured (D1_GATEWAY_URL / D1_GATEWAY_TOKEN missing, or PREVIEW_MODE=1)'}`);

run('node node_modules/next/dist/bin/next build');

await setWebhook();

async function setWebhook() {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const secret = env.TELEGRAM_WEBHOOK_SECRET?.trim();
  const host = (env.SITE_URL || env.PUBLIC_URL || env.VERCEL_PROJECT_PRODUCTION_URL || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (!hasDb || env.VERCEL_ENV !== 'production' || !token || !secret || !host) {
    console.log('[vercel-build] Telegram webhook not changed (needs the production deployment, a database and the bot settings)');
    return;
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        url: `https://${host}/api/telegram/webhook/${encodeURIComponent(secret)}`,
        secret_token: secret,
        allowed_updates: ['message', 'callback_query'],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = await res.json().catch(() => ({}));
    // Only the host is printed, never the token or the secret.
    console.log(body.ok ? `[vercel-build] Telegram bot now sends its messages to https://${host}` : `[vercel-build] setWebhook failed: ${body.description ?? res.status}`);
  } catch (err) {
    // A Telegram hiccup must not fail the deployment; the next deploy retries.
    console.log('[vercel-build] setWebhook failed:', err instanceof Error ? err.message : err);
  }
}
