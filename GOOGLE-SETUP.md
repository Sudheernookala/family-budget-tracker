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

## Step 7: Choose who can log in
1. Open https://console.cloud.google.com/auth/audience
2. Under **Test users**, click **Add users** and add the Google emails of your family. This works for up to 100 people.

To open it to everyone:
1. Open https://console.cloud.google.com/auth/branding and enter:
   - Application home page: `https://sudheernookala.github.io/family-budget-tracker/home.html`
   - Application privacy policy link: `https://sudheernookala.github.io/family-budget-tracker/privacy.html`
   - Authorized domain: `sudheernookala.github.io`
   - Leave the logo and the terms of service empty. A logo makes Google review the app first.
2. Click **Save**.
3. On https://console.cloud.google.com/auth/audience click **Publish app**.

## Step 8: Give the two values to GitHub, outside the code
1. Open https://github.com/Sudheernookala/family-budget-tracker/settings/secrets/actions
2. Click **New repository secret**. Name: `GOOGLE_CLIENT_ID`. Secret: the Client ID. Click **Add secret**.
3. Click **New repository secret** again. Name: `GOOGLE_API_KEY`. Secret: the API key. Click **Add secret**.
4. Open https://github.com/Sudheernookala/family-budget-tracker/settings/pages and set **Source** to **GitHub Actions**.

GitHub hides secrets, even from you, and adds them only while it builds the app.
**Never write them in a file of the repository.** The build stops if it finds them there.

The finished website still contains both values, because the browser needs them to open Google's login.
That is the same for every website with Google login. Steps 5 and 6 make sure they work only for this website.

## If something goes wrong

| What you see | What to do |
|---|---|
| `redirect_uri_mismatch` | Step 5: the address must match exactly, with the `/` at the end. A change can take some minutes |
| `Access blocked` or `access_denied` | Step 7: add this person as a test user, or publish the app |
| "turn on the Google Drive API and the Google Sheets API" | Step 2, then wait a few minutes |
| `The API developer key is invalid` | Step 6: check the key, its website list and its API list |
| Google's window shows no sheet | Log in with the account that was invited |
| `disallowed_useragent` | The link was opened inside another app. Open it in Chrome or Safari |

## Limits
- Google allows the whole app about 300 requests a minute for reading sheets. Each open app uses about 3, so around 100 people can have it open at the same moment.
- Everyone needs a Google account.
- If the admin deletes the sheet, the family loses its data. It stays in the Drive bin for 30 days.
