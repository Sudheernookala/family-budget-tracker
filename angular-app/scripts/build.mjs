// Builds the app for the website. The Google values come from the environment, never from a file in the repository.
import { execFileSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const base = process.argv[2] ?? '/family-budget-tracker/';
const appDir = resolve(import.meta.dirname, '..');
const clientId = (process.env.GOOGLE_CLIENT_ID ?? '').trim();
const apiKey = (process.env.GOOGLE_API_KEY ?? '').trim();

// Say what is wrong without printing the values.
if (clientId.startsWith('GOCSPX-') || apiKey.startsWith('GOCSPX-')) fail('This is the client secret. The app must never contain it. Use the Client ID and the API key.');
if (clientId && !/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) fail('GOOGLE_CLIENT_ID does not look right. It must end with .apps.googleusercontent.com');
if (apiKey && !/^[\w.-]{8,}$/.test(apiKey)) fail('GOOGLE_API_KEY does not look right. Copy it again, without quotes or spaces.');
if (!clientId || !apiKey) {
  if (process.env.REQUIRE_GOOGLE) fail('GOOGLE_CLIENT_ID or GOOGLE_API_KEY is missing. Add both in the repository: Settings, Secrets and variables, Actions.');
  console.warn('Google values are not set: the app is built without Google login.');
}

const ng = join(appDir, 'node_modules/@angular/cli/bin/ng.js');
const args = [ng, 'build', '--base-href', base, '--define', `GOOGLE_CLIENT_ID='${clientId}'`, '--define', `GOOGLE_API_KEY='${apiKey}'`];
execFileSync(process.execPath, args, { cwd: appDir, stdio: 'inherit' });
const dist = join(appDir, 'dist/budget-app/browser');
copyFileSync(join(dist, 'index.html'), join(dist, '404.html'));

function fail(message) {
  console.error(process.env.GITHUB_ACTIONS ? `::error::${message}` : message);
  process.exit(1);
}
