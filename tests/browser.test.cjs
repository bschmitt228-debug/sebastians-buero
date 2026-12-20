'use strict';

// All records below are synthetic TEST ONLY fixtures in disposable browser profiles.
// The app is served only on an ephemeral loopback port. No user browser is opened.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const P = 'projektzentrale.v1';
const B = 'buero';
const J = 'sebastians-buero.transaction.v1';
const A = 'sebastians-buero.recovery.v1';
const LOCK = 'sebastians-buero.storage.v1';
const AREAS = ['Telefon', 'E-Mail', 'E-Mail-Auswertung', 'Kontakte', 'Aufgaben',
  'Bestellungen', 'Anfragen & Angebote', 'Stücklisten', 'Lieferscheine',
  'Rückbuchungen', 'Offene Lieferungen', 'Maschinenänderungen', 'Grobfertigungsplan',
  'Dokumente', 'Tagesbericht', 'Schnellerfassung'];
const blank = () => ({ version: 1, projects: [], tasks: [], events: [], budgets: [], docs: [] });
const legacy = () => [{ area: 'Telefon', text: 'TEST ONLY old entry', due: '2099-01-02', done: false }];
const project = (id = 'test-project', title = 'TEST ONLY project') => ({
  id, title, notes: 'TEST ONLY notes', owner: 'TEST ONLY owner',
  status: 'Aktiv', priority: 'Hoch', due: '2099-02-01', progress: 10
});
const populated = () => {
  const data = blank();
  data.projects.push(project());
  data.tasks.push({ id: 'test-task', title: 'TEST ONLY task', notes: '', project: 'test-project',
    owner: '', status: 'Offen', priority: 'Kritisch', due: '2099-01-03' });
  data.events.push({ id: 'test-event', title: 'TEST ONLY event', notes: '', project: 'test-project',
    date: '2099-02-04', time: '09:30', location: 'TEST ONLY location', status: 'Geplant' });
  data.budgets.push({ id: 'test-budget', title: 'TEST ONLY budget', notes: '', project: 'test-project',
    category: 'Material', planned: 100, actual: 25.5 });
  data.docs.push({ id: 'test-doc', title: 'TEST ONLY document', notes: '', project: 'test-project',
    category: 'Planung', url: 'https://example.invalid/test-only', date: '2099-01-01' });
  return data;
};
const rawData = (data = populated(), office = legacy()) => ({
  [P]: JSON.stringify(data), [B]: JSON.stringify(office)
});
const combined = (data = populated(), office = legacy()) => ({
  format: 'sebastians-buero.v2', projektzentrale: data, buero: office
});
const launchOptions = {
  headless: true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {})
};
const cases = [];
function test(name, fn) { cases.push({ name, fn }); }
let origin, browser;

