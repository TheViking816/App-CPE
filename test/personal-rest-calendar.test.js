import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarDayMarks, personalRestMarks, personalVacationMarks } from '../src/personalRestCalendar.js';

test('all group and weekly rests show DS regardless of origin', () => {
  assert.deepEqual(personalRestMarks('2026-10-09', 'A - N'), [{ type: 'rest-a', label: 'DS' }]);
  assert.deepEqual(personalRestMarks('2026-10-12', 'B - N'), [{ type: 'rest-b', label: 'DS' }]);
  assert.deepEqual(personalRestMarks('2026-10-23', 'C - N'), [{ type: 'rest-c', label: 'DS' }]);
  assert.deepEqual(personalRestMarks('2026-10-10', 'A - N'), [{ type: 'week-n', label: 'DS' }]);
  assert.deepEqual(personalRestMarks('2026-10-03', 'A - V'), [{ type: 'week-v', label: 'DS' }]);
});

test('manual rest, chosen holiday and removed rest override the group calendar', () => {
  const date = '2026-10-09';
  assert.deepEqual(personalRestMarks(date, 'A - N', [{ work_date: date, day_type: 'REST' }]), [{ type: 'manual-rest', label: 'DS' }]);
  assert.deepEqual(personalRestMarks(date, 'A - N', [{ work_date: date, day_type: 'FS' }]), [{ type: 'chosen-holiday', label: 'FS' }]);
  assert.deepEqual(personalRestMarks(date, 'A - N', [{ work_date: date, day_type: 'WORK' }]), []);
});

test('salary VA and FM take precedence over rest edits', () => {
  const date = '2026-10-09';
  const override = [{ work_date: date, day_type: 'REST' }];
  assert.deepEqual(personalRestMarks(date, 'A - N', override, [{ work_date: date, concept_type: 'VA' }]), [{ type: 'vacation', label: 'VA' }]);
  assert.deepEqual(personalRestMarks(date, 'A - N', override, [{ work_date: date, concept_type: 'FM' }]), [{ type: 'training', label: 'FM' }]);
  assert.deepEqual(personalRestMarks(date, 'A - N', override, [{ work_date: date, concept_type: 'FM' }, { work_date: date, concept_type: 'VA' }]), [{ type: 'vacation', label: 'VA' }]);
  assert.deepEqual(personalRestMarks('2026-12-25', 'A - N', [], [{ work_date: '2026-12-25', concept_type: 'VA' }]), [{ type: 'vacation', label: 'VA' }]);
  assert.deepEqual(personalRestMarks('2026-10-10', 'A - N', [], [{ work_date: '2026-10-10', concept_type: 'VA' }]), [{ type: 'vacation', label: 'VA' }]);
});

test('VA appears in the vacation calendar from the shared salary records', () => {
  const rows = [{ work_date: '2026-10-10', concept_type: 'VA' }, { work_date: '2026-10-11', concept_type: 'FM' }];
  assert.deepEqual(personalVacationMarks('2026-10-10', rows), [{ type: 'vacation', label: 'VA' }]);
  assert.deepEqual(personalVacationMarks('2026-10-11', rows), [{ type: 'training', label: 'FM' }]);
});

test('VP appears in both calendars from the shared paid-day record', () => {
  const date = '2026-11-23';
  const rows = [{ work_date: date, concept_type: 'VP' }];
  assert.deepEqual(personalRestMarks(date, 'A - N', [], rows), [{ type: 'paid-leave', label: 'VP' }]);
  assert.deepEqual(personalVacationMarks(date, rows), [{ type: 'paid-leave', label: 'VP' }]);
});

test('a blank portal day leaves a working holiday unmarked and preserves company closures', () => {
  const officialDays = { '2026-12-08': '', '2026-12-25': '' };
  assert.deepEqual(calendarDayMarks('2026-12-08', false, 'A-V', [], [], officialDays), []);
  assert.deepEqual(calendarDayMarks('2026-12-25', false, 'A-V', [], [], officialDays), [{ type: 'holiday', label: 'FI' }]);
  assert.deepEqual(calendarDayMarks('2026-12-08', false, 'A-V', [], [], { '2026-12-08': 'FH' }), [{ type: 'holiday', label: 'FH' }]);
});
