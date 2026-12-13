import { LAYOUT, cellRect, daysInMonth } from './layout.js';
import { NUMBER_BOX, pickAccent, themeVars } from './theme.js';
import { groupByDay, toEventBody, isLongTimed, holidayDays, eventDays, taskDay, eventColor, dotFill } from './model.js';
import * as G from './google.js';
import * as sfx from './sound.js';

const $ = id => document.getElementById(id);
const WEEK = '日一二三四五六';
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const pad = n => String(n).padStart(2, '0');
const dayKey = (m, d) => `2027-${pad(m + 1)}-${pad(d)}`;
const stage = $('stage'), img = $('img');
const dayDlg = $('dayDlg'), weekDlg = $('weekDlg'), todoDlg = $('todoDlg'), editDlg = $('editDlg'), form = $('editForm');

const todayKey = () => { const n = new Date(); return n.getFullYear() === 2027 ? dayKey(n.getMonth(), n.getDate()) : null; };
let today = todayKey();
const home = () => (today ? +today.slice(5, 7) - 1 : 0); // before 2027 "today" means January
let month = home();
let kind, events = [], weekEvents = [], tasks = [], holidays = {}, grouped = { days: {}, undated: [] };
let openDay = null, editing = null;

if (new URLSearchParams(location.search).has('grid')) document.body.classList.add('grid');

let toastTimer;
const hideToast = () => ($('toast').style.display = 'none');
function toast(msg, action) {
  const t = $('toast');
  // put it inside the open modal dialog; anything outside is covered and unclickable
  ([editDlg, todoDlg, weekDlg, dayDlg].find(d => d.open) || document.body).append(t);
  t.replaceChildren(msg);
  if (action) {
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = action.label;
    b.onclick = action.run;
    t.append(' ', b);
  }
  t.style.display = 'block';
  clearTimeout(toastTimer);
  if (!action) toastTimer = setTimeout(hideToast, 4000);
}

function handle(e) {
  // keep what is on screen (and typed) so it can be retried right after signing in again
  if (e instanceof G.AuthError) {
    updateBar();
    toast('登入已過期，重新登入後再按一次。', { label: '重新登入', run: () => { hideToast(); signIn(); } });
  } else toast(e.message || String(e));
}

// ---------- image, theme, day buttons ----------

function layout() {
  kind = innerWidth / innerHeight < 1 ? 'mobile' : 'desktop';
  const L = LAYOUT[kind];
  const s = Math.min(innerWidth / L.w, innerHeight / L.h); // whole image visible, so % positions stay on it
  stage.style.width = L.w * s + 'px';
  stage.style.height = L.h * s + 'px';
  const src = monthSrc(month);
  if (!img.src.endsWith(src)) img.src = src;
  img.alt = `2027 年 ${month + 1} 月`;
  drawDays();
}

const themes = {};
img.addEventListener('load', () => {
  const key = kind + month;
  if (!themes[key]) {
    const [x, y, w, h] = NUMBER_BOX[kind];
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.drawImage(img, x, y, w, h, 0, 0, w, h);
    themes[key] = themeVars(pickAccent(g.getImageData(0, 0, w, h).data));
  }
  for (const [k, v] of Object.entries(themes[key])) document.documentElement.style.setProperty(k, v);
});

function drawDays() {
  today = todayKey();
  stage.querySelectorAll('.day, .title').forEach(b => b.remove());
  // invisible button over the big month number printed on the image
  const [x, y, w, h] = NUMBER_BOX[kind], L = LAYOUT[kind], t = document.createElement('button');
  t.className = 'title';
  t.setAttribute('aria-label', '選月份');
  Object.assign(t.style, { left: (x + w / 2) / L.w * 100 + '%', top: (y + h / 2) / L.h * 100 + '%', width: w / L.w * 100 + '%', height: h / L.h * 100 + '%' });
  t.onclick = openMonths;
  stage.appendChild(t);
  for (let d = 1; d <= daysInMonth(month); d++) {
    const r = cellRect(month, d, kind), key = dayKey(month, d), info = grouped.days[key];
    const b = document.createElement('button');
    b.className = 'day';
    Object.assign(b.style, { left: r.left + '%', top: r.top + '%', width: r.width + '%', height: r.height + '%' });
    if (info?.events.length) {
      b.classList.add('ev');
      b.style.setProperty('--ev', dotFill(info.events));
      b.style.setProperty('--ev-glow', eventColor(info.events[0]));
      b.title = info.events.map(e => e.summary || '（沒有標題）').join('\n'); // native hover tooltip on desktop
    }
    if (info?.tasks.some(t => t.status !== 'completed')) b.classList.add('task');
    if (key === today) b.classList.add('today');
    const hol = holidays[key] || [], mark = hol.find(h => h.kind === 'work') || hol.find(h => h.kind === 'off');
    if (mark) {
      const s = document.createElement('span');
      s.className = `hol ${mark.kind}`;
      b.append(s);
    }
    const names = hol.map(h => h.name).join('、');
    b.setAttribute('aria-label', `${month + 1} 月 ${d} 日${names ? `，${names}` : ''}${info?.events.length ? `，${info.events.length} 個行程` : ''}`);
    quickAddable(b, key);
    stage.appendChild(b);
  }
}

