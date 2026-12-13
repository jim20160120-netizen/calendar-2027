// Turn Google Calendar / Tasks data into per-day lists, and form input into event bodies.
// Dates are 'YYYY-MM-DD' strings throughout; arithmetic goes through UTC so DST never shifts a day.

const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

export function eventDays(ev) {
  let first, last;
  if (ev.start.date) {
    first = ev.start.date;
    last = addDays(ev.end.date, -1); // all-day end date is exclusive
  } else {
    // dateTime carries the calendar's own offset, so its date part is the local date
    first = ev.start.dateTime.slice(0, 10);
    last = ev.end.dateTime.slice(0, 10);
    if (last > first && ev.end.dateTime.slice(11, 19) === '00:00:00') last = addDays(last, -1);
  }
  const days = [];
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d);
  return days.length ? days : [first];
}

// Timed events of 24h or more can't be expressed by the editor (one date + two times).
export const isLongTimed = ev => !!ev.start.dateTime && Date.parse(ev.end.dateTime) - Date.parse(ev.start.dateTime) >= 864e5;

export const taskDay =task => task.due?.slice(0, 10) ?? null;

// form: { title, allDay, date, endDate (all-day only, optional), start, end, location, notes, reminder: 'default'|'none'|minutes, repeat: ''|'DAILY'|..., tz }
export function toEventBody(f) {
  const body = { summary: f.title, location: f.location, description: f.notes };
  if (f.allDay) {
    // PATCH merges nested objects, so the unused form must be nulled explicitly
    body.start = { date: f.date, dateTime: null, timeZone: null };
    body.end = { date: addDays(f.endDate > f.date ? f.endDate : f.date, 1), dateTime: null, timeZone: null };
  } else {
    // a timed event lasts under 24 hours here; longer ones are edited in Google Calendar (see isLongTimed)
    const toMin = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
    const startMin = toMin(f.start);
    let endMin = f.end ? toMin(f.end) : startMin + 60;
    if (endMin <= startMin && f.end) endMin += 24 * 60; // an end before the start means past midnight
    const endDate = addDays(f.date, Math.floor(endMin / 1440));
    const hhmm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    body.start = { dateTime: `${f.date}T${f.start}:00`, timeZone: f.tz, date: null };
    body.end = { dateTime: `${endDate}T${hhmm(endMin)}:00`, timeZone: f.tz, date: null };
  }
  body.reminders = f.reminder === 'default' ? { useDefault: true, overrides: [] }
    : { useDefault: false, overrides: f.reminder === 'none' ? [] : [{ method: 'popup', minutes: +f.reminder }] };
  if (f.repeat) body.recurrence = [`RRULE:FREQ=${f.repeat}`];
  return body;
}

export function groupByDay(events, tasks) {
  const days = {}, undated = [];
  const slot = d => (days[d] ||= { events: [], tasks: [] });
  for (const ev of events) for (const d of eventDays(ev)) slot(d).events.push(ev);
  for (const t of tasks) {
    const d = taskDay(t);
    d ? slot(d).tasks.push(t) : undated.push(t);
  }
  return { days, undated };
}

// Day key -> [{ name, kind }] from the holidays calendar. kind: 'work' (make-up workday), 'off' (day off), '' (observance only).
// Google writes 公眾假日/國定假日 or "Public holiday" in description for days off; observances like 母親節 say otherwise.
export function holidayDays(events) {
  const days = {};
  for (const ev of events) {
    const name = ev.summary || '';
    const kind = /補班|補行上班|調整上班/.test(name) ? 'work'
      : /假|Public holiday/i.test(`${name} ${ev.description || ''}`) ? 'off' : '';
    for (const d of eventDays(ev)) (days[d] ||= []).push({ name, kind });
  }
  return days;
}