function observe(page) {
  page.testMessages = [];
  page.testErrors = [];
  page.testConfirm = true;
  page.testDownloads = [];
  page.on('pageerror', error => page.testErrors.push(error.message));
  page.on('download', download => page.testDownloads.push(download));
  page.on('dialog', async dialog => {
    page.testMessages.push({ type: dialog.type(), text: dialog.message() });
    if (dialog.type() === 'confirm' && !page.testConfirm) await dialog.dismiss();
    else await dialog.accept();
  });
  page.setDefaultTimeout(5000);
  return page;
}
async function openPage(context, seed) {
  const page = observe(await context.newPage());
  if (seed) {
    await page.goto(origin + '/blank');
    await page.evaluate(values => {
      localStorage.clear();
      for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
    }, seed);
  }
  await page.goto(origin);
  await page.locator('#nav button').first().waitFor();
  return page;
}
async function isolated(seed, fn, options = {}) {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 }, ...options });
  try {
    const page = await openPage(context, seed);
    await fn(page, context);
    for (const tab of context.pages()) assert.deepEqual(tab.testErrors || [], [], 'No uncaught browser errors');
  } finally { await context.close(); }
}
async function raw(page) {
  return page.evaluate(keys => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)])), [P, B]);
}
async function value(page, key) { return page.evaluate(key => localStorage.getItem(key), key); }
async function data(page) { return JSON.parse(await value(page, P)); }
async function nav(page, name) { await page.locator('#nav [data-kind="' + name + '"]').click(); }
async function newRecord(page, kind, fields) {
  await nav(page, kind);
  await page.locator('header [data-act="add"]').click();
  for (const [key, value] of Object.entries(fields)) {
    const field = page.locator('#f-' + key);
    if (await field.evaluate(element => element.tagName === 'SELECT')) await field.selectOption(String(value));
    else await field.fill(String(value));
  }
  await page.locator('#editForm [type="submit"]').click();
  await page.waitForFunction(() => !document.getElementById('editor').open);
}
async function office(page, area = 'Telefon') {
  await nav(page, 'office');
  await page.locator('[data-act="office-area"][data-kind="' + area + '"]').click();
}
async function addOffice(page, text) {
  await office(page);
  await page.locator('#legacyText').fill(text);
  await page.locator('#officeForm [type="submit"]').click();
  await page.waitForFunction(text => JSON.parse(localStorage.getItem('buero') || '[]')
    .some(row => row.text === text), text);
}
async function upload(page, payload, { invalidText, cancel = false } = {}) {
  await nav(page, 'settings');
  page.testConfirm = !cancel;
  const finished = page.waitForEvent('dialog');
  await page.locator('#importFile').setInputFiles({
    name: 'TEST-ONLY-backup.json', mimeType: 'application/json',
    buffer: Buffer.from(invalidText ?? JSON.stringify(payload))
  });
  await finished;
  await page.waitForFunction(() => !writeBusy);
  page.testConfirm = true;
}
async function exportFile(page, action = 'export') {
  await nav(page, 'settings');
  const downloaded = page.waitForEvent('download');
  await page.locator('[data-act="' + action + '"]').click();
  const download = await downloaded;
  assert.equal(await download.failure(), null);
  return { name: download.suggestedFilename(), payload: JSON.parse(await fs.readFile(await download.path(), 'utf8')) };
}
async function holdLock(page) {
  await page.evaluate(name => {
    window.testLockHeld = false;
    window.testLockPromise = navigator.locks.request(name, () => {
      window.testLockHeld = true;
      return new Promise(resolve => { window.releaseTestLock = resolve; });
    });
  }, LOCK);
  await page.waitForFunction(() => window.testLockHeld === true);
}
async function releaseLock(page) {
  await page.evaluate(async () => { window.releaseTestLock(); await window.testLockPromise; });
}
async function assertAlert(page, click, pattern) {
  const event = page.waitForEvent('dialog', { predicate: dialog => dialog.type() === 'alert' });
  await click();
  const dialog = await event;
  if (pattern) assert.match(dialog.message(), pattern);
  await page.waitForFunction(() => typeof writeBusy === 'undefined' || !writeBusy);
}

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test('Empty app, all 16 areas and all navigation at ' + viewport.width + 'px', async () => {
    await isolated(null, async page => {
      assert.deepEqual(await raw(page), { [P]: null, [B]: null });
      await nav(page, 'office');
      const areas = await page.locator('main [data-act="office-area"]').allTextContents();
      assert.deepEqual(areas, AREAS);
      for (const name of ['projects', 'tasks', 'events', 'priorities', 'budgets', 'docs', 'settings', 'dashboard']) {
        await nav(page, name);
        assert.ok(await page.locator('main h1').isVisible());
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        'Responsive page has no horizontal page overflow');
      assert.deepEqual(await raw(page), { [P]: null, [B]: null });
    }, { viewport });
  });
}

test('Old raw data is unchanged on startup and genuine browser reload', async () => {
  const seed = { [P]: JSON.stringify(populated(), null, 2), [B]: JSON.stringify(legacy(), null, 2) };
  await isolated(seed, async page => {
    assert.deepEqual(await raw(page), seed);
    await page.reload();
    await page.locator('#nav button').first().waitFor();
    assert.deepEqual(await raw(page), seed);
    await nav(page, 'projects');
    assert.equal(await page.locator('#items h3').textContent(), 'TEST ONLY project');
  });
});

