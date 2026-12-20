'use strict';
// All values below are isolated test fixtures, never application seed data.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const core = script.match(/\/\* STORAGE_CORE_BEGIN \*\/([\s\S]*?)\/\* STORAGE_CORE_END \*\//)[1];
const create = new Function(core + ';return createStorageCore;')();
const P = 'projektzentrale.v1', B = 'buero';
const J = 'sebastians-buero.transaction.v1', A = 'sebastians-buero.recovery.v1';
const original = { [P]: '{"version":1,"projects":[],"tasks":[],"events":[],"budgets":[],"docs":[]}', [B]: '[]' };
const after = { [P]: 'TEST ONLY: new project bytes', [B]: '[{"area":"Aufgaben","text":"TEST ONLY","due":"","done":false}]' };

class Memory {
  constructor(initial = {}) {
    this.data = new Map(Object.entries(initial));
    this.fail = () => false; this.silent = () => false; this.after = () => {};
    this.writes = [];
  }
  getItem(key) {
    if (this.fail('get', key)) throw Error('simulated read failure');
    return this.data.get(key) ?? null;
  }
  setItem(key, value) {
    if (this.fail('set', key, value)) throw Error('simulated write failure');
    if (this.silent('set', key, value)) return;
    this.data.set(key, String(value)); this.writes.push(['set', key, String(value)]);
    this.after('set', key, value);
  }
  removeItem(key) {
    if (this.fail('remove', key)) throw Error('simulated remove failure');
    if (this.silent('remove', key)) return;
    this.data.delete(key); this.writes.push(['remove', key]); this.after('remove', key);
  }
}
function journal(before = original, next = after, phase = 'prepared') {
  return JSON.stringify({ version: 2, phase, before, after: next, changed: [P, B].filter(key => before[key] !== next[key]) });
}
function assertOriginals(memory, expected = original) {
  for (const key of [P, B]) assert.equal(memory.getItem(key), expected[key]);
}
function entries(memory) { return [...memory.data.entries()]; }

