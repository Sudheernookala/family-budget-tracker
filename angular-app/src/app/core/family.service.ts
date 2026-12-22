import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { billDate, billExpenseId, dueMonths, nextMonth } from './bills';
import { BudgetStore, SharedBackend } from './budget.store';
import { CurrencyService } from './currency.service';
import { GoogleError, GoogleService, appAddress } from './google';
import { Expense } from './models';
import { Cell, Row, expenseRow, nameRow, newId, newSheet, readData, readSettings, settingRow, toMonths } from './sheet-data';
import { ToastService } from './toast.service';

const ALONE_KEY = 'fbt1-alone';
const SESSION_KEY = 'fbt1-gs-session';
const CACHE_KEY = 'fbt1-gs-cache';
const PENDING_KEY = 'fbt1-gs-pending';
const INVITE_KEY = 'fbt1-gs-invite';
/** Google allows each person 60 reads a minute, and the whole app 300. */
const CHECK_EVERY_MS = 20_000;
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
/** Marks a sheet as made by this app, so it can be found on every device. */
const MARK = { familyBudget: '1' };

interface Session {
  email: string;
  name: string;
  fileId?: string;
  admin?: boolean;
}
/** Rows as they are in the sheet, without the header rows. Kept so the app opens at once and without internet. */
interface Cache {
  data: Row[];
  settings: Row[];
}
interface SheetFile {
  id: string;
  name: string;
  ownedByMe?: boolean;
  trashed?: boolean;
  owners?: { displayName?: string; emailAddress?: string }[];
  appProperties?: Record<string, string>;
}
export interface Member {
  email: string;
  name: string;
  admin: boolean;
  joined: boolean;
}

/**
 * signedOut: needs to log in · connecting: looking for the family · noFamily: logged in, no sheet found ·
 * choose: more than one family · ready: sharing · failed: Google could not be reached
 */
export type FamilyStatus = 'signedOut' | 'connecting' | 'noFamily' | 'choose' | 'ready' | 'failed';

function load<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}

const NOTHING: Cache = { data: [], settings: [] };

/** Logs in with Google, finds the family's sheet and keeps it in step with this device. */
@Injectable({ providedIn: 'root' })
export class FamilyService {
  private readonly store = inject(BudgetStore);
  private readonly cur = inject(CurrencyService);
  private readonly toast = inject(ToastService);
  private readonly google = inject(GoogleService);

  readonly configured = this.google.configured;
  readonly session = signal<Session | null>(load<Session | null>(SESSION_KEY, null));
  readonly status = signal<FamilyStatus>('signedOut');
  readonly notice = signal('');
  readonly families = signal<{ id: string; name: string; owner: string }[]>([]);
  readonly invite = signal(localStorage.getItem(INVITE_KEY) ?? '');
  readonly email = computed(() => this.session()?.email ?? '');
  readonly isOwner = computed(() => this.status() === 'ready' && !!this.session()?.admin);
  readonly alone = signal(localStorage.getItem(ALONE_KEY) === '1');
  readonly needsLogin = computed(() => this.status() !== 'ready' && !this.alone());
  /** True right after creating the family, to open the admin page first. */
  readonly justCreated = signal(false);
  /** Google wants the person to log in again. The app keeps working meanwhile. */
  readonly loginEnded = signal(false);
  readonly offline = signal(false);

  private readonly cache = signal<Cache>(load(CACHE_KEY, NOTHING));
  /** Changes not yet in the sheet. */
  private readonly pending = signal<Cache>(load(PENDING_KEY, NOTHING));
  /** Changes in the sheet, but not read back yet. */
  private readonly sent = signal<Cache>(NOTHING);
  readonly waiting = computed(() => this.pending().data.length + this.pending().settings.length);

  private readonly data = computed(() => readData([...this.cache().data, ...this.sent().data, ...this.pending().data]));
  private readonly settings = computed(() => readSettings([...this.cache().settings, ...this.sent().settings, ...this.pending().settings]));

  readonly members = computed<Member[]>(() => {
    const names = this.data().names;
    return this.settings()
      .people.map((p) => ({ email: p.email, name: names[p.email] ?? p.email, admin: !!p.admin, joined: !!p.admin || p.email in names }))
      .sort((a, b) => Number(b.admin) - Number(a.admin) || a.name.localeCompare(b.name));
  });
  readonly inviteLink = computed(() => `${appAddress()}#family=${this.session()?.fileId ?? ''}`);
  readonly sheetLink = computed(() => `https://docs.google.com/spreadsheets/d/${this.session()?.fileId ?? ''}/edit`);

