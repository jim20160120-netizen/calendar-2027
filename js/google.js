// Google sign-in (Identity Services token client) and the Calendar / Tasks calls the site uses.
import { CLIENT_ID } from './config.js';

const SCOPES = 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/tasks';
const CALS = 'https://www.googleapis.com/calendar/v3/calendars/';
const CAL = CALS + 'primary/events';
// Google's public Taiwan holidays calendar; readable with the calendar.events scope already granted
const HOLIDAYS = CALS + encodeURIComponent('zh-tw.taiwan#holiday@group.v.calendar.google.com') + '/events';
const TASKS = 'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks';
const KEY = 'gtoken';

export class AuthError extends Error {}
export const isConfigured = () => !!CLIENT_ID;

let saved = JSON.parse(localStorage.getItem(KEY) || 'null');
export const isSignedIn = () => !!saved && saved.exp > Date.now();

let client, needConsent = false;
function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = resolve;
    s.onerror = () => reject(new Error('無法載入 Google 登入'));
    document.head.appendChild(s);
  });
}

// Must be called from a click: browsers block the Google popup otherwise.
export async function signIn() {
  await loadGis();
  return new Promise((resolve, reject) => {
    client ||= google.accounts.oauth2.initTokenClient({ client_id: CLIENT_ID, scope: SCOPES, callback: () => {} });
    client.callback = r => {
      // e.g. access was revoked: a silent try can't fix that, so the next sign-in shows the consent screen
      if (r.error) { needConsent = true; return reject(new Error(r.error_description || r.error)); }
      // Google lets users untick single scopes; without both, every load would fail
      if (!google.accounts.oauth2.hasGrantedAllScopes(r, ...SCOPES.split(' '))) {
        needConsent = true;
        return reject(new Error('需要同時允許「日曆」和「待辦」兩項權限，請再登入一次並全部勾選'));
      }
      needConsent = false;
      // refresh a minute early so a call never starts with a token about to die
      saved = { token: r.access_token, exp: Date.now() + (r.expires_in - 60) * 1000 };
      localStorage.setItem(KEY, JSON.stringify(saved));
      schedule();
      resolve();
    };
    client.error_callback = e => reject(Object.assign(new Error(e.message || e.type), { type: e.type }));
    client.requestAccessToken({ prompt: saved && !needConsent ? '' : 'consent' });
  });
}

// Renew without the user pressing anything: with consent already given, prompt '' makes the
// Google popup open and close by itself. A popup not started by a click is blocked unless the
// site is allowed popups; then the renewal waits for the next tap anywhere on the page.
let renewTimer, onRenew = () => {};
export function keepSignedIn(cb) {
  onRenew = cb;
  schedule();
  // timers stall while a laptop sleeps or a tab is in the background
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && schedule());
}
function schedule() {
  clearTimeout(renewTimer);
  if (!saved || needConsent) return;
  renewTimer = setTimeout(renew, Math.max(0, saved.exp - Date.now() - 5 * 60e3));
}
function renew() {
  signIn().then(onRenew, e => {
    if (e.type === 'popup_failed_to_open') addEventListener('pointerdown', renew, { once: true, capture: true });
  });
}

export function signOut() {
  clearTimeout(renewTimer);
  if (saved && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(saved.token);
  saved = null;
  localStorage.removeItem(KEY);
}

async function api(url, { method = 'GET', body } = {}) {
  if (!isSignedIn()) throw new AuthError('請重新登入');
  const token = saved.token;
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  if (res.status === 401) {
    // a slow request from before a re-login must not throw away the new token
    // keep the entry (expired) so renewal stays silent instead of showing the consent screen
    if (saved?.token === token) { saved.exp = 0; localStorage.setItem(KEY, JSON.stringify(saved)); schedule(); }
    throw new AuthError('請重新登入');
  }
  if (!res.ok) throw new Error(`Google 回應錯誤 ${res.status}`);
  return res.status === 204 ? null : res.json();
}

async function all(url) {
  const items = [];
  let page = '';
  do {
    const r = await api(url + (page ? `&pageToken=${encodeURIComponent(page)}` : ''));
    items.push(...(r.items || []));
    page = r.nextPageToken;
  } while (page);
  return items;
}

export const listEvents = (month, cal = CAL) => listEventsBetween(new Date(2027, month, 1), new Date(2027, month + 1, 1), cal);

export function listEventsBetween(from, to, cal = CAL) {
  const min = from.toISOString(), max = to.toISOString();
  // without timeZone Google may answer in UTC ('…Z'), and model.js reads the date straight from dateTime
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return all(`${cal}?singleEvents=true&orderBy=startTime&maxResults=250&timeZone=${encodeURIComponent(tz)}&timeMin=${encodeURIComponent(min)}&timeMax=${encodeURIComponent(max)}`);
}

export const listHolidays = month => listEvents(month, HOLIDAYS);

export const saveEvent = (body, id) => id
  ? api(`${CAL}/${encodeURIComponent(id)}`, { method: 'PATCH', body })
  : api(CAL, { method: 'POST', body });
export const deleteEvent = id => api(`${CAL}/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const listTasks = () => all(`${TASKS}?showCompleted=true&showHidden=true&maxResults=100`);
export const addTask = (title, day) => api(TASKS, { method: 'POST', body: { title, ...(day && { due: `${day}T00:00:00.000Z` }) } });
export const setTaskDone = (id, done) => api(`${TASKS}/${id}`, {
  method: 'PATCH', body: done ? { status: 'completed' } : { status: 'needsAction', completed: null },
});
export const deleteTask = id => api(`${TASKS}/${id}`, { method: 'DELETE' });