test('Legacy add, edit, search, complete, reopen, delete and quick capture persist', async () => {
  await isolated(rawData(), async page => {
    await office(page);
    await page.locator('[data-act="office-edit"]').click();
    await page.locator('#legacyText').fill('TEST ONLY edited legacy');
    await page.locator('#officeForm [type="submit"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('buero'))[0].text.includes('edited'));
    await page.locator('[data-act="office-toggle"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('buero'))[0].done === true);
    await page.locator('[data-act="office-toggle"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('buero'))[0].done === false);
    await page.locator('#officeSearch').fill('missing TEST ONLY');
    assert.equal(await page.locator('#officeItems article').count(), 0);
    await page.locator('#officeSearch').fill('edited');
    assert.equal(await page.locator('#officeItems article').count(), 1);
    await page.locator('[data-act="office-delete"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('buero')).length === 0);
    await office(page, 'Schnellerfassung');
    await page.locator('#legacyText').fill('TEST ONLY quick capture');
    await page.locator('#officeForm [type="submit"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('buero')).length === 1);
    assert.equal(JSON.parse(await value(page, B))[0].area, 'Aufgaben');
    await page.reload();
    await page.locator('#nav button').first().waitFor();
    await office(page, 'Aufgaben');
    assert.match(await page.locator('#officeItems').textContent(), /TEST ONLY quick capture/);
  });
});

test('Completing or deleting another office entry preserves an unfinished draft', async () => {
  const rows = [...legacy(), { ...legacy()[0], text: 'TEST ONLY second entry' }];
  await isolated(rawData(populated(), rows), async page => {
    await office(page);
    await page.locator('#legacyText').fill('TEST ONLY unfinished office draft');
    await page.locator('#legacyDue').fill('2099-12-01');
    await page.locator('[data-act="office-toggle"]').first().click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('buero'))[0].done === true);
    assert.equal(await page.locator('#legacyText').inputValue(), 'TEST ONLY unfinished office draft');
    assert.equal(await page.locator('#legacyDue').inputValue(), '2099-12-01');
    await page.locator('[data-act="office-delete"]').first().click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('buero')).length === 1);
    assert.equal(await page.locator('#legacyText').inputValue(), 'TEST ONLY unfinished office draft');
    assert.equal(await page.locator('#legacyDue').inputValue(), '2099-12-01');
    await page.locator('#officeForm [type="submit"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('buero')).length === 2);
    assert.equal(JSON.parse(await value(page, B))[1].text, 'TEST ONLY unfinished office draft');
  });
});

test('Mobile viewport supports editing, persistence and backup round-trip', async () => {
  await isolated(null, async page => {
    await newRecord(page, 'projects', { title: 'TEST ONLY mobile project', notes: 'TEST ONLY mobile note' });
    await addOffice(page, 'TEST ONLY mobile office');
    const backup = await exportFile(page);
    await upload(page, combined(blank(), []));
    await upload(page, backup.payload);
    await page.reload();
    await page.locator('#nav button').first().waitFor();
    assert.deepEqual(await data(page), backup.payload.projektzentrale);
    assert.deepEqual(JSON.parse(await value(page, B)), backup.payload.buero);
  }, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
});

test('Project, task, event, budget and document CRUD preserve linked functionality', async () => {
  await isolated(null, async page => {
    await newRecord(page, 'projects', { title: 'TEST ONLY UI project', owner: 'TEST ONLY owner',
      status: 'Aktiv', priority: 'Hoch', progress: 15, due: '2099-02-01' });
    const id = (await data(page)).projects[0].id;
    await newRecord(page, 'tasks', { title: 'TEST ONLY UI task', project: id, priority: 'Kritisch', due: '2099-01-01' });
    await newRecord(page, 'events', { title: 'TEST ONLY UI event', project: id, date: '2099-02-02', time: '13:45' });
    await newRecord(page, 'budgets', { title: 'TEST ONLY UI budget', project: id, planned: 123.45, actual: 42 });
    await newRecord(page, 'docs', { title: 'TEST ONLY UI document', project: id, url: 'https://example.invalid/test-only' });
    const link = page.getByRole('link', { name: 'Dokument öffnen' });
    assert.equal(await link.getAttribute('href'), 'https://example.invalid/test-only');
    assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
    await nav(page, 'priorities');
    assert.match(await page.locator('#items h3').first().textContent(), /task/);
    await page.locator('#filter').selectOption('Kritisch');
    assert.equal(await page.locator('#items article').count(), 1);
    await page.locator('#search').fill('not found TEST ONLY');
    assert.equal(await page.locator('#items article').count(), 0);
    await nav(page, 'tasks');
    await page.locator('[data-act="done"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('projektzentrale.v1')).tasks[0].status === 'Erledigt');
    for (const kind of ['projects', 'tasks', 'events', 'budgets', 'docs']) {
      await nav(page, kind);
      await page.locator('[data-act="edit"]').click();
      await page.locator('#f-notes').fill('TEST ONLY changed ' + kind);
      await page.locator('#editForm [type="submit"]').click();
      await page.waitForFunction(() => !document.getElementById('editor').open);
      assert.equal((await data(page))[kind][0].notes, 'TEST ONLY changed ' + kind);
    }
    await nav(page, 'projects');
    await page.locator('[data-act="delete"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('projektzentrale.v1')).projects.length === 0);
    const saved = await data(page);
    for (const kind of ['tasks', 'events', 'budgets', 'docs']) {
      assert.equal(saved[kind].length, 1, 'Deleting project retains ' + kind);
      assert.equal(saved[kind][0].project, '');
      await nav(page, kind);
      await page.locator('[data-act="delete"]').click();
      await page.waitForFunction(kind => JSON.parse(localStorage.getItem('projektzentrale.v1'))[kind].length === 0, kind);
    }
  });
});

test('Unknown version-1 JSON metadata survives edit and normal backup', async () => {
  const source = populated();
  source.extension = { source: 'TEST ONLY', revision: '0007' };
  source.projects[0].extension = { externalId: '00000123', nested: ['TEST ONLY'] };
  await isolated(rawData(source), async page => {
    await nav(page, 'projects');
    await page.locator('[data-act="edit"]').click();
    await page.locator('#f-title').fill('TEST ONLY metadata edit');
    await page.locator('#editForm [type="submit"]').click();
    await page.waitForFunction(() => !document.getElementById('editor').open);
    const saved = await data(page);
    assert.deepEqual(saved.extension, source.extension);
    assert.deepEqual(saved.projects[0].extension, source.projects[0].extension);
    const result = await exportFile(page);
    assert.deepEqual(result.payload.projektzentrale.extension, source.extension);
    assert.deepEqual(result.payload.projektzentrale.projects[0].extension, source.projects[0].extension);
  });
});

test('A stale project form cannot overwrite another tab and retains typed fields', async () => {
  await isolated(rawData(), async (first, context) => {
    const second = await openPage(context);
    await nav(second, 'projects');
    await second.locator('[data-act="edit"]').click();
    await second.locator('#f-title').fill('TEST ONLY unsaved stale draft');
    await newRecord(first, 'tasks', { title: 'TEST ONLY winner' });
    const newer = await raw(first);
    await assertAlert(second, () => second.locator('#editForm [type="submit"]').click(), /anderen Tab|neu laden/i);
    assert.equal(await second.locator('#f-title').inputValue(), 'TEST ONLY unsaved stale draft');
    assert.equal(await second.locator('#editor').evaluate(element => element.open), true);
    assert.deepEqual(await raw(second), newer);
    // Export deliberately uses persisted current data, even in a stale tab.
    await second.locator('#cancelDialog').click();
    const backup = await exportFile(second);
    assert.ok(backup.payload.projektzentrale.tasks.some(row => row.title === 'TEST ONLY winner'));
  });
});

test('Cross-store parallel edit protects legacy draft and newly saved project', async () => {
  await isolated(rawData(), async (first, context) => {
    const second = await openPage(context);
    await office(second);
    await second.locator('#legacyText').fill('TEST ONLY legacy draft');
    await newRecord(first, 'projects', { title: 'TEST ONLY saved project' });
    const newer = await raw(first);
    await assertAlert(second, () => second.locator('#officeForm [type="submit"]').click(), /anderen Tab|neu laden/i);
    assert.equal(await second.locator('#legacyText').inputValue(), 'TEST ONLY legacy draft');
    assert.deepEqual(await raw(second), newer);
  });
});

test('A held real Web Lock refuses writes and both exports, then retry succeeds', async () => {
  await isolated(rawData(), async (page, context) => {
    const holder = await openPage(context);
    await holdLock(holder);
    try {
      await office(page);
      await page.locator('#legacyText').fill('TEST ONLY lock retry');
      await assertAlert(page, () => page.locator('#officeForm [type="submit"]').click(), /anderer Tab|Speicher|Sicherung/i);
      assert.equal(await page.locator('#legacyText').inputValue(), 'TEST ONLY lock retry');
      for (const action of ['export', 'raw-export']) {
        await nav(page, 'settings');
        await assertAlert(page, () => page.locator('[data-act="' + action + '"]').click(), /anderer Tab|Speicher|Sicherung/i);
        assert.equal(page.testDownloads.length, 0, 'No torn download during a transaction');
      }
    } finally { await releaseLock(holder); }
    await addOffice(page, 'TEST ONLY lock retry');
    assert.ok(JSON.parse(await value(page, B)).some(row => row.text === 'TEST ONLY lock retry'));
    assert.equal((await exportFile(page)).payload.format, 'sebastians-buero.v2');
  });
});

test('Simultaneous saves in two real tabs have exactly one winner', async () => {
  await isolated(rawData(), async (first, context) => {
    const second = await openPage(context);
    for (const [page, label] of [[first, 'A'], [second, 'B']]) {
      await office(page);
      await page.locator('#legacyText').fill('TEST ONLY simultaneous ' + label);
    }
    await Promise.all([first, second].map(page => page.locator('#officeForm [type="submit"]').click()));
    await Promise.all([first, second].map(page => page.waitForFunction(() => !writeBusy)));
    const rows = JSON.parse(await value(first, B));
    assert.equal(rows.length, 2);
    assert.equal(rows.filter(row => row.text.startsWith('TEST ONLY simultaneous')).length, 1);
    const loser = rows.some(row => row.text.endsWith(' A')) ? second : first;
    assert.match(await loser.locator('#legacyText').inputValue(), /TEST ONLY simultaneous/);
    assert.ok(loser.testMessages.some(message => message.type === 'alert'));
  });
});

test('Combined, old project and old office backups restore supported formats only', async () => {
  await isolated(rawData(), async page => {
    const backup = await exportFile(page);
    assert.equal(backup.payload.format, 'sebastians-buero.v2');
    assert.deepEqual(backup.payload.projektzentrale, populated());
    assert.deepEqual(backup.payload.buero, legacy());
    const empty = blank();
    await upload(page, combined(empty, []));
    assert.deepEqual(await data(page), empty);
    assert.deepEqual(JSON.parse(await value(page, B)), []);
    await upload(page, backup.payload);
    assert.deepEqual(await data(page), populated());
    assert.deepEqual(JSON.parse(await value(page, B)), legacy());
    const beforeProject = await value(page, P);
    const newLegacy = [{ ...legacy()[0], text: 'TEST ONLY old office import' }];
    await upload(page, newLegacy);
    assert.equal(await value(page, P), beforeProject);
    assert.deepEqual(JSON.parse(await value(page, B)), newLegacy);
    const beforeOffice = await value(page, B);
    await upload(page, empty);
    assert.equal(await value(page, B), beforeOffice);
    assert.deepEqual(await data(page), empty);
    assert.equal(await value(page, J), null);
  });
});

test('Malformed or cancelled import leaves all original bytes unchanged', async () => {
  const seed = rawData();
  await isolated(seed, async page => {
    const malformed = ['{', JSON.stringify({ format: 'unknown' }),
      JSON.stringify({ ...combined(), buero: [{ area: 'Telefon' }] }),
      JSON.stringify({ ...blank(), tasks: [{ id: 'bad', title: 'TEST ONLY', project: 'missing' }] })];
    for (const invalidText of malformed) {
      await upload(page, null, { invalidText });
      assert.deepEqual(await raw(page), seed);
      assert.equal(await value(page, A), null);
    }
    await upload(page, combined(blank(), []), { cancel: true });
    assert.deepEqual(await raw(page), seed);
    assert.equal(await value(page, A), null);
  });
});

test('Healthy data is archived byte-for-byte before import and project reset', async () => {
  const seed = { [P]: JSON.stringify(populated(), null, 2), [B]: JSON.stringify(legacy(), null, 2) };
  await isolated(seed, async page => {
    await upload(page, combined(blank(), []));
    let archive = JSON.parse(await value(page, A));
    assert.deepEqual(archive[0].original, seed);
    await upload(page, combined());
    const beforeReset = await raw(page);
    await nav(page, 'settings');
    await page.locator('[data-act="reset"]').click();
    await page.waitForFunction(() => !writeBusy);
    archive = JSON.parse(await value(page, A));
    assert.deepEqual(archive.at(-1).original, beforeReset);
    assert.deepEqual(await data(page), blank());
    assert.equal(await value(page, B), beforeReset[B]);
  });
});

test('Corrupt original data cannot be silently saved and exports exact recovery bytes', async () => {
  const seed = { [P]: '{"TEST ONLY corrupt', [B]: '[TEST ONLY corrupt' };
  await isolated(seed, async page => {
    await nav(page, 'projects');
    await page.locator('header [data-act="add"]').click();
    await page.locator('#f-title').fill('TEST ONLY forbidden overwrite');
    await assertAlert(page, () => page.locator('#editForm [type="submit"]').click(), /Originaldaten|lesbar/i);
    assert.deepEqual(await raw(page), seed);
    assert.equal(await page.locator('#f-title').inputValue(), 'TEST ONLY forbidden overwrite');
    await page.locator('#cancelDialog').click();
    const exported = await exportFile(page, 'raw-export');
    assert.deepEqual(exported.payload.original, seed);
    assert.equal(exported.payload.format, 'sebastians-buero.raw-recovery.v1');
    const standardAttempt = await exportFile(page);
    assert.equal(standardAttempt.payload.format, 'sebastians-buero.raw-recovery.v1');
    await upload(page, combined());
    assert.deepEqual(JSON.parse(await value(page, A))[0].original, seed);
    assert.deepEqual(await data(page), populated());
  });
});

test('Archive quota failure blocks both healthy and corrupt replacement', async () => {
  for (const seed of [rawData(), { [P]: 'TEST ONLY broken', [B]: '[]' }]) {
    await isolated(seed, async page => {
      await page.evaluate(key => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (name, value) {
          if (name === key) throw new DOMException('TEST ONLY archive quota failure', 'QuotaExceededError');
          return original.call(this, name, value);
        };
      }, A);
      await upload(page, combined(blank(), []));
      assert.deepEqual(await raw(page), seed);
      assert.equal(await value(page, J), null);
      assert.ok(page.testMessages.some(message => message.type === 'alert'));
      await nav(page, 'settings');
      await page.locator('[data-act="reset"]').click();
      await page.waitForFunction(() => !writeBusy);
      assert.deepEqual(await raw(page), seed);
    });
  }
});

test('Damaged archive and journal are retained and cannot trigger silent replacement', async () => {
  for (const key of [A, J]) {
    const seed = { ...rawData(), [key]: 'TEST ONLY damaged auxiliary data' };
    await isolated(seed, async page => {
      await upload(page, combined(blank(), []));
      assert.deepEqual(await raw(page), rawData());
      assert.equal(await value(page, key), seed[key]);
      const recovery = await exportFile(page, 'raw-export');
      assert.equal(recovery.payload[key === A ? 'archive' : 'journal'], seed[key]);
    });
  }
});

test('An import failure restores both stores in real localStorage', async () => {
  const seed = rawData();
  await isolated(seed, async page => {
    await page.evaluate(({ key, target }) => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === key && value === target) throw new DOMException('TEST ONLY failed write', 'QuotaExceededError');
        return original.call(this, name, value);
      };
    }, { key: B, target: '[]' });
    await upload(page, combined(blank(), []));
    assert.deepEqual(await raw(page), seed);
    assert.equal(await value(page, J), null);
    assert.ok(page.testMessages.some(message => message.type === 'alert'));
    await page.reload();
    await page.locator('#nav button').first().waitFor();
    assert.deepEqual(await raw(page), seed);
  });
});

test('Interrupted rollback is recovered from the real journal after browser reload', async () => {
  const seed = rawData();
  await isolated(seed, async page => {
    await page.evaluate(({ projectKey, officeKey, originalProject }) => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if ((name === officeKey && value === '[]') || (name === projectKey && value === originalProject))
          throw new DOMException('TEST ONLY interrupted rollback', 'QuotaExceededError');
        return original.call(this, name, value);
      };
    }, { projectKey: P, officeKey: B, originalProject: seed[P] });
    await upload(page, combined(blank(), []));
    assert.ok(await value(page, J), 'Interrupted rollback retains its recovery journal');
    await page.reload();
    await page.locator('#nav button').first().waitFor();
    assert.deepEqual(await raw(page), seed);
    assert.equal(await value(page, J), null);
    await addOffice(page, 'TEST ONLY after restart recovery');
    assert.equal(JSON.parse(await value(page, B)).length, 2);
  });
});

