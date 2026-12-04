'use strict';
/* =========================================================
   TABUNGANKU — catatan menabung bulanan
   Data disimpan di localStorage browser (per perangkat).
   ========================================================= */

const STORAGE_KEY = 'tabunganku:v1';
const BULAN = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const BLN   = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const MAX_DIGITS = 12;

/* ---------- Helper ---------- */
const $  = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const pad = n => String(n).padStart(2, '0');
const nf  = new Intl.NumberFormat('id-ID');

const rupiah = n => 'Rp ' + nf.format(Math.round(Math.abs(n)));
const money  = n => (n < 0 ? '−' : '') + rupiah(n);
const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + rupiah(n);
const pctFmt = v => v.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%';

function short(n) {
  const a = Math.abs(n), s = n < 0 ? '−' : '';
  const f = v => v.toLocaleString('id-ID', { maximumFractionDigits: 1 });
  if (a >= 1e9) return s + f(a / 1e9) + 'M';
  if (a >= 1e6) return s + f(a / 1e6) + 'jt';
  if (a >= 1e3) return s + f(a / 1e3) + 'rb';
  return s + a;
}

function terbilang(n) {
  const s = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
  n = Math.floor(n);
  if (n < 12) return s[n];
  if (n < 20) return terbilang(n - 10) + ' belas';
  if (n < 100) return terbilang(Math.floor(n / 10)) + ' puluh ' + terbilang(n % 10);
  if (n < 200) return 'seratus ' + terbilang(n - 100);
  if (n < 1000) return terbilang(Math.floor(n / 100)) + ' ratus ' + terbilang(n % 100);
  if (n < 2000) return 'seribu ' + terbilang(n - 1000);
  if (n < 1e6) return terbilang(Math.floor(n / 1000)) + ' ribu ' + terbilang(n % 1000);
  if (n < 1e9) return terbilang(Math.floor(n / 1e6)) + ' juta ' + terbilang(n % 1e6);
  if (n < 1e12) return terbilang(Math.floor(n / 1e9)) + ' miliar ' + terbilang(n % 1e9);
  return terbilang(Math.floor(n / 1e12)) + ' triliun ' + terbilang(n % 1e12);
}

const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const curMonth = () => todayStr().slice(0, 7);
const monthNum = key => +key.slice(5, 7);
function shiftMonth(key, delta) {
  const [y, m] = key.split('-').map(Number);
  const t = y * 12 + (m - 1) + delta;
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
}
function monthsBetween(a, b) {
  const [ya, ma] = a.split('-').map(Number), [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
}
const monthLabel = (key, s = false) => `${(s ? BLN : BULAN)[monthNum(key) - 1]} ${key.slice(0, 4)}`;
const dateLabel  = d => `${+d.slice(8, 10)} ${BLN[monthNum(d) - 1]} ${d.slice(0, 4)}`;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initials = name => name.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || 'P';
const vibrate = p => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} };

/* ---------- State ---------- */
const defaults = () => ({
  entries: [],
  settings: { name: 'Penabung', targetName: 'Dana Darurat', targetAmount: 10000000, targetMonth: shiftMonth(curMonth(), 12) },
  hideBalance: false,
  theme: 'dark',
});

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const d = JSON.parse(raw), def = defaults();
      return {
        entries: Array.isArray(d.entries) ? d.entries : [],
        settings: { ...def.settings, ...(d.settings || {}) },
        hideBalance: !!d.hideBalance,
        theme: d.theme === 'light' ? 'light' : 'dark',
      };
    }
  } catch (e) { console.warn('Gagal membaca data:', e); }
  return defaults();
}
let state = load();

function applyTheme() {
  const isLight = state.theme === 'light';
  document.documentElement.dataset.theme = isLight ? 'light' : 'dark';
  $('#themeUse').setAttribute('href', isLight ? '#i-moon' : '#i-sun');
  const label = isLight ? 'Aktifkan mode malam' : 'Aktifkan mode siang';
  $('#themeBtn').setAttribute('aria-label', label);
  $('#themeBtn').title = label;
  $('meta[name="theme-color"]').content = isLight ? '#F7F4FC' : '#100A1C';
}
applyTheme();

function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch (e) { toast('Gagal menyimpan data di perangkat ini'); }
}

const ui = { addType: 'in', amount: '0', year: new Date().getFullYear(), filter: 'all', open: new Set(), sel: null, scrollTo: null };

