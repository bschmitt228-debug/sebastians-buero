'use strict';

// Functional tests of the shipped application script. All data is TEST ONLY and
// every test receives an isolated in-memory store; no browser/profile is used.
// DOM objects below only support event wiring. Browser behavior is tested in
// browser.test.cjs, not inferred from these VM tests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const PROJECTS = 'projektzentrale.v1';
const OFFICE = 'buero';
const JOURNAL = 'sebastians-buero.transaction.v1';
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(scriptMatch, 'Application script is present');
assert.match(scriptMatch[1], /\bstart\(\);\s*$/);
// Control startup explicitly to inject failures without changing app functions.
const appScript = new vm.Script(scriptMatch[1].replace(/\bstart\(\);\s*$/, ''), {
  filename: 'index.html application script'
});

class MemoryStorage {
  constructor(initial = {}) {
    this.data = new Map(Object.entries(initial));
    this.fail = () => false;
  }
  getItem(key) {
    if (this.fail('get', key)) throw Error('TEST ONLY storage read failure');
    return this.data.get(key) ?? null;
  }
  setItem(key, value) {
    if (this.fail('set', key, value)) throw Error('TEST ONLY storage write failure');
    this.data.set(key, String(value));
  }
  removeItem(key) {
    if (this.fail('remove', key)) throw Error('TEST ONLY storage removal failure');
    this.data.delete(key);
  }
}

function makeElement(id = '', registry) {
  return {
    id, textContent: '', innerHTML: '', value: '', hidden: true, open: false,
    values: {}, listeners: new Map(),
    addEventListener(name, callback) {
      const callbacks = this.listeners.get(name) || [];
      callbacks.push(callback);
      this.listeners.set(name, callbacks);
    },
    setAttribute() {}, focus() {}, scrollIntoView() {},
    prepend(child) {
      if (child.id) registry.set(child.id, child);
    },
    remove() {
      if (registry.get(this.id) === this) registry.delete(this.id);
    },
    querySelector() { return null; },
    showModal() { this.open = true; },
    close() { this.open = false; }
  };
}

function harness(initial = {}, options = {}) {
  const storage = new MemoryStorage(initial);
  const elements = new Map();
  const alerts = [];
  const requests = [];
  const element = id => {
    if (!elements.has(id)) elements.set(id, makeElement(id, elements));
    return elements.get(id);
  };
  // Only original HTML nodes exist initially. Appended warning nodes are
  // registered by prepend(); remove() makes getElementById return null again.
  for (const match of html.slice(0, scriptMatch.index).matchAll(/\bid="([^"]+)"/g)) {
    element(match[1]);
  }
  const lockOptions = { available: true, error: null, ...options };
  const navigator = options.noLocks ? {} : {
    locks: {
      async request(name, settings, callback) {
        if (typeof settings === 'function') callback = settings;
        requests.push({ name, settings });
        if (lockOptions.error) throw lockOptions.error;
        return callback(lockOptions.available ? { name } : null);
      }
    }
  };
  const context = vm.createContext({
    document: {
      getElementById: id => elements.get(id) ?? null,
      createElement: () => makeElement('', elements),
      addEventListener() {}
    },
    window: { addEventListener() {}, scrollTo() {} },
    navigator,
    localStorage: storage,
    structuredClone,
    URL,
    Intl,
    FormData: class {
      constructor(form) { this.values = { ...form.values }; }
      get(name) { return this.values[name] ?? null; }
    },
    // Notification timers are irrelevant to these tests and leave no handles.
    setTimeout: () => 1,
    clearTimeout() {},
    alert: message => alerts.push(message),
    confirm: () => true
  });
  const run = code => vm.runInContext(code, context);
  appScript.runInContext(context);
  run('store=createStorageCore(localStorage);readData();writeReady=true;');
  return {
    run, context, element, storage, alerts, requests, lockOptions,
    value: expression => JSON.parse(run(`JSON.stringify(${expression})`)),
    async submitProject(values, kind, id) {
      context.testOnlyEditing = { k: kind, id };
      run('editing=globalThis.testOnlyEditing;');
      const form = element('editForm');
      form.values = values;
      for (const listener of form.listeners.get('submit')) {
        listener({ preventDefault() {}, target: form });
      }
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(run('writeBusy'), false, 'Submit has finished');
    }
  };
}

