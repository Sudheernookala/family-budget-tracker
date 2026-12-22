# Budget Tracker (Angular) — developer notes

For what the app does and how to use it, see the [main README](../README.md).

The Family Budget app.
It uses its own browser storage (`fbt1`), separate from the personal Budget Tracker (`bgt3`).

## Features
- **Budget** – total + per-category limits. A month without its own budget automatically
  uses the most recent earlier month's budget ("carried over"). Saving sets a new budget from that month on.
- **Log** – amounts can be calculations: `2.03+3.56` → €5.59, `45.20-5` → €40.20.
  Use the **+ / −** buttons next to the amount box (phone number keypads don't have them).
- **Edit** – tap ✏️ Edit on any expense (Log tab or Summary drill-down) to change date,
  category, amount or note, or delete it.
- **Custom categories** – add your own (name + optional emoji) on the Budget tab.
  They appear automatically in the expense form, budgets, Summary and exports.
  Removing one (✕ on the Budget tab) hides it from the current month onward; earlier months keep it.
  Refused only if the current month has expenses in it.
- **Summary** – tap a category (bar or legend) to see all its expenses for the month.
- Export to PDF / copy as text. Installable as an app (PWA), works offline.
- Past months: expenses can be added, edited and deleted; the budget is read-only.

## Develop
```bash
npm install
npm start               # http://localhost:4200
npx ng test --watch=false
npx ng build --base-href /family-budget-tracker/
```

## Family sharing
- `src/app/core/google.ts` does the Google login and requests. `google-config.ts` receives the app's Google ID while building (see [`GOOGLE-SETUP.md`](../GOOGLE-SETUP.md)).
- `src/app/core/sheet-data.ts` describes how the family sheet is organised.
- `src/app/core/family.service.ts` finds the family's sheet, keeps it in step with this device and feeds `BudgetStore`.

## Deploy
GitHub builds and publishes the app when `main` changes. The built files are not kept in the repository.

To build it yourself:

```bash
GOOGLE_CLIENT_ID=... GOOGLE_API_KEY=... npm run build:site
```

**Never write these values in a file of this repository.** GitHub takes them from the repository's Secrets.