/* Saldo bisa disembunyikan (ikon mata) */
const hidden = () => state.hideBalance;
const fmtM = (v, fn = rupiah) => (hidden() ? 'Rp ••••' : fn(v));
const fmtS = v => (hidden() ? '••' : short(v));

/* ---------- Perhitungan ---------- */
const val = e => (e.type === 'out' ? -e.amount : e.amount);
const balance = () => state.entries.reduce((s, e) => s + val(e), 0);
const sorted = (list = state.entries) =>
  [...list].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));

function byMonth(list = state.entries) {
  const map = new Map();
  for (const e of list) {
    const k = e.date.slice(0, 7);
    if (!map.has(k)) map.set(k, { key: k, in: 0, out: 0, net: 0, items: [] });
    const g = map.get(k);
    if (e.type === 'out') g.out += e.amount; else g.in += e.amount;
    g.net += val(e);
    g.items.push(e);
  }
  return map;
}

function yearData(y) {
  const map = byMonth(sorted(state.entries.filter(e => e.date.startsWith(y + '-'))));
  return BLN.map((_, i) => {
    const k = `${y}-${pad(i + 1)}`;
    return map.get(k) || { key: k, in: 0, out: 0, net: 0, items: [] };
  });
}

function years() {
  const set = new Set(state.entries.map(e => +e.date.slice(0, 4)));
  set.add(new Date().getFullYear());
  return [...set].sort((a, b) => b - a);
}

function targetInfo() {
  const s = state.settings;
  const target = Math.max(+s.targetAmount || 0, 1);
  const saved = Math.max(balance(), 0);
  const pct = Math.min(saved / target, 1);
  const remaining = Math.max(target - saved, 0);
  const monthsLeft = monthsBetween(curMonth(), s.targetMonth);
  const perMonth = remaining / Math.max(monthsLeft, 1);
  const months = byMonth();
  const last3 = [0, -1, -2].map(d => (months.get(shiftMonth(curMonth(), d)) || { net: 0 }).net);
  const avg = last3.reduce((a, b) => a + b, 0) / 3;
  const eta = remaining > 0 && avg > 0 ? shiftMonth(curMonth(), Math.ceil(remaining / avg)) : null;
  return { target, saved, pct, remaining, monthsLeft, perMonth, avg, eta, done: remaining === 0 };
}