  private syncing = false;
  private syncAgain = false;
  private readAll = true;

  constructor() {
    effect(() => {
      if (this.status() !== 'ready') return;
      const s = this.settings();
      this.store.sharedState.set(toMonths(this.data().expenses, s.budgets));
      this.store.sharedCats.set(s.categories);
      this.store.sharedBills.set(s.bills);
      this.cur.shared.set(s.currency ?? null);
    });
    this.readInviteLink();
    this.notice.set(this.google.finishLogin());
    if (this.session()?.fileId) this.enter();
    void this.connect();

    const check = () => document.visibilityState === 'visible' && this.status() === 'ready' && void this.sync();
    setInterval(check, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    window.addEventListener('hashchange', () => {
      this.readInviteLink();
      void this.connect();
    });
    // Another tab of the app changed something.
    window.addEventListener('storage', (e) => {
      if (e.key === PENDING_KEY) this.pending.set(load(PENDING_KEY, NOTHING));
      if (e.key === SESSION_KEY) location.reload();
    });
  }

  // ── Logging in ────────────────────────────────────────────────────────────
  login(): void {
    this.google.login({ email: this.session()?.email });
  }

  useAlone(on: boolean): void {
    if (on) localStorage.setItem(ALONE_KEY, '1');
    else localStorage.removeItem(ALONE_KEY);
    this.alone.set(on);
  }

  logOut(notice = ''): void {
    for (const key of [SESSION_KEY, CACHE_KEY, PENDING_KEY, INVITE_KEY]) localStorage.removeItem(key);
    this.google.clearToken();
    this.session.set(null);
    this.cache.set(NOTHING);
    this.pending.set(NOTHING);
    this.sent.set(NOTHING);
    this.invite.set('');
    this.loginEnded.set(false);
    this.store.shared.set(null);
    this.cur.shared.set(null);
    this.status.set('signedOut');
    this.notice.set(notice);
  }

  /** Finds out who this is and opens their family. */
  async connect(): Promise<void> {
    const session = this.session();
    if (!this.google.hasToken()) {
      if (!session) return;
      if (session.fileId) this.loginEnded.set(true);
      return this.google.loginSilently(session.email);
    }
    if (!session?.fileId) this.status.set('connecting');
    try {
      const me = await this.google.request<{ email: string; name?: string; given_name?: string }>('https://www.googleapis.com/oauth2/v3/userinfo');
      const email = me.email.toLowerCase();
      if (session?.fileId && session.email !== email) {
        if (this.waiting()) {
          this.google.clearToken();
          this.loginEnded.set(true);
          this.notice.set(`Please log in as ${session.email}. That account has changes that are not sent yet.`);
          return;
        }
        this.logOutKeepingLogin();
      }
      if (this.session()?.email !== email) this.saveSession({ email, name: me.given_name || me.name || email });
      this.loginEnded.set(false);
      const fileId = this.session()!.fileId;
      if (fileId) {
        if (this.invite() && this.invite() !== fileId) this.notice.set('You are already in a family. To join another one, log out first and open the invite again.');
        this.clearInvite();
        await this.checkFile(fileId);
        return this.sync();
      }
      await this.findFamily();
    } catch (err) {
      this.failed(err);
    }
  }

  private async findFamily(): Promise<void> {
    const invite = this.invite();
    if (invite) {
      // Works at once if this person already opened the sheet with the app on another device.
      const file = await this.getFile(invite);
      if (file) return this.open(file);
      return this.status.set('noFamily');
    }
    const q = Object.entries(MARK).map(([key, value]) => `appProperties has { key='${key}' and value='${value}' }`);
    const params = new URLSearchParams({ q: `${q[0]} and trashed = false`, fields: 'files(id,name,ownedByMe,owners(displayName,emailAddress))', pageSize: '50' });
    const { files } = await this.google.request<{ files: SheetFile[] }>(`${DRIVE}?${params}`);
    if (files.length === 1) return this.open(files[0]);
    this.families.set(files.map((f) => ({ id: f.id, name: f.name, owner: f.ownedByMe ? 'you' : (f.owners?.[0]?.displayName ?? '') })));
    this.status.set(files.length ? 'choose' : 'noFamily');
  }

  async choose(fileId: string): Promise<void> {
    const file = await this.getFile(fileId);
    if (!file) throw new Error('This family is no longer available to you.');
    await this.open(file);
  }

  /** The sheet, or null if this person may not see it (any more). */
  private async getFile(id: string): Promise<SheetFile | null> {
    try {
      const file = await this.google.request<SheetFile>(`${DRIVE}/${encodeURIComponent(id)}?fields=id,name,ownedByMe,trashed,appProperties`);
      return file;
    } catch (err) {
      if (err instanceof GoogleError && err.status === 404) return null;
      throw err;
    }
  }

  private async open(file: SheetFile): Promise<void> {
    this.saveSession({ ...this.session()!, fileId: file.id, admin: !!file.ownedByMe });
    this.clearInvite();
    this.readAll = true;
    await this.readSheet();
    // On another device this person may have chosen a different name than the one Google knows.
    const known = this.data().names[this.email()];
    if (known) this.saveSession({ ...this.session()!, name: known });
    else this.queue({ data: [nameRow(this.email(), this.session()!.name)] });
    this.enter();
    if (file.ownedByMe) await this.refreshPeople();
    void this.sync();
  }

  private enter(): void {
    this.store.shared.set(this.backend());
    this.status.set('ready');
    void navigator.storage?.persist?.(); // ask the browser not to clear the login by itself
  }

  // ── Creating, joining, inviting ───────────────────────────────────────────
  async createFamily(name: string, copyDeviceData: boolean): Promise<void> {
    this.saveSession({ ...this.session()!, name });
    const { spreadsheetId } = await this.google.request<{ spreadsheetId: string }>(`${SHEETS}?fields=spreadsheetId`, 'POST', newSheet(`Family Budget (${name})`, this.email()));
    // Mark it, and let only the admin decide who sees it.
    const file = await this.google.request<SheetFile>(`${DRIVE}/${spreadsheetId}?fields=id,name,ownedByMe`, 'PATCH', { appProperties: MARK, writersCanShare: false });
    const device = copyDeviceData ? this.store.deviceData() : { months: [], expenses: [], cats: [], bills: [] };
    this.queue({
      data: device.expenses.map((e) => expenseRow({ ...e, docId: newId(e.id), by: this.email(), byName: name }, 'save', this.email())),
      settings: [
        settingRow('currency', this.cur.code()),
        settingRow('categories', device.cats),
        // This month's are among the copied expenses.
        settingRow('bills', device.bills.map(({ last, ...b }) => ({ ...b, from: last ? nextMonth(last) : b.from }))),
        settingRow('people', [{ email: this.email(), admin: true }]),
        ...device.months.map(({ ym, ...budget }) => settingRow(`budget:${ym}`, budget)),
      ],
    });
    this.justCreated.set(true);
    await this.open(file);
  }

  /** The invited person picks the sheet in Google's window, once. Returns false if they closed the window. */
  async joinFamily(name: string): Promise<boolean> {
    const id = await this.google.pickSheet(this.invite());
    if (!id) return false;
    let file = await this.getFile(id);
    for (let i = 0; i < 4 && !file; i++) {
      await new Promise((r) => setTimeout(r, 1000)); // Google can need a moment to give access
      file = await this.getFile(id);
    }
    if (!file) throw new Error('Google has not given access to this sheet yet. Please try again.');
    if (file.appProperties?.['familyBudget'] !== '1') throw new Error('This is not a Family Budget sheet. Ask the family admin which one to pick.');
    this.saveSession({ ...this.session()!, name });
    await this.open(file);
    return true;
  }

  /** Gives this Google account access. Returns the email address as saved. */
  async invitePerson(rawEmail: string): Promise<string> {
    const email = rawEmail.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Enter the Google email address of the person.');
    if (this.members().some((m) => m.email === email)) throw new Error('This person is already in the list.');
    // No email from Google: its button opens the sheet instead of the app. The admin sends the app's link.
    const params = new URLSearchParams({ sendNotificationEmail: 'false', fields: 'id' });
    await this.google.request(`${DRIVE}/${this.session()!.fileId}/permissions?${params}`, 'POST', { type: 'user', role: 'writer', emailAddress: email });
    await this.refreshPeople();
    return email;
  }

  async removeMember(email: string): Promise<void> {
    const permission = (await this.permissions()).find((p) => p.emailAddress?.toLowerCase() === email && p.role !== 'owner');
    if (permission) await this.google.request(`${DRIVE}/${this.session()!.fileId}/permissions/${permission.id}`, 'DELETE');
    await this.refreshPeople();
  }

  private async permissions(): Promise<{ id: string; role: string; emailAddress?: string }[]> {
    const url = `${DRIVE}/${this.session()!.fileId}/permissions?pageSize=100&fields=permissions(id,role,emailAddress)`;
    return (await this.google.request<{ permissions: { id: string; role: string; emailAddress?: string }[] }>(url)).permissions;
  }

  /** Google decides who has access. Members may not ask Google for that list, so the admin's app writes it in the sheet. */
  private async refreshPeople(): Promise<void> {
    const people = (await this.permissions())
      .filter((p) => p.emailAddress)
      .map((p) => ({ email: p.emailAddress!.toLowerCase(), ...(p.role === 'owner' ? { admin: true } : {}) }))
      .sort((a, b) => a.email.localeCompare(b.email));
    const same = JSON.stringify(people) === JSON.stringify(this.settings().people);
    if (!same) this.save({ settings: [settingRow('people', people)] });
  }

  // ── Saving ────────────────────────────────────────────────────────────────
  setCurrency(code: string): void {
    this.save({ settings: [settingRow('currency', code)] });
  }

  private backend(): SharedBackend {
    const row = (e: Expense, action: 'save' | 'delete') => {
      // The edit window may leave out who added it.
      const old = this.data().expenses.find((x) => x.docId === e.docId);
      return this.save({ data: [expenseRow({ ...e, by: old?.by, byName: old?.byName }, action, this.email())] });
    };
    return {
      canEditBudget: this.isOwner,
      saveBudget: (ym, budget) => this.save({ settings: [settingRow(`budget:${ym}`, budget)] }),
      saveCats: (cats) => this.save({ settings: [settingRow('categories', cats)] }),
      saveBills: (bills) => this.save({ settings: [settingRow('bills', bills)] }),
      addExpense: (e) => this.save({ data: [expenseRow({ ...e, docId: newId(e.id), by: this.email(), byName: this.session()!.name }, 'save', this.email())] }),
      updateExpense: (e) => row(e, 'save'),
      deleteExpense: (e) => row(e, 'delete'),
    };
  }

  private save(change: Partial<Cache>): void {
    this.queue(change);
    void this.sync();
  }

  /** Keeps a change on this device until it is in the sheet. */
  private queue(change: Partial<Cache>): void {
    const p = load(PENDING_KEY, NOTHING); // another tab may have added something
    this.savePending({ data: [...p.data, ...(change.data ?? [])], settings: [...p.settings, ...(change.settings ?? [])] });
  }

  private savePending(p: Cache): void {
    this.pending.set(p);
    try {
      localStorage.setItem(PENDING_KEY, JSON.stringify(p));
    } catch {
      this.toast.show('This device has no space left. Keep the app open until it is sent.', 'err');
    }
  }

  private saveSession(s: Session): void {
    localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    this.session.set(s);
  }

  // ── Keeping in step with the sheet ────────────────────────────────────────
  async sync(): Promise<void> {
    if (!this.session()?.fileId) return;
    if (!this.google.hasToken()) return this.loginEnded.set(true);
    if (this.syncing) {
      this.syncAgain = true;
      return;
    }
    this.syncing = true;
    try {
      do {
        this.syncAgain = false;
        await this.send('data', 'Data!A1:K1');
        if (this.session()!.admin) await this.send('settings', 'Settings!A1:C1');
        await this.readSheet();
        if (await this.addBills()) await this.readSheet();
      } while (this.syncAgain);
      this.offline.set(false);
    } catch (err) {
      if (err instanceof GoogleError && (err.status === 403 || err.status === 404)) await this.checkFile(this.session()!.fileId!).catch(() => {});
      if (this.status() === 'ready') this.failed(err);
    } finally {
      this.syncing = false;
    }
  }

  private async send(kind: keyof Cache, range: string): Promise<void> {
    const rows = this.pending()[kind];
    if (!rows.length) return;
    await this.append(range, rows);
    this.sent.update((s) => ({ ...s, [kind]: [...s[kind], ...rows] }));
    const done = new Set(rows.map((r) => JSON.stringify(r)));
    const p = load(PENDING_KEY, NOTHING);
    this.savePending({ ...p, [kind]: p[kind].filter((r) => !done.has(JSON.stringify(r))) });
  }

  private append(range: string, values: Row[]): Promise<unknown> {
    const url = `${SHEETS}/${this.session()!.fileId}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS&fields=spreadsheetId`;
    return this.google.request(url, 'POST', { values });
  }

  /**
   * Puts the monthly expenses of new months in the sheet. Any family member's device may do it.
   * Only right after reading the sheet, and never kept for later: an old copy could undo someone's change.
   */
  private async addBills(): Promise<boolean> {
    const { ids } = this.data();
    const admin = this.members().find((m) => m.admin);
    const rows = this.settings().bills.flatMap((b) =>
      dueMonths(b, this.store.currentKey)
        .filter((ym) => !ids.has(billExpenseId(b, ym)))
        .map((ym) => {
          const e = { id: 0, docId: billExpenseId(b, ym), date: billDate(b, ym), cat: b.cat, amount: b.amount, note: b.name, by: admin?.email, byName: admin?.name };
          return expenseRow(e, 'save', this.email());
        }),
    );
    if (rows.length) await this.append('Data!A1:K1', rows);
    return rows.length > 0;
  }

  /** Reads only the rows added since last time, or everything the first time after opening. */
  private async readSheet(): Promise<void> {
    const known = this.cache().data;
    const last = this.readAll ? undefined : known.at(-1);
    // Row 1 is the header, so the last known row is number known.length + 1.
    const from = last ? known.length + 1 : 2;
    const params = new URLSearchParams([
      ['ranges', last ? `Data!A${from}:K` : 'Data!A1:K'],
      ['ranges', 'Settings!A1:C'],
      ['valueRenderOption', 'UNFORMATTED_VALUE'],
      ['fields', 'valueRanges(values)'],
    ]);
    const sent = this.sent();
    const answer = await this.google.request<{ valueRanges: { values?: Cell[][] }[] }>(`${SHEETS}/${this.session()!.fileId}/values:batchGet?${params}`);
    const [data, settings] = answer.valueRanges.map((v) => v.values ?? []);
    if (last && JSON.stringify(data[0]) !== JSON.stringify(last)) {
      this.readAll = true; // someone changed rows by hand
      return this.readSheet();
    }
    this.readAll = false;
    const cache = { data: [...(last ? known : []), ...data.slice(1)], settings: settings.slice(1) };
    if (data.length > 1 || !last || JSON.stringify(cache.settings) !== JSON.stringify(this.cache().settings)) {
      this.cache.set(cache);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
      } catch {
        // No space: the app still works, but needs internet when it opens.
      }
    }
    if (sent !== NOTHING) this.sent.set(NOTHING);
  }

