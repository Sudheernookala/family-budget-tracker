/** The part of a Firebase web config the app needs. These values identify the project; they are not passwords. */
export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
}

const KEYS = ['apiKey', 'authDomain', 'projectId', 'appId'] as const;

/** Reads the config from whatever the owner pasted: the whole code sample from Firebase, or just the { … } part. */
export function parseConfig(text: string): FirebaseConfig | null {
  const found = readSettings(text);
  return isConfig(found) ? found : null;
}

/** Names of the settings that the pasted text does not contain. */
export function missingSettings(text: string): string[] {
  const found = readSettings(text);
  return KEYS.filter((k) => !found[k]);
}

function readSettings(text: string): Partial<FirebaseConfig> {
  const out: Partial<FirebaseConfig> = {};
  for (const key of KEYS) {
    const m = text.match(new RegExp(`\\b${key}["']?\\s*:\\s*["']([^"']+)["']`));
    if (m) out[key] = m[1].trim();
  }
  return out;
}

function isConfig(c: unknown): c is FirebaseConfig {
  const o = c as Record<string, unknown> | null;
  return !!o && KEYS.every((k) => typeof o[k] === 'string' && o[k] !== '');
}

export interface Invite {
  config: FirebaseConfig;
  /** Lets one new person join. Missing in a device link, which only tells a device which family to open. */
  code?: string;
}

export function makeInviteLink(base: string, { config, code }: Invite): string {
  const data = JSON.stringify([...KEYS.map((k) => config[k]), ...(code ? [code] : [])]);
  return `${base}#join=${btoa(data).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

/** Accepts the whole link or a message that contains it. */
export function parseInvite(text: string): Invite | null {
  const m = text.match(/#join=([\w-]+)/);
  if (!m) return null;
  try {
    const parts: unknown = JSON.parse(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (!Array.isArray(parts) || parts.length < 4 || parts.length > 5) return null;
    const config = Object.fromEntries(KEYS.map((k, i) => [k, parts[i]]));
    const code: unknown = parts[4];
    if (!isConfig(config)) return null;
    if (parts.length === 4) return { config };
    return typeof code === 'string' && /^[0-9a-f]{32}$/.test(code) ? { config, code } : null;
  } catch {
    return null;
  }
}

export function newInviteCode(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
