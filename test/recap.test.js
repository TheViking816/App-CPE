import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recapStats, start } from '../src/recap.js';
import { campaign } from '../server/recap.js';
import { serve } from '../api/recap.js';

test('Madrid midnight and archive', () => {
  assert.equal(campaign(Date.parse('2026-12-31T22:59:59Z')), 'waiting');
  assert.equal(campaign(Date.parse('2026-12-31T23:00:00Z')), 'active');
  assert.equal(campaign(Date.parse('2027-12-31T23:00:00Z')), 'archive');
});

test('excludes paid concepts from shifts, keeps gross and extra withholding', () => {
  const items = Array.from({ length: 20 }, (_, i) => ({
    payroll: { date: '2026-01-' + String(i + 1).padStart(2, '0'), shift: '08-14' },
    buque: ' Buque ' + i,
  }));
  items.push(...items.slice(0, 10).map((i) => ({ ...i, payroll: { ...i.payroll, shift: '20-02' } })));
  items.push(
    ...['isVacation', 'isTraining', 'isPaidLeave', 'isUnionLeave', 'isMonitorDay'].map((key) => ({
      [key]: true,
      payroll: {},
    })),
  );
  const stats = recapStats(
    [
      { key: '2026-01', items, total: 1000, extraPay: 200, extraIrpf: 10 },
      { key: '2027-01', items, total: 999 },
    ],
    20,
  );
  assert.equal(stats.net, 820);
  assert.equal(stats.days, 20);
  assert.equal(stats.count, 30);
  assert.equal(stats.vacations, 1);
  assert.equal(stats.badges.length, 4);
  assert.equal(recapStats([], 18).badges.length, 0);
});

function setup() {
  const files = new Map();
  return async (action, chapa = '12345', now = start, supportAccess = false) => {
    const res = {
      setHeader() {},
      status(code) {
        this.code = code;
        return this;
      },
      json(body) {
        return { code: this.code, body };
      },
    };
    const write = (pathname) => files.set(pathname, { pathname, uploadedAt: new Date(now) });
    return serve({ method: 'POST', body: { token: 'test', action, chapa: '72683', preview: true } }, res, {
      now,
      currentUser: () => ({ chapa, supportAccess, createdAt: '2026-02-01' }),
      claim: (path) => {
        if (files.has(path)) return false;
        write(path);
        return true;
      },
      write,
      list: ({ prefix }) => ({ blobs: [...files.values()].filter((b) => b.pathname.startsWith(prefix)) }),
    });
  };
}
test('monitor access derived from server session, first opening per account', async () => {
  const call = setup();
  assert.equal((await call('auto', '12345', start - 1)).body.phase, 'waiting');
  assert.equal((await call('monitor')).code, 403);
  assert.equal((await call('monitor', '72683', start, true)).code, 403);
  await call('visit');
  const results = await Promise.all([call('auto'), call('auto')]);
  assert.deepEqual(
    results.map((r) => r.body.show),
    [true, false],
  );
  await call('started');
  await call('closed');
  await call('visit', '12345', start + 5000);
  await call('replay');
  await call('completed');
  const {
    body: { rows },
  } = await call('monitor', '72683');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].views, 2);
  assert.ok(rows[0].started && rows[0].closed && rows[0].completed);
  assert.equal(Date.parse(rows[0].last) - Date.parse(rows[0].first), 5000);
});

test('only the verified owner can rehearse, with independent January access and monitor', async () => {
  const call = setup();
  const early = (action) => call(action, '72683', start - 1);
  assert.equal((await call('auto', '72683', start - 1, true)).code, 403);
  assert.equal((await call('visit', '12345', start - 1)).body.phase, 'waiting');
  assert.equal((await early('visit')).body.phase, 'rehearsal');
  assert.equal((await early('auto')).body.show, true);
  assert.equal((await early('auto')).body.show, false);
  assert.equal((await early('monitor')).body.rows.length, 1);
  assert.equal((await call('monitor', '72683')).body.rows.length, 0);
  assert.equal((await call('auto', '72683')).body.show, true);
  assert.equal((await call('auto', '12345')).body.show, true);
});
import { countWork, standing, saveScore } from '../server/ranking.js';

test('owl requires ten 02-08 shifts regardless of other evening/night shifts', () => {
  const score = (n) =>
    recapStats(
      [
        {
          key: '2026-01',
          total: 0,
          items: Array.from({ length: 22 }, (_, i) => ({
            payroll: { date: '2026-01-01', shift: i < n ? '02-08' : ['18-00', '19-01', '20-02'][i % 3] },
          })),
        },
      ],
      0,
    ).badges;
  assert.equal(
    score(9).some((b) => b[1] === '🦉'),
    false,
  );
  assert.equal(score(10).find((b) => b[1] === '🦉')[3], '10 supers de 02 a 08 h');
});
test('anonymous position uses competition ranking and ignores zero totals', () => {
  const scores = { a: 21, b: 15, c: 15, d: 7, e: 0 };
  assert.deepEqual(standing(scores, 'b'), { position: 2, count: 15, maximum: 21, participants: 4 });
  assert.equal(standing(scores, 'd').position, 4);
  assert.deepEqual(standing({ a: 5 }, 'a'), { count: 5, participants: 1 });
});
test('server counts only 2026 and deduplicates a personal import', () => {
  const manual = ['2026-02-01', '2026-02-02', '2027-01-01'].map((work_date) => ({
    work_date,
    shift: '02-08',
    worker_group: 'I',
    specialty: 'ESTIBADOR',
  }));
  const pilot = {
    schemaVersion: 1,
    chapa: '12345',
    journals: {
      year: 2026,
      month: 2,
      rows: [
        { dia: 1, jornada: '02-08', especialidad: 'ESTIBADOR' },
        { dia: 3, jornada: '02-08', especialidad: 'ESTIBADOR' },
      ],
    },
  };
  assert.equal(countWork({}, manual, pilot, null, '12345'), 3);
  assert.equal(countWork({}, manual, pilot, null, '54321'), 2);
});
test('ranking retries a concurrent write and replaces a corrected score', async () => {
  let values = null;
  const read = async () => (values ? { stream: JSON.stringify(values), blob: { etag: 'test' } } : null);
  const write = async (_, body, options) => {
    if (!values) {
      values = { other: 30 };
      throw new Error('conflict');
    }
    assert.equal(options.ifMatch, 'test');
    values = JSON.parse(body);
  };
  const save = (count) => saveScore('scores', 'me', count, read, write);
  assert.equal((await save(10)).position, 2);
  assert.equal((await save(31)).position, 1);
  assert.equal((await save(0)).participants, 1);
});