/* ---------- Template ---------- */
function txHTML(e, withDelete = false) {
  const out = e.type === 'out';
  const title = e.note ? esc(e.note) : out ? 'Tarik tabungan' : 'Setor tabungan';
  const time = e.createdAt ? new Date(e.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '';
  return `<div class="tx">
    <span class="tx-ic ${out ? 'out' : ''}"><svg class="ic"><use href="#i-${out ? 'out' : 'in'}"/></svg></span>
    <div class="tx-main"><p class="tx-title">${title}</p><p class="tx-sub">${out ? 'Tarik' : 'Setor'} · ${dateLabel(e.date)}</p></div>
    <div class="tx-right"><p class="tx-amt ${out ? 'out' : 'in'}">${hidden() ? '••••' : (out ? '− ' : '+ ') + rupiah(e.amount)}</p><p class="tx-time">${time}</p></div>
    ${withDelete ? `<button class="tx-del" data-del="${esc(e.id)}" aria-label="Hapus transaksi"><svg class="ic"><use href="#i-trash"/></svg></button>` : ''}
  </div>`;
}

const emptyHTML = (text, demo) =>
  `<div class="empty"><svg class="ic"><use href="#i-wallet"/></svg><p>${text}</p>${demo ? '<button class="btn-lime" data-act="demo">Isi data contoh</button>' : ''}</div>`;

/* ---------- Render: Beranda ---------- */
function renderHome() {
  const s = state.settings, bal = balance();
  $$('[data-name]').forEach(el => (el.textContent = s.name));
  $$('[data-avatar]').forEach(el => (el.textContent = initials(s.name)));
  const h = new Date().getHours();
  $('#greeting').textContent = h < 11 ? 'Selamat pagi ☀️' : h < 15 ? 'Selamat siang' : h < 19 ? 'Selamat sore' : 'Selamat malam 🌙';

  $('#balance').innerHTML = hidden()
    ? '<small>Rp</small> ••••••'
    : `<small>${bal < 0 ? '−Rp' : 'Rp'}</small> ${nf.format(Math.abs(bal))}`;
  $('#eyeUse').setAttribute('href', hidden() ? '#i-eye-off' : '#i-eye');

  // Tren: pertumbuhan saldo bulan ini dibanding saldo akhir bulan lalu
  const months = byMonth();
  const cur = months.get(curMonth());
  const net = cur ? cur.net : 0;
  const base = bal - net;
  const pct = base > 0 ? (net / base) * 100 : net > 0 ? 100 : 0;
  const badge = $('#trendBadge');
  badge.textContent = `${pct < 0 ? '↓' : '↑'} ${pctFmt(Math.abs(pct))}`;
  badge.classList.toggle('down', pct < 0);
  $('#trendText').textContent = !net ? 'belum ada transaksi bulan ini' : hidden() ? 'bulan ini' : `${signed(net)} bulan ini`;
  $('#bellDot').classList.toggle('show', !(cur && cur.in > 0));

  // Pil per bulan
  const list = [...months.values()].sort((a, b) => b.key.localeCompare(a.key)).slice(0, 8);
  $('#monthPills').innerHTML =
    `<button class="month-add" data-add="in" aria-label="Tambah setoran"><svg class="ic"><use href="#i-plus"/></svg></button>` +
    (list.length
      ? list.map(g => `<button class="month-pill" data-month="${g.key}">
          <span class="month-badge">${BLN[monthNum(g.key) - 1]}</span>
          <span><b>${monthLabel(g.key)}</b><small class="${g.net < 0 ? 'neg' : ''}">${fmtM(g.net, signed)}</small></span>
        </button>`).join('')
      : `<div class="month-pill ghost"><span class="month-badge">${BLN[new Date().getMonth()]}</span><span><b>Belum ada data</b><small>Yuk mulai menabung</small></span></div>`);

  // Target ringkas
  const t = targetInfo();
  $('#targetMini').innerHTML = `
    <div class="target-mini-top">
      <div><small class="mini-label">Target tabungan</small><h4>${esc(s.targetName)}</h4></div>
      <span class="pct">${pctFmt(t.pct * 100)}</span>
    </div>
    <div class="progress"><span style="width:${t.pct * 100}%"></span></div>
    <p>${fmtM(t.saved)} dari ${rupiah(t.target)} · tenggat ${monthLabel(s.targetMonth, true)}</p>`;

  // Transaksi terakhir
  const recent = sorted().slice(0, 5);
  $('#recentList').innerHTML = recent.length
    ? recent.map(e => txHTML(e)).join('')
    : emptyHTML('Belum ada catatan tabungan.', true);
}

/* ---------- Render: Pilihan tahun ---------- */
function renderYears() {
  const ys = years();
  if (!ys.includes(ui.year)) ui.year = ys[0];
  $$('[data-year]').forEach(sel => {
    sel.innerHTML = ys.map(y => `<option value="${y}" ${y === ui.year ? 'selected' : ''}>${y}</option>`).join('');
  });
  $$('[data-year-label]').forEach(el => (el.textContent = ui.year));
}

/* ---------- Render: Statistik ---------- */
function renderStats() {
  const y = ui.year, data = yearData(y);
  const tin = data.reduce((s, g) => s + g.in, 0), tout = data.reduce((s, g) => s + g.out, 0);
  $('#statNet').textContent = fmtM(tin - tout, money);
  $('#statIn').textContent = fmtM(tin);
  $('#statOut').textContent = fmtM(tout);

  const active = data.filter(g => g.items.length);
  const best = data.filter(g => g.net > 0).sort((a, b) => b.net - a.net)[0];
  if (!ui.sel || !ui.sel.startsWith(y + '-')) {
    ui.sel = y === new Date().getFullYear() ? curMonth() : best ? best.key : `${y}-01`;
  }

  const max = Math.max(...data.map(g => Math.abs(g.net)), 1);
  $('#chart').innerHTML = data.map((g, i) => {
    const h = g.net ? Math.max((Math.abs(g.net) / max) * 100, 6) : 3;
    return `<button class="bar-col" data-bar="${g.key}" aria-label="${BULAN[i]}">
      <span class="bar-val">${g.net ? fmtS(g.net) : ''}</span>
      <span class="bar-track"><span class="bar ${g.net > 0 ? 'pos' : g.net < 0 ? 'neg' : ''}" style="height:${h}%"></span></span>
      <span class="bar-lbl">${BLN[i]}</span>
    </button>`;
  }).join('');
  renderChartDetail(data);

  const avg = active.length ? (tin - tout) / active.length : 0;
  const up = data.filter(g => g.net > 0).length;
  let streak = 0, run = 0;
  data.forEach(g => { run = g.net > 0 ? run + 1 : 0; streak = Math.max(streak, run); });

  $('#statGrid').innerHTML = [
    ['i-wallet', 'Rata-rata / bulan', fmtM(avg, money), `${active.length} bulan aktif`],
    ['i-trophy', 'Bulan terbaik', best ? BULAN[monthNum(best.key) - 1] : '—', best ? fmtM(best.net, signed) : 'Belum ada'],
    ['i-calendar', 'Bulan menabung', `${up} / 12`, 'saldo bertambah'],
    ['i-chart', 'Streak terpanjang', `${streak} bulan`, 'naik berturut-turut'],
  ].map(([ic, label, value, sub]) =>
    `<div class="stat"><span class="stat-ic"><svg class="ic"><use href="#${ic}"/></svg></span><small>${label}</small><b>${value}</b><em>${sub}</em></div>`
  ).join('');
}

function renderChartDetail(data = yearData(ui.year)) {
  const g = data.find(x => x.key === ui.sel) || data[0];
  $$('.bar-col').forEach(b => b.classList.toggle('sel', b.dataset.bar === g.key));
  $('#chartDetail').innerHTML = `
    <div class="cd-head"><b>${monthLabel(g.key)}</b><span class="tx-amt ${g.net < 0 ? 'out' : 'in'}">${fmtM(g.net, signed)}</span></div>
    <p class="cd-sub">Setor ${fmtM(g.in)} · Tarik ${fmtM(g.out)} · ${g.items.length} transaksi</p>`;
}

/* ---------- Render: Riwayat ---------- */
function renderHistory() {
  const y = ui.year;
  const list = sorted().filter(e => e.date.startsWith(y + '-') && (ui.filter === 'all' || e.type === ui.filter));
  $('#histCount').textContent = `${list.length} transaksi`;
  $$('#filterTabs .seg').forEach(b => b.classList.toggle('active', b.dataset.filter === ui.filter));

  const groups = [...byMonth(list).values()].sort((a, b) => b.key.localeCompare(a.key));
  if (!groups.length) {
    $('#monthGroups').innerHTML = emptyHTML(`Tidak ada transaksi di tahun ${y}.`, false);
    return;
  }
  if (!groups.some(g => ui.open.has(g.key))) ui.open.add(groups[0].key);

  $('#monthGroups').innerHTML = groups.map(g => `
    <div class="mgroup ${ui.open.has(g.key) ? 'open' : ''}" id="mg-${g.key}">
      <button class="mgroup-head" data-toggle="${g.key}">
        <span class="month-badge">${BLN[monthNum(g.key) - 1]}</span>
        <span class="mgroup-info">
          <b>${monthLabel(g.key)}</b>
          <small>${g.items.length} transaksi${hidden() ? '' : ` · Setor ${short(g.in)} · Tarik ${short(g.out)}`}</small>
        </span>
        <span class="mgroup-total ${g.net < 0 ? 'neg' : ''}">${fmtM(g.net, signed)}</span>
        <svg class="ic chev"><use href="#i-chevron-down"/></svg>
      </button>
      <div class="mgroup-body">${g.items.map(e => txHTML(e, true)).join('')}</div>
    </div>`).join('');
}

/* ---------- Render: Target ---------- */
function renderTarget() {
  const s = state.settings, t = targetInfo();
  $('#goalCard').innerHTML = `
    <span class="goal-watermark">SAVE</span>
    <div class="goal-top"><h2 class="goal-name">${esc(s.targetName)}</h2><span class="goal-pct">${pctFmt(t.pct * 100)}</span></div>
    <span class="goal-chip"><svg class="ic"><use href="#i-target"/></svg>Target Tabungan</span>
    <div class="goal-progress"><span style="width:${t.pct * 100}%"></span></div>
    <div class="goal-bottom">
      <div><small>Tenggat</small><b>${s.targetMonth.slice(5)}/${s.targetMonth.slice(2, 4)}</b></div>
      <div class="right"><small>Terkumpul / Target</small><b class="goal-amount">${fmtS(t.saved)} / ${short(t.target)}</b></div>
    </div>`;

  const left = t.monthsLeft < 0 ? 'Lewat tenggat' : t.monthsLeft === 0 ? 'Bulan ini' : `${t.monthsLeft} bulan`;
  $('#planRow').innerHTML = [
    ['Kekurangan', fmtM(t.remaining)],
    ['Sisa waktu', left],
    ['Perlu / bulan', t.done ? '—' : fmtM(t.perMonth)],
  ].map(([l, v]) => `<div class="plan"><small>${l}</small><b>${v}</b></div>`).join('');

  $('#planNote').innerHTML = t.done
    ? '🎉 Selamat! Target kamu sudah tercapai. Saatnya pasang target baru.'
    : t.eta
      ? `Dengan rata-rata 3 bulan terakhir <b>${fmtM(t.avg)}</b>/bulan, target diperkirakan tercapai <b>${monthLabel(t.eta)}</b>.`
      : 'Setor secara rutin agar perkiraan waktu tercapainya target bisa dihitung.';

  $('#milestones').innerHTML = [25, 50, 75, 100].map(p => {
    const done = t.pct * 100 >= p, amt = (t.target * p) / 100;
    return `<div class="ms ${done ? 'done' : ''}">
      <span class="ms-ic">${done ? '<svg class="ic"><use href="#i-check"/></svg>' : p + '%'}</span>
      <div class="ms-info"><b>${p === 100 ? 'Target tercapai' : `${p}% terkumpul`}</b><small>${rupiah(amt)}</small></div>
      <span class="ms-state">${done ? 'Selesai' : `kurang ${fmtS(amt - t.saved)}`}</span>
    </div>`;
  }).join('');
}

/* ---------- Render: Catat ---------- */
function renderAdd() {
  const n = +ui.amount, out = ui.addType === 'out';
  $('#amountText').textContent = nf.format(n);
  $$('#typeSeg .seg').forEach(b => b.classList.toggle('active', b.dataset.type === ui.addType));
  $('#addTitle').textContent = out ? 'Tarik Tabungan' : 'Setor Tabungan';
  $('#holdLabel').textContent = out ? 'Tahan untuk Tarik' : 'Tahan untuk Simpan';
  $('#addBalance').textContent = fmtM(balance());
  const words = n ? terbilang(n).replace(/\s+/g, ' ').trim() : '';
  $('#amountHint').textContent = n
    ? words.charAt(0).toUpperCase() + words.slice(1) + ' rupiah'
    : out ? 'Masukkan nominal penarikan' : 'Masukkan nominal setoran';
}

function renderAll() {
  renderYears();
  renderHome();
  renderStats();
  renderHistory();
  renderTarget();
  if (current === 'add') renderAdd();
}

/* ---------- Navigasi (pakai hash agar tombol back HP berfungsi) ---------- */
const SCREENS = ['home', 'stats', 'add', 'history', 'target'];
const stack = [];
let current = 'home';

function show(name) {
  if (!SCREENS.includes(name)) name = 'home';
  current = name;
  const scr = $(`#screen-${name}`);
  $$('.screen').forEach(s => s.classList.toggle('active', s === scr));
  $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.go === name));
  $('#bottomNav').classList.toggle('hidden', scr.hasAttribute('data-nonav'));
  scr.scrollTop = 0;
  if (name === 'add') renderAdd();
  if (ui.scrollTo) {
    const key = ui.scrollTo;
    ui.scrollTo = null;
    requestAnimationFrame(() => {
      const el = $(`#mg-${key}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }
}
function go(name) { if (name !== current) location.hash = name; }
function back() { if (stack.length > 1) history.back(); else location.hash = 'home'; }

window.addEventListener('hashchange', () => {
  const name = location.hash.slice(1) || 'home';
  if (stack.length > 1 && stack[stack.length - 2] === name) stack.pop();
  else stack.push(name);
  show(name);
});

function openAdd(type) {
  ui.addType = type === 'out' ? 'out' : 'in';
  ui.amount = '0';
  $('#addDate').value = todayStr();
  $('#addNote').value = '';
  renderAdd();
  go('add');
}

/* ---------- Keypad ---------- */
function pressKey(k) {
  if (k === 'del') ui.amount = ui.amount.length > 1 ? ui.amount.slice(0, -1) : '0';
  else if (ui.amount === '0') ui.amount = k === '000' ? '0' : k;
  else ui.amount = (ui.amount + k).slice(0, MAX_DIGITS);
  vibrate(5);
  renderAdd();
}

function shake(msg) {
  const el = $('#amountDisplay');
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
  vibrate(40);
  toast(msg);
}

/* ---------- Tahan untuk simpan ---------- */
const holdBtn = $('#holdBtn');
let holdTimer = null, holdStart = 0;

function startHold(e) {
  if (e.type === 'keydown') {
    if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
  }
  if (holdTimer) return;
  const n = +ui.amount;
  if (!n) return shake('Masukkan nominal dulu');
  if (ui.addType === 'out' && n > balance()) return shake('Saldo tabungan tidak cukup');
  holdStart = Date.now();
  holdBtn.classList.add('holding');
  vibrate(10);
  holdTimer = setTimeout(() => {
    holdTimer = null;
    holdBtn.classList.remove('holding');
    commitEntry();
  }, 900);
}
function endHold() {
  if (!holdTimer) return;
  clearTimeout(holdTimer);
  holdTimer = null;
  holdBtn.classList.remove('holding');
  if (Date.now() - holdStart < 500) toast('Tahan tombol sampai garis penuh ya');
}
holdBtn.addEventListener('pointerdown', startHold);
['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => holdBtn.addEventListener(ev, endHold));
holdBtn.addEventListener('keydown', startHold);
holdBtn.addEventListener('keyup', endHold);
holdBtn.addEventListener('contextmenu', e => e.preventDefault());

function commitEntry() {
  const date = $('#addDate').value || todayStr();
  const note = $('#addNote').value.trim().slice(0, 60);
  const amount = +ui.amount;
  state.entries.push({ id: uid(), type: ui.addType, amount, date, note, createdAt: Date.now() });
  persist();
  vibrate([15, 40, 15]);
  toast(`${ui.addType === 'in' ? 'Setoran' : 'Penarikan'} ${rupiah(amount)} tersimpan ✓`);
  ui.year = +date.slice(0, 4);
  ui.open.add(date.slice(0, 7));
  ui.sel = date.slice(0, 7);
  renderAll();
  go('home');
}

/* ---------- Bottom sheet ---------- */
const sheet = $('#sheet'), sheetForm = $('#sheetForm');
let sheetSubmit = null;

function openSheet({ title, text = '', fields = [], submit = 'Simpan', danger = false, onSubmit }) {
  $('#sheetTitle').textContent = title;
  sheetForm.innerHTML =
    (text ? `<p class="sheet-text">${text}</p>` : '') +
    fields.map(f => `<div class="form-group">
        <label for="f-${f.name}">${f.label}</label>
        <input class="field" id="f-${f.name}" name="${f.name}" type="${f.type || 'text'}" value="${esc(f.value == null ? '' : f.value)}" ${f.attrs || ''}>
      </div>`).join('') +
    `<div class="sheet-actions">
      <button type="button" class="btn btn-ghost" data-sheet-close>Batal</button>
      <button type="submit" class="btn ${danger ? 'btn-danger' : 'btn-primary'}">${submit}</button>
    </div>`;
  sheetSubmit = onSubmit;
  sheet.classList.add('open');
  sheet.setAttribute('aria-hidden', 'false');
}
function closeSheet() {
  sheet.classList.remove('open');
  sheet.setAttribute('aria-hidden', 'true');
  sheetSubmit = null;
}
sheetForm.addEventListener('submit', e => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(sheetForm));
  if (sheetSubmit && sheetSubmit(data) === false) return;
  closeSheet();
});
sheetForm.addEventListener('input', e => {
  if (!e.target.matches('[data-money]')) return;
  const digits = e.target.value.replace(/\D/g, '').slice(0, MAX_DIGITS);
  e.target.value = digits ? nf.format(+digits) : '';
});
sheet.addEventListener('click', e => {
  if (e.target === sheet || e.target.closest('[data-sheet-close]')) closeSheet();
});

function confirmDelete(id) {
  const e = state.entries.find(x => x.id === id);
  if (!e) return;
  openSheet({
    title: 'Hapus transaksi?',
    text: `${e.type === 'out' ? 'Tarik' : 'Setor'} ${rupiah(e.amount)} pada ${dateLabel(e.date)} akan dihapus.`,
    submit: 'Hapus', danger: true,
    onSubmit: () => {
      state.entries = state.entries.filter(x => x.id !== id);
      persist(); renderAll(); toast('Transaksi dihapus');
    },
  });
}

/* ---------- Unduh file ---------- */
function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- Aksi cepat ---------- */
const actions = {
  'edit-target'() {
    const s = state.settings;
    openSheet({
      title: 'Ubah Target',
      fields: [
        { name: 'targetName', label: 'Nama target', value: s.targetName, attrs: 'maxlength="30" required' },
        { name: 'targetAmount', label: 'Nominal target (Rp)', value: nf.format(s.targetAmount), attrs: 'inputmode="numeric" data-money required' },
        { name: 'targetMonth', label: 'Tenggat (bulan)', type: 'month', value: s.targetMonth, attrs: 'required' },
      ],
      onSubmit: d => {
        const amt = +String(d.targetAmount).replace(/\D/g, '');
        if (!amt) { toast('Nominal target tidak valid'); return false; }
        Object.assign(state.settings, {
          targetName: d.targetName.trim() || 'Target',
          targetAmount: amt,
          targetMonth: d.targetMonth || s.targetMonth,
        });
        persist(); renderAll(); toast('Target diperbarui');
      },
    });
  },
  'edit-name'() {
    openSheet({
      title: 'Profil',
      fields: [{ name: 'name', label: 'Nama kamu', value: state.settings.name, attrs: 'maxlength="24" required' }],
      onSubmit: d => {
        state.settings.name = d.name.trim() || 'Penabung';
        persist(); renderAll(); toast('Nama disimpan');
      },
    });
  },
  'toggle-theme'() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    persist();
    applyTheme();
    toast(`Mode ${state.theme === 'light' ? 'siang' : 'malam'} diaktifkan`);
  },
  'export-csv'() {
    if (!state.entries.length) return toast('Belum ada data untuk diekspor');
    const rows = [['Tanggal', 'Bulan', 'Jenis', 'Nominal', 'Catatan'],
      ...sorted().reverse().map(e => [e.date, monthLabel(e.date.slice(0, 7)), e.type === 'out' ? 'Tarik' : 'Setor', e.amount, e.note || ''])];
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    download(`tabungan-${todayStr()}.csv`, '\ufeff' + csv, 'text/csv;charset=utf-8');
    toast('File CSV diunduh');
  },
  backup() {
    download(`backup-tabungan-${todayStr()}.json`, JSON.stringify(state, null, 2), 'application/json');
    toast('Backup diunduh');
  },
  restore() { $('#fileInput').click(); },
  reset() {
    openSheet({
      title: 'Hapus semua data?',
      text: 'Semua catatan tabungan akan dihapus permanen dari perangkat ini. Pastikan kamu sudah membuat backup.',
      submit: 'Hapus Semua', danger: true,
      onSubmit: () => {
        state = defaults();
        ui.open.clear();
        ui.year = new Date().getFullYear();
        ui.filter = 'all';
        ui.sel = null;
        ui.scrollTo = null;
        ui.addType = 'in';
        ui.amount = '0';
        localStorage.removeItem(STORAGE_KEY);
        applyTheme();
        renderAll();
        toast('Semua data dihapus');
      },
    });
  },
  demo() {
    const notes = ['Gaji bulanan', 'Sisa uang jajan', 'Bonus proyek', 'Tabungan rutin', 'Jual barang bekas'];
    const cur = curMonth(), today = new Date().getDate(), list = [];
    for (let i = 9; i >= 0; i--) {
      const k = shiftMonth(cur, -i), maxDay = i === 0 ? today : 28;
      const n = 1 + Math.floor(Math.random() * 2);
      for (let j = 0; j < n; j++) {
        list.push({
          id: uid() + j, type: 'in',
          amount: (10 + Math.floor(Math.random() * 30)) * 50000,
          date: `${k}-${pad(1 + Math.floor(Math.random() * maxDay))}`,
          note: notes[Math.floor(Math.random() * notes.length)],
          createdAt: Date.now() - i * 2592e6 + j,
        });
      }
      if (i < 9 && Math.random() < 0.25) {
        list.push({
          id: uid() + 'x', type: 'out',
          amount: (4 + Math.floor(Math.random() * 8)) * 50000,
          date: `${k}-${pad(Math.min(maxDay, 20))}`,
          note: 'Keperluan mendadak',
          createdAt: Date.now() - i * 2592e6 + 9,
        });
      }
    }
    state.entries = list;
    persist(); renderAll(); toast('Data contoh dimuat');
  },
};

/* Restore dari file backup JSON */
$('#fileInput').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (!Array.isArray(d.entries)) throw new Error('format');
    const entries = d.entries
      .filter(x => x && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && +x.amount > 0)
      .map(x => ({
        id: String(x.id || uid()), type: x.type === 'out' ? 'out' : 'in', amount: +x.amount,
        date: x.date, note: String(x.note || '').slice(0, 60), createdAt: +x.createdAt || Date.now(),
      }));
    openSheet({
      title: 'Pulihkan backup?',
      text: `Ditemukan ${entries.length} transaksi. Data saat ini akan diganti dengan isi backup.`,
      submit: 'Pulihkan',
      onSubmit: () => {
        const def = defaults();
        state = {
          entries,
          settings: { ...def.settings, ...(d.settings || {}) },
          hideBalance: !!d.hideBalance,
          theme: d.theme === 'light' ? 'light' : 'dark',
        };
        applyTheme();
        persist(); renderAll(); toast('Backup berhasil dipulihkan');
      },
    });
  } catch (err) {
    toast('File backup tidak valid');
  }
});

/* ---------- Event global ---------- */
const CLICKABLE = '[data-back],[data-go],[data-add],[data-act],[data-month],[data-toggle],[data-del],[data-bar],[data-filter],[data-type],[data-quick],[data-key]';

document.addEventListener('click', e => {
  const t = e.target.closest(CLICKABLE);
  if (!t) return;
  const d = t.dataset;
  if ('back' in d) return back();
  if (d.go) return go(d.go);
  if (d.add) return openAdd(d.add);
  if (d.act) return actions[d.act] && actions[d.act]();
  if (d.month) {
    ui.year = +d.month.slice(0, 4);
    ui.filter = 'all';
    ui.open.add(d.month);
    ui.scrollTo = d.month;
    renderYears(); renderHistory();
    return go('history');
  }
  if (d.toggle) {
    if (ui.open.has(d.toggle)) ui.open.delete(d.toggle); else ui.open.add(d.toggle);
    $(`#mg-${d.toggle}`).classList.toggle('open');
    return;
  }
  if (d.del) return confirmDelete(d.del);
  if (d.bar) { ui.sel = d.bar; return renderChartDetail(); }
  if (d.filter) { ui.filter = d.filter; return renderHistory(); }
  if (d.type) { ui.addType = d.type; return renderAdd(); }
  if (d.quick) {
    ui.amount = String(Math.min(+ui.amount + +d.quick, 999999999999));
    vibrate(5);
    return renderAdd();
  }
  if (d.key) return pressKey(d.key);
});

document.addEventListener('change', e => {
  if (!e.target.matches('[data-year]')) return;
  ui.year = +e.target.value;
  ui.sel = null;
  renderYears(); renderStats(); renderHistory();
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && sheet.classList.contains('open')) return closeSheet();
  if (e.key === 'Enter' && e.target.matches('[role="button"]')) return e.target.click();
  if (current !== 'add' || sheet.classList.contains('open') || e.target.matches('input, select, textarea')) return;
  if (/^\d$/.test(e.key)) pressKey(e.key);
  else if (e.key === 'Backspace') pressKey('del');
});

$('#eyeBtn').addEventListener('click', () => {
  state.hideBalance = !state.hideBalance;
  persist(); renderAll();
});

$('#bellBtn').addEventListener('click', () => {
  const g = byMonth().get(curMonth());
  toast(g && g.in > 0
    ? `Mantap! Bulan ini kamu sudah setor ${rupiah(g.in)} 🎉`
    : `Belum ada setoran di bulan ${BULAN[new Date().getMonth()]}. Yuk mulai menabung!`);
});

$('#dateBtn').addEventListener('click', () => {
  const inp = $('#addDate');
  try { inp.showPicker(); } catch (err) { inp.focus(); }
});

/* ---------- Toast ---------- */
let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

/* ---------- Mulai ---------- */
const first = SCREENS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
stack.push(first);
$('#addDate').value = todayStr();
renderAll();
show(first);