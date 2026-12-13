import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventDays, taskDay, toEventBody, groupByDay, isLongTimed, holidayDays, eventColor, dotFill, DEFAULT_COLOR } from '../js/model.js';

test('an all-day event spanning months covers every day, end date excluded', () => {
  const ev = { start: { date: '2027-01-31' }, end: { date: '2027-02-03' } };
  assert.deepEqual(eventDays(ev), ['2027-01-31', '2027-02-01', '2027-02-02']);
});

test('a one-day all-day event does not spill into the next day', () => {
  assert.deepEqual(eventDays({ start: { date: '2027-01-12' }, end: { date: '2027-01-13' } }), ['2027-01-12']);
});

test('a timed event uses the calendar-local date written in dateTime', () => {
  const ev = { start: { dateTime: '2027-01-12T23:30:00+08:00' }, end: { dateTime: '2027-01-13T01:00:00+08:00' } };
  assert.deepEqual(eventDays(ev), ['2027-01-12', '2027-01-13']);
});

test('a timed event ending exactly at midnight stays on its own day', () => {
  const ev = { start: { dateTime: '2027-01-12T22:00:00+08:00' }, end: { dateTime: '2027-01-13T00:00:00+08:00' } };
  assert.deepEqual(eventDays(ev), ['2027-01-12']);
});

test('taskDay reads the due date without timezone shifting', () => {
  assert.equal(taskDay({ due: '2027-05-12T00:00:00.000Z' }), '2027-05-12');
  assert.equal(taskDay({ title: 'no date' }), null);
});

const base = { title: '牙醫', allDay: false, date: '2027-01-12', start: '14:00', end: '', location: '', notes: '', reminder: 'default', repeat: '', tz: 'Asia/Taipei' };

test('toEventBody builds an all-day event with an exclusive end date', () => {
  const b = toEventBody({ ...base, allDay: true, date: '2027-01-31' });
  assert.equal(b.start.date, '2027-01-31');
  assert.equal(b.end.date, '2027-02-01');
});

test('toEventBody keeps a multi-day all-day event through its last day', () => {
  const b = toEventBody({ ...base, allDay: true, date: '2027-01-31', endDate: '2027-02-02' });
  assert.equal(b.end.date, '2027-02-03');
});

test('toEventBody defaults a timed event to one hour in the given time zone', () => {
  const b = toEventBody(base);
  assert.equal(b.summary, '牙醫');
  assert.deepEqual(b.start, { dateTime: '2027-01-12T14:00:00', timeZone: 'Asia/Taipei', date: null });
  assert.deepEqual(b.end, { dateTime: '2027-01-12T15:00:00', timeZone: 'Asia/Taipei', date: null });
  assert.deepEqual(b.reminders, { useDefault: true, overrides: [] });
  assert.equal(b.recurrence, undefined);
});

test('toEventBody rolls a default end past midnight into the next day', () => {
  assert.equal(toEventBody({ ...base, start: '23:30' }).end.dateTime, '2027-01-13T00:30:00');
});

test('toEventBody maps reminder minutes, no reminder, and weekly repeat', () => {
  assert.deepEqual(toEventBody({ ...base, reminder: 30 }).reminders, { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] });
  assert.deepEqual(toEventBody({ ...base, reminder: 'none' }).reminders, { useDefault: false, overrides: [] });
  assert.deepEqual(toEventBody({ ...base, repeat: 'WEEKLY' }).recurrence, ['RRULE:FREQ=WEEKLY']);
});

test('toEventBody clears the other start/end form so a PATCH can switch all-day and timed', () => {
  const all = toEventBody({ ...base, allDay: true });
  assert.deepEqual(all.start, { date: '2027-01-12', dateTime: null, timeZone: null });
  const timed = toEventBody(base);
  assert.equal(timed.start.date, null);
  assert.equal(timed.end.date, null);
});

test('toEventBody clears old overrides when switching back to default reminders', () => {
  assert.deepEqual(toEventBody(base).reminders, { useDefault: true, overrides: [] });
});

test('isLongTimed flags timed events lasting 24 hours or more', () => {
  const ev = (s, e) => ({ start: { dateTime: s }, end: { dateTime: e } });
  assert.equal(isLongTimed(ev('2027-01-10T09:00:00+08:00', '2027-01-12T17:00:00+08:00')), true);
  assert.equal(isLongTimed(ev('2027-01-12T23:00:00+08:00', '2027-01-13T01:00:00+08:00')), false);
  assert.equal(isLongTimed({ start: { date: '2027-01-10' }, end: { date: '2027-01-13' } }), false);
});

test('groupByDay files events and dated tasks per day and keeps undated tasks apart', () => {
  const ev = { id: 'e', start: { date: '2027-01-12' }, end: { date: '2027-01-14' } };
  const t1 = { id: 't1', due: '2027-01-13T00:00:00.000Z' }, t2 = { id: 't2' };
  const { days, undated } = groupByDay([ev], [t1, t2]);
  assert.deepEqual(days['2027-01-12'], { events: [ev], tasks: [] });
  assert.deepEqual(days['2027-01-13'], { events: [ev], tasks: [t1] });
  assert.deepEqual(undated, [t2]);
});

test('holiday calendar entries become day off, make-up workday or plain observance', () => {
  const one = (summary, description, date = '2027-02-06') => ({ summary, description, start: { date }, end: { date: '2027-02-07' } });
  assert.deepEqual(holidayDays([
    one('春節', '國定假日'),
    one('補班', '', '2027-02-06'),
    one('母親節', '紀念日', '2027-02-06'),
  ]), { '2027-02-06': [{ name: '春節', kind: 'off' }, { name: '補班', kind: 'work' }, { name: '母親節', kind: '' }] });
});

test('event colours: colorId, default, mixed pie', () => {
  assert.equal(eventColor({ colorId: '11' }), '#d50000');
  assert.equal(eventColor({}), DEFAULT_COLOR);
  assert.equal(dotFill([{ colorId: '2' }, { colorId: '2' }]), '#33b679');
  assert.equal(dotFill([{ colorId: '2' }, {}]), `conic-gradient(#33b679 0% 50%, ${DEFAULT_COLOR} 50% 100%)`);
});