function fixture() {
  return {
    version: 1,
    testOnlyTopLevel: { label: 'TEST ONLY extension', nested: [1, false, null] },
    projects: [{
      id: 'TEST_ONLY_PROJECT', title: 'TEST ONLY project', notes: '', owner: '',
      status: 'Aktiv', priority: 'Normal', due: '', progress: 20,
      testOnlyExtra: { nested: ['TEST ONLY', 1] },
      time: 'TEST ONLY extension time', url: 'TEST ONLY extension url',
      date: 'TEST ONLY extension date', category: 'TEST ONLY extension category'
    }],
    tasks: [{
      id: 'TEST_ONLY_TASK', title: 'TEST ONLY task', notes: '',
      project: 'TEST_ONLY_PROJECT', owner: '', status: 'Offen',
      priority: 'Normal', due: '', progress: 150,
      time: 'TEST ONLY extension time', url: 'TEST ONLY extension url',
      date: 'TEST ONLY extension date'
    }],
    events: [{
      id: 'TEST_ONLY_EVENT', title: 'TEST ONLY event', notes: '',
      project: 'TEST_ONLY_PROJECT', date: '2030-01-02', time: '12:00',
      location: '', status: 'Geplant', progress: 150,
      priority: 'TEST ONLY extension priority', due: 'TEST ONLY extension due',
      url: 'TEST ONLY extension url'
    }],
    budgets: [{
      id: 'TEST_ONLY_BUDGET', title: 'TEST ONLY budget', notes: '',
      project: 'TEST_ONLY_PROJECT', category: 'Material', planned: 10, actual: 5,
      status: 'TEST ONLY extension status', priority: 'TEST ONLY extension priority',
      progress: 150, due: 'TEST ONLY extension due', date: 'TEST ONLY extension date',
      time: 'TEST ONLY extension time', url: 'TEST ONLY extension url'
    }],
    docs: [{
      id: 'TEST_ONLY_DOC', title: 'TEST ONLY document', notes: '',
      project: 'TEST_ONLY_PROJECT', category: 'Protokoll',
      url: 'https://example.invalid/test-only', date: '',
      status: 'TEST ONLY extension status', priority: 'TEST ONLY extension priority',
      progress: 150, due: 'TEST ONLY extension due', time: 'TEST ONLY extension time'
    }]
  };
}

const officeFixture = () => [{
  area: 'Aufgaben', text: 'TEST ONLY office entry', due: '', done: false,
  testOnlyExtension: { label: 'TEST ONLY', values: [false, null, 1] }
}];

test('Read, edit, save and reload preserve extensions in both original formats', async () => {
  const projects = fixture();
  const office = officeFixture();
  const rawProject = JSON.stringify(projects, null, 2);
  const rawOffice = JSON.stringify(office, null, 2);
  const h = harness({ [PROJECTS]: rawProject, [OFFICE]: rawOffice });
  assert.equal(h.storage.getItem(PROJECTS), rawProject, 'Read does not rewrite project bytes');
  assert.equal(h.storage.getItem(OFFICE), rawOffice, 'Read does not rewrite office bytes');
  assert.deepEqual(h.value('state'), projects);
  assert.deepEqual(h.value('legacy'), office);
  await h.run("withWrite(()=>{state.tasks[0].title='TEST ONLY changed title';save();});");
  projects.tasks[0].title = 'TEST ONLY changed title';
  assert.deepEqual(JSON.parse(h.storage.getItem(PROJECTS)), projects);
  assert.equal(h.storage.getItem(OFFICE), rawOffice, 'Project edit preserves office bytes');
  await h.run('withWrite(()=>{legacy[0].done=true;saveLegacy();});');
  office[0].done = true;
  const reloaded = harness(Object.fromEntries(h.storage.data));
  assert.deepEqual(reloaded.value('state'), projects);
  assert.deepEqual(reloaded.value('legacy'), office);
  assert.equal(reloaded.run('loadError+legacyError'), '');
});