test('Newer divergent bytes block startup recovery without overwriting original evidence', async () => {
  const seed = rawData();
  await isolated(seed, async page => {
    await page.evaluate(({ projectKey, officeKey, originalProject }) => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if ((name === officeKey && value === '[]') || (name === projectKey && value === originalProject))
          throw new DOMException('TEST ONLY interrupted rollback', 'QuotaExceededError');
        return original.call(this, name, value);
      };
    }, { projectKey: P, officeKey: B, originalProject: seed[P] });
    await upload(page, combined(blank(), []));
    const journal = await value(page, J);
    assert.ok(journal);
    // Simulates a noncooperating older application writing outside the Web Lock.
    await page.evaluate(key => localStorage.setItem(key,
      JSON.stringify([{ area: 'Telefon', text: 'TEST ONLY newer uncooperative data', due: '', done: false }])), B);
    const beforeRestart = await raw(page);
    await page.reload();
    await page.locator('#nav button').first().waitFor();
    assert.deepEqual(await raw(page), beforeRestart);
    assert.equal(await value(page, J), journal);
    await office(page);
    await page.locator('#legacyText').fill('TEST ONLY refused after divergent recovery');
    await assertAlert(page, () => page.locator('#officeForm [type="submit"]').click());
    assert.deepEqual(await raw(page), beforeRestart);
    const recovery = await exportFile(page, 'raw-export');
    assert.deepEqual(recovery.payload.original, beforeRestart);
    assert.equal(recovery.payload.journal, journal);
  });
});