test('The entire application JavaScript parses', () => assert.doesNotThrow(() => new Function(script)));
test('An empty store stays empty and exposes the two original keys', () => {
  const m = new Memory(); assert.deepEqual(create(m).snapshot(), { [P]: null, [B]: null }); assert.deepEqual(m.writes, []);
});
test('Reading preserves exact legacy bytes including whitespace and unknown metadata', () => {
  const raw = { [P]: '  {"TEST ONLY":"ü\\n","extra":{"keep":true}}\n', [B]: '[broken{' }, m = new Memory(raw);
  assert.deepEqual(create(m).snapshot(), raw); assert.deepEqual(m.writes, []);
});
test('Single-key commit keeps the other key and archive unchanged', () => {
  const m = new Memory({ ...original, [A]: 'TEST ONLY: untouched archive' }), s = create(m);
  const result = s.commit(s.snapshot(), { [B]: after[B] });
  assert.deepEqual(result, { ...original, [B]: after[B] }); assertOriginals(m, result);
  assert.equal(m.getItem(A), 'TEST ONLY: untouched archive'); assert.equal(m.getItem(J), null);
});
test('Combined commit stores exact requested bytes and removes its journal', () => {
  const m = new Memory(original), s = create(m); assert.deepEqual(s.commit(s.snapshot(), after), after);
  assertOriginals(m, after); assert.equal(m.getItem(J), null);
});
test('Explicit null removes keys without converting them to the text null', () => {
  const m = new Memory(original), s = create(m), empty = { [P]: null, [B]: null };
  assert.deepEqual(s.commit(s.snapshot(), empty), empty); assert.equal(m.data.size, 0);
});
test('No-op commit performs no writes and returns a separate baseline object', () => {
  const m = new Memory(original), s = create(m), before = s.snapshot(), result = s.commit(before, { [P]: before[P] });
  assert.deepEqual(m.writes, []); assert.deepEqual(result, before); assert.notEqual(result, before);
});
for (const key of [P, B]) test('Stale client cannot overwrite after another client changes ' + key, () => {
  const m = new Memory(original), one = create(m), two = create(m), stale = two.snapshot();
  one.commit(one.snapshot(), { [key]: after[key] }); const saved = entries(m);
  assert.throws(() => two.commit(stale, after), /anderen Tab/);
  assert.throws(() => two.preserve(stale, 'TEST ONLY'), /anderen Tab/); assert.deepEqual(entries(m), saved);
});
test('Invalid comparison snapshots and changes are rejected without any writes', () => {
  for (const expected of [null, [], {}, { [P]: null }, { ...original, unknown: '' }, { [P]: 1, [B]: null }]) {
    const m = new Memory(original); assert.throws(() => create(m).commit(expected, after), /Vergleichsstand/); assert.deepEqual(m.writes, []);
  }
  for (const changes of [null, [], { unknown: '' }, { [P]: undefined }, { [P]: {} }, { [B]: 1 }]) {
    const m = new Memory(original), s = create(m); assert.throws(() => s.commit(s.snapshot(), changes), /Speicherauftrag/); assert.deepEqual(m.writes, []);
  }
});
test('Any existing journal blocks ordinary writes and archive append', () => {
  const m = new Memory({ ...original, [J]: '' }), s = create(m), before = s.snapshot();
  assert.throws(() => s.commit(before, after), /Offene Speichertransaktion/);
  assert.throws(() => s.preserve(before, 'TEST ONLY'), /Offene Speichertransaktion/); assert.deepEqual(m.writes, []);
});
test('A journal creation failure leaves both original keys unchanged', () => {
  const m = new Memory(original), s = create(m); m.fail = (op, key) => op === 'set' && key === J;
  assert.throws(() => s.commit(s.snapshot(), after)); assertOriginals(m); assert.equal(m.getItem(J), null);
});
test('A silently discarded journal is detected before any original write', () => {
  const m = new Memory(original), s = create(m); m.silent = (op, key) => op === 'set' && key === J;
  assert.throws(() => s.commit(s.snapshot(), after), /bestätigt/); assertOriginals(m); assert.deepEqual(m.writes, []);
});
test('Failure to read the new journal retains evidence without touching originals', () => {
  const m = new Memory(original), s = create(m);
  m.after = (op, key) => { if (op === 'set' && key === J) m.fail = (kind, name) => kind === 'get' && name === J; };
  assert.throws(() => s.commit(s.snapshot(), after)); m.fail = () => false;
  assertOriginals(m); assert.equal(JSON.parse(m.getItem(J)).phase, 'prepared');
});
for (const key of [P, B]) test('Failure writing ' + key + ' rolls back the complete transaction', () => {
  const m = new Memory(original), s = create(m); m.fail = (op, name, value) => op === 'set' && name === key && value === after[key];
  assert.throws(() => s.commit(s.snapshot(), after), /wiederhergestellt/); assertOriginals(m); assert.equal(m.getItem(J), null);
});
test('Silently discarded original writes are detected and rolled back', () => {
  const m = new Memory(original), s = create(m); m.silent = (op, key, value) => op === 'set' && key === B && value === after[B];
  assert.throws(() => s.commit(s.snapshot(), after), /wiederhergestellt/); assertOriginals(m); assert.equal(m.getItem(J), null);
});
test('Failure saving the commit marker rolls back both original keys', () => {
  const m = new Memory(original), s = create(m);
  m.fail = (op, key, value) => op === 'set' && key === J && JSON.parse(value).phase === 'committed';
  assert.throws(() => s.commit(s.snapshot(), after), /wiederhergestellt/); assertOriginals(m); assert.equal(m.getItem(J), null);
});
test('Failed rollback retains its journal, blocks writes and retries on restart', () => {
  const m = new Memory(original), s = create(m);
  m.fail = (op, key, value) => op === 'set' && ((key === B && value === after[B]) || (key === P && value === original[P]));
  assert.throws(() => s.commit(s.snapshot(), after), /Journal erhalten/);
  assert.equal(m.getItem(P), after[P]); assert.equal(m.getItem(B), original[B]); assert.equal(JSON.parse(m.getItem(J)).phase, 'prepared');
  assert.throws(() => s.commit(s.snapshot(), { [B]: 'TEST ONLY: other' }), /Offene Speichertransaktion/);
  m.fail = () => false; assert.equal(create(m).recover(), true); assertOriginals(m); assert.equal(m.getItem(J), null);
});
test('Rollback cleanup failure retains evidence and is safe to retry', () => {
  const m = new Memory(original), s = create(m);
  m.fail = (op, key, value) => (op === 'set' && key === B && value === after[B]) || (op === 'remove' && key === J);
  assert.throws(() => s.commit(s.snapshot(), after), /Journal erhalten/); assertOriginals(m); assert.notEqual(m.getItem(J), null);
  m.fail = () => false; assert.equal(create(m).recover(), true); assertOriginals(m);
});
for (const present of [original, { ...original, [P]: after[P] }, { ...original, [B]: after[B] }, after]) {
  const label = [P, B].map(key => present[key] === after[key] ? 'new' : 'old').join('/');
  test('Restart rolls back an uncommitted transaction at interruption point ' + label, () => {
    const m = new Memory({ ...present, [J]: journal() }); assert.equal(create(m).recover(), true);
    assertOriginals(m); assert.equal(m.getItem(J), null);
  });
}
test('Restart after the commit marker retains committed data and only clears the journal', () => {
  const m = new Memory({ ...after, [J]: journal(original, after, 'committed') }); assert.equal(create(m).recover(), true);
  assertOriginals(m, after); assert.deepEqual(m.writes, [['remove', J]]);
});
test('Commit cleanup failure reports success and cannot roll back on restart', () => {
  const m = new Memory(original), s = create(m); m.fail = (op, key) => op === 'remove' && key === J;
  assert.deepEqual(s.commit(s.snapshot(), after), after); assertOriginals(m, after); assert.equal(JSON.parse(m.getItem(J)).phase, 'committed');
  assert.throws(() => s.commit(after, original), /Offene Speichertransaktion/);
  m.fail = () => false; assert.equal(create(m).recover(), true); assertOriginals(m, after);
});
test('A one-time read failure after a durable commit marker cannot become a failed save', () => {
  const m = new Memory(original), s = create(m); let failOnce = false;
  m.after = (op, key, value) => { if (op === 'set' && key === J && JSON.parse(value).phase === 'committed') failOnce = true; };
  m.fail = (op, key) => { if (op === 'get' && key === J && failOnce) { failOnce = false; return true; } return false; };
  assert.deepEqual(s.commit(s.snapshot(), after), after); assertOriginals(m, after); assert.equal(m.getItem(J), null);
});
test('Durable commit remains successful after both transient marker read failure and cleanup failure', () => {
  const m = new Memory(original), s = create(m); let failOnce = false;
  m.after = (op, key, value) => { if (op === 'set' && key === J && JSON.parse(value).phase === 'committed') failOnce = true; };
  m.fail = (op, key) => {
    if (op === 'get' && key === J && failOnce) { failOnce = false; return true; }
    return op === 'remove' && key === J;
  };
  assert.deepEqual(s.commit(s.snapshot(), after), after); assertOriginals(m, after);
  assert.equal(JSON.parse(m.getItem(J)).phase, 'committed');
  assert.throws(() => s.commit(after, original), /Offene Speichertransaktion/);
  m.fail = () => false; assert.equal(create(m).recover(), true); assertOriginals(m, after);
});
test('Divergent data after a failed commit-marker read is retained and cannot be reported as saved', () => {
  const m = new Memory(original), s = create(m); let failOnce = false;
  m.after = (op, key, value) => {
    if (op === 'set' && key === J && JSON.parse(value).phase === 'committed') {
      failOnce = true; m.data.set(B, 'TEST ONLY: unrelated newer data');
    }
  };
  m.fail = (op, key) => { if (op === 'get' && key === J && failOnce) { failOnce = false; return true; } return false; };
  assert.throws(() => s.commit(s.snapshot(), after), /Journal erhalten/);
  assert.equal(m.getItem(P), after[P]); assert.equal(m.getItem(B), 'TEST ONLY: unrelated newer data');
  assert.equal(JSON.parse(m.getItem(J)).phase, 'committed');
  assert.throws(() => create(m).recover(), /stimmt nicht/);
});
const invalidJournals = {
  'malformed JSON': '{broken', 'null payload': 'null', 'array payload': '[]',
  'unsupported version': JSON.stringify({ version: 3, before: original }),
  'missing original key': JSON.stringify({ version: 1, before: { [P]: original[P] } }),
  'wrong original type': JSON.stringify({ version: 1, before: { ...original, [B]: [] } }),
  'unknown original key': JSON.stringify({ version: 1, before: { ...original, extra: '' } }),
  'missing new snapshot': JSON.stringify({ version: 2, phase: 'prepared', before: original, changed: [P, B] }),
  'unknown phase': JSON.stringify({ ...JSON.parse(journal()), phase: 'future' }),
  'duplicate changed keys': JSON.stringify({ ...JSON.parse(journal()), changed: [P, P, B] }),
  'unknown changed key': JSON.stringify({ ...JSON.parse(journal()), changed: [P, B, 'unknown'] }),
  'incomplete changed keys': JSON.stringify({ ...JSON.parse(journal()), changed: [P] }),
  'empty changed keys': JSON.stringify({ ...JSON.parse(journal()), changed: [] }),
  'wrong changed-key type': JSON.stringify({ ...JSON.parse(journal()), changed: P }),
  'wrong new raw type': JSON.stringify({ ...JSON.parse(journal()), after: { ...after, [B]: false } })
};
for (const [label, raw] of Object.entries(invalidJournals)) test('Recovery preserves all bytes for ' + label, () => {
  const m = new Memory({ ...after, [J]: raw, [A]: 'TEST ONLY: evidence' }), before = entries(m);
  assert.throws(() => create(m).recover(), /ungültig/); assert.deepEqual(entries(m), before); assert.deepEqual(m.writes, []);
});
for (const key of [P, B]) test('A divergent ' + key + ' prevents any rollback write', () => {
  const m = new Memory({ ...after, [key]: 'TEST ONLY: newer foreign bytes', [J]: journal() }), before = entries(m);
  assert.throws(() => create(m).recover(), /Keine automatische Überschreibung/); assert.deepEqual(entries(m), before); assert.deepEqual(m.writes, []);
});
test('Divergence in an unchanged key also blocks recovery', () => {
  const next = { ...original, [P]: after[P] }, m = new Memory({ ...next, [B]: 'TEST ONLY: changed elsewhere', [J]: journal(original, next) }), before = entries(m);
  assert.throws(() => create(m).recover(), /Keine automatische Überschreibung/); assert.deepEqual(entries(m), before);
});
test('A committed journal with mismatched live data is preserved without writes', () => {
  const m = new Memory({ ...original, [J]: journal(original, after, 'committed') }), before = entries(m);
  assert.throws(() => create(m).recover(), /stimmt nicht/); assert.deepEqual(entries(m), before); assert.deepEqual(m.writes, []);
});
test('Legacy v1 journal clears only when original bytes already match', () => {
  const m = new Memory({ ...original, [J]: JSON.stringify({ version: 1, before: original }) });
  assert.equal(create(m).recover(), true); assertOriginals(m); assert.deepEqual(m.writes, [['remove', J]]);
});
test('Ambiguous legacy v1 recovery retains current data and journal verbatim', () => {
  const m = new Memory({ ...after, [J]: JSON.stringify({ version: 1, before: original }) }), before = entries(m);
  assert.throws(() => create(m).recover(), /nicht eindeutig/); assert.deepEqual(entries(m), before); assert.deepEqual(m.writes, []);
});
test('Recovery restores originally missing keys as absent keys', () => {
  const missing = { [P]: null, [B]: null }, m = new Memory({ [P]: after[P], [J]: journal(missing, after) });
  assert.equal(create(m).recover(), true); assert.equal(m.data.size, 0);
});
test('Read failure during recovery causes no writes', () => {
  const m = new Memory({ ...after, [J]: journal() }), before = entries(m);
  m.fail = (op, key) => op === 'get' && key === B;
  assert.throws(() => create(m).recover(), /read failure/); assert.deepEqual(entries(m), before); assert.deepEqual(m.writes, []);
});
test('A change during rollback stops before touching the newly changed key', () => {
  const m = new Memory({ ...after, [J]: journal() });
  m.after = (op, key) => { if (op === 'set' && key === P) m.data.set(B, 'TEST ONLY: external newer value'); };
  assert.throws(() => create(m).recover(), /zwischenzeitlich/); assert.equal(m.getItem(B), 'TEST ONLY: external newer value'); assert.notEqual(m.getItem(J), null);
});
test('Corrupt original data is archived and exported byte-for-byte before replacement', () => {
  const corrupt = { [P]: '{broken\n', [B]: '  [broken' }, m = new Memory(corrupt), s = create(m), before = s.snapshot();
  assert.deepEqual(s.emergency().original, corrupt); s.preserve(before, 'TEST ONLY: replacement');
  assert.deepEqual(JSON.parse(m.getItem(A))[0].original, corrupt); assert.deepEqual(s.commit(before, original), original);
  assert.deepEqual(JSON.parse(m.getItem(A))[0].original, corrupt);
});
test('Archive append retains previous entries and their additional metadata', () => {
  const old = { date: '2000-01-01T00:00:00.000Z', reason: 'TEST ONLY', original, extra: { preserve: true } };
  const m = new Memory({ ...after, [A]: JSON.stringify([old]) }), s = create(m), baseline = s.snapshot();
  s.preserve(baseline, 'TEST ONLY: next'); const saved = JSON.parse(m.getItem(A));
  assert.deepEqual(saved[0], old); assert.deepEqual(saved[1].original, after);
  baseline[P] = 'TEST ONLY: mutated caller object'; assert.deepEqual(JSON.parse(m.getItem(A))[1].original, after);
});
for (const raw of ['{broken', '{}', 'null', '[null]', '[{}]', '[{"original":{}}]']) test('Malformed archive is not replaced: ' + raw, () => {
  const m = new Memory({ ...original, [A]: raw }), s = create(m), before = entries(m);
  assert.throws(() => s.preserve(s.snapshot(), 'TEST ONLY'), /Originaldatenarchiv nicht lesbar/); assert.deepEqual(entries(m), before); assert.deepEqual(m.writes, []);
});
test('Archive write, read and readback failures prevent a successful preservation result', () => {
  for (const mode of ['set', 'get', 'silent']) {
    const m = new Memory(original), s = create(m);
    m.fail = (op, key) => key === A && op === mode; m.silent = (op, key) => mode === 'silent' && op === 'set' && key === A;
    assert.throws(() => s.preserve(s.snapshot(), 'TEST ONLY')); assertOriginals(m); assert.equal(m.getItem(J), null);
  }
});
test('Caller cannot append to the archive without a reason', () => {
  const m = new Memory(original), s = create(m); assert.throws(() => s.preserve(s.snapshot(), ''), /Grund/); assert.deepEqual(m.writes, []);
});
test('Commit result never silently adopts an unrelated newer snapshot', () => {
  const m = new Memory(original), s = create(m);
  m.after = (op, key) => { if (op === 'remove' && key === J) m.data.set(B, 'TEST ONLY: later writer'); };
  const expected = { ...original, [P]: after[P] }, result = s.commit(s.snapshot(), { [P]: after[P] });
  assert.deepEqual(result, expected); assert.throws(() => s.check(result), /anderen Tab/); assert.equal(m.getItem(B), 'TEST ONLY: later writer');
});
test('Emergency export preserves original data, journal and archive as raw strings', () => {
  const m = new Memory({ ...after, [J]: '{invalid journal', [A]: '{invalid archive' });
  assert.deepEqual(create(m).emergency(), { format: 'sebastians-buero.raw-recovery.v1', original: after, journal: '{invalid journal', archive: '{invalid archive' });
  assert.deepEqual(m.writes, []);
});
test('Emergency export cannot silently claim completeness after a read failure', () => {
  const m = new Memory(original), s = create(m); m.fail = (op, key) => op === 'get' && key === A;
  assert.throws(() => s.emergency(), /read failure/); assert.deepEqual(m.writes, []);
});