test('The actual editor submit preserves extensions on the edited record', async () => {
  const projects = fixture();
  const h = harness({ [PROJECTS]: JSON.stringify(projects) });
  await h.submitProject({ ...projects.projects[0], title: 'TEST ONLY edited in form' },
    'projects', 'TEST_ONLY_PROJECT');
  projects.projects[0].title = 'TEST ONLY edited in form';
  assert.deepEqual(JSON.parse(h.storage.getItem(PROJECTS)), projects);
  assert.deepEqual(h.value('state'), projects);
  assert.deepEqual(h.alerts, []);
});

const knownFields = {
  projects: ['title', 'notes', 'owner', 'status', 'priority', 'due', 'progress'],
  tasks: ['title', 'notes', 'project', 'owner', 'status', 'priority', 'due'],
  events: ['title', 'notes', 'project', 'date', 'time', 'location', 'status'],
  budgets: ['title', 'notes', 'project', 'category', 'planned', 'actual'],
  docs: ['title', 'notes', 'project', 'category', 'url', 'date']
};

for (const [kind, fields] of Object.entries(knownFields)) {
  test(`Known ${kind} fields still reject incompatible types`, () => {
    const h = harness();
    for (const field of ['id', ...fields]) {
      const input = fixture();
      input[kind][0][field] = typeof input[kind][0][field] === 'number' ? 'TEST ONLY invalid number' : 42;
      h.context.testOnlyInput = input;
      assert.throws(() => h.run('validate(testOnlyInput)'), undefined, `${kind}.${field}`);
    }
    assert.equal(h.storage.data.size, 0, 'Validation never writes to storage');
  });
}

test('Validation still rejects invalid values in supported fields and relationships', () => {
  const h = harness();
  const invalid = [
    ['projects', 'title', '   '], ['projects', 'progress', 101],
    ['projects', 'progress', -1], ['projects', 'status', 'TEST ONLY unknown'],
    ['projects', 'priority', 'TEST ONLY unknown'], ['projects', 'due', '2030-02-30'],
    ['tasks', 'status', 'TEST ONLY unknown'], ['tasks', 'priority', 'TEST ONLY unknown'],
    ['tasks', 'due', 'invalid'], ['tasks', 'project', 'TEST_ONLY_MISSING'],
    ['events', 'date', ''], ['events', 'date', '2030-02-30'],
    ['events', 'time', '25:01'], ['events', 'status', 'TEST ONLY unknown'],
    ['budgets', 'planned', -1], ['budgets', 'actual', Infinity],
    ['budgets', 'planned', 1e13], ['budgets', 'category', 'TEST ONLY unknown'],
    ['docs', 'url', 'javascript:alert(1)'], ['docs', 'date', 'invalid'],
    ['docs', 'category', 'TEST ONLY unknown']
  ];
  for (const [kind, field, value] of invalid) {
    const input = fixture();
    input[kind][0][field] = value;
    h.context.testOnlyInput = input;
    assert.throws(() => h.run('validate(testOnlyInput)'), undefined, `${kind}.${field} = ${value}`);
  }
  for (const mutate of [
    data => { data.version = 2; },
    data => { delete data.tasks; },
    data => { data.events = {}; },
    data => { data.docs[0].id = data.projects[0].id; }
  ]) {
    h.context.testOnlyInput = fixture();
    mutate(h.context.testOnlyInput);
    assert.throws(() => h.run('validate(testOnlyInput)'));
  }
  assert.equal(h.storage.data.size, 0);
});

test('A rendering error after a durable commit retains saved state and its baseline', async () => {
  const projects = fixture();
  const h = harness({ [PROJECTS]: JSON.stringify(projects) });
  h.run('globalThis.testOnlyBeforeBaseline=baseline;');
  await h.run(`withWrite(()=>{
    state.projects[0].title='TEST ONLY successfully saved';
    save();
    throw Error('TEST ONLY render failure');
  });`);
  projects.projects[0].title = 'TEST ONLY successfully saved';
  assert.deepEqual(h.value('state'), projects);
  assert.deepEqual(JSON.parse(h.storage.getItem(PROJECTS)), projects);
  assert.equal(h.run('baseline===globalThis.testOnlyBeforeBaseline'), false);
  assert.equal(h.value('baseline')[PROJECTS], h.storage.getItem(PROJECTS));
  assert.match(h.alerts.at(-1), /Daten wurden gespeichert/);
  assert.match(h.run('storageError'), /TEST ONLY render failure/);
  assert.ok(h.run("document.getElementById('storageNotice')"), 'Warning is attached');
  assert.equal(h.run('writeBusy'), false);
  // The next edit must use the committed baseline rather than report a stale tab.
  await h.run("withWrite(()=>{state.projects[0].notes='TEST ONLY next edit';save();});");
  assert.equal(JSON.parse(h.storage.getItem(PROJECTS)).projects[0].notes, 'TEST ONLY next edit');
  assert.equal(h.run('storageError'), '');
  assert.equal(h.run("document.getElementById('storageNotice')"), null,
    'Successful retry removes the obsolete warning node');
});