test('Without Web Locks existing data stays readable and an ordinary write is refused', async () => {
  const context = await browser.newContext({ acceptDownloads: true });
  try {
    await context.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }));
    const page = await openPage(context, rawData());
    await office(page);
    await page.locator('#legacyText').fill('TEST ONLY read-only draft');
    await assertAlert(page, () => page.locator('#officeForm [type="submit"]').click(), /Schreiben|lesend|Browser/i);
    assert.deepEqual(await raw(page), rawData());
    assert.equal(await page.locator('#legacyText').inputValue(), 'TEST ONLY read-only draft');
    const backup = await exportFile(page);
    assert.deepEqual(backup.payload, combined());
    assert.deepEqual(page.testErrors, []);
  } finally { await context.close(); }
});

test('Unreadable storage does not masquerade as an empty successful backup', async () => {
  const context = await browser.newContext({ acceptDownloads: true });
  try {
    await context.addInitScript(key => {
      const original = Storage.prototype.getItem;
      Storage.prototype.getItem = function (name) {
        if (name === key) throw new DOMException('TEST ONLY denied read', 'SecurityError');
        return original.call(this, name);
      };
    }, P);
    const page = await openPage(context);
    await nav(page, 'settings');
    await assertAlert(page, () => page.locator('[data-act="export"]').click());
    assert.equal(page.testDownloads.length, 0);
    assert.deepEqual(page.testErrors, []);
  } finally { await context.close(); }
});

