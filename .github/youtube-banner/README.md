# YouTube banner auto-update

Every 15 minutes, `.github/workflows/youtube-banner.yml` reads the channel's subscriber
count, and if it changed, renders `banner.html` with the new number and sets it as
the channel banner.

## One-time setup (about 10 minutes)

### 1. Google Cloud project
1. Go to <https://console.cloud.google.com/> and create a project (any name, e.g. `megapixel-banner`).
2. **APIs & Services → Library**, search **YouTube Data API v3**, click **Enable**.

### 2. OAuth consent screen
1. **APIs & Services → OAuth consent screen** (also called **Google Auth Platform**).
2. User type **External**, fill in the app name and your email.
3. Under **Audience**, add your own Google account as a test user.
4. **Then click "Publish app" so the status is "In production".**
   In "Testing" mode Google expires the token after 7 days and the banner stops updating.
   You don't need to submit for verification; it's just you using it.

### 3. OAuth client
1. **APIs & Services → Credentials → Create credentials → OAuth client ID**.
2. Application type **Desktop app**. Create.
3. Copy the **Client ID** and **Client secret**.

### 4. Get the refresh token (on your computer)
```bash
cd .github/youtube-banner
node get-token.mjs ~/Downloads/client_secret_XXXX.json   # the JSON you downloaded
```
Open the link it prints, sign in, and **pick the account/brand account that owns the channel**.
Google will warn the app is unverified: click **Advanced → Go to (app name)**, then allow.
The terminal prints `YT_REFRESH_TOKEN`.

### 5. GitHub secrets
In the repo: **Settings → Secrets and variables → Actions → New repository secret**, add:

| Name | Value |
| --- | --- |
| `YT_CLIENT_ID` | Client ID from step 3 |
| `YT_CLIENT_SECRET` | Client secret from step 3 |
| `YT_REFRESH_TOKEN` | Token from step 4 |

### 6. First run
**Actions → YouTube banner → Run workflow.** After that it runs every 15 minutes by itself.

## Notes
- The subscriber count must be public on the channel.
- GitHub pauses scheduled workflows after 60 days with no commits to the repo; re-enable it under Actions if that happens.
- Preview locally: `npm install && node update.mjs render 427` writes `youtube-banner.png`.
- To change the design, edit `banner.html` (open it with `?subs=427` in a browser).
