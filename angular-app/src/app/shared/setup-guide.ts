import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import rules from '../../../firestore.rules';
import { FamilyService } from '../core/family.service';
import { missingSettings, parseConfig } from '../core/invite';
import { ToastService } from '../core/toast.service';

const STEP_KEY = 'fbt1-setup-step';
const CONSOLE = 'https://console.firebase.google.com';

/** Guided setup for the family admin: one Firebase task at a time, remembered if they leave and come back. */
@Component({
  selector: 'app-setup-guide',
  imports: [FormsModule],
  template: `
    <div class="card">
      <div class="card-header">🏠 Create a family</div>
      <div class="card-body about-text">
        @if (step() === 0) {
          <p>Your family's data is kept in <b>your own</b> database at Google, called Firebase. This guide takes you through it one step at a time.</p>
          <p><b>Before you start</b></p>
          <ul>
            <li>Only <b>one person</b> does this, <b>once</b>. That person becomes the admin. Everyone else only needs an invite.</li>
            <li>Use a <b>computer</b> if you can. The Firebase pages are hard to use on a phone.</li>
            <li>You need a <b>Google account</b>, such as Gmail.</li>
            <li>It is <b>free</b>. If Firebase asks you to upgrade or add a card, you don't need to.</li>
          </ul>
          <p>You can stop at any time. This page remembers your step.</p>
          <button class="btn btn-primary family-btn" (click)="go(1)">Start setup</button>
        } @else {
          <div class="setup-progress">Step {{ step() }} of {{ titles.length }}</div>
          <div class="bar-track"><div class="bar-fill" [style.width.%]="(step() / titles.length) * 100" style="background: var(--accent)"></div></div>
          <h2 class="setup-title">{{ titles[step() - 1] }}</h2>

          @switch (step()) {
            @case (1) {
              <p>A project is the container for your family's database.</p>
              <a class="btn btn-outline setup-link" [href]="links.home" target="_blank" rel="noopener">Open Firebase ↗</a>
              <ol>
                <li>Sign in with your Google account.</li>
                <li>Click <b>Create a project</b>. It may also be called <b>Add project</b>.</li>
                <li>Type a name, for example <code>family-budget</code>. Accept the terms if asked, then click <b>Continue</b>.</li>
                <li>If it asks about <b>Google Analytics</b>, turn it <b>off</b>. You don't need it.</li>
                <li>Click <b>Create project</b>. Wait until it is ready, then click <b>Continue</b>.</li>
              </ol>
              <div class="setup-check">✅ <b>It worked if</b> you see a page with your project's name at the top.</div>
            }
            @case (2) {
              <p>This lets each family member sign in with their own Google account, or with an email and password.</p>
              <a class="btn btn-outline setup-link" [href]="links.auth" target="_blank" rel="noopener">Open sign-in settings ↗</a>
              <ol>
                <li>If Firebase asks, choose the project you just made.</li>
                <li>If you see <b>Get started</b>, click it.</li>
                <li>Open the <b>Sign-in method</b> tab.</li>
                <li><b>Email:</b> click <b>Email/Password</b>. Turn on the <b>first</b> switch, leave <b>Email link</b> off, and click <b>Save</b>.</li>
                <li><b>Google:</b> click <b>Add new provider</b>, then <b>Google</b>. Turn on <b>Enable</b>, choose your email as the <b>support email</b>, and click <b>Save</b>.</li>
                <li><b>Allow this app:</b> open the <b>Settings</b> tab, then <b>Authorized domains</b>. Click <b>Add domain</b>, enter the address below and click <b>Add</b>.
                  <button class="btn btn-green family-btn" (click)="copyDomain()">📋 Copy {{ domain }}</button>
                </li>
              </ol>
              <div class="setup-check">✅ <b>It worked if</b> the list shows <b>Email/Password</b> and <b>Google</b> as <b>Enabled</b>, and the domain list shows <b>{{ domain }}</b>.</div>
              <p class="setup-help"><b>Can't find it?</b> In the left menu, look for <b>Authentication</b>, under <b>Security</b> or <b>Build</b>.</p>
            }
            @case (3) {
              <p>This is where your expenses and budgets are stored.</p>
              <a class="btn btn-outline setup-link" [href]="links.db" target="_blank" rel="noopener">Open Firestore ↗</a>
              <ol>
                <li>Click <b>Create database</b>. It may also be called <b>Add database</b>.</li>
                <li>If it asks for an edition, choose <b>Standard edition</b> and click <b>Next</b>.</li>
                <li><b>Database ID:</b> leave it as <code>(default)</code>. Don't type your own name.</li>
                <li><b>Location:</b> choose the one closest to you, for example Frankfurt in Germany or Mumbai in India. Click <b>Next</b>.</li>
                <li><b>Security rules:</b> choose <b>Start in production mode</b>.</li>
                <li>Click <b>Create</b> and wait. It can take a minute.</li>
              </ol>
              <div class="setup-warn">⚠️ <b>Three things to get right</b>
                <ul>
                  <li>Choose <b>Firestore</b>, not <b>Realtime Database</b>. They are close together in the menu.</li>
                  <li>The ID must be <code>(default)</code>, or this app can't find the database.</li>
                  <li>The location <b>can't be changed later</b>.</li>
                </ul>
              </div>
              <div class="setup-check">✅ <b>It worked if</b> you see an empty database with tabs such as <b>Data</b> and <b>Rules</b>.</div>
              <p class="setup-help"><b>Can't find it?</b> In the left menu, look for <b>Firestore</b>, under <b>Databases &amp; Storage</b> or <b>Build</b>.</p>
            }
            @case (4) {
              <p>The rules decide who can see your data. <b>They keep strangers out, so don't skip or change them.</b></p>
              <ol>
                <li>Copy the rules with this button:
                  <button class="btn btn-green family-btn" (click)="copyRules()">📋 Copy security rules</button>
                </li>
                <li>Open the rules page:
                  <a class="btn btn-outline setup-link family-btn" [href]="links.rules" target="_blank" rel="noopener">Open the Rules tab ↗</a>
                </li>
                <li>Click inside the box with the text. Select <b>all</b> of it (<code>Ctrl+A</code>, or <code>Cmd+A</code> on a Mac) and delete it.</li>
                <li>Paste the copied rules (<code>Ctrl+V</code> or <code>Cmd+V</code>).</li>
                <li>Click <b>Publish</b>.</li>
              </ol>
              <div class="setup-check">✅ <b>It worked if</b> the first line is <code>rules_version = '2';</code>, no error is shown and the <b>Publish</b> button is gone or grey.</div>
              <details class="setup-help"><summary>Copy button not working? Show the rules</summary>
                <textarea class="form-input family-config" readonly aria-label="Security rules" [value]="rules"></textarea>
              </details>
            }
            @case (5) {
              <p>The settings tell this app which database is yours.</p>
              <a class="btn btn-outline setup-link" [href]="links.settings" target="_blank" rel="noopener">Open project settings ↗</a>
              <ol>
                <li>Stay on the <b>General</b> tab and scroll down to <b>Your apps</b>.</li>
                <li>Click the web icon, <code>&lt;/&gt;</code>.</li>
                <li>Type a nickname, for example <code>budget</code>. Leave <b>Firebase Hosting</b> unticked.</li>
                <li>Click <b>Register app</b>.</li>
                <li>Firebase shows some code. Copy the part from <code>const firebaseConfig = &#123;</code> to <code>&#125;;</code>. Copying more is fine.</li>
                <li>Paste it here:
                  <textarea class="form-input family-config" aria-label="Firebase settings" spellcheck="false" [placeholder]="example" [ngModel]="configText()" (ngModelChange)="configText.set($event)"></textarea>
                </li>
              </ol>
              @if (config(); as c) {
                <div class="setup-check" role="status">✅ Settings found for project <b>{{ c.projectId }}</b>.</div>
              } @else if (configText().trim()) {
                <div class="setup-warn" role="status">⚠️ Not complete yet. Missing: <b>{{ missing() }}</b>. Copy the whole block again.</div>
              }
              <p class="setup-help"><b>Already registered the app?</b> Open project settings again. The code is under <b>Your apps</b>, with <b>Config</b> selected.</p>
              <p class="setup-help">After you connect, you sign in with Google or email and enter your name. Then you can invite your family.</p>
            }
          }

          <div class="btn-row setup-nav">
            <button class="btn btn-outline" (click)="go(step() - 1)">← Back</button>
            @if (step() < titles.length) {
              <button class="btn btn-primary" (click)="go(step() + 1)">Done, next →</button>
            } @else {
              <button class="btn btn-green" (click)="connect()" [disabled]="!config()">Connect</button>
            }
          </div>
        }
      </div>
    </div>
  `,
})
export class SetupGuide {
  private readonly family = inject(FamilyService);
  private readonly toast = inject(ToastService);