test('Data survives a real persistent Chromium profile restart', async () => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'sebastians-buero-TEST-ONLY-'));
  let context;
  try {
    context = await chromium.launchPersistentContext(profile, launchOptions);
    let page = await openPage(context);
    await newRecord(page, 'projects', { title: 'TEST ONLY persistent restart' });
    await addOffice(page, 'TEST ONLY persistent office');
    const saved = await raw(page);
    assert.deepEqual(page.testErrors, []);
    await context.close();
    context = await chromium.launchPersistentContext(profile, launchOptions);
    page = await openPage(context);
    assert.deepEqual(await raw(page), saved);
    await nav(page, 'projects');
    assert.equal(await page.locator('#items h3').textContent(), 'TEST ONLY persistent restart');
    assert.deepEqual(page.testErrors, []);
  } finally {
    if (context) await context.close();
    await fs.rm(profile, { recursive: true, force: true });
  }
});

async function main() {
  const server = http.createServer(async (request, response) => {
    try {
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      if (request.url === '/blank') response.end('<!doctype html><title>TEST ONLY setup</title>');
      else if (request.url === '/') response.end(await fs.readFile(path.join(__dirname, '..', 'index.html')));
      else { response.statusCode = 404; response.end('Not found'); }
    } catch (error) { response.statusCode = 500; response.end(error.message); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
  let failed = 0;
  try {
    browser = await chromium.launch(launchOptions);
    console.log('Browser: Chromium ' + browser.version() + '; real localStorage and Web Locks; isolated TEST ONLY data');
    for (const { name, fn } of cases) {
      try { await fn(); console.log('PASS ' + name); }
      catch (error) { failed++; console.error('FAIL ' + name + '\n' + (error.stack || error)); }
    }
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
  console.log((cases.length - failed) + '/' + cases.length + ' browser regression checks passed');
  if (failed) process.exitCode = 1;
}
main().catch(error => { console.error(error); process.exitCode = 1; });
