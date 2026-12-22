# Set up Google login for the app

**Do this once, for the whole app.** Families do not do any of this. They only log in with Google.

It takes about 15 minutes and is free. You need a Google account and a computer.
Google changes its pages now and then, so a button may have a slightly different name.

## Step 1: Create a project
1. Open https://console.cloud.google.com/projectcreate
2. Project name: `family-budget`. Click **Create**.
3. Wait until it is ready. Check that **family-budget** is selected at the top of the page. Check this again in every step.

## Step 2: Turn on three services
Open each link and click **Enable**:
1. Google Sheets API: https://console.cloud.google.com/apis/library/sheets.googleapis.com
2. Google Drive API: https://console.cloud.google.com/apis/library/drive.googleapis.com
3. Google Picker API: https://console.cloud.google.com/apis/library/picker.googleapis.com

## Step 3: Describe the app
1. Open https://console.cloud.google.com/auth/overview and click **Get started**.
2. App name: `Family Budget`. Support email: yours. Click **Next**.
3. Audience: **External**. Click **Next**.
4. Contact email: yours. Click **Next**, accept the terms, and click **Create**.

## Step 4: Allow the app to use its own sheets
1. Open https://console.cloud.google.com/auth/scopes and click **Add or remove scopes**.
2. Tick these: `.../auth/userinfo.email`, `.../auth/userinfo.profile`, `openid` and `.../auth/drive.file`.
3. Click **Update**, then **Save**.

`drive.file` lets the app open only the sheets it made or that a person selected, not the rest of their Drive.
**Do not tick any other Drive or Sheets permission.** Google would then ask for a long review.

## Step 5: Create the Client ID
1. Open https://console.cloud.google.com/auth/clients and click **Create client**.
2. Application type: **Web application**. Name: `Family Budget web`.
3. Under **Authorized JavaScript origins**, add:
   - `https://sudheernookala.github.io`
4. Under **Authorized redirect URIs**, add both. They must match exactly, with the `/` at the end:
   - `https://sudheernookala.github.io/family-budget-tracker/`
   - `https://sudheernookala.github.io/family-budget-tracker/sheets-test/`
5. Click **Create** and copy the **Client ID**. It ends with `.apps.googleusercontent.com`.

Google may also show a **client secret**. The app does not need it. **Never share it or put it in the code.**

## Step 6: Create the API key
Google's file window needs it when an invited person selects the family sheet.
1. Open https://console.cloud.google.com/apis/credentials and click **Create credentials**, then **API key**.
2. Under **Application restrictions**, choose **Websites** and add both:
   - `https://sudheernookala.github.io/*`
   - `https://docs.google.com/*`
3. Under **API restrictions**, choose **Restrict key** and tick only **Google Picker API**.
4. Click **Save** or **Create** and copy the key. It starts with `AIza`.

## Step 7: Open it to everyone
1. Open https://console.cloud.google.com/auth/audience
2. Under **Publishing status**, click **Publish app** and confirm.

Until you do this, only test users you add by hand can log in, at most 100.

## Step 8: Put the two values in the app
They go in `angular-app/src/app/core/google-config.ts`:

```ts
export const GOOGLE = {
  clientId: '1234567890-abc.apps.googleusercontent.com',
  apiKey: 'AIza...',
};
```

Then run `npm run publish:root` in `angular-app/` and commit the result.

Both values are public in every website that uses Google login. They contain no family's data.
GitHub may still send a warning about the API key. That is expected here, because Step 6 limits it to this website.

## If something goes wrong

| What you see | What to do |
|---|---|
| `redirect_uri_mismatch` | Step 5: the address must match exactly, with the `/` at the end. A change can take some minutes |
| `Access blocked` or `access_denied` | Step 7: publish the app |
| "turn on the Google Drive API and the Google Sheets API" | Step 2, then wait a few minutes |
| `The API developer key is invalid` | Step 6: check the key, its website list and its API list |
| Google's window shows no sheet | Log in with the account that was invited |
| `disallowed_useragent` | The link was opened inside another app. Open it in Chrome or Safari |

## Limits
- Google allows the whole app about 300 requests a minute for reading sheets. Each open app uses about 3, so around 100 people can have it open at the same moment.
- Everyone needs a Google account.
- If the admin deletes the sheet, the family loses its data. It stays in the Drive bin for 30 days.