// Tap opens the day; double-click (mouse) or long-press (touch) jumps straight to a new event on that day.
let clickTimer, pressTimer, pressed = false;
function quickAddable(b, key) {
  b.onclick = e => {
    clearTimeout(clickTimer);
    if (pressed) return (pressed = false); // the click that ends a long-press
    if (e.detail === 2) return quickAdd(key);
    // a mouse may be starting a double-click, so wait a moment before opening the day
    if (e.pointerType === 'mouse' && e.detail === 1) clickTimer = setTimeout(() => openDayDlg(key), 250);
    else openDayDlg(key);
  };
  let x0, y0;
  b.onpointerdown = e => {
    if (e.pointerType === 'mouse') return;
    pressed = false; x0 = e.clientX; y0 = e.clientY;
    pressTimer = setTimeout(() => { pressed = true; navigator.vibrate?.(15); quickAdd(key); }, 500);
  };
  b.onpointermove = e => Math.hypot(e.clientX - x0, e.clientY - y0) > 10 && clearTimeout(pressTimer); // a swipe, not a press
  b.onpointerup = b.onpointercancel = () => clearTimeout(pressTimer);
  b.oncontextmenu = e => e.preventDefault(); // Android shows a menu on long-press otherwise
}
function quickAdd(key) {
  if (!G.isSignedIn()) return openDayDlg(key); // the day dialog has the sign-in button
  openDay = key;
  openEdit(null);
}

// ---------- data ----------

async function load() {
  if (!G.isSignedIn()) { events = []; tasks = []; holidays = {}; return regroup(); }
  const m = month;
  // one failing list (e.g. Tasks down) must not blank the other
  const [ev, ts, hs, wk] = await Promise.allSettled([G.listEvents(m), G.listTasks(), G.listHolidays(m), weekDlg.open && G.listEventsBetween(...weekRange())]);
  if (m !== month) return; // user moved on while this was loading
  if (ev.status === 'fulfilled') events = ev.value;
  if (ts.status === 'fulfilled') tasks = ts.value.filter(t => !t.deleted);
  // holidays are extra: a failure there just leaves the markers off, no error toast
  holidays = hs.status === 'fulfilled' ? holidayDays(hs.value) : {};
  if (wk.status === 'fulfilled' && wk.value) weekEvents = wk.value;
  else if (wk.status === 'rejected') weekEvents ??= [];
  regroup();
  const failed = [ev, ts, wk].find(r => r.status === 'rejected');
  if (failed) handle(failed.reason);
}

function regroup() {
  grouped = groupByDay(events, tasks);
  drawDays();
  updateBar();
  if (dayDlg.open) renderDay();
  if (todoDlg.open) renderTodo();
  if (weekDlg.open) renderWeek();
}

// Run a Google change, then reload. Inputs are left untouched when it fails.
async function act(el, fn) {
  if (el?.classList.contains('busy')) return false; // Enter pressed twice would otherwise create duplicates
  el?.classList.add('busy');
  try { await fn(); await load(); return true; }
  catch (e) { handle(e); return false; }
  finally { el?.classList.remove('busy'); }
}

// ---------- top bar ----------

function updateBar() {
  const btn = $('authBtn');
  btn.disabled = !G.isConfigured();
  btn.textContent = !G.isConfigured() ? '尚未設定 Google' : G.isSignedIn() ? '登出' : '登入 Google';
  $('todoBtn').hidden = $('weekBtn').hidden = !G.isSignedIn();
  $('todayBtn').hidden = month === home();
  const n = grouped.undated.filter(t => t.status !== 'completed').length;
  $('todoN').hidden = !n;
  $('todoN').textContent = n;
}

