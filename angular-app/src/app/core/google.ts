import { Injectable, signal } from '@angular/core';
import { GOOGLE } from './google-config';

const TOKEN_KEY = 'fbt1-gs-token';
const LOGIN_KEY = 'fbt1-gs-login';
/** Only files this app made, or that the person picked. Never the rest of their Drive. */
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export class GoogleError extends Error {
  constructor(
    /** HTTP status, or 0 when Google could not be reached. */
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

interface Token {
  value: string;
  expires: number;
}

function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
}

/** The app's address without anything after it. It must be listed in the Google project as a redirect address. */
export function appAddress(): string {
  return new URL('.', document.baseURI).href;
}

/** Google login, requests to Google, and Google's file picker. */
@Injectable({ providedIn: 'root' })
export class GoogleService {
  readonly configured = !!GOOGLE.clientId && !!GOOGLE.apiKey;
  private readonly token = signal<Token | null>(readJson<Token>(TOKEN_KEY));

  hasToken(): boolean {
    const t = this.token();
    return !!t && t.expires > Date.now();
  }

  restore(saved: string): void {
    localStorage.setItem(TOKEN_KEY, saved);
    this.token.set(JSON.parse(saved));
  }

  clearToken(): void {
    this.token.set(null);
    localStorage.removeItem(TOKEN_KEY);
  }

  /**
   * Goes to Google's login page, which sends the person straight back here.
   * silent: only succeeds if Google needs to ask nothing. Otherwise Google comes back with an error.
   */
  login(options: { email?: string; silent?: boolean } = {}): void {
    const state = crypto.randomUUID();
    localStorage.setItem(LOGIN_KEY, JSON.stringify({ state, silent: !!options.silent, at: Date.now() }));
    const params = new URLSearchParams({
      client_id: GOOGLE.clientId,
      redirect_uri: appAddress(),
      response_type: 'token',
      scope: `openid email profile ${DRIVE_SCOPE}`,
      include_granted_scopes: 'true',
      state,
    });
    if (options.email) params.set('login_hint', options.email);
    if (options.silent) params.set('prompt', 'none');
    else if (!options.email) params.set('prompt', 'select_account');
    location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  }

  /** Renews the login without asking anything. Does nothing without internet or right after a failed try. */
  async loginSilently(email: string): Promise<void> {
    const last = readJson<{ silent: boolean; at: number }>(LOGIN_KEY);
    if (last?.silent && Date.now() - last.at < 60_000) return;
    try {
      // Leaving the page without internet would show an error page instead of the app.
      await fetch('https://www.googleapis.com/generate_204', { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(4000) });
    } catch {
      return;
    }
    this.login({ email, silent: true });
  }

  /** Call once at startup. Returns an error message if the person came back from a failed login. */
  finishLogin(): string {
    const answer = new URLSearchParams(location.hash.slice(1));
    if (!answer.has('state') || !(answer.has('access_token') || answer.has('error'))) return '';
    history.replaceState(null, '', location.pathname);
    const started = readJson<{ state: string; silent: boolean }>(LOGIN_KEY);
    if (!started || started.state !== answer.get('state')) return 'The login could not be checked. Please log in again.';
    const error = answer.get('error');
    if (error) {
      if (started.silent) return '';
      return error === 'access_denied' ? 'You did not allow the login. Please try again.' : `Google refused the login (${error}).`;
    }
    localStorage.removeItem(LOGIN_KEY);
    if (!answer.get('scope')?.split(' ').includes(DRIVE_SCOPE)) {
      return 'The app may not use its Google sheet yet. Log in again and tick the box for Google Drive files.';
    }
    // Stop a minute early, so a request never starts with a login that is about to end.
    const token = { value: answer.get('access_token')!, expires: Date.now() + (Number(answer.get('expires_in')) - 60) * 1000 };
    localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
    this.token.set(token);
    return '';
  }

  async request<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
    if (!this.hasToken()) throw new GoogleError(401, 'Please log in again.');
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${this.token()!.value}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new GoogleError(0, 'No connection to Google. Check your internet.');
    }
    const text = await res.text();
    if (res.ok) return (text ? JSON.parse(text) : undefined) as T;
    if (res.status === 401) this.clearToken();
    let message = '';
    try {
      message = JSON.parse(text).error.message;
    } catch {
      // Not the usual error format.
    }
    throw new GoogleError(res.status, message || `Google answered with error ${res.status}.`);
  }

  /** Lets the person pick a sheet that was shared with them. This is what gives the app access to it. */
  async pickSheet(fileId?: string): Promise<string | null> {
    await loadPicker();
    const picker = (window as any).google.picker;
    const view = new picker.DocsView(picker.ViewId.SPREADSHEETS).setMode(picker.DocsViewMode.LIST);
    if (fileId) view.setFileIds(fileId);
    else view.setOwnedByMe(false);
    return new Promise((resolve) => {
      new picker.PickerBuilder()
        .addView(view)
        .setOAuthToken(this.token()!.value)
        .setDeveloperKey(GOOGLE.apiKey)
        .setAppId(GOOGLE.clientId.split('-')[0]) // the project number
        .setTitle('Select your family budget')
        .setCallback((data: any) => {
          if (data.action === picker.Action.PICKED) resolve(data.docs[0].id);
          else if (data.action === picker.Action.CANCEL) resolve(null);
        })
        .build()
        .setVisible(true);
    });
  }
}

function loadPicker(): Promise<void> {
  const w = window as any;
  if (w.google?.picker) return Promise.resolve();
  const fail = () => new GoogleError(0, 'Could not load the Google window. Check your internet and any ad blocker.');
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.onerror = () => reject(fail());
    script.onload = () => w.gapi.load('picker', { callback: () => resolve(), onerror: () => reject(fail()) });
    document.head.append(script);
  });
}