test('A committed journal cleanup failure preserves saved data and blocks more writes', async () => {
  const projects = fixture();
  const h = harness({ [PROJECTS]: JSON.stringify(projects) });
  h.storage.fail = (operation, key) => operation === 'remove' && key === JOURNAL;
  await h.run(`withWrite(()=>{
    state.projects[0].title='TEST ONLY committed before cleanup failure';
    save();
  });`);
  projects.projects[0].title = 'TEST ONLY committed before cleanup failure';
  assert.deepEqual(JSON.parse(h.storage.getItem(PROJECTS)), projects);
  assert.deepEqual(h.value('state'), projects, 'Committed memory is never rolled back');
  assert.equal(h.value('baseline')[PROJECTS], h.storage.getItem(PROJECTS));
  assert.equal(JSON.parse(h.storage.getItem(JOURNAL)).phase, 'committed');
  assert.equal(h.run('writeReady'), false);
  assert.equal(h.run('writeBusy'), false);
  assert.match(h.run('storageError'), /Daten wurden gespeichert/);
  assert.match(h.run('storageError'), /neu laden/);
  assert.equal(h.run("document.getElementById('storageNotice').textContent"), h.run('storageError'));
  assert.deepEqual(h.alerts, [], 'Cleanup failure is not reported as a failed save');
  h.run('globalThis.testOnlyCalled=false;');
  await h.run('withWrite(()=>{globalThis.testOnlyCalled=true;});');
  assert.equal(h.run('globalThis.testOnlyCalled'), false);
  assert.match(h.alerts.at(-1), /Schreiben derzeit gesperrt/);
  assert.deepEqual(JSON.parse(h.storage.getItem(PROJECTS)), projects);
  // A fresh start can finish journal cleanup without undoing the saved edit.
  const restarted = harness(Object.fromEntries(h.storage.data));
  await restarted.run('start()');
  assert.equal(restarted.storage.getItem(JOURNAL), null);
  assert.equal(restarted.run('writeReady'), true);
  assert.deepEqual(restarted.value('state'), projects);
});

test('A failed storage mutation restores in-memory values and retains the error', async () => {
  const projects = fixture();
  const office = officeFixture();
  const rawProject = JSON.stringify(projects);
  const rawOffice = JSON.stringify(office);
  const h = harness({ [PROJECTS]: rawProject, [OFFICE]: rawOffice });
  h.element('editor').open = true;
  h.run("globalThis.testOnlyBeforeBaseline=baseline;legacyError='TEST ONLY previous warning';");
  h.storage.fail = (operation, key) => operation === 'set' && key === PROJECTS;
  await h.run(`withWrite(()=>{
    state.projects[0].title='TEST ONLY unsaved title';
    legacy[0].text='TEST ONLY unsaved office text';
    legacyError='';
    save();
  });`);
  assert.equal(h.storage.getItem(PROJECTS), rawProject);
  assert.equal(h.storage.getItem(OFFICE), rawOffice);
  assert.equal(h.storage.getItem(JOURNAL), null, 'Successful rollback removes the journal');
  assert.deepEqual(h.value('state'), projects);
  assert.deepEqual(h.value('legacy'), office);
  assert.equal(h.run('baseline===globalThis.testOnlyBeforeBaseline'), true);
  assert.equal(h.run('legacyError'), 'TEST ONLY previous warning');
  assert.match(h.run('storageError'), /fehlgeschlagen.*wiederhergestellt/);
  assert.equal(h.element('formError').textContent, h.run('storageError'));
  assert.equal(h.element('editor').open, true, 'Failed save does not close the editor');
  assert.equal(h.run('writeBusy'), false);
});

