import { Component, inject } from '@angular/core';
import { CurrencyService } from '../core/currency.service';

/** In-app guide: what the app does and how to use every part of it. */
@Component({
  selector: 'app-about-page',
  template: `
    <div class="about-hero">
      <div class="about-logo">📊</div>
      <div>
        <div class="about-title">Family Budget</div>
        <div class="about-sub">Plan your month, log what you spend, see where your money goes.</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">⚡ Quick start</div>
      <div class="card-body about-text">
        <ol>
          <li><b>Budget tab:</b> enter your total monthly budget and limits for the categories you care about. Tap <b>💾 Save Budgets</b>.</li>
          <li><b>Monthly expenses:</b> on the Budget tab, add rent, electricity, insurance and subscriptions <b>once</b>. The app adds them every month, so you don't have to.</li>
          <li><b>Log tab:</b> every time you spend money, add it: date, category, amount and an optional note.</li>
          <li><b>Summary tab:</b> check how much you have spent, what is left, and which categories use the most.</li>
        </ol>
        <p>That's it. Next month your budget is filled in for you automatically.</p>
      </div>
    </div>

    <div class="about-hint">Tap a topic below to read more.</div>

    <details class="card about-section">
      <summary>⚙️ Budget tab</summary>
      <div class="about-text">
        <ul>
          <li><b>Total Monthly Budget</b> is how much you plan to spend in the whole month. It is <b>required</b> and must be more than 0; the app won't save your budgets without it.</li>
          <li><b>Category Limits</b> are optional limits per category, for example {{ cur.formatWhole(300) }} for Food. Leave a category empty if you don't want a limit.</li>
          <li>Tap <b>💾 Save Budgets</b> to keep your changes. Nothing is saved until you tap it.</li>
          <li><b>Budgets carry over.</b> A new month uses the latest budget you saved, so you never type it twice. A blue note says <i>"Budget carried over from …"</i>. To change it, edit the numbers and save; the new budget applies from this month on.</li>
          <li>Budgets of <b>past months are locked</b>, so your history stays as it was.</li>
        </ul>
      </div>
    </details>

    <details class="card about-section">
      <summary>🏷️ Your own categories</summary>
      <div class="about-text">
        <ul>
          <li>The app comes with 8 categories: Housing, Food, Transport, Health, Entertainment, Clothing, Savings and Other.</li>
          <li><b>Add your own:</b> on the Budget tab, scroll to <i>Add your own category</i>, type a name (for example "Kids"), pick an emoji if you like, and tap <b>Add</b>. It appears straight away in the Log, Summary and exports.</li>
          <li><b>Remove one:</b> tap the <b>✕</b> next to it on the Budget tab. It disappears from this month onward. Earlier months keep it, together with their expenses.</li>
          <li>If this month already has expenses in that category, the app asks you to move them to another category or delete them first.</li>
          <li>To use a removed category again, add it again with the same name.</li>
          <li>The 8 built-in categories can't be removed.</li>
        </ul>
      </div>
    </details>

    <details class="card about-section">
      <summary>🔁 Monthly expenses — rent, bills, subscriptions</summary>
      <div class="about-text">
        <ul>
          <li><b>Enter them once, not every month.</b> This is for costs that come back every month, such as rent, electricity, insurance and subscriptions.</li>
          <li><b>Add one:</b> on the Budget tab, scroll to <i>Monthly expenses</i> and tap <b>+ Add a monthly expense</b>. Enter the name, category, amount and day of the month.</li>
          <li><b>Start:</b> if this month's payment is already in your Log, choose <b>Next month</b>. Otherwise it is counted twice.</li>
          <li>When a new month starts, the app puts them all in the Log the first time it is opened. So <b>what is left of your budget is right from day one</b>. The date is the day you chose.</li>
          <li><b>The amount is different this month?</b> Edit the expense in the Log. Next month uses the normal amount again.</li>
          <li><b>The price went up for good?</b> Tap <b>Change</b> on the Budget tab. It counts from next month.</li>
          <li><b>Not needed any more?</b> Tap <b>✕</b>. What is already in the log stays.</li>
          <li><b>Skip one month?</b> Delete it in the Log. It comes back next month.</li>
          <li>In a family, only the admin can add, change or stop them. Everyone can see the list.</li>
          <li>Paid once a year or every three months? Add those by hand in the Log when they are due.</li>
        </ul>
      </div>
    </details>

    <details class="card about-section">
      <summary>🧾 Log tab — adding expenses</summary>
      <div class="about-text">
        <ul>
          <li>Pick the <b>date</b> (today is filled in), the <b>category</b>, the <b>amount</b> and, if you like, a <b>note</b> such as "Groceries". Then tap <b>+ Add Expense</b>.</li>
          <li>The <b>Expense Log</b> below lists everything for the month, newest first.</li>
        </ul>
        <p class="about-subhead">🧮 The amount box is a calculator</p>
        <ul>
          <li>You can add and subtract while you type:
            <div class="about-examples">
              <span><code>12.50</code> → {{ cur.format(12.5) }}</span>
              <span><code>2.03+3.56</code> → {{ cur.format(5.59) }}</span>
              <span><code>45.20-5</code> → {{ cur.format(40.2) }}</span>
            </div>
          </li>
          <li>Phone number keypads have no + or − key, so use the <b>+</b> and <b>−</b> buttons next to the box.</li>
          <li>The result shows under the box (for example <b>= {{ cur.format(5.59) }}</b>) before you save. A comma also works as a decimal point (<code>3,50</code>).</li>
          <li>What you typed is kept next to the expense (for example "· 2.03+3.56"), so you can see how the amount was made up.</li>
        </ul>
      </div>
    </details>

    <details class="card about-section">
      <summary>✏️ Edit or delete an expense</summary>
      <div class="about-text">
        <ul>
          <li>Tap <b>✏️ Edit</b> on any expense, in the Log tab or in the Summary list.</li>
          <li>Change the date, category, amount (the calculator works here too) or note, then tap <b>Save</b>.</li>
          <li>To remove it, tap <b>🗑 Delete expense</b> and confirm.</li>
        </ul>
      </div>
    </details>

    <details class="card about-section">
      <summary>📅 Past months</summary>
      <div class="about-text">
        <ul>
          <li>Use the <b>←</b> arrow at the top to go back to an earlier month, and <b>→</b> to come forward again. An orange <b>PAST</b> label shows when you are not on the current month.</li>
          <li><b>Forgot to log something?</b> Go to that month, open the Log tab and add it. A blue note confirms which month you are adding to, and the date can only be inside that month.</li>
          <li>You can also edit or delete expenses of past months.</li>
          <li>The budget of a past month is locked and can't be changed.</li>
        </ul>
      </div>
    </details>

    <details class="card about-section">
      <summary>📈 Summary tab</summary>
      <div class="about-text">
        <ul>
          <li>The top card shows <b>Total Spent</b> against your <b>Budget</b>, how much is left, and a bar that turns <span class="dot-green">green</span>, <span class="dot-amber">orange</span> or <span class="dot-red">red</span> as you use your budget.</li>
          <li>A message warns you when you reach <b>85%</b> of your budget, and when you go <b>over</b> it.</li>
          <li>The <b>pie chart</b> shows how your spending splits between categories.</li>
          <li><b>By Category</b> shows each category against its limit. An <b>OVER</b> label marks a category past its limit.</li>
          <li><b>Tap a category</b> to see every expense in it this month, with the total and how much of its limit is left. Tap it again to close.</li>
        </ul>
      </div>
    </details>

    <details class="card about-section">
      <summary>📤 Export and share</summary>
      <div class="about-text">
        <ul>
          <li>At the bottom of the Log tab:</li>
          <li><b>⬇ PDF</b> downloads a report of the month: totals, each category against its limit, and every expense.</li>
          <li><b>📋 Copy</b> copies the same information as text, ready to paste into a message or a note.</li>
        </ul>
      </div>
    </details>

    <details class="card about-section">
      <summary>💱 Currency</summary>
      <div class="about-text">
        <ul>
          <li>The app picks the currency of your phone's region the first time you open it, for example ₹ in India, € in Germany or $ in the US.</li>
          <li>To change it, go to the Budget tab and choose from the <b>💱 Currency</b> list at the bottom. It's used on every screen and in the PDF and copied text.</li>
          <li>Amounts are shown in your phone's number style, for example ₹1,23,456.00 in India or 1.234,56 € in Germany.</li>
          <li><b>Changing the currency does not convert amounts.</b> 500 stays 500, only the symbol changes. Pick your currency before you start.</li>
          <li>In the PDF, currencies whose symbol the PDF can't draw are shown by their code, for example <code>INR 1,234.00</code>.</li>
        </ul>
      </div>
    </details>

    <details class="card about-section">
      <summary>📱 Install on your phone</summary>
      <div class="about-text">
        <ul>
          <li><b>Android (Chrome):</b> tap the ⋮ menu → <b>Add to Home screen</b> or <b>Install app</b>.</li>
          <li><b>iPhone (Safari):</b> tap <b>Share</b> → <b>Add to Home Screen</b>.</li>
          <li>Once installed it opens like a normal app and also works <b>without internet</b>.</li>
        </ul>
      </div>
    </details>

    <details class="card about-section">
      <summary>👨‍👩‍👧 Share with your family</summary>
      <div class="about-text">
        <ul>
          <li>Sharing is optional. One person, the <b>admin</b>, logs in with Google and taps <b>Create family</b>. The app makes one Google sheet in the admin's Drive.</li>
          <li>The admin enters each person's <b>Google email</b> and sends them the link by email or WhatsApp. They open it, log in and select the family sheet once.</li>
          <li><b>Laptop, tablet or new phone?</b> Open the app and log in with the same Google account. Nothing else is needed.</li>
          <li><b>Everyone</b> can add, edit and delete all expenses. <b>Only the admin</b> can change budgets, monthly expenses, categories, the currency and who is in the family.</li>
          <li>Changes of others appear within about 20 seconds. Without internet, yours are kept on this device and sent the next time the app is open and online.</li>
          <li><b>Make changes in the app, not in the sheet.</b> Do not rename its tabs or move its columns.</li>
          <li><b>Logging out</b> does not delete anything in the sheet. Log in again to see it.</li>
        </ul>
      </div>
    </details>

    <details class="card about-section about-warning">
      <summary>🔒 Your data — please read</summary>
      <div class="about-text">
        <ul>
          <li><b>If you use a family:</b> the shared data is kept in a Google sheet in the admin's Drive. Everyone in the family can open it. A copy stays on this device until you log out.</li>
          <li>The developer of the app can't see your data. Read the <a href="privacy.html">privacy policy</a>.</li>
          <li><b>If you don't:</b> everything is saved <b>only on this device, in this browser</b>. Nothing is sent to a server. The next two points apply to you.</li>
          <li>Data is <b>not shared</b> between your phone and your computer, or between two browsers on the same phone.</li>
          <li><b>Clearing your browser data, or uninstalling the browser, deletes all your budgets and expenses.</b> Export a PDF regularly if your history matters to you.</li>
        </ul>
      </div>
    </details>

    <details class="card about-section">
      <summary>❓ Questions and fixes</summary>
      <div class="about-text">
        <p class="about-q">The app looks old or a new feature is missing.</p>
        <p>Close the app fully and open it again. If it still looks old, reload the page once.</p>
        <p class="about-q">The amount box says "Use numbers with + or − only".</p>
        <p>Only numbers, <code>+</code>, <code>−</code> and a decimal point or comma are allowed. Remove any other character, or a + or − at the end.</p>
        <p class="about-q">I can't remove a category.</p>
        <p>This month has expenses in it. Edit them to another category, or delete them, then tap ✕ again.</p>
        <p class="about-q">Save Budgets says "Total monthly budget is required".</p>
        <p>Enter a total monthly budget greater than 0 at the top of the Budget tab, then save again.</p>
        <p class="about-q">I can't change last month's budget.</p>
        <p>Past budgets are locked on purpose. You can still add, edit and delete their expenses.</p>
        <p class="about-q">My budget changed by itself this month.</p>
        <p>It was carried over from the last month you saved a budget. Edit and save to set a new one.</p>
      </div>
    </details>

  `,
})
export class AboutPage {
  protected readonly cur = inject(CurrencyService);
}
