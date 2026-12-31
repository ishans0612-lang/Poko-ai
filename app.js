import { chat } from './chat-service.js';

const $ = (s) => document.querySelector(s);
const store = {
  get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { sessionStorage.setItem(k, v); } catch {} },
  del: (k) => { try { sessionStorage.removeItem(k); } catch {} },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Theme ---------- */
const root = document.documentElement;
function setTheme(t) {
  root.dataset.theme = t;
  store.set('poko-theme', t);
  document.querySelector('meta[name=theme-color]').content = t === 'light' ? '#f6f2ea' : '#050807';
}
setTheme(root.dataset.theme || 'dark');
$('#themeBtn').addEventListener('click', () => setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'));

/* ---------- Views ---------- */
const views = { setup: $('#setup'), auth: $('#auth'), profile: $('#profile'), home: $('#home') };
let current = views.setup;
async function go(to) {
  const from = current; current = to;
  from.classList.add('leave');
  await sleep(reduced ? 0 : 550);
  from.classList.remove('active', 'leave');
  to.classList.add('active', 'enter');
  void to.offsetWidth;
  to.classList.remove('enter');
}
function show(to) {
  current.classList.remove('active'); current = to; to.classList.add('active');
}
const home = views.home;

/* ---------- Local account store (device-only, no server) ---------- */
const ACC = 'poko-accounts';
const accounts = () => { try { return JSON.parse(localStorage.getItem(ACC)) || {}; } catch { return {}; } };
const saveAccounts = (a) => localStorage.setItem(ACC, JSON.stringify(a));
async function hash(pw, salt) {
  if (!crypto.subtle) return btoa(salt + pw);
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + pw));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const salt = () => crypto.getRandomValues(new Uint32Array(2)).join('-');

/* ---------- Step 1: server key (session only) ---------- */
$('#setupForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const url = $('#srvUrl').value.trim(), key = $('#srvKey').value.trim();
  if (url && !/^https?:\/\//i.test(url)) return ($('#setupErr').textContent = 'Server URL must start with http:// or https://');
  if (!key) return ($('#setupErr').textContent = 'Please enter the API server key.');
  $('#setupErr').textContent = '';
  store.set('poko-server', JSON.stringify({ url, key }));   // read later by the API chat service
  await go(views.auth);
});

/* ---------- Step 2: create account / sign in ---------- */
let mode = 'create';
const tabs = document.querySelector('.tabs');
function setMode(m) {
  mode = m; tabs.dataset.mode = m;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.mode === m));
  $('#confirmField').classList.toggle('hide', m === 'signin');
  $('#authBtn').textContent = m === 'create' ? 'Create account' : 'Sign in';
  $('#password').autocomplete = m === 'create' ? 'new-password' : 'current-password';
  $('#authErr').textContent = '';
}
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => setMode(t.dataset.mode)));
setMode('create');

$('#authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const u = $('#username').value.trim().toLowerCase(), p = $('#password').value, err = $('#authErr');
  if (!/^[a-z0-9_.]{3,24}$/.test(u)) return (err.textContent = 'Username: 3–24 letters, numbers, . or _');
  if (p.length < 6) return (err.textContent = 'Password must be at least 6 characters.');
  const db = accounts();
  if (mode === 'create') {
    if (db[u]) return (err.textContent = 'That username is taken. Try signing in.');
    if (p !== $('#password2').value) return (err.textContent = 'Passwords do not match.');
    const s = salt();
    db[u] = { salt: s, hash: await hash(p, s) };
    saveAccounts(db); store.set('poko-user', u);
    await go(views.profile); $('#pname').focus({ preventScroll: true });
  } else {
    const a = db[u];
    if (!a || a.hash !== await hash(p, a.salt)) return (err.textContent = 'Wrong username or password.');
    store.set('poko-user', u);
    if (a.name && a.dob) { enterHome(a); await go(home); } else await go(views.profile);
  }
});

/* ---------- Step 3: name + date of birth ---------- */
$('#dob').max = new Date().toISOString().slice(0, 10);
$('#profileForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('#pname').value.trim(), dob = $('#dob').value, err = $('#profileErr');
  if (!name) return (err.textContent = 'Please enter your name.');
  if (!dob || dob > $('#dob').max) return (err.textContent = 'Please choose a valid date of birth.');
  const db = accounts(), u = store.get('poko-user');
  db[u] = { ...db[u], name, dob }; saveAccounts(db);
  enterHome(db[u]); await go(home);
  $('#msg').focus({ preventScroll: true });
});

