import { Injectable, computed, effect, inject, signal } from '@angular/core';
import type { FirebaseApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import { BudgetStore, SharedBackend } from './budget.store';
import { CurrencyService } from './currency.service';
import { DEFAULT_FAMILY } from './default-family';
import { FirebaseConfig, Invite, makeInviteLink, newInviteCode, parseConfig, parseInvite } from './invite';
import { Category, Expense, MonthData } from './models';
import { ToastService } from './toast.service';

const CONNECTION_KEY = 'fbt1-family';
const NOTICE_KEY = 'fbt1-notice';
const ALONE_KEY = 'fbt1-alone';
const INVITE_DAYS = 7;

interface Connection {
  config: FirebaseConfig;
  /** Unused invite code, until this person has joined. */
  code?: string;
  /** True once this device has opened the family. From then on, device-only data is never shown in its place. */
  member?: boolean;
  /** The family exists, but nobody is signed in here: after signing out, or on a new device. */
  known?: boolean;
}

export interface Member {
  uid: string;
  name: string;
}

/**
 * off: not sharing · connecting: starting up · signedOut: needs to sign in ·
 * noFamily: signed in, but has not created or joined the family · ready: sharing · failed: could not start
 */
export type FamilyStatus = 'off' | 'connecting' | 'signedOut' | 'noFamily' | 'ready' | 'failed';

function loadConnection(): Connection | null {
  try {
    const saved: Connection | null = JSON.parse(localStorage.getItem(CONNECTION_KEY) || 'null');
    if (saved) return saved;
  } catch {
    // Unreadable: treat it as not connected.
  }
  const alone = localStorage.getItem(ALONE_KEY) === '1';
  return DEFAULT_FAMILY && !alone ? { config: DEFAULT_FAMILY, known: true } : null;
}

type Fb = typeof import('./firebase');

/** Connects the app to the family's own Firebase project and keeps the shared data in step. */
@Injectable({ providedIn: 'root' })
export class FamilyService {
  private readonly store = inject(BudgetStore);
  private readonly cur = inject(CurrencyService);
  private readonly toast = inject(ToastService);

  readonly connection = signal<Connection | null>(loadConnection());
  readonly status = signal<FamilyStatus>('off');
  /** Connecting for more than 10 seconds: time to tell the user what to check. */
  readonly slow = signal(false);
  readonly email = signal('');
  /** Name from the Google account, to fill in the name box. */
  readonly accountName = signal('');
  readonly uid = signal('');
  readonly ownerUid = signal('');
  readonly members = signal<Member[]>([]);
  readonly notice = signal('');
  readonly isOwner = computed(() => !!this.uid() && this.uid() === this.ownerUid());
  /** Opens the family on another device of someone who is already in it. Not a secret: signing in is still needed. */
  readonly deviceLink = computed(() => {
    const c = this.connection();
    return c ? makeInviteLink(appAddress(), { config: c.config }) : '';
  });
  /** Connected to the family that is built into the app. */
  readonly isDefault = computed(() => !!DEFAULT_FAMILY && this.connection()?.config.projectId === DEFAULT_FAMILY.projectId);
  readonly invited = computed(() => !!this.connection()?.code);
  /** The person chose to use the app on this device only. */
  readonly alone = signal(localStorage.getItem(ALONE_KEY) === '1');
  /** Show the login page instead of the app. Nothing can be saved in the wrong place meanwhile. */
  readonly needsLogin = computed(() => this.status() !== 'ready' && (!!this.connection() || !this.alone()));
  /** True right after creating the family, to open the admin page first. */
  readonly justCreated = signal(false);

  private fb!: Fb;
  private app!: FirebaseApp;
  private auth!: Auth;
  private db!: Firestore;
  private stops: (() => void)[] = [];
  private stopMe?: () => void;
  private leaving = false;
  private readonly months = signal<Record<string, Omit<MonthData, 'expenses'>>>({});
  private readonly monthExpenses = signal<{ ym: string; list: Expense[] }>({ ym: '', list: [] });

  constructor() {
    this.notice.set(sessionStorage.getItem(NOTICE_KEY) ?? '');
    sessionStorage.removeItem(NOTICE_KEY);
    this.readInviteFromAddress();
    window.addEventListener('hashchange', () => this.readInviteFromAddress());
    if (this.connection() && this.status() === 'off') void this.start();

    // Hand the shared data to the store in the shape it already uses.
    effect(() => {
      const state: Record<string, MonthData> = {};
      for (const [ym, m] of Object.entries(this.months())) state[ym] = { ...m, expenses: [] };
      const { ym, list } = this.monthExpenses();
      if (ym) state[ym] = { ...(state[ym] ?? { totalBudget: 0, catBudgets: {}, budgetSet: false }), expenses: list };
      this.store.sharedState.set(state);
    });
    effect((onCleanup) => {
      this.slow.set(false);
      if (this.status() !== 'connecting') return;
      const timer = setTimeout(() => this.slow.set(true), 10000);
      onCleanup(() => clearTimeout(timer));
    });
    // Only listen to the month on screen. That keeps a family inside Firebase's free daily limit.
    effect((onCleanup) => {
      const ym = this.store.viewKey();
      if (this.status() === 'ready') onCleanup(this.listenToMonth(ym));
    });
  }

  // ── Connecting ─────────────────────────────────────────────────────────────
  /** Owner: use this Firebase project. */
  connect(config: FirebaseConfig): Promise<void> {
    const started = this.status() !== 'off';
    this.saveConnection({ config });
    if (started) location.reload(); // Firebase can be started only once per page
    return started ? Promise.resolve() : this.start();
  }

  useAlone(on: boolean): void {
    if (on) localStorage.setItem(ALONE_KEY, '1');
    else localStorage.removeItem(ALONE_KEY);
    this.alone.set(on);
    if (!on && DEFAULT_FAMILY) location.reload();
  }

  /** Accepts an invite link, a device link or a pasted firebaseConfig. Returns an error message, or null if it worked. */
  useLink(text: string): string | null {
    const config = parseConfig(text);
    const invite = parseInvite(text) ?? (config ? { config } : null);
    if (!invite) return 'This link is not complete. Copy the whole link again.';
    return this.acceptInvite(invite);
  }

  private acceptInvite({ config, code }: Invite): string | null {
    const now = this.connection();
    if (now?.member) {
      if (!code && now.config.projectId === config.projectId) return null; // already open here
      return 'This device is already in another family. Log out and choose "Use a different family" first.';
    }
    this.saveConnection(code ? { config, code } : { config, known: true });
    // Firebase can be started only once per page, so switching projects needs a fresh page.
    if (now && this.status() !== 'off') location.reload();
    else void this.start();
    return null;
  }

  private readInviteFromAddress(): void {
    if (!location.hash.startsWith('#join=')) return;
    const text = location.hash;
    history.replaceState(null, '', location.pathname + location.search);
    const err = this.useLink(text);
    if (err) this.notice.set(err);
  }

  private saveConnection(c: Connection | null): void {
    if (c) localStorage.setItem(CONNECTION_KEY, JSON.stringify(c));
    else localStorage.removeItem(CONNECTION_KEY);
    this.connection.set(c);
  }

  private async start(): Promise<void> {
    const config = this.connection()!.config;
    this.status.set('connecting');
    try {
      const fb = (this.fb = await import('./firebase'));
      this.app = fb.initializeApp(config);
      this.auth = fb.initializeAuth(this.app, {
        persistence: [fb.indexedDBLocalPersistence, fb.browserLocalPersistence],
        popupRedirectResolver: fb.browserPopupRedirectResolver,
      });
      this.db = fb.initializeFirestore(this.app, {
        localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }),
      });
      // "demo-" projects exist only in Firebase's local test tools.
      if (config.projectId.startsWith('demo-') && location.hostname === 'localhost') {
        fb.connectAuthEmulator(this.auth, 'http://localhost:9099', { disableWarnings: true });
        fb.connectFirestoreEmulator(this.db, 'localhost', 8080);
      }
      fb.onAuthStateChanged(this.auth, (user) => {
        if (this.leaving) return;
        this.stopListening();
        this.stopMe?.();
        this.uid.set(user?.uid ?? '');
        this.email.set(user?.email ?? '');
        this.accountName.set((user?.displayName ?? '').slice(0, 30));
        if (user) this.watchMembership(user.uid);
        else this.status.set('signedOut');
      });
    } catch (err) {
      console.error(err);
      this.status.set('failed');
    }
  }

  private watchMembership(uid: string): void {
    const { fb, db } = this;
    this.status.set('connecting');
    this.stopMe = fb.onSnapshot(
      fb.doc(db, 'members', uid),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.exists()) {
          // While joining, wait until the server has accepted it.
          if (!snap.metadata.hasPendingWrites && this.status() !== 'ready') this.openFamily();
        } else if (!snap.metadata.fromCache) {
          if (this.connection()?.member) void this.forget('The family admin has removed your access.');
          else this.status.set('noFamily');
        }
      },
      (err) => {
        console.error(err);
        this.notice.set(friendlyError(err));
        this.status.set('failed');
      },
    );
  }

  private openFamily(): void {
    const { fb, db } = this;
    this.saveConnection({ config: this.connection()!.config, member: true });
    const onError = (err: Error) => {
      console.error(err);
      if (!this.leaving) this.toast.show(friendlyError(err), 'err');
    };
    this.stops = [
      fb.onSnapshot(fb.doc(db, 'family', 'main'), (s) => {
        const d = s.data();
        if (!d) return;
        this.ownerUid.set(d['ownerUid']);
        this.cur.shared.set(d['currency']);
        this.store.sharedCats.set(d['cats']);
      }, onError),
      fb.onSnapshot(fb.collection(db, 'members'), (s) => {
        this.members.set(s.docs.map((d) => ({ uid: d.id, name: d.data()['name'] })).sort((a, b) => a.name.localeCompare(b.name)));
      }, onError),
      fb.onSnapshot(fb.collection(db, 'months'), (s) => {
        this.months.set(Object.fromEntries(s.docs.map((d) => [
          d.id, { totalBudget: d.data()['totalBudget'], catBudgets: d.data()['catBudgets'], budgetSet: true },
        ])));
      }, onError),
    ];
    this.store.shared.set(this.backend());
    this.status.set('ready');
    void navigator.storage?.persist?.(); // ask the browser not to clear the login by itself
    this.prepareIphoneInstall();
  }

  /**
   * On iPhone and iPad an installed app does not share the browser's data, so it would not know the family.
   * Without a manifest, "Add to Home Screen" saves the address as it is now, so put the device link in it.
   */
  private prepareIphoneInstall(): void {
    if (!('standalone' in navigator) || location.hash) return;
    document.querySelector('link[rel="manifest"]')?.remove();
    history.replaceState(null, '', new URL(this.deviceLink()).hash);
  }

  private listenToMonth(ym: string): () => void {
    const { fb, db } = this;
    this.store.loading.set(true);
    this.monthExpenses.set({ ym, list: [] });
    const q = fb.query(fb.collection(db, 'expenses'), fb.where('date', '>=', `${ym}-01`), fb.where('date', '<=', `${ym}-31`));
    return fb.onSnapshot(q, { includeMetadataChanges: true }, (s) => {
      this.monthExpenses.set({ ym, list: s.docs.map((d) => ({ ...(d.data() as Expense), docId: d.id })) });
      // An empty answer from this device's copy may only mean "not downloaded yet".
      this.store.loading.set(s.empty && s.metadata.fromCache);
    }, (err) => console.error(err));
  }

  private stopListening(): void {
    this.stops.forEach((stop) => stop());
    this.stops = [];
    this.store.shared.set(null);
  }

  // ── Account ────────────────────────────────────────────────────────────────
  async signIn(email: string, password: string, isNew: boolean): Promise<void> {
    if (isNew) await this.fb.createUserWithEmailAndPassword(this.auth, email, password);
    else await this.fb.signInWithEmailAndPassword(this.auth, email, password);
  }

  async signInWithGoogle(): Promise<void> {
    const google = new this.fb.GoogleAuthProvider();
    google.setCustomParameters({ prompt: 'select_account' }); // people may have several Google accounts
    await this.fb.signInWithPopup(this.auth, google);
  }

  /** Signed in with an account that is not in the family: go back and pick another one. */
  switchAccount(): Promise<void> {
    return this.fb.signOut(this.auth);
  }

  resetPassword(email: string): Promise<void> {
    return this.fb.sendPasswordResetEmail(this.auth, email);
  }

  /**
   * Signs out and removes the copy of the family's data from this device. It stays in the database
   * and is downloaded again at the next sign-in.
   */
  async signOut(): Promise<void> {
    const sent = await Promise.race([
      this.fb.waitForPendingWrites(this.db).then(() => true),
      new Promise<boolean>((r) => setTimeout(() => r(false), 4000)),
    ]);
    if (!sent) throw new Error('Some changes are not sent yet. Go online, wait a moment and try again.');
    await this.forget('', { config: this.connection()!.config, known: true });
  }

  private async forget(notice: string, keep: Connection | null = null): Promise<void> {
    this.leaving = true;
    this.stopListening();
    this.stopMe?.();
    try {
      await this.fb.signOut(this.auth);
      await this.fb.terminate(this.db);
      await this.fb.clearIndexedDbPersistence(this.db);
    } catch (err) {
      console.warn('Could not clear the saved copy', err); // e.g. the app is open in another tab
    }
    this.saveConnection(keep);
    if (!keep) history.replaceState(null, '', location.pathname);
    if (notice) sessionStorage.setItem(NOTICE_KEY, notice);
    location.reload();
  }

  /** Forget the connection: stop setting up, or stop using the family on this device after signing out. */
  cancel(): Promise<void> | void {
    if (this.auth && this.db) return this.forget('');
    this.saveConnection(null);
    location.reload();
  }

  // ── Family ─────────────────────────────────────────────────────────────────
  /** Creates the family with this person as owner. Optionally copies what is already on this device. */
  async createFamily(name: string, copyDeviceData: boolean): Promise<void> {
    const { fb, db } = this;
    const uid = this.uid();
    const batch = fb.writeBatch(db);
    batch.set(fb.doc(db, 'family', 'main'), {
      ownerUid: uid,
      currency: this.cur.code(),
      cats: copyDeviceData ? this.store.deviceData().cats : [],
    });
    batch.set(fb.doc(db, 'members', uid), { name });
    this.justCreated.set(true);
    await batch.commit();
    if (copyDeviceData) await this.copyDeviceData(uid, name);
  }

  private async copyDeviceData(uid: string, name: string): Promise<void> {
    const { fb, db } = this;
    const writes: [string, string, object][] = [];
    const { months, expenses } = this.store.deviceData();
    for (const m of months) writes.push(['months', m.ym, { totalBudget: m.totalBudget, catBudgets: m.catBudgets }]);
    for (const e of expenses) writes.push(['expenses', `${uid}-${e.id}`, this.toDoc(e, uid, name)]);
    for (let i = 0; i < writes.length; i += 400) {
      const batch = fb.writeBatch(db);
      writes.slice(i, i + 400).forEach(([col, id, data]) => batch.set(fb.doc(db, col, id), data));
      await batch.commit();
    }
  }

  async joinFamily(name: string): Promise<void> {
    const { fb, db } = this;
    const code = this.connection()!.code!;
    const batch = fb.writeBatch(db);
    batch.set(fb.doc(db, 'members', this.uid()), { name, invite: code });
    batch.delete(fb.doc(db, 'invites', code));
    await batch.commit();
  }

  /** Makes a link that lets one person join, once, within 7 days. */
  async createInvite(): Promise<string> {
    const { fb, db } = this;
    const code = newInviteCode();
    await fb.setDoc(fb.doc(db, 'invites', code), { expiresAt: fb.Timestamp.fromMillis(Date.now() + INVITE_DAYS * 86400000) });
    return makeInviteLink(appAddress(), { config: this.connection()!.config, code });
  }

  removeMember(uid: string): Promise<void> {
    return this.fb.deleteDoc(this.fb.doc(this.db, 'members', uid));
  }

  setCurrency(code: string): void {
    this.send(this.fb.updateDoc(this.fb.doc(this.db, 'family', 'main'), { currency: code }));
  }

  // ── Saving ─────────────────────────────────────────────────────────────────
  /** Offline, Firestore keeps the change and sends it later, so we never wait for the answer. */
  private send(write: Promise<void>): void {
    write.catch((err) => {
      console.error(err);
      this.toast.show(friendlyError(err), 'err');
    });
  }

  private toDoc(e: Omit<Expense, 'docId'>, by: string, byName: string): object {
    return { id: e.id, date: e.date, cat: e.cat, amount: e.amount, note: (e.note ?? '').slice(0, 500), by, byName, ...(e.expr ? { expr: e.expr.slice(0, 200) } : {}) };
  }

  private backend(): SharedBackend {
    const { fb, db } = this;
    return {
      canEditBudget: this.isOwner,
      saveBudget: (ym, b) => this.send(fb.setDoc(fb.doc(db, 'months', ym), { totalBudget: b.totalBudget, catBudgets: b.catBudgets })),
      saveCats: (cats: Category[]) => this.send(fb.updateDoc(fb.doc(db, 'family', 'main'), { cats })),
      addExpense: (e) => {
        const me = this.members().find((m) => m.uid === this.uid())?.name ?? '';
        this.send(fb.setDoc(fb.doc(fb.collection(db, 'expenses')), this.toDoc(e, this.uid(), me)));
      },
      updateExpense: (e) => this.send(fb.updateDoc(fb.doc(db, 'expenses', e.docId!), {
        date: e.date, cat: e.cat, amount: e.amount, note: e.note.slice(0, 500), expr: e.expr?.slice(0, 200) ?? fb.deleteField(),
      })),
      deleteExpense: (e) => this.send(fb.deleteDoc(fb.doc(db, 'expenses', e.docId!))),
    };
  }
}

