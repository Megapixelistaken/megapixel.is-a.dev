
import { readFile, writeFile, appendFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const STATE = path.join(here, '.last-count');
const OUT = path.join(here, 'youtube-banner.png');
const API = 'https://www.googleapis.com/youtube/v3';

async function accessToken() {
  const { YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN } = process.env;
  if (!YT_CLIENT_ID || !YT_CLIENT_SECRET || !YT_REFRESH_TOKEN) {
    throw new Error('Missing YT_CLIENT_ID, YT_CLIENT_SECRET or YT_REFRESH_TOKEN');
  }
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: YT_CLIENT_ID,
      client_secret: YT_CLIENT_SECRET,
      refresh_token: YT_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`Token refresh failed: ${res.status} ${JSON.stringify(body)}`);
  return body.access_token;
}

async function api(token, url, init = {}) {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...init.headers } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${init.method || 'GET'} ${url.split('?')[0]} failed: ${res.status} ${text}`);
  return text ? JSON.parse(text) : {};
}

async function myChannel(token, part) {
  const data = await api(token, `${API}/channels?part=${part}&mine=true`);
  if (!data.items?.length) throw new Error('No channel found for this Google account');
  return data.items[0];
}

async function subscriberCount(token) {
  const { statistics } = await myChannel(token, 'statistics');
  if (statistics.hiddenSubscriberCount) throw new Error('Subscriber count is hidden on this channel');
  return Number(statistics.subscriberCount);
}

async function lastCount() {
  try { return Number((await readFile(STATE, 'utf8')).trim()); } catch { return null; }
}

async function render(count) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 2560, height: 1440 } });
    await page.goto(`file://${path.join(here, 'banner.html')}?subs=${count}`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await page.locator('#art').screenshot({ path: OUT });
  } finally {
    await browser.close();
  }
  return OUT;
}

async function setBanner(token, file) {
  const png = await readFile(file);
  const { url } = await api(token, 'https://www.googleapis.com/upload/youtube/v3/channelBanners/insert?uploadType=media', {
    method: 'POST',
    headers: { 'Content-Type': 'image/png' },
    body: png,
  });
  const ch = await myChannel(token, 'brandingSettings');
  const bs = ch.brandingSettings || {};
  const brandingSettings = { image: { bannerExternalUrl: url } };
  if (bs.channel) brandingSettings.channel = bs.channel;
  if (bs.watch) brandingSettings.watch = bs.watch;
  await api(token, `${API}/channels?part=brandingSettings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: ch.id, brandingSettings }),
  });
}

const [mode, arg] = process.argv.slice(2);

if (mode === 'render') {
  console.log('Rendered', await render(Number(arg || 0)));
} else if (mode === 'check') {
  const count = await subscriberCount(await accessToken());
  const prev = await lastCount();
  const changed = count !== prev;
  console.log(`Subscribers: ${count} (last banner: ${prev ?? 'none'}) -> ${changed ? 'update' : 'no change'}`);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);
} else if (mode === 'publish') {
  const token = await accessToken();
  const count = await subscriberCount(token);
  await setBanner(token, await render(count));
  await writeFile(STATE, String(count));
  console.log(`Banner updated for ${count} subscribers`);
} else {
  console.error('Usage: node update.mjs check | publish | render <count>');
  process.exit(1);
}