  protected readonly rules = rules;
  protected readonly domain = location.hostname;
  protected readonly titles = ['Create your project', 'Turn on sign-in', 'Create the database', 'Add the security rules', 'Connect this app'];
  // "_" makes Firebase ask which project to open.
  protected readonly links = {
    home: CONSOLE,
    auth: `${CONSOLE}/project/_/authentication/providers`,
    db: `${CONSOLE}/project/_/firestore`,
    rules: `${CONSOLE}/project/_/firestore/rules`,
    settings: `${CONSOLE}/project/_/settings/general`,
  };
  protected readonly example = 'const firebaseConfig = {\n  apiKey: "…",\n  authDomain: "…",\n  projectId: "…",\n  appId: "…"\n};';

  /** 0 is the introduction. */
  protected readonly step = signal(savedSetupStep());
  protected readonly configText = signal('');
  protected readonly config = computed(() => parseConfig(this.configText()));
  protected readonly missing = computed(() => missingSettings(this.configText()).join(', '));

  protected go(step: number): void {
    this.step.set(step);
    localStorage.setItem(STEP_KEY, String(step));
    document.querySelector('app-setup-guide')?.scrollIntoView({ block: 'start' });
  }

  protected copyRules(): Promise<void> {
    return this.copy(this.rules, 'Rules copied ✓', 'Copy failed. Open "Show the rules" below.');
  }

  protected copyDomain(): Promise<void> {
    return this.copy(this.domain, 'Address copied ✓', 'Copy failed. Type it by hand.');
  }

  private async copy(text: string, done: string, failed: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.toast.show(done);
    } catch {
      this.toast.show(failed, 'err');
    }
  }

  protected connect(): void {
    const config = this.config();
    if (!config) return;
    localStorage.removeItem(STEP_KEY);
    void this.family.connect(config);
  }
}

/** The step the person was on, 0 to 5. */
export function savedSetupStep(): number {
  const n = Number(localStorage.getItem(STEP_KEY));
  return Number.isInteger(n) && n >= 0 && n <= 5 ? n : 0;
}
