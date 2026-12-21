// Checks who can do what in the family database. Run with: npm run test:rules (needs Java 11 or newer)
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

const CODE = 'a'.repeat(32);
const DAY = 86400000;
let env;
const as = (uid) => env.authenticatedContext(uid).firestore();
const inDays = (n) => ({ expiresAt: Timestamp.fromMillis(Date.now() + n * DAY) });
const expense = (by, more = {}) => ({ id: 1, date: '2026-12-01', cat: 'Food', amount: 5, note: '', by, byName: by, ...more });
const family = (ownerUid) => ({ ownerUid, currency: 'EUR', cats: [] });

function create(uid) {
  const db = as(uid), b = writeBatch(db);
  b.set(doc(db, 'family/main'), family(uid));
  b.set(doc(db, 'members', uid), { name: uid });
  return b.commit();
}
function join(uid, code = CODE, useUp = true) {
  const db = as(uid), b = writeBatch(db);
  b.set(doc(db, 'members', uid), { name: uid, invite: code });
  if (useUp) b.delete(doc(db, 'invites', code));
  return b.commit();
}

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-rules', firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') } });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await create('owner');
  await setDoc(doc(as('owner'), 'invites', CODE), inDays(7));
});

test('a stranger can read and change nothing, signed in or not', async () => {
  await setDoc(doc(as('owner'), 'expenses/e1'), expense('owner'));
  for (const db of [as('stranger'), env.unauthenticatedContext().firestore()]) {
    for (const col of ['expenses', 'months', 'members', 'invites', 'family']) await assertFails(getDocs(collection(db, col)));
    await assertFails(getDoc(doc(db, 'invites', CODE)));
    await assertFails(setDoc(doc(db, 'expenses/x'), expense('stranger')));
    await assertFails(deleteDoc(doc(db, 'expenses/e1')));
    await assertFails(deleteDoc(doc(db, 'invites', CODE)));
  }
});

test('nobody can take over an existing family or add themselves', async () => {
  await assertFails(create('stranger'));
  await assertFails(setDoc(doc(as('stranger'), 'family/main'), family('stranger')));
  await assertFails(setDoc(doc(as('stranger'), 'members/stranger'), { name: 'x' }));
  await assertFails(join('stranger', 'b'.repeat(32)));
});

test('an invite works once, and must be used up', async () => {
  await assertFails(join('mia', CODE, false));
  await assertSucceeds(join('mia'));
  await assertFails(join('stranger'));
});

test('an expired invite does not work', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'invites', CODE), inDays(-1)));
  await assertFails(join('mia'));
});

test('members can add, change and delete expenses, also those of others', async () => {
  await join('mia');
  const db = as('mia');
  await setDoc(doc(as('owner'), 'expenses/e1'), expense('owner'));
  await assertSucceeds(setDoc(doc(db, 'expenses/e2'), expense('mia', { expr: '2+3' })));
  await assertSucceeds(updateDoc(doc(db, 'expenses/e1'), { amount: 9 }));
  await assertSucceeds(deleteDoc(doc(db, 'expenses/e1')));
});

test('members cannot fake who added an expense, or save broken ones', async () => {
  await join('mia');
  const db = as('mia');
  await setDoc(doc(as('owner'), 'expenses/e1'), expense('owner'));
  await assertFails(setDoc(doc(db, 'expenses/x'), expense('owner')));
  await assertFails(updateDoc(doc(db, 'expenses/e1'), { by: 'mia' }));
  for (const bad of [{ amount: -1 }, { amount: '5' }, { date: 'today' }, { extra: 1 }])
    await assertFails(setDoc(doc(db, 'expenses/x'), expense('mia', bad)));
});

test('only the owner changes budgets, settings, invites and members', async () => {
  await join('mia');
  const budget = { totalBudget: 100, catBudgets: {} };
  await assertSucceeds(setDoc(doc(as('owner'), 'months/2026-12'), budget));
  const db = as('mia');
  await assertSucceeds(getDoc(doc(db, 'months/2026-12')));
  await assertFails(setDoc(doc(db, 'months/2026-12'), budget));
  await assertFails(updateDoc(doc(db, 'family/main'), { currency: 'USD' }));
  await assertFails(updateDoc(doc(db, 'family/main'), { ownerUid: 'mia' }));
  await assertFails(setDoc(doc(db, 'invites', 'c'.repeat(32)), inDays(1)));
  await assertFails(deleteDoc(doc(db, 'members/owner')));
});

test('a removed member loses access and cannot come back with the old invite', async () => {
  await join('mia');
  await assertSucceeds(deleteDoc(doc(as('owner'), 'members/mia')));
  await assertFails(getDocs(collection(as('mia'), 'expenses')));
  await assertFails(join('mia'));
});