test('A damaged original remains intact when an ordinary edit is attempted', async () => {
  const raw = 'TEST ONLY { damaged project original';
  const h = harness({ [PROJECTS]: raw });
  const priorError = h.run('loadError');
  assert.match(priorError, /Originaldaten nicht lesbar/);
  await h.run(`withWrite(()=>{
    state.projects.push({id:'TEST_ONLY_UNSAVED',title:'TEST ONLY unsaved'});
    save();
  });`);
  assert.equal(h.storage.getItem(PROJECTS), raw);
  assert.deepEqual(h.value('state.projects'), []);
  assert.equal(h.run('loadError'), priorError);
  assert.match(h.alerts.at(-1), /Originaldaten nicht lesbar/);
});

test('Read-only mode never invokes the mutation callback or requests a lock', async () => {
  const h = harness();
  h.run("writeReady=false;storageError='TEST ONLY recovery blocked';globalThis.testOnlyCalled=false;");
  await h.run('withWrite(()=>{globalThis.testOnlyCalled=true;});');
  assert.equal(h.run('globalThis.testOnlyCalled'), false);
  assert.equal(h.requests.length, 0);
  assert.equal(h.storage.data.size, 0);
  assert.match(h.alerts.at(-1), /TEST ONLY recovery blocked/);
});

test('Startup without Web Locks leaves existing values readable and mutations blocked', async () => {
  const raw = JSON.stringify(fixture());
  const h = harness({ [PROJECTS]: raw }, { noLocks: true });
  h.run('writeReady=false;');
  await h.run('start()');
  assert.equal(h.run('writeReady'), false);
  assert.deepEqual(h.value('state'), fixture());
  h.run('globalThis.testOnlyCalled=false;');
  await h.run('withWrite(()=>{globalThis.testOnlyCalled=true;});');
  assert.equal(h.run('globalThis.testOnlyCalled'), false);
  assert.equal(h.storage.getItem(PROJECTS), raw);
  assert.match(h.run('storageError'), /Nur lesender Betrieb/);
});

test('A busy lock refuses the mutation callback and leaves the form open', async () => {
  const h = harness({}, { available: false });
  h.element('editor').open = true;
  h.run('globalThis.testOnlyCalled=false;');
  await h.run('withWrite(()=>{globalThis.testOnlyCalled=true;});');
  assert.equal(h.run('globalThis.testOnlyCalled'), false);
  assert.equal(h.storage.data.size, 0);
  assert.match(h.alerts.at(-1), /anderer Tab speichert/);
  assert.equal(h.element('editor').open, true);
  assert.equal(h.element('formError').textContent, h.run('storageError'));
  assert.equal(h.run('writeBusy'), false);
});

test('Stale baseline refuses all mutation before changing the in-memory draft', async () => {
  const projects = fixture();
  const office = officeFixture();
  const h = harness({ [PROJECTS]: JSON.stringify(projects), [OFFICE]: JSON.stringify(office) });
  office[0].text = 'TEST ONLY changed by another client';
  const newer = JSON.stringify(office);
  h.storage.setItem(OFFICE, newer);
  h.run('globalThis.testOnlyCalled=false;');
  await h.run('withWrite(()=>{globalThis.testOnlyCalled=true;state.projects=[];save();});');
  assert.equal(h.run('globalThis.testOnlyCalled'), false);
  assert.deepEqual(h.value('state'), projects);
  assert.equal(h.storage.getItem(OFFICE), newer);
  assert.match(h.run('storageError'), /anderen Tab geändert/);
});

test('An already active operation refuses a second callback without a second lock', async () => {
  const h = harness();
  h.run('writeBusy=true;globalThis.testOnlyCalled=false;');
  await h.run('withWrite(()=>{globalThis.testOnlyCalled=true;});');
  assert.equal(h.run('globalThis.testOnlyCalled'), false);
  assert.equal(h.requests.length, 0);
  assert.equal(h.storage.data.size, 0);
  assert.match(h.element('toast').textContent, /Speichervorgang läuft bereits/);
});