  /** Leaves the family on this device if the sheet is gone or the admin removed this person. */
  private async checkFile(id: string): Promise<void> {
    const file = await this.getFile(id);
    if (file && !file.trashed) {
      if (!!file.ownedByMe !== !!this.session()?.admin) this.saveSession({ ...this.session()!, admin: !!file.ownedByMe });
      return;
    }
    const session = this.session()!;
    this.logOutKeepingLogin();
    this.saveSession({ email: session.email, name: session.name });
    this.notice.set(
      file?.trashed || session.admin
        ? 'The family sheet was deleted. The admin can bring it back from the bin in Google Drive.'
        : 'You no longer have access to this family. Ask the admin to invite you again.',
    );
    this.status.set('noFamily');
    throw new GoogleError(404, this.notice());
  }

  private logOutKeepingLogin(): void {
    const token = localStorage.getItem('fbt1-gs-token');
    const invite = this.invite();
    this.logOut();
    if (token) this.google.restore(token);
    if (invite) this.saveInvite(invite);
  }

  private failed(err: unknown): void {
    const status = err instanceof GoogleError ? err.status : -1;
    if (this.status() === 'ready') {
      if (status === 401) this.loginEnded.set(true);
      else if (status === 0) this.offline.set(true);
      // Too many requests, or Google is busy: the next check tries again.
      else if (status !== 429 && status < 500) this.notice.set(friendlyError(err));
      return;
    }
    if (status === 404) return; // already explained
    if (status === 401) return this.status.set('signedOut');
    this.notice.set(friendlyError(err));
    this.status.set('failed');
  }

  // ── Invite link: #family=<sheet id> ───────────────────────────────────────
  private readInviteLink(): void {
    const id = /^#family=([\w-]{10,})$/.exec(location.hash)?.[1];
    if (!id) return;
    history.replaceState(null, '', location.pathname);
    this.saveInvite(id);
    this.useAlone(false);
  }

  private saveInvite(id: string): void {
    localStorage.setItem(INVITE_KEY, id);
    this.invite.set(id);
  }

  clearInvite(): void {
    localStorage.removeItem(INVITE_KEY);
    this.invite.set('');
  }
}

export function friendlyError(err: unknown): string {
  const e = err as GoogleError;
  if (e.status === 429) return 'Too many requests at once. Please wait a minute.';
  if (/has not been used in project|is disabled/i.test(e.message)) return 'The app setup is not finished: turn on the Google Drive API and the Google Sheets API in the Google project.';
  return e.message || 'Something went wrong. Please try again.';
}
