import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventDays, taskDay, toEventBody, groupByDay } from '../js/model.js';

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
  assert.deepEqual(b.start, { date: '2027-01-31' });
  assert.deepEqual(b.end, { date: '2027-02-01' });
});

test('toEventBody keeps a multi-day all-day event through its last day', () => {
  const b = toEventBody({ ...base, allDay: true, date: '2027-01-31', endDate: '2027-02-02' });
  assert.deepEqual(b.end, { date: '2027-02-03' });
});

test('toEventBody defaults a timed event to one hour in the given time zone', () => {
  const b = toEventBody(base);
  assert.equal(b.summary, '牙醫');
  assert.deepEqual(b.start, { dateTime: '2027-01-12T14:00:00', timeZone: 'Asia/Taipei' });
  assert.deepEqual(b.end, { dateTime: '2027-01-12T15:00:00', timeZone: 'Asia/Taipei' });
  assert.deepEqual(b.reminders, { useDefault: true });
  assert.equal(b.recurrence, undefined);
});

test('toEventBody rolls a default end past midnight into the next day', () => {
  assert.deepEqual(toEventBody({ ...base, start: '23:30' }).end, { dateTime: '2027-01-13T00:30:00', timeZone: 'Asia/Taipei' });
});

test('toEventBody maps reminder minutes, no reminder, and weekly repeat', () => {
  assert.deepEqual(toEventBody({ ...base, reminder: 30 }).reminders, { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] });
  assert.deepEqual(toEventBody({ ...base, reminder: 'none' }).reminders, { useDefault: false, overrides: [] });
  assert.deepEqual(toEventBody({ ...base, repeat: 'WEEKLY' }).recurrence, ['RRULE:FREQ=WEEKLY']);
});

test('groupByDay files events and dated tasks per day and keeps undated tasks apart', () => {
  const ev = { id: 'e', start: { date: '2027-01-12' }, end: { date: '2027-01-14' } };
  const t1 = { id: 't1', due: '2027-01-13T00:00:00.000Z' }, t2 = { id: 't2' };
  const { days, undated } = groupByDay([ev], [t1, t2]);
  assert.deepEqual(days['2027-01-12'], { events: [ev], tasks: [] });
  assert.deepEqual(days['2027-01-13'], { events: [ev], tasks: [t1] });
  assert.deepEqual(undated, [t2]);
});