function enterHome({ name, dob }) {
  const now = new Date(), h = now.getHours();
  const part = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const bday = dob && dob.slice(5) === now.toISOString().slice(5, 10) || (dob && +dob.slice(5, 7) === now.getMonth() + 1 && +dob.slice(8) === now.getDate());
  $('#hello').textContent = bday ? 'Happy birthday' : part;
  $('#hey').textContent = `Hey ${name},`;
  $('#uname').textContent = name;
  $('#avatar').textContent = name[0].toUpperCase();
}

$('#userChip').addEventListener('click', async () => {
  store.del('poko-user');
  $('#chat').innerHTML = ''; home.classList.remove('chatting');
  $('#password').value = ''; $('#password2').value = '';
  await go(views.auth);
});

/* restore session */
(() => {
  const srv = store.get('poko-server'), u = store.get('poko-user'), a = u && accounts()[u];
  if (!srv) return;
  if (a && a.name && a.dob) { enterHome(a); show(home); }
  else show(u ? views.profile : views.auth);
})();

/* ---------- Chat ---------- */
const chatEl = $('#chat'), orb = $('#orb'), input = $('#msg'), sendBtn = $('#send');
let busy = false;

function bubble(role, text = '') {
  const d = document.createElement('div');
  d.className = `msg ${role}`;
  d.textContent = text;
  chatEl.appendChild(d);
  chatEl.scrollTop = chatEl.scrollHeight;
  return d;
}

$('#composer').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text || busy) return;
  busy = true; sendBtn.disabled = true; input.value = '';
  home.classList.add('chatting');
  bubble('user', text);
  orb.classList.add('think');
  await sleep(reduced ? 0 : 450);
  const el = bubble('ai');
  el.classList.add('typing');
  for await (const chunk of chat.reply(text)) {
    el.textContent += chunk;
    chatEl.scrollTop = chatEl.scrollHeight;
    await sleep(reduced ? 0 : 55);
  }
  el.classList.remove('typing');
  orb.classList.remove('think');
  busy = false; sendBtn.disabled = false;
  input.focus({ preventScroll: true });
});

/* ---------- Micro-interactions ---------- */
const toast = $('#toast'); let tt;
document.querySelectorAll('[data-soon]').forEach((b) =>
  b.addEventListener('click', () => {
    toast.textContent = b.dataset.soon;
    toast.classList.add('show');
    clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('show'), 2000);
  }));

// orb parallax
const wrap = $('#orbWrap');
addEventListener('pointermove', (e) => {
  if (reduced) return;
  const x = (e.clientX / innerWidth - .5) * 2, y = (e.clientY / innerHeight - .5) * 2;
  wrap.style.transform = `translate(${x * 10}px,${y * 8}px)`;
}, { passive: true });

/* ---------- Starfield (light canvas particles) ---------- */
const cv = $('#stars'), cx = cv.getContext('2d');
let W, H, P = [];
function size() {
  const d = Math.min(devicePixelRatio || 1, 2);
  W = cv.width = innerWidth * d; H = cv.height = innerHeight * d;
  P = Array.from({ length: Math.round(innerWidth / 14) }, () => ({
    x: Math.random() * W, y: Math.random() * H, r: (Math.random() * 1.4 + .4) * d,
    v: (Math.random() * .25 + .05) * d, a: Math.random() * Math.PI * 2,
  }));
}
function tick() {
  cx.clearRect(0, 0, W, H);
  const c = getComputedStyle(root).getPropertyValue('--star').trim();
  for (const p of P) {
    p.y -= p.v; p.a += .02;
    if (p.y < -5) { p.y = H + 5; p.x = Math.random() * W; }
    cx.fillStyle = `rgba(${c},${.25 + Math.sin(p.a) * .2})`;
    cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, 7); cx.fill();
  }
  requestAnimationFrame(tick);
}
size(); addEventListener('resize', size);
if (!reduced) tick();

/* ---------- PWA ---------- */
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));