async function signIn() {
  try { await G.signIn(); } catch (e) { return toast(`登入失敗：${e.message}`); }
  await load();
}

$('authBtn').onclick = () => {
  if (!G.isSignedIn()) return signIn();
  if (!confirm('要登出 Google 嗎？')) return;
  G.signOut();
  load();
};
$('todoBtn').onclick = () => { renderTodo(); todoDlg.showModal(); };
$('weekBtn').onclick = () => { weekEvents = null; renderWeek(); weekDlg.showModal(); load(); };

// ---------- shared list pieces ----------

function taskItem(t) {
  const li = document.createElement('li');
  li.className = t.status === 'completed' ? 'done' : '';
  li.innerHTML = `<input type="checkbox" aria-label="完成"><div class="main"><div></div><div class="sub"></div></div><button class="del" aria-label="刪除">🗑</button>`;
  li.querySelector('input').checked = t.status === 'completed';
  li.querySelector('.main div').textContent = t.title || '（沒有標題）';
  li.querySelector('.sub').textContent = t.notes || '';
  li.querySelector('input').onchange = async e => {
    if (!(await act(li, () => G.setTaskDone(t.id, e.target.checked)))) e.target.checked = !e.target.checked;
  };
  li.querySelector('.del').onclick = () => confirm(`要刪除待辦「${t.title}」嗎？`) && act(li, () => G.deleteTask(t.id));
  return li;
}

function eventItem(ev, day) {
  const li = document.createElement('li');
  li.className = 'ev';
  li.tabIndex = 0;
  li.innerHTML = `<span class="t"></span><div class="main"><div></div><div class="sub"></div></div>`;
  li.querySelector('.t').textContent = ev.start.date ? '整天' : ev.start.dateTime.slice(0, 10) === day ? ev.start.dateTime.slice(11, 16) : '續';
  li.querySelector('.main div').textContent = ev.summary || '（沒有標題）';
  li.querySelector('.sub').textContent = [ev.location, ev.recurringEventId && '重複'].filter(Boolean).join(' · ');
  li.onclick = () => openEdit(ev);
  li.onkeydown = e => e.key === 'Enter' && openEdit(ev);
  return li;
}

function addTaskForm(day) {
  const f = document.createElement('form');
  f.className = 'add';
  f.innerHTML = `<input placeholder="新增待辦…" required aria-label="待辦內容" autocomplete="off"><button class="btn">新增</button>`;
  f.onsubmit = async e => {
    e.preventDefault();
    const input = f.querySelector('input');
    // clear before act() reloads and redraws, or the redraw would carry the text over
    await act(f, async () => { await G.addTask(input.value.trim(), day); input.value = ''; });
  };
  return f;
}

function signInBlock() {
  const div = document.createElement('div');
  div.className = 'signin';
  div.innerHTML = G.isConfigured() ? '登入 Google 後就能記錄行程和待辦<br><button class="btn">登入 Google</button>' : '還沒設定 Google，暫時只能看圖';
  div.querySelector('button')?.addEventListener('click', signIn);
  return div;
}

// ---------- day dialog ----------

function openDayDlg(key) {
  openDay = key;
  renderDay();
  if (!dayDlg.open) dayDlg.showModal();
}

function renderDay() {
  const d = new Date(openDay + 'T00:00');
  $('dayTitle').textContent = `${d.getMonth() + 1} 月 ${d.getDate()} 日（${WEEK[d.getDay()]}）`;
  const body = $('dayBody');
  const typed = body.querySelector('form.add input')?.value; // survives the redraw after a reload
  body.replaceChildren();
  for (const h of holidays[openDay] || []) {
    const p = document.createElement('p');
    p.className = `holname ${h.kind}`;
    p.textContent = h.name;
    body.append(p);
  }
  if (!G.isSignedIn()) return body.append(signInBlock());

  const info = grouped.days[openDay] || { events: [], tasks: [] };
  const h1 = document.createElement('h3');
  h1.innerHTML = '行程 <button class="link">＋ 新增行程</button>';
  h1.querySelector('button').onclick = () => openEdit(null);
  const ul1 = document.createElement('ul');
  info.events.forEach(ev => ul1.append(eventItem(ev, openDay)));
  if (!info.events.length) ul1.innerHTML = '<li class="empty">這天沒有行程</li>';

  const h2 = document.createElement('h3');
  h2.textContent = '待辦';
  const ul2 = document.createElement('ul');
  info.tasks.forEach(t => ul2.append(taskItem(t)));
  const add = addTaskForm(openDay);
  if (typed) add.querySelector('input').value = typed;
  body.append(h1, ul1, h2, ul2, add);
}

// ---------- next 7 days dialog ----------

const localKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function weekRange() {
  const n = new Date(), from = new Date(n.getFullYear(), n.getMonth(), n.getDate());
  return [from, new Date(n.getFullYear(), n.getMonth(), n.getDate() + 7)];
}

function renderWeek() {
  const body = $('weekBody');
  body.replaceChildren();
  if (!weekEvents) return (body.innerHTML = '<p class="empty">載入中…</p>');
  const [from] = weekRange();
  const days = {};
  for (const ev of weekEvents) for (const d of eventDays(ev)) (days[d] ||= { events: [], tasks: [] }).events.push(ev);
  for (const t of tasks) { const d = taskDay(t); if (d) (days[d] ||= { events: [], tasks: [] }).tasks.push(t); }
  for (let i = 0; i < 7; i++) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i), key = localKey(d);
    const info = days[key] || { events: [], tasks: [] };
    const h = document.createElement('h3');
    h.className = 'wk';
    h.textContent = `${['今天', '明天'][i] ?? ''}${i < 2 ? ' · ' : ''}${d.getMonth() + 1} 月 ${d.getDate()} 日（${WEEK[d.getDay()]}）`;
    const ul = document.createElement('ul');
    info.events.forEach(ev => ul.append(eventItem(ev, key)));
    info.tasks.forEach(t => ul.append(taskItem(t)));
    if (!ul.children.length) ul.innerHTML = '<li class="empty">沒有安排</li>';
    body.append(h, ul);
  }
}

// ---------- undated to-do dialog ----------

function renderTodo() {
  const body = $('todoBody');
  body.replaceChildren();
  const ul = document.createElement('ul');
  const list = [...grouped.undated].sort((a, b) => (a.status === 'completed') - (b.status === 'completed'));
  list.forEach(t => ul.append(taskItem(t)));
  if (!list.length) ul.innerHTML = '<li class="empty">沒有待辦</li>';
  body.append(ul, addTaskForm(null));
}

// ---------- event editor ----------

function syncAllDay() {
  const all = form.allDay.checked;
  form.querySelector('.allday').hidden = !all;
  form.querySelector('.timed').hidden = all;
  form.start.required = !all;
}
form.allDay.onchange = syncAllDay;

let origReminder = null;
function openEdit(ev) {
  editing = ev;
  form.reset();
  $('editTitle').textContent = ev ? '修改行程' : '新增行程';
  $('delEvent').hidden = !ev;
  const series = !!ev?.recurringEventId, long = !!ev && isLongTimed(ev);
  form.querySelector('.repeat').hidden = series;
  const note = $('gcalNote');
  note.hidden = !(series || long);
  note.querySelector('span').textContent = long
    ? '這個行程超過一天，這裡沒辦法修改，請' : '這是重複行程，這裡只會改這一次。要改整個系列，請';
  note.querySelector('a').href = ev?.htmlLink || '';
  $('saveEvent').disabled = long; // saving would cut it down to one day

  if (!ev) {
    form.date.value = openDay;
    form.start.value = '09:00';
  } else {
    form.title.value = ev.summary || '';
    form.location.value = ev.location || '';
    form.notes.value = ev.description || '';
    form.allDay.checked = !!ev.start.date;
    if (ev.start.date) {
      form.date.value = ev.start.date;
      const last = new Date(Date.parse(ev.end.date + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
      if (last > ev.start.date) form.endDate.value = last;
    } else {
      form.date.value = ev.start.dateTime.slice(0, 10);
      form.start.value = ev.start.dateTime.slice(11, 16);
      form.end.value = ev.end.dateTime.slice(11, 16);
    }
    const r = ev.reminders;
    const val = !r || r.useDefault ? 'default' : !r.overrides?.length ? 'none' : String(r.overrides[0].minutes);
    if (![...form.reminder.options].some(o => o.value === val)) form.reminder.add(new Option(`${val} 分鐘前`, val));
    form.reminder.value = val;
  }
  origReminder = ev ? form.reminder.value : null;
  syncAllDay();
  editDlg.showModal();
  form.title.focus();
}

form.onsubmit = async e => {
  e.preventDefault();
  const body = toEventBody({
    title: form.title.value.trim(), allDay: form.allDay.checked, date: form.date.value, endDate: form.endDate.value,
    start: form.start.value, end: form.end.value, location: form.location.value.trim(), notes: form.notes.value.trim(),
    reminder: form.reminder.value, repeat: editing?.recurringEventId ? '' : form.repeat.value,
    tz: editing?.start.timeZone || TZ, // keep an event's own zone so editing doesn't move it
  });
  // the form shows one popup reminder; leave untouched reminders (e.g. email ones) as they are
  if (editing && form.reminder.value === origReminder) delete body.reminders;
  if (await act(form, () => G.saveEvent(body, editing?.id))) editDlg.close();
};

$('delEvent').onclick = async () => {
  const extra = editing.recurringEventId ? '（只刪這一次）' : '';
  if (!confirm(`要刪除「${editing.summary || '這個行程'}」嗎？${extra}`)) return;
  if (await act(form, () => G.deleteEvent(editing.id))) editDlg.close();
};

// ---------- dialogs, navigation ----------

document.querySelectorAll('[data-close]').forEach(b => (b.onclick = () => b.closest('dialog').close()));
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => e.target === d && d.close()));
const monthDlg = $('monthDlg');
const anyOpen = () => [dayDlg, weekDlg, todoDlg, editDlg, monthDlg].some(d => d.open);

