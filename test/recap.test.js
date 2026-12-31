import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recapStats, start } from '../src/recap.js';
import { campaign } from '../server/recap.js';
import { serve } from '../api/recap.js';

test('public launch on December 31 in Madrid and archive', () => {
  assert.equal(start, Date.parse('2026-12-31T15:37:00Z'));
  assert.equal(campaign(Date.parse('2026-12-31T15:36:59Z')), 'waiting');
  assert.equal(campaign(Date.parse('2026-12-31T15:37:00Z')), 'active');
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
  return async (action, chapa = '12345', now = start, supportAccess = false, preview = true) => {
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
    return serve({ method: 'POST', body: { token: 'test', action, chapa: '72683', preview } }, res, {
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
  assert.equal((await call('visit', '12345', start, false, false)).body.phase, 'active');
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

test('ranking is session scoped and only exposes anonymous metrics from both rankings', async () => {
  const response = {
    setHeader() {},
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      return body;
    },
  };
  const metrics = {
    count: 20,
    participants: 54,
    maximum: 341,
    position: 23,
    peak: {
      amount: 400.12,
      position: 30,
      participants: 54,
      maximum: 2200.32,
      updatedAt: '2026-12-31T02:10:00Z',
    },
  };
  const query = (chapa, now, supportAccess = false) =>
    serve(
      {
        method: 'POST',
        body: { token: 'session', action: 'ranking', preview: true, chapa: '72683', score: 900 },
      },
      response,
      {
        now,
        currentUser: () => ({ chapa, supportAccess }),
        rankForSession: (token) => {
          assert.equal(token, 'session');
          return {
            ...metrics,
            peak: { ...metrics.peak, winnerName: 'private', chapa: '12345' },
            chapa: '12345',
            name: 'private',
          };
        },
      },
    );
  assert.equal((await query('12345', start - 1)).phase, 'waiting');
  assert.deepEqual(await query('72683', start - 1), metrics);
  assert.deepEqual(await query('12345', start), metrics);
  await query('72683', start, true);
  assert.equal(response.code, 403);
});
test('failed database calculation is never presented as a rank', async () => {
  const response = {
    setHeader() {},
    status(code) {
      this.code = code;
      return this;
    },
    json() {
      return this.code;
    },
  };
  const result = await serve({ method: 'POST', body: { token: 'session', action: 'ranking' } }, response, {
    now: start,
    currentUser: () => ({ chapa: '12345' }),
    rankForSession: () => null,
  });
  assert.equal(result, 503);
});

import { peakScore } from '../src/recapPeak.js';
import { buildManualSalaryMonths } from '../src/manualSalary.js';

test('highest wage uses one complete work shift, excludes paid leave, extras and next year', () => {
  const best = {
    date: '2026-03-10',
    shift: '08-14',
    base: 200,
    complement: 15,
    prima: 55,
    relayHour: 20,
    remate: 60,
    continuousDoubleMeal: 10,
    total: 360,
  };
  const data = recapStats(
    [
      {
        key: '2026-03',
        total: 3000,
        extraPay: 1700,
        items: [
          { payroll: best },
          { payroll: { date: best.date, shift: '14-20', total: 330 } },
          { isVacation: true, payroll: { total: 610 } },
        ],
      },
      { key: '2027-01', total: 900, items: [{ payroll: { total: 900 } }] },
    ],
    18,
  );
  assert.equal(data.best, best);
  assert.equal(data.days, 1);
  assert.equal(recapStats([], 18).best, null);
});
test('batch uses payroll engine including manual premium and excludes 2027', () => {
  const manual = ['2026-03-01', '2026-03-10', '2027-01-03'].map((work_date, i) => ({
    id: i + 1,
    work_date,
    shift: '02-08',
    specialty: 'ESTIBADOR',
    worker_group: 'I',
    premium: i === 2 ? 5000 : 51,
  }));
  const expected = recapStats(buildManualSalaryMonths({}, manual, {}), 18).best;
  assert.equal(expected.prima, 51);
  assert.equal(peakScore({ saved: {}, manual }, {}, {}), Math.round(expected.total * 100));
});
