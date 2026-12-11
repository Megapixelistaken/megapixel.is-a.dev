
import http from 'node:http';
import { readFileSync } from 'node:fs';

let { YT_CLIENT_ID, YT_CLIENT_SECRET } = process.env;
if (process.argv[2]) {
  const json = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const c = json.installed || json.web || {};
  YT_CLIENT_ID = c.client_id;
  YT_CLIENT_SECRET = c.client_secret;
}
if (!YT_CLIENT_ID || !YT_CLIENT_SECRET) {
  console.error('Set YT_CLIENT_ID and YT_CLIENT_SECRET first.');
  process.exit(1);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const code = url.searchParams.get('code');
  if (!code) { res.writeHead(400).end(url.searchParams.get('error') || 'No code'); return; }
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      code,
      client_id: YT_CLIENT_ID,
      client_secret: YT_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  const body = await tokenRes.json();
  if (!body.refresh_token) {
    res.writeHead(500).end('No refresh token returned. Check the terminal.');
    console.error(body);
  } else {
    res.writeHead(200, { 'Content-Type': 'text/plain' }).end('Done. You can close this tab and go back to the terminal.');
    console.log('\nAdd these three as GitHub secrets (do not commit or share them):\n');
    console.log('YT_CLIENT_ID\n' + YT_CLIENT_ID + '\n');
    console.log('YT_CLIENT_SECRET\n' + YT_CLIENT_SECRET + '\n');
    console.log('YT_REFRESH_TOKEN\n' + body.refresh_token + '\n');
  }
  server.close();
});

let redirectUri;
server.listen(0, '127.0.0.1', () => {
  redirectUri = `http://127.0.0.1:${server.address().port}`;
  const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  auth.search = new URLSearchParams({
    client_id: YT_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'https://www.googleapis.com/auth/youtube',
    access_type: 'offline',
    prompt: 'consent',
  });
  console.log('Open this link, sign in, and pick your YouTube channel:\n\n' + auth + '\n');
});