function openMonths() {
  $('months').replaceChildren(...Array.from({ length: 12 }, (_, m) => {
    const b = document.createElement('button');
    b.className = m === month ? 'on' : '';
    b.innerHTML = `<img src="img/thumb/${pad(m + 1)}.webp" alt=""><span>${m + 1} 月</span>`;
    b.onclick = () => { monthDlg.close(); show(m); };
    return b;
  }));
  monthDlg.showModal();
}
$('todayBtn').onclick = () => show(home());

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const monthSrc = m => `img/${kind}/${pad(m + 1)}.webp`;
let target = month; // month being switched to; differs from `month` while its image loads
const go = n => show(target + n, n);
async function show(m, dir = Math.sign(m - month)) {
  m = (m + 12) % 12;
  if (m === target) return;
  target = m;
  sfx.flip(dir);
  // swap only once the new image is decoded, so it never shows half-loaded under the day buttons
  const pre = new Image();
  pre.src = monthSrc(m);
  await pre.decode().catch(() => {});
  if (m !== target) return; // flipped again while loading
  month = m;
  events = []; holidays = {};
  regroup();
  layout();
  load();
  stage.animate(reduceMotion.matches
    ? [{ opacity: 0 }, {}]
    : [{ opacity: 0, transform: `translateX(${dir * 4}%) scale(.97)`, filter: 'blur(6px)' }, {}],
  { duration: reduceMotion.matches ? 150 : 380, easing: 'cubic-bezier(.2,.7,.2,1)' });
  for (const n of [m + 1, m + 11]) new Image().src = monthSrc(n % 12); // warm next/previous so the next flip is instant
}
$('prev').onclick = () => go(-1);
$('next').onclick = () => go(1);
addEventListener('keydown', e => {
  if (anyOpen() || e.target.matches('input, textarea, select')) return;
  if (e.key === 'ArrowLeft') go(-1);
  if (e.key === 'ArrowRight') go(1);
});
let sx = null;
addEventListener('touchstart', e => (sx = anyOpen() ? null : e.touches[0].clientX), { passive: true });
addEventListener('touchend', e => {
  if (sx == null) return;
  const dx = e.changedTouches[0].clientX - sx;
  sx = null;
  if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
});
addEventListener('resize', layout);

const soundBtn = $('soundBtn');
const paintSound = () => { soundBtn.textContent = sfx.isOn() ? '🔊' : '🔇'; soundBtn.setAttribute('aria-pressed', sfx.isOn()); };
soundBtn.onclick = () => { sfx.setOn(!sfx.isOn()); paintSound(); };
paintSound();
// month arrows and picker tiles get the flip sound from show() instead
document.addEventListener('click', e => e.target.closest('button:not(.nav):not(.months button)') && sfx.tap());
// pick up what Muse or the phone added while this tab was in the background
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && G.isSignedIn() && load());
// move the today outline past midnight when the page stays open (e.g. pinned to the home screen)
const checkDay = () => todayKey() !== today && drawDays();
setInterval(checkDay, 60e3);
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && checkDay());

layout();
updateBar();
G.keepSignedIn(load);
load();