function appAddress(): string {
  return new URL('.', document.baseURI).href;
}

/** Turns a Firebase error into something the user can act on. */
export function friendlyError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code ?? '';
  const known: Record<string, string> = {
    'auth/operation-not-allowed': 'This way to sign in is off. The family admin can turn it on in Firebase: Authentication, then Sign-in method.',
    'auth/configuration-not-found': 'Sign-in is not set up. The family admin can turn it on in Firebase: Authentication, then Sign-in method.',
    'auth/email-already-in-use': 'This email already has an account here. Choose "I have an account".',
    'auth/invalid-credential': 'Wrong email or password.',
    'auth/user-not-found': 'Wrong email or password.',
    'auth/wrong-password': 'Wrong email or password.',
    'auth/unauthorized-domain': `Google sign-in is not allowed for this address yet. In Firebase, open Authentication, Settings, Authorized domains, and add ${location.hostname}`,
    'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this page and try again.',
    'auth/popup-closed-by-user': 'The Google window was closed before you finished.',
    'auth/cancelled-popup-request': 'The Google window was closed before you finished.',
    'auth/operation-not-supported-in-this-environment': 'Google sign-in does not work here. Use email and password.',
    'auth/invalid-email': 'This email address is not valid.',
    'auth/weak-password': 'Use a password with at least 6 characters.',
    'auth/password-does-not-meet-requirements': 'This password is too weak. Use a longer one.',
    'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
    'auth/network-request-failed': 'No internet connection.',
    'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'Firebase does not accept these settings. Cancel, then copy them again.',
    'permission-denied': 'The family database refused this. You may not have access, or its security rules are not up to date.',
    'not-found': 'This was already deleted by someone else.',
    unavailable: 'No internet connection.',
  };
  return known[code] ?? (code ? `Something went wrong (${code}).` : (err as Error)?.message || 'Something went wrong.');
}
