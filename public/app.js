{
const $ = (id) => document.getElementById(id);
const MIN = 60000, H = 60 * MIN, D = 24 * H;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const T = (x) => (x ? new Date(x).getTime() : 0);
const SRC = { fb: 'فورم فيسبوك', wa: 'واتساب', manual: 'يدوي' };
const SRCT = { fb: 'brand', wa: 'good', manual: '' };
const FT = { text: 'نص', number: 'رقم', date: 'تاريخ', select: 'قائمة اختيارات' };
const STC = { new: '#26488A', noans: '#b7791f', interested: '#6E3287', meeting: '#0e7490', proposal: '#4338ca', won: '#1d8a52', lost: '#c53030', junk: '#9aa0bd' };
const KC = { open: '#26488A', won: '#1d8a52', lost: '#c53030', junk: '#9aa0bd' };
const KN = { open: 'مفتوحة', won: 'تعاقد', lost: 'خسارة', junk: 'غير صالح' };
const LS = { get: (k, d) => { try { return localStorage.getItem('bh.' + k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('bh.' + k, v); } catch {} } };
const ico = (n) => `<svg class="i"><use href="#i-${n}"/></svg>`;

let ME = null, USERS = [], S = null, LEADS = [], NOTIFS = [], TASKS = [], WA = [], FBF = null;
let view = 'home', homeView = LS.get('view', 'day'), kq = '', agentF = '', filterOpen = false, showClosed = false;
let setTab = 'dist', range = 30, bdDim = 'agent', sortK = 'act', sortD = -1;
let openId = null, LD = null, chatMode = 'wa', draft = '', menuOpen = false, navList = [];
let curChat = null, CD = null, inboxQ = '', inboxF = 'mine', es = null;
const folds = new Set();
const F0 = () => ({ stage: '', src: '', cmp: '', form: '', tag: '', task: '', from: '', to: '', cf: {}, closed: false });
let F = F0();
const TF = { ag: 'me', done: false };

// ---------- api ----------
async function api(path, opts = {}) {
  const r = await fetch(path, { method: opts.method || 'GET', headers: opts.body ? { 'Content-Type': 'application/json' } : {}, body: opts.body ? JSON.stringify(opts.body) : undefined, credentials: 'same-origin' });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/api/login') { showLogin(); throw new Error(j.error || 'سجّل دخول'); }
  if (!r.ok) throw new Error(j.error || 'حصل خطأ');
  return j;
}
const toast = (t, bad) => { const e = $('toast'); e.textContent = t; e.classList.toggle('bad', !!bad); e.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => e.classList.remove('show'), 3600); };
const tryApi = async (fn, okMsg) => { try { const r = await fn(); if (okMsg) toast(okMsg); return r; } catch (e) { toast(e.message, true); return null; } };

// ---------- helpers ----------
const isAdmin = () => ME?.role === 'admin';
const uName = (id) => USERS.find((u) => u.id === id)?.name || 'غير موزع';
const ini = (n) => esc(String(n || '?').replace(/^\+/, '').split(' ').map((w) => w[0]).join('').slice(0, 2));
const ago = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / MIN)); return m < 60 ? m + ' د' : m < 1440 ? Math.round(m / 60) + ' س' : Math.round(m / 1440) + ' يوم'; };
const hm = (t) => new Date(t).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
const dt = (t) => (t ? new Date(T(t)).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const dayS = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const fmtDue = (t) => { const diff = Math.round((dayS(t) - dayS(Date.now())) / D); const h = hm(t); return diff === 0 ? 'النهارده ' + h : diff === 1 ? 'بكرة ' + h : diff === -1 ? 'امبارح ' + h : new Date(t).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }) + ' ' + h; };
const tState = (done, due) => done ? 'done' : T(due) < Date.now() ? 'over' : dayS(T(due)) === dayS(Date.now()) ? 'today' : 'later';
const dtLocal = (t) => { const d = new Date(t); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const stO = (id) => S.stages.find((s) => s.id === id) || { id, n: id, k: 'open' };
const stName = (id) => stO(id).n;
const kind = (id) => stO(id).k || 'open';
const stC = (id) => STC[id] || KC[kind(id)];
const stTag = (id) => `<span class="st" style="--c:${stC(id)}">${esc(stName(id))}</span>`;
const isClosed = (l) => kind(l.stage) !== 'open';
const openStages = () => S.stages.filter((s) => (s.k || 'open') === 'open');
const closedStages = () => S.stages.filter((s) => s.k && s.k !== 'open');
const firstOf = (k) => S.stages.find((s) => s.k === k)?.id;
const cfVal = (f, v) => (f.t === 'number' && v !== '' && v != null ? (+v).toLocaleString('ar-EG') : v);
const money = (v) => (v ? Number(v).toLocaleString('en-US') : '—');
// waiting for us = customer wrote last, and no answered call since then
const needsReply = (l) => l.last_msg_dir === 'in' && !isClosed(l) && !(T(l.last_call_at) > T(l.last_in_at));
const isLate = (l) => needsReply(l) && Date.now() - T(l.last_in_at) > (S.sla || 15) * MIN;
const taskSt = (l) => (l.next_task ? tState(false, l.next_task.due) : null);
const lastAct = (l) => T(l.last_msg_at || l.created_at);
const fmtNote = (x) => { let h = esc(x); USERS.forEach((u) => { const n = esc(u.name); h = h.split('@' + n).join(`<span class="mn">@${n}</span>`); }); return h; };
const opt = (arr, val, all) => (all != null ? `<option value="">${all}</option>` : '') + arr.map(([v, n]) => `<option value="${esc(v)}"${String(v) === String(val) ? ' selected' : ''}>${esc(n)}</option>`).join('');
const uniq = (a) => [...new Set(a.filter(Boolean))].sort();
const agents = () => USERS.filter((u) => u.active);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const phoneH = (p) => (p ? `<bdi dir="ltr">+${esc(p)}</bdi>` : 'بدون رقم');
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
const countBy = (L, fn) => { const m = {}; L.forEach((l) => { const k = fn(l); if (k) m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
const escBadge = (l) => (l.escalated && !isClosed(l) ? '<span class="tag warn">3 محاولات بدون رد</span>' : '');

// funnel: did the lead reach this point at any time (stage dates + current stage)
const ORDER = ['new', 'noans', 'interested', 'meeting', 'proposal', 'won'];
function reached(l, id) {
  if (id === 'contacted') return !!(l.reached?.contacted || l.first_response_min != null || l.attempts > 0 || reached(l, 'interested'));
  if (l.reached && l.reached[id]) return true;
  const a = ORDER.indexOf(l.stage), b = ORDER.indexOf(id);
  if (a >= 0 && b >= 0) return a >= b;
  if (id === 'interested') return ['meeting', 'proposal', 'won'].some((x) => l.reached?.[x]);
  if (id === 'meeting') return ['proposal', 'won'].some((x) => l.reached?.[x]);
  if (id === 'proposal') return !!l.reached?.won;
  return false;
}
function funnel(L) {
  const valid = L.filter((l) => kind(l.stage) !== 'junk');
  return [['الليدات', L.length], ['ليدات صالحة', valid.length], ['تم التواصل', valid.filter((l) => reached(l, 'contacted')).length],
    ['مهتم', valid.filter((l) => reached(l, 'interested')).length], ['اجتماع', valid.filter((l) => reached(l, 'meeting')).length],
    ['عرض سعر', valid.filter((l) => reached(l, 'proposal')).length], ['تعاقد', valid.filter((l) => kind(l.stage) === 'won').length]];
}

// ---------- home: one list, many lenses ----------
const KQ = {
  wait: ['مستني رد', needsReply],
  over: ['تاسكات متأخرة', (l) => !isClosed(l) && taskSt(l) === 'over'],
  today: ['متابعات النهارده', (l) => !isClosed(l) && taskSt(l) === 'today'],
  new: ['جديد ماتلمسش', (l) => l.stage === 'new'],
  notask: ['من غير متابعة', (l) => !isClosed(l) && !l.next_task && l.stage !== 'new'],
  esc: ['3 محاولات بدون رد', (l) => l.escalated && !isClosed(l)],
};
function base() {
  const q = $('q').value.trim(), qd = q.replace(/\D/g, '');
  return LEADS.filter((l) => (!q || (l.name || '').toLowerCase().includes(q.toLowerCase()) || (qd.length > 3 && (l.phone || '').includes(qd)))
    && (!agentF || (agentF === 'none' ? !l.agent_id : l.agent_id == agentF))
    && (!F.stage || l.stage === F.stage) && (!F.src || l.src === F.src) && (!F.cmp || l.campaign === F.cmp) && (!F.form || l.form === F.form)
    && (!F.tag || (l.tags || []).includes(F.tag))
    && (!F.from || T(l.created_at) >= new Date(F.from + 'T00:00').getTime()) && (!F.to || T(l.created_at) <= new Date(F.to + 'T23:59').getTime())
    && (!F.task || (F.task === 'none' ? !l.next_task : taskSt(l) === F.task))
    && Object.entries(F.cf).every(([k, v]) => !v || String((l.cf || {})[k] ?? '') === v));
}
function list() {
  let L = base();
  if (!F.closed && !(F.stage && kind(F.stage) !== 'open')) L = L.filter((l) => !isClosed(l));
  if (kq) L = L.filter(KQ[kq][1]);
  return L;
}
function activeChips() {
  const c = [];
  if (kq) c.push([KQ[kq][0], () => (kq = '')]);
  const lab = { stage: (v) => stName(v), src: (v) => SRC[v] || v, task: (v) => ({ over: 'تاسك متأخر', today: 'تاسك النهارده', later: 'تاسك قادم', none: 'بدون تاسك' }[v]) };
  ['stage', 'src', 'cmp', 'form', 'tag', 'task'].forEach((k) => { if (F[k]) c.push([(lab[k] || ((v) => v))(F[k]), () => (F[k] = '')]); });
  if (F.from || F.to) c.push([`${F.from || '…'} ← ${F.to || '…'}`, () => { F.from = ''; F.to = ''; }]);
  Object.entries(F.cf).forEach(([k, v]) => { if (v) c.push([v, () => delete F.cf[k]]); });
  if (F.closed) c.push(['يشمل المقفول', () => (F.closed = false)]);
  return c;
}
let CHIPS = [];
function filterPop() {
  const n = activeChips().filter((x) => x[0] !== (kq && KQ[kq][0])).length;
  return `<div class="popw"><button class="btn" id="fBtn" aria-expanded="${filterOpen}">${ico('filter')}فلتر${n ? ` (${n})` : ''}</button>${filterOpen ? `<div class="pop">
<label>المرحلة <select data-pf="stage">${opt(S.stages.map((s) => [s.id, s.n]), F.stage, 'الكل')}</select></label>
<label>المصدر <select data-pf="src">${opt(Object.entries(SRC), F.src, 'الكل')}</select></label>
<label>الحملة <select data-pf="cmp">${opt(uniq(LEADS.map((l) => l.campaign)).map((c) => [c, c]), F.cmp, 'الكل')}</select></label>
<label>الفورم <select data-pf="form">${opt(uniq(LEADS.map((l) => l.form)).map((c) => [c, c]), F.form, 'الكل')}</select></label>
<label>الوسم <select data-pf="tag">${opt(S.tags.map((t) => [t, t]), F.tag, 'الكل')}</select></label>
<label>المتابعة <select data-pf="task">${opt([['over', 'تاسك متأخر'], ['today', 'تاسك النهارده'], ['later', 'تاسك قادم'], ['none', 'بدون تاسك']], F.task, 'الكل')}</select></label>
<label>تاريخ الدخول <span class="row2"><input type="date" data-pf="from" value="${F.from}" aria-label="من"><input type="date" data-pf="to" value="${F.to}" aria-label="إلى"></span></label>
${S.fields.filter((f) => f.t === 'select').map((f) => `<label>${esc(f.n)} <select data-pcf="${esc(f.id)}">${opt((f.o || []).map((x) => [x, x]), F.cf[f.id] || '', 'الكل')}</select></label>`).join('')}
<label><span>المقفول</span><span><input type="checkbox" data-pf="closed"${F.closed ? ' checked' : ''}> اعرض الكروت المقفولة كمان</span></label>
<div class="bar"><button class="btn sm" id="pfClr">مسح الفلاتر</button><span class="end"><button class="btn sm pri" id="pfOk">تم</button></span></div></div>` : ''}</div>`;
}
function kpiStrip() {
  const B = base().filter((l) => !isClosed(l));
  const n = (k) => B.filter(KQ[k][1]).length;
  const late = B.filter(isLate).length;
  const since = Date.now() - 30 * D;
  const fr = base().filter((l) => T(l.created_at) >= since && l.first_response_min != null).map((l) => l.first_response_min);
  const med = median(fr);
  const waits = B.filter(needsReply).map((l) => T(l.last_in_at));
  const k = (key, sub, hot) => { const v = n(key); return `<button class="kq${hot && v ? ' hot' : ''}${v ? '' : ' zero'}" data-kq="${key}" aria-pressed="${kq === key}"><b>${v}</b><span>${KQ[key][0]}</span>${sub ? `<small>${sub}</small>` : ''}</button>`; };
  return `<div class="kstrip">
${k('wait', late ? `منهم ${late} فاتت المهلة` : `المهلة ${S.sla} دقيقة`, true)}${k('over', '', true)}${k('today')}${k('new')}${k('notask', 'محتاجين خطوة جاية')}${n('esc') || isAdmin() ? k('esc', 'محتاجين قرار', true) : ''}
<div class="kq"><b>${med == null ? '—' : med + ' د'}</b><span>وسيط أول رد</span><small>آخر 30 يوم</small></div>
${isAdmin() ? `<div class="kq${waits.length ? ' hot' : ''}"><b>${waits.length ? ago(Math.min(...waits)) : '—'}</b><span>أطول انتظار</span><small>عميل مستني رد</small></div>` : ''}</div>`;
}
const VIEWS = [['day', 'يومي'], ['board', 'بورد'], ['table', 'جدول']];
const V = {};
V.home = () => {
  const pinned = LS.get('view', 'day');
  CHIPS = activeChips();
  const L = list();
  const pool = agents().filter((a) => a.in_pool || LEADS.some((l) => l.agent_id === a.id));
  const body = homeView === 'board' ? boardView() : homeView === 'table' ? tableView(L) : dayView(L);
  return `<div class="page">${kpiStrip()}
<div class="bar">
 <div class="seg" role="group" aria-label="طريقة العرض">${VIEWS.map(([k, n]) => `<button data-hv="${k}" aria-pressed="${homeView === k}">${n}</button>`).join('')}</div>
 <button class="ib pin" id="pin" aria-pressed="${pinned === homeView}" title="${pinned === homeView ? 'ده الفيو الافتراضي بتاعك' : 'خلّي الفيو ده الافتراضي'}" aria-label="تثبيت الفيو">${ico('pin')}</button>
 ${isAdmin() ? `<div class="seg" role="group" aria-label="البياع"><button data-ag="" aria-pressed="${!agentF}">الكل</button>${pool.map((a) => `<button data-ag="${a.id}" aria-pressed="${agentF == a.id}">${esc(a.name)}</button>`).join('')}<button data-ag="none" aria-pressed="${agentF === 'none'}">غير موزع</button></div>` : ''}
 ${filterPop()}
 ${CHIPS.map(([n], i) => `<button class="chip" data-clr="${i}" title="شيل الفلتر">${esc(n)} <b aria-hidden="true">×</b></button>`).join('')}
 <span class="end">${homeView === 'board' ? '' : `<span class="small muted">${L.length} ليد</span>`}${isAdmin() && homeView === 'table' ? `<select id="bulkAg">${opt(agents().map((a) => [a.id, a.name]), '', 'وزّع المحدد على...')}</select><button class="btn" id="bulkGo">توزيع</button>` : ''}<button class="btn pri" id="newLead">+ ليد جديد</button></span>
</div>
${body}</div>`;
};
function dayView(L) {
  const used = new Set();
  const G = [
    ['late', 'فاتت مهلة الرد', isLate, true, (l) => `مستني ${ago(T(l.last_in_at))}`],
    ['wait', 'مستني رد', needsReply, false, (l) => `من ${ago(T(l.last_in_at))}`],
    ['esc', '3 محاولات من غير رد: محتاج قرار', KQ.esc[1], true, (l) => `آخر محاولة ${ago(T(l.last_attempt_at))}`],
    ['over', 'تاسكات متأخرة', KQ.over[1], true, (l) => fmtDue(T(l.next_task.due))],
    ['new', 'جديد ماتلمسش', KQ.new[1], false, (l) => `دخل من ${ago(T(l.created_at))}`],
    ['today', 'متابعات النهارده', KQ.today[1], false, (l) => hm(T(l.next_task.due))],
    ['notask', 'من غير متابعة متحددة', KQ.notask[1], false, (l) => `آخر نشاط ${ago(lastAct(l))}`],
  ];
  const why = (g, l) => (g === 'late' || g === 'wait') ? (l.last_msg_text || '') : (g === 'over' || g === 'today') ? l.next_task.text : g === 'new' ? [SRC[l.src] || l.src, l.campaign || l.form].filter(Boolean).join(' · ') : g === 'esc' ? `${l.attempts} محاولات · ${uName(l.agent_id)}` : stName(l.stage) + (l.attempts ? ` · محاولة ${l.attempts}/3` : '');
  let html = '';
  for (const [g, n, fn, hot, when] of G) {
    const items = L.filter((l) => !used.has(l.id) && fn(l));
    items.forEach((l) => used.add(l.id));
    if (!items.length) continue;
    items.sort((a, b) => (g === 'late' || g === 'wait') ? T(a.last_in_at) - T(b.last_in_at) : (g === 'over' || g === 'today') ? T(a.next_task.due) - T(b.next_task.due) : lastAct(b) - lastAct(a));
    html += `<div class="qg${hot ? ' hot' : ''}"><span>${n}</span><span>${items.length}</span></div>` + items.slice(0, 200).map((l) => `<div class="qi" data-id="${l.id}"><span class="av">${ini(l.name)}</span>
<div><b dir="auto">${esc(l.name)}</b> ${l.unread ? `<span class="unread">${l.unread}</span>` : ''} ${g !== 'esc' ? escBadge(l) : ''}<small dir="auto">${esc(why(g, l)) || '&nbsp;'}</small></div>
<div class="when${hot ? ' hot' : ''}">${esc(when(l))}<small class="faint" style="display:block">${esc(stName(l.stage))}${isAdmin() ? ' · ' + esc(uName(l.agent_id)) : ''}</small></div></div>`).join('');
  }
  const rest = L.length - used.size;
  if (!html) return `<div class="queue"><p class="empty" style="padding:30px">${L.length ? 'كله تمام. مافيش حاجة مستنياك دلوقتي.' : 'مافيش ليدات بالفلتر ده.'}</p></div>`;
  return `<div class="queue">${html}${rest ? `<div class="qg"><span>${rest} ليد تاني متابعتهم متحددة في ميعادها</span><button class="btn sm ghost" data-hv="table">اعرضهم في الجدول</button></div>` : ''}</div>`;
}
const prio = (l) => (isLate(l) ? 0 : l.escalated && !isClosed(l) ? 1 : taskSt(l) === 'over' ? 2 : 3);
function card(l) {
  const late = isLate(l);
  const snip = l.last_msg_text ? (l.last_msg_dir === 'out' ? 'أنت: ' : '') + l.last_msg_text : (l.campaign || l.form || SRC[l.src] || '');
  const badge = late ? `<span class="tag bad">مستني ${ago(T(l.last_in_at))}</span>` : l.escalated && !isClosed(l) ? '<span class="tag warn">3 محاولات</span>'
    : taskSt(l) === 'over' ? '<span class="tag bad">تاسك متأخر</span>' : l.close_reason ? `<span class="tag">${esc(l.close_reason)}</span>`
    : l.attempts && !isClosed(l) ? `<span class="tag">محاولة ${l.attempts}/3</span>` : l.value ? `<span class="tag good num">${money(l.value)}</span>` : '';
  return `<div class="kc${late ? ' late' : ''}" draggable="true" data-id="${l.id}">
<div class="t"><b dir="auto">${esc(l.name)}</b><small>${l.unread ? `<span class="unread">${l.unread}</span>` : ago(lastAct(l))}</small></div>
${snip ? `<div class="snip" dir="auto">${esc(snip)}</div>` : ''}
<div class="ft"><span><span class="av">${ini(uName(l.agent_id))}</span>${esc(uName(l.agent_id))}</span>${badge}</div></div>`;
}
function boardView() {
  const B = base(), L = kq ? B.filter(KQ[kq][1]) : B;
  const col = (s) => {
    const c = L.filter((l) => l.stage === s.id).sort((a, b) => prio(a) - prio(b) || lastAct(b) - lastAct(a));
    const v = c.reduce((a, l) => a + l.value, 0);
    return `<div class="col" data-st="${esc(s.id)}" style="--c:${stC(s.id)}"><div class="col-h"><b>${esc(s.n)}</b><span>${c.length}</span></div>${s.sla || v ? `<div class="sum">${esc(s.sla || '')}${v ? ` · <span class="num">${money(v)}</span>` : ''}</div>` : ''}<div class="stack">${c.slice(0, 300).map(card).join('') || '<p class="empty">مافيش</p>'}</div></div>`;
  };
  const cs = closedStages();
  const closed = showClosed
    ? cs.map(col).join('') + `<button class="btn sm" id="hideClosed" style="align-self:flex-start">إخفاء المقفول</button>`
    : `<div class="col shut" id="showClosed" role="button" tabindex="0" title="اعرض الكروت المقفولة"><span class="vt">المقفول</span><span class="n">${cs.map((s) => `<span class="st" style="--c:${stC(s.id)}" title="${esc(s.n)}">${L.filter((l) => l.stage === s.id).length}</span>`).join('')}</span></div>`;
  return `<div class="board" role="region" aria-label="البورد" tabindex="0"><div class="cols">${openStages().map(col).join('')}${closed}</div></div>
<div class="dropbar" id="dropbar" hidden>${[['won', 'w', 'تم التعاقد'], ['lost', 'l', 'خسارة'], ['junk', 'j', 'غير صالح']].map(([k, c, n]) => `<div class="${c}" data-st="${esc(firstOf(k) || '')}">${n}</div>`).join('')}</div>`;
}
function tableView(L) {
  const key = { act: lastAct, name: (l) => l.name || '', stage: (l) => S.stages.findIndex((s) => s.id === l.stage), agent: (l) => uName(l.agent_id), attempts: (l) => l.attempts, value: (l) => l.value, created: (l) => T(l.created_at), task: (l) => (l.next_task ? T(l.next_task.due) : Infinity) }[sortK] || lastAct;
  L = [...L].sort((a, b) => { const x = key(a), y = key(b); return (x > y ? 1 : x < y ? -1 : 0) * sortD; });
  const th = (k, n, c) => `<th data-s="${k}" class="${c || ''}">${n}${sortK === k ? (sortD > 0 ? ' ↑' : ' ↓') : ''}</th>`;
  const cardF = S.fields.filter((f) => f.card);
  return `<div class="tbl"><table><thead><tr>${isAdmin() ? '<th><input type="checkbox" id="all" aria-label="تحديد الكل"></th>' : ''}${th('name', 'الاسم')}<th>الرقم</th>${th('stage', 'المرحلة')}${isAdmin() ? th('agent', 'البياع') : ''}<th>المصدر</th>${cardF.map((f) => `<th>${esc(f.n)}</th>`).join('')}${th('attempts', 'محاولات', 'n')}${th('task', 'المتابعة الجاية')}${th('act', 'آخر نشاط', 'n')}${th('value', 'القيمة', 'n')}</tr></thead><tbody>
${L.slice(0, 1000).map((l) => `<tr data-id="${l.id}"${isLate(l) ? ' style="background:var(--bad-soft)"' : ''}>${isAdmin() ? `<td><input type="checkbox" class="sel" value="${l.id}" aria-label="تحديد"></td>` : ''}<td><b dir="auto">${esc(l.name)}</b>${l.unread ? ` <span class="unread">${l.unread}</span>` : ''} ${escBadge(l)}</td><td>${phoneH(l.phone)}</td><td>${stTag(l.stage)}${l.close_reason ? ` <span class="tag">${esc(l.close_reason)}</span>` : ''}</td>${isAdmin() ? `<td>${esc(uName(l.agent_id))}</td>` : ''}<td><span class="tag ${SRCT[l.src] || ''}">${SRC[l.src] || esc(l.src)}</span> <span class="small muted">${esc(l.campaign || l.form || '')}</span></td>${cardF.map((f) => `<td>${esc(cfVal(f, (l.cf || {})[f.id])) || '—'}</td>`).join('')}<td class="n">${l.attempts || 0}</td><td>${l.next_task ? `<span class="due ${taskSt(l)}">${fmtDue(T(l.next_task.due))}</span> <span class="small muted">${esc(l.next_task.text)}</span>` : '<span class="faint">—</span>'}</td><td class="n">${ago(lastAct(l))}</td><td class="n">${money(l.value)}</td></tr>`).join('') || `<tr><td colspan="12" class="empty">مافيش ليدات بالفلتر ده</td></tr>`}</tbody></table></div>`;
}

// ---------- conversation (shared by drawer + inbox) ----------
function msgH(m) {
  if (m.dir === 'nt') return `<div class="b nt"><small>ملاحظة داخلية${m.by_user ? ' · ' + esc(uName(m.by_user)) : ''}</small>${fmtNote(m.body)}<time>${hm(T(m.created_at))}</time></div>`;
  if (m.dir === 'sys') return `<div class="b sysm">${esc(m.body)}<time>${dt(m.created_at)}</time></div>`;
  return `<div class="b ${m.dir}"><span dir="auto">${esc(m.body)}</span><time>${hm(T(m.created_at))}${m.dir === 'out' && m.by_user ? ' · ' + esc(uName(m.by_user)) : ''}</time></div>`;
}
function feedHTML(l) {
  const items = (l.messages || []).map((m) => [T(m.created_at), msgH(m)])
    .concat((l.activity || []).filter((a) => !a.text.startsWith('ملاحظة داخلية')).map((a) => [T(a.created_at), `<div class="ev">${esc(a.text)}${a.user_id ? ' · ' + esc(uName(a.user_id)) : ''} · ${dt(a.created_at)}</div>`]))
    .sort((a, b) => a[0] - b[0]);
  let day = 0;
  return items.map(([t, h]) => { const d = dayS(t); const sep = d !== day ? `<div class="ev"><b>${new Date(t).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}</b></div>` : ''; day = d; return sep + h; }).join('') || '<p class="empty">مافيش رسايل لسه</p>';
}
function taskRow(t, showLead) {
  const s = tState(t.done, t.due_at);
  return `<div class="task ${s === 'done' ? 'done' : ''}"><input type="checkbox" data-td="${t.id}"${t.done ? ' checked' : ''} aria-label="تم"><div><span class="tx">${esc(t.text)}</span><small>${showLead ? esc(t.lead_name) + ' · ' : ''}${esc(uName(t.assignee))}</small></div><span class="due ${s}">${fmtDue(T(t.due_at))}</span><button class="x" data-tdel="${t.id}" aria-label="حذف التاسك" title="حذف">×</button></div>`;
}
function convoHTML(l, p) {
  const open = (l.tasks || []).filter((t) => !t.done);
  const modes = [['wa', 'واتساب'], ['nt', 'ملاحظة'], ['task', 'تاسك']];
  const form = chatMode === 'task'
    ? `<form id="${p}TF"><input id="${p}TX" placeholder="الخطوة الجاية، مثلاً: كلّمه بخصوص التوكيل" required autocomplete="off"><input type="datetime-local" id="${p}TD" value="${dtLocal(Date.now() + H)}" required aria-label="الميعاد"><select id="${p}TA" aria-label="لمين">${opt(agents().map((a) => [a.id, a.name]), l.agent_id || ME.id)}</select><button class="btn pri">إضافة</button></form>
<div class="mchips" style="color:var(--muted)">بسرعة: ${[['h', 'بعد ساعة'], ['tm', 'بكرة 10 الصبح'], ['d3', 'بعد 3 أيام'], ['w', 'الأسبوع الجاي']].map(([v, n]) => `<button type="button" data-qd="${v}">${n}</button>`).join('')}</div>`
    : `${chatMode === 'nt' ? `<div class="mchips">منشن: ${USERS.filter((u) => u.active && u.id !== ME.id).map((u) => `<button type="button" data-m="${esc(u.name)}">@${esc(u.name)}</button>`).join('')}</div>` : ''}
<form id="${p}SF"><input id="${p}SI" placeholder="${chatMode === 'nt' ? 'ملاحظة للفريق، العميل مش هيشوفها' : 'اكتب رسالة واتساب...'}" autocomplete="off" dir="auto"><button class="btn pri" id="${p}SB">${chatMode === 'nt' ? 'حفظ' : 'إرسال'}</button></form>`;
  return `${open.length ? `<div class="ptasks">${open.map((t) => taskRow(t, false)).join('')}</div>` : ''}
<div class="feed" id="${p}Feed">${feedHTML(l)}</div>
${chatMode === 'wa' && !l.wa_open ? '<div class="wawarn">واتساب البياع مش متصل، فالإرسال مش هيشتغل. اربطه من صفحة "الربط"، أو اكتب ملاحظة.</div>' : ''}
<div class="comp${chatMode === 'nt' ? ' nm' : ''}"><div class="modes" role="group" aria-label="نوع الكتابة">${modes.map(([m, n]) => `<button type="button" data-cm="${m}" class="m-${m}" aria-pressed="${chatMode === m}">${n}</button>`).join('')}</div>${form}</div>`;
}
function bindTasks(r) {
  r.querySelectorAll('[data-td]').forEach((c) => (c.onchange = async () => { await tryApi(() => api('/api/tasks/' + c.dataset.td, { method: 'PATCH', body: { done: c.checked } }), c.checked ? 'التاسك اتقفل' : null); reloadOpen(); }));
  r.querySelectorAll('[data-tdel]').forEach((c) => (c.onclick = async () => { if (!c.dataset.c) { c.dataset.c = 1; c.textContent = 'حذف؟'; c.style.width = 'auto'; c.style.fontSize = '12px'; return; } await tryApi(() => api('/api/tasks/' + c.dataset.tdel, { method: 'DELETE' }), 'اتحذف التاسك'); reloadOpen(); }));
}
function bindConvo(r, l, p, redraw) {
  const q = (id) => r.querySelector('#' + p + id);
  const fd = q('Feed'); if (fd) fd.scrollTop = fd.scrollHeight;
  bindTasks(r);
  r.querySelectorAll('[data-cm]').forEach((b) => (b.onclick = () => { chatMode = b.dataset.cm; redraw(); (r.querySelector('#' + p + 'SI') || r.querySelector('#' + p + 'TX'))?.focus(); }));
  const inp = q('SI');
  if (inp) {
    inp.value = draft; inp.oninput = () => (draft = inp.value);
    r.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { draft = (inp.value.trim() + ' @' + b.dataset.m + ' ').trimStart(); inp.value = draft; inp.focus(); }));
    q('SF').onsubmit = async (e) => {
      e.preventDefault(); const v = inp.value.trim(); if (!v) return;
      const btn = q('SB'); btn.disabled = true;
      const res = await tryApi(() => api(`/api/leads/${l.id}/messages`, { method: 'POST', body: { body: v, note: chatMode === 'nt' } }));
      btn.disabled = false;
      if (res) { draft = ''; inp.value = ''; if (res.mentioned?.length) toast('وصل تنبيه لـ ' + res.mentioned.join(' و ')); await reloadOpen(); }
    };
  }
  const tf = q('TF');
  if (tf) {
    r.querySelectorAll('[data-qd]').forEach((b) => (b.onclick = () => { const d = new Date(); const v = b.dataset.qd; if (v === 'h') d.setTime(Date.now() + H); else { d.setDate(d.getDate() + (v === 'tm' ? 1 : v === 'd3' ? 3 : 7)); d.setHours(v === 'tm' ? 10 : 11, 0, 0, 0); } q('TD').value = dtLocal(d.getTime()); q('TX').focus(); }));
    tf.onsubmit = async (e) => { e.preventDefault(); const r2 = await tryApi(() => api(`/api/leads/${l.id}/tasks`, { method: 'POST', body: { text: q('TX').value.trim(), due: new Date(q('TD').value).toISOString(), assignee: +q('TA').value } }), 'اتضاف التاسك، والتذكير هيوصل في ميعاده'); if (r2) { chatMode = 'wa'; reloadOpen(); } };
  }
}

// ---------- details column (shared by drawer + inbox) ----------
function sideHTML(l) {
  const cf = (l.cf || {});
  const has = (f) => cf[f.id] !== '' && cf[f.id] != null;
  const cfIn = (f) => f.t === 'select' ? `<select data-cf="${esc(f.id)}">${opt((f.o || []).map((x) => [x, x]), cf[f.id] || '', '—')}</select>` : `<input data-cf="${esc(f.id)}" type="${f.t === 'number' ? 'number' : f.t === 'date' ? 'date' : 'text'}" value="${esc(cf[f.id] ?? '')}" placeholder="—" dir="auto">`;
  const filled = S.fields.filter(has), empty = S.fields.filter((f) => !has(f));
  const fold = (k, title, inner) => `<details class="fold" data-fold="${k}"${folds.has(k) ? ' open' : ''}><summary>${title}</summary><div>${inner}</div></details>`;
  const row = (n, v) => `<div><span>${n}</span><b dir="auto">${v}</b></div>`;
  const journey = [['created', 'دخل', l.created_at], ['contacted', 'أول تواصل', l.reached?.contacted], ...S.stages.filter((s) => s.id !== 'new').map((s) => [s.id, s.n, l.reached?.[s.id]])].filter((x) => x[2]);
  return `<div class="ff">
<span>الاسم</span><input data-lf="name" value="${esc(l.name)}" dir="auto">
<span>الجوال</span><input data-lf="phone" dir="ltr" value="${esc(l.phone || '')}">
${l.email ? `<span>الإيميل</span><span class="ro" dir="ltr">${esc(l.email)}</span>` : ''}
<span>البياع</span>${isAdmin() ? `<select data-lf="agent_id">${opt(agents().map((a) => [a.id, a.name]), l.agent_id, l.agent_id ? null : 'غير موزع')}</select>` : `<span class="ro">${esc(uName(l.agent_id))}</span>`}
<span>القيمة</span><input data-lf="value" type="number" value="${l.value || ''}" placeholder="—">
${filled.map((f) => `<span>${esc(f.n)}</span>${cfIn(f)}`).join('')}
</div>
${S.tags.length ? `<div class="tagpick">${S.tags.map((t) => `<label><input type="checkbox" data-tg="${esc(t)}"${(l.tags || []).includes(t) ? ' checked' : ''}>${esc(t)}</label>`).join('')}</div>` : ''}
<textarea data-lf="notes" placeholder="ملاحظات ثابتة عن العميل (بتفضل ظاهرة هنا)" style="min-height:64px">${esc(l.notes || '')}</textarea>
${empty.length ? fold('empty', `حقول لسه فاضية (${empty.length})`, `<div class="ff">${empty.map((f) => `<span>${esc(f.n)}</span>${cfIn(f)}`).join('')}</div>`) : ''}
${fold('src', 'المصدر', `<div class="tl">${row('المصدر', SRC[l.src] || esc(l.src))}${['campaign', 'adset', 'ad', 'form'].filter((k) => l[k]).map((k) => row({ campaign: 'الحملة', adset: 'المجموعة', ad: 'الإعلان', form: 'الفورم' }[k], esc(l[k]))).join('')}${row('البياع الأول', esc(uName(l.first_agent || l.agent_id)) + (l.first_agent && l.first_agent !== l.agent_id ? ' <span class="tag p">Round 2</span>' : ''))}</div>`)}
${fold('journey', 'رحلة الليد', `<div class="tl">${row('محاولات التواصل', `<span class="num">${l.attempts || 0}</span> من 3`)}${row('وقت أول رد', l.first_response_min != null ? l.first_response_min + ' دقيقة' : '—')}${journey.map(([, n, t]) => row(esc(n), dt(t))).join('')}${l.close_reason ? row('سبب الإغلاق', esc(l.close_reason)) : ''}</div>`)}`;
}
const patchLead = async (l, body, msg) => { const r = await tryApi(() => api('/api/leads/' + l.id, { method: 'PATCH', body }), msg); await reloadOpen(); return r; };
function bindSide(r, l) {
  r.querySelectorAll('[data-lf]').forEach((e) => (e.onchange = () => { const k = e.dataset.lf; const v = k === 'value' ? +e.value || 0 : k === 'agent_id' ? +e.value : e.value; patchLead(l, { [k]: v }, k === 'agent_id' ? 'اتحول الليد لـ ' + uName(v) : k === 'notes' ? 'اتحفظت الملاحظات' : 'اتحفظ'); }));
  r.querySelectorAll('[data-cf]').forEach((e) => (e.onchange = () => patchLead(l, { cf: { [e.dataset.cf]: e.value } }, 'اتحفظ')));
  r.querySelectorAll('[data-tg]').forEach((c) => (c.onchange = () => { const t = c.dataset.tg; patchLead(l, { tags: c.checked ? [...(l.tags || []), t] : (l.tags || []).filter((x) => x !== t) }); }));
  r.querySelectorAll('[data-fold]').forEach((d) => (d.ontoggle = () => (d.open ? folds.add(d.dataset.fold) : folds.delete(d.dataset.fold))));
}

// ---------- drawer ----------
function nextStage(l) {
  if (isClosed(l)) return null;
  const os = openStages(), i = os.findIndex((s) => s.id === l.stage);
  const n = os.slice(i + 1).find((s) => s.id !== 'noans');
  return n || stO(firstOf('won'));
}
async function openLead(id, list) {
  if (list) navList = list;
  if (openId !== id) { chatMode = 'wa'; draft = ''; }
  openId = id; menuOpen = false;
  const d = await tryApi(() => api('/api/leads/' + id));
  if (!d || openId !== id) { if (!d) closeLead(); return; }
  LD = d; drawLead();
  $('drawer').classList.add('open'); $('scrim').classList.add('open');
}
function drawLead() {
  const l = LD, k = kind(l.stage), dr = $('drawer');
  const i = navList.indexOf(l.id), nx = nextStage(l);
  dr.innerHTML = `<div class="dh">
<span class="av lg">${ini(l.name)}</span>
<div class="nm"><h3><span dir="auto">${esc(l.name)}</span>${escBadge(l)}${l.close_reason ? `<span class="tag ${k === 'lost' ? 'bad' : ''}">${esc(l.close_reason)}</span>` : ''}</h3><small>${phoneH(l.phone)} · ${SRC[l.src] || esc(l.src)}${l.campaign ? ' · ' + esc(l.campaign) : ''} · ${esc(uName(l.agent_id))}</small></div>
<select class="stsel" id="dStage" style="--c:${stC(l.stage)}" aria-label="المرحلة">${S.stages.map((s) => `<option value="${esc(s.id)}"${s.id === l.stage ? ' selected' : ''}>${esc(s.n)}${s.k && s.k !== 'open' ? '' : ''}</option>`).join('')}</select>
${k === 'open' ? `<button class="btn" id="dCall" title="سجّل مكالمة: رد ولا مردش">اتصلت${l.attempts ? ` <span class="tag${l.attempts >= 3 ? ' warn' : ''}">${l.attempts}/3</span>` : ''}</button>` : ''}
${nx ? `<button class="btn ${kind(nx.id) === 'won' ? 'good' : 'pri'}" id="dNext">${kind(nx.id) === 'won' ? 'تم التعاقد' : 'نقل لـ ' + esc(nx.n)}</button>` : ''}
<div class="menuw"><button class="ib" id="dMenu" aria-label="إجراءات تانية" aria-expanded="${menuOpen}">${ico('dots')}</button>${menuOpen ? `<div class="menu" role="menu">
${k !== 'won' ? `<button data-go="${firstOf('won')}" style="color:var(--good)">تم التعاقد</button>` : ''}${k !== 'lost' ? `<button data-go="${firstOf('lost')}" style="color:var(--bad)">خسارة…</button>` : ''}${k !== 'junk' ? `<button data-go="${firstOf('junk')}">غير صالح…</button>` : ''}
${k !== 'open' ? `<button data-go="${openStages()[1]?.id || 'new'}">إعادة فتح الكارت</button>` : ''}
${isAdmin() ? `<hr><button id="dDel" style="color:var(--bad)">حذف الليد نهائياً</button>` : ''}</div>` : ''}</div>
<button class="ib" id="dPrev" aria-label="الليد اللي قبله" ${i <= 0 ? 'disabled' : ''}>${ico('right')}</button><button class="ib" id="dNextL" aria-label="الليد اللي بعده" ${i < 0 || i >= navList.length - 1 ? 'disabled' : ''}>${ico('left')}</button>
<button class="x" id="dClose" aria-label="إغلاق">×</button></div>
${l.escalated && !isClosed(l) ? `<div class="wawarn">عدّى 3 محاولات من غير رد من 48 ساعة. ${isAdmin() ? `حوّله لـ <select id="dEscA">${opt(agents().filter((a) => a.id !== l.agent_id && a.in_pool).map((a) => [a.id, a.name]), '')}</select> <button class="btn sm" id="dEscGo">تحويل (Round 2)</button>` : 'الإدارة وصلها تنبيه وهتقرر.'}</div>` : ''}
<div class="db"><div class="feedc">${convoHTML(l, 'd')}</div><div class="side2">${sideHTML(l)}</div></div>`;
  bindConvo(dr, l, 'd', () => keepFocus(drawLead));
  bindSide(dr, l);
  const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
  on('dClose', closeLead);
  on('dMenu', (e) => { e.stopPropagation(); menuOpen = !menuOpen; drawLead(); });
  on('dCall', () => callDialog(l));
  on('dNext', () => moveStage(l, nx.id));
  on('dPrev', () => openLead(navList[i - 1]));
  on('dNextL', () => openLead(navList[i + 1]));
  on('dEscGo', () => { const a = +$('dEscA').value; if (!a) return; patchLead(l, { agent_id: a, tags: uniq([...(l.tags || []), 'Round 2']) }, 'اتحول لـ ' + uName(a)); });
  $('dStage').onchange = (e) => moveStage(l, e.target.value);
  dr.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { menuOpen = false; moveStage(l, b.dataset.go); }));
  const del = $('dDel'); if (del) del.onclick = async (e) => { e.stopPropagation(); if (!del.dataset.c) { del.dataset.c = 1; del.textContent = 'متأكد؟ اضغط تاني للحذف'; return; } await tryApi(() => api('/api/leads/' + l.id, { method: 'DELETE' }), 'اتحذف الليد'); closeLead(); };
}
function closeLead() { openId = null; LD = null; menuOpen = false; $('drawer').classList.remove('open'); $('scrim').classList.remove('open'); if (ME) refreshSoon(); }
$('scrim').onclick = closeLead;
async function reloadOpen() {
  if (openId) { const d = await tryApi(() => api('/api/leads/' + openId)); if (d && openId === d.id) { LD = d; keepFocus(drawLead); } }
  if (view === 'inbox' && curChat) { const d = await tryApi(() => api('/api/leads/' + curChat)); if (d && curChat === d.id) { CD = d; keepFocus(render); } }
  refreshSoon();
}
// Lost / Junk need a reason from the list
async function moveStage(l, id) {
  if (!id || id === l.stage) return;
  const k = kind(id);
  if (k === 'lost' || k === 'junk') return reasonDialog(l, id);
  const r = await tryApi(() => api('/api/leads/' + l.id, { method: 'PATCH', body: { stage: id } }), `${l.name} ← ${stName(id)}`);
  if (!r && openId === l.id) drawLead();
  reloadOpen();
}
function dialog(html) { $('dlg').innerHTML = html; $('modal').classList.add('open'); }
function closeDialog() { $('modal').classList.remove('open'); $('dlg').innerHTML = ''; }
$('modal').onclick = (e) => { if (e.target.id === 'modal') { closeDialog(); if (openId && LD) drawLead(); } };
// "I called": first ask if the customer answered. No answer = an attempt; answered = contact + what came out of it.
function callDialog(l) {
  const n = (l.attempts || 0) + 1;
  dialog(`<div class="hd"><div><b>اتصلت بـ ${esc(l.name)}</b><small>${phoneH(l.phone)}</small></div><button class="x" id="cX" aria-label="إلغاء">×</button></div>
<form id="cF"><b>العميل رد؟</b><div class="grid2" style="grid-template-columns:1fr 1fr;gap:10px">
<button type="button" class="btn good" id="cYes" style="min-height:56px;font-size:1rem">رد</button>
<button type="button" class="btn" id="cNo" style="min-height:56px;font-size:1rem;color:var(--bad)">مردش</button></div>
<p class="small muted">"مردش" بتتسجل محاولة رقم ${n} من 3.${n >= 3 ? ' لو فضل مش بيرد 48 ساعة، الإدارة هيوصلها تنبيه.' : ''}</p></form>`);
  $('cX').onclick = () => { closeDialog(); if (LD) drawLead(); };
  $('cNo').onclick = async () => {
    const r = await tryApi(() => api(`/api/leads/${l.id}/call`, { method: 'POST', body: { answered: false } }), `اتسجلت محاولة ${n} من 3. حدد معاد المحاولة الجاية`);
    if (!r) return;
    closeDialog(); chatMode = 'task'; await reloadOpen();
    const tx = $('dTX'); if (tx) { tx.value = 'محاولة اتصال تانية'; tx.select(); }
  };
  $('cYes').onclick = () => {
    const os = openStages(), cur = os.findIndex((s) => s.id === l.stage);
    const fwd = os.filter((s, i) => i > cur && s.id !== 'noans');
    const keep = !['new', 'noans'].includes(l.stage);
    $('cF').innerHTML = `<b>وصلتوا لإيه؟</b>
<div class="opts">${keep ? `<label class="opt"><input type="radio" name="cs" value="" checked><span><b>لسه في ${esc(stName(l.stage))}</b><small>نفس المرحلة</small></span></label>` : ''}${fwd.map((s, i) => `<label class="opt"><input type="radio" name="cs" value="${esc(s.id)}"${!keep && !i ? ' checked' : ''}><span><b>${esc(s.n)}</b></span></label>`).join('')}
<label class="opt"><input type="radio" name="cs" value="${esc(firstOf('won'))}"><span><b style="color:var(--good)">تم التعاقد</b></span></label>
<label class="opt"><input type="radio" name="cs" value="${esc(firstOf('lost'))}"><span><b style="color:var(--bad)">خسارة</b><small>هتختار السبب</small></span></label>
<label class="opt"><input type="radio" name="cs" value="${esc(firstOf('junk'))}"><span><b>غير صالح</b><small>هتختار السبب</small></span></label></div>
<textarea id="cN" placeholder="ملخص المكالمة (اختياري): اتكلمتوا في إيه؟" dir="auto"></textarea>
<div class="bar"><button class="btn pri">حفظ</button><button type="button" class="btn" id="cB">رجوع</button></div>`;
    $('cB').onclick = () => callDialog(l);
    $('cF').onsubmit = async (e) => {
      e.preventDefault();
      const st = $('cF').querySelector('input[name=cs]:checked')?.value || '';
      const r = await tryApi(() => api(`/api/leads/${l.id}/call`, { method: 'POST', body: { answered: true, note: $('cN').value } }), st ? null : 'اتسجلت المكالمة');
      if (!r) return;
      closeDialog();
      if (st) await moveStage(l, st); else await reloadOpen();
    };
  };
}
function reasonDialog(l, id) {
  const k = kind(id), list = k === 'lost' ? S.lostReasons : S.junkReasons;
  dialog(`<div class="hd"><div><b>${esc(l.name)} ← ${esc(stName(id))}</b><small>${k === 'lost' ? 'عميل حقيقي ماكملش' : 'ليد مش صالح، بيتشال من الليدات الصالحة في التقارير'}</small></div><button class="x" id="rsX" aria-label="إلغاء">×</button></div>
<form id="rsF"><b class="small">السبب (إجباري)</b><div class="opts">${list.map((r, i) => `<label class="opt"><input type="radio" name="rs" value="${esc(r)}"${i ? '' : ' required'}><span><b>${esc(r)}</b></span></label>`).join('')}</div>
<div class="bar"><button class="btn pri">تأكيد</button><button type="button" class="btn" id="rsC">إلغاء</button></div></form>`);
  const cancel = () => { closeDialog(); if (openId === l.id && LD) drawLead(); };
  $('rsX').onclick = cancel; $('rsC').onclick = cancel;
  $('rsF').onsubmit = async (e) => { e.preventDefault(); const rs = $('rsF').querySelector('input:checked')?.value; const r = await tryApi(() => api('/api/leads/' + l.id, { method: 'PATCH', body: { stage: id, close_reason: rs } }), `${l.name} ← ${stName(id)} · ${rs}`); if (r) { closeDialog(); reloadOpen(); } };
}
function newLeadForm() {
  dialog(`<div class="hd"><b>ليد جديد</b><button class="x" id="nlX" aria-label="إغلاق">×</button></div>
<form id="nlF"><div class="ff"><span>الاسم</span><input id="nlN" required dir="auto"><span>رقم الواتساب</span><input id="nlP" dir="ltr" placeholder="+90 5xx xxx xx xx"><span>الإيميل</span><input id="nlE" dir="ltr" type="email">
${isAdmin() ? `<span>البياع</span><select id="nlA">${opt(agents().filter((a) => a.in_pool).map((a) => [a.id, a.name]), '', 'توزيع تلقائي')}</select>` : ''}</div>
<button class="btn pri">إضافة وفتح الكارت</button></form>`);
  $('nlX').onclick = closeDialog; $('nlN').focus();
  $('nlF').onsubmit = async (e) => { e.preventDefault(); const r = await tryApi(() => api('/api/leads', { method: 'POST', body: { name: $('nlN').value, phone: $('nlP').value, email: $('nlE').value, agent_id: $('nlA')?.value || null } }), 'اتضاف الليد'); if (r) { closeDialog(); await refresh(); openLead(r.id); } };
}

// ---------- inbox ----------
const IF = { mine: ['بتاعي', (l) => l.agent_id === ME.id], noreply: ['بدون رد', needsReply], late: ['فاتت المهلة', isLate], all: ['الكل', () => true] };
V.inbox = () => {
  const q = inboxQ.trim().toLowerCase(), qd = q.replace(/\D/g, '');
  const B = LEADS.filter((l) => l.last_msg_at && (!q || (l.name || '').toLowerCase().includes(q) || (qd.length > 2 && (l.phone || '').includes(qd))));
  const keys = isAdmin() ? ['all', 'noreply', 'late'] : ['mine', 'noreply', 'late', 'all'];
  if (!keys.includes(inboxF)) inboxF = keys[0];
  const L = B.filter(IF[inboxF][1]).sort((a, b) => T(b.last_msg_at) - T(a.last_msg_at));
  if (!curChat && L[0] && !matchMedia('(max-width:760px)').matches) { curChat = L[0].id; loadChat(); }
  const l = CD && CD.id === curChat ? CD : null;
  return `<div class="page" style="padding-bottom:14px"><div class="inbox"><div class="convs"><div class="cs"><input id="iq" type="search" placeholder="بحث في المحادثات" value="${esc(inboxQ)}" aria-label="بحث في المحادثات">
<div class="seg" role="group" style="width:100%">${keys.map((k) => { const n = B.filter(IF[k][1]).length; return `<button data-if="${k}" aria-pressed="${inboxF === k}" style="flex:1;padding:4px 6px;font-size:.78rem">${IF[k][0]}${k !== 'all' && k !== 'mine' && n ? ` (${n})` : ''}</button>`; }).join('')}</div></div>
${L.slice(0, 400).map((x) => { const late = isLate(x); return `<div class="conv${x.id === curChat ? ' on' : ''}" data-c="${x.id}"><span class="av">${ini(x.name)}</span><div><div class="n"><span dir="auto">${esc(x.name)}</span><small class="${late ? 'hot' : x.unread ? 'u' : ''}">${ago(T(x.last_msg_at))}</small></div><p><span dir="auto">${x.last_msg_dir === 'out' ? 'أنت: ' : ''}${esc(x.last_msg_text)}</span>${x.unread ? `<span class="unread">${x.unread}</span>` : late ? '<span class="tag bad">فاتت المهلة</span>' : ''}</p></div></div>`; }).join('') || `<p class="empty" style="padding:16px">${B.length ? 'مافيش محادثات بالفلتر ده.' : 'مافيش محادثات لسه. أول ما رقم واتساب يتربط والرسايل توصل، هتظهر هنا.'}</p>`}</div>
${l ? `<div class="feedc"><div class="chath"><span class="av">${ini(l.name)}</span><div style="flex:1"><b dir="auto">${esc(l.name)}</b><small>${phoneH(l.phone)} · ${stTag(l.stage)}${isAdmin() ? ' · ' + esc(uName(l.agent_id)) : ''}</small></div>${escBadge(l)}<button class="btn sm" id="iOpen">فتح الكارت</button></div>${convoHTML(l, 'i')}</div><div class="side2">${sideHTML(l)}</div>`
    : '<div class="blank"><b>اختار محادثة</b><span>المحادثات بتظهر هنا لحظياً</span></div><div></div>'}</div></div>`;
};
async function loadChat() { if (!curChat) return; const id = curChat; const d = await tryApi(() => api('/api/leads/' + id)); if (d && curChat === id) { CD = d; if (view === 'inbox') render(); } }

// ---------- tasks ----------
V.tasks = () => {
  const who = TF.ag === 'me' ? ME.id : TF.ag === '' ? null : +TF.ag;
  const A = TASKS.filter((t) => (who == null || t.assignee === who) && (TF.done || !t.done));
  const today = dayS(Date.now());
  const grp = (t) => { if (t.done) return 'done'; const d = T(t.due_at); if (d < Date.now()) return 'over'; const ds = dayS(d); return ds === today ? 'today' : ds === dayS(today + D + H) ? 'tom' : ds < today + 7 * D ? 'week' : 'later'; };
  const G = [['over', 'متأخر', 1], ['today', 'النهارده'], ['tom', 'بكرة'], ['week', 'الأسبوع ده'], ['later', 'بعد كده']]; if (TF.done) G.push(['done', 'اتعمل']);
  const cols = G.map(([k, n, hot]) => { const a = A.filter((t) => grp(t) === k).sort((x, y) => T(x.due_at) - T(y.due_at)); return [k, n, hot, a]; }).filter(([k, , , a]) => a.length || k === 'over' || k === 'today');
  return `<div class="page"><div class="bar"><div class="seg">${[['me', 'تاسكاتي'], ...(isAdmin() ? [['', 'كل الفريق'], ...agents().filter((a) => a.id !== ME.id).map((a) => [String(a.id), a.name])] : [])].map(([v, n]) => `<button data-tf="${v}" aria-pressed="${String(TF.ag) === v}">${esc(n)}</button>`).join('')}</div>
<label class="small muted" style="display:inline-flex;gap:6px;align-items:center"><input type="checkbox" id="tfDone"${TF.done ? ' checked' : ''}> اعرض اللي اتعمل</label></div>
<div class="tcols">${cols.map(([k, n, hot, a]) => `<div class="tcol"><h3 class="${hot && a.length ? 'hot' : ''}"><span>${n}</span><span>${a.length}</span></h3><div class="tasks">${a.map((t) => `<div class="trow"><input type="checkbox" data-td="${t.id}"${t.done ? ' checked' : ''} aria-label="تم"><div><span${t.done ? ' style="text-decoration:line-through;color:var(--faint)"' : ''}>${esc(t.text)}</span><small><a data-ol="${t.lead_id}">${esc(t.lead_name)}</a> · <span class="due ${tState(t.done, t.due_at)}">${fmtDue(T(t.due_at))}</span>${who == null ? ' · ' + esc(uName(t.assignee)) : ''}</small></div></div>`).join('') || '<p class="empty">مافيش.</p>'}</div></div>`).join('')}</div></div>`;
};

// ---------- reports (admin) ----------
function hbars(rows, color) {
  const mx = Math.max(1, ...rows.map((r) => r[1])), tot = rows.reduce((a, r) => a + r[1], 0);
  return rows.length ? rows.map(([n, v]) => `<div class="hb"><span>${esc(n)}</span><div class="track"><div class="fill" style="width:${(v / mx) * 100}%;${color ? '--c:' + color : ''}" title="${esc(n)}: ${v} (${pct(v, tot)}%)"></div></div><span class="v">${v}</span></div>`).join('') : '<p class="empty">مافيش بيانات لسه</p>';
}
function agentStats(L) {
  return agents().filter((a) => a.in_pool || L.some((l) => l.agent_id === a.id)).map((a) => {
    const M = L.filter((l) => l.agent_id === a.id), fr = M.filter((l) => l.first_response_min != null).map((l) => l.first_response_min);
    const won = M.filter((l) => kind(l.stage) === 'won');
    return { a, n: M.length, med: median(fr), inS: fr.length ? pct(fr.filter((x) => x <= S.sla).length, fr.length) + '%' : '—',
      att: M.length ? (M.reduce((s, l) => s + (l.attempts || 0), 0) / M.length).toFixed(1) : '—', untouched: M.filter((l) => l.stage === 'new').length,
      tOver: TASKS.filter((t) => !t.done && t.assignee === a.id && tState(false, t.due_at) === 'over').length, late: M.filter(isLate).length, esc: M.filter(KQ.esc[1]).length, won: won.length };
  });
}
V.reports = () => {
  const since = range ? Date.now() - range * D : 0;
  const L = LEADS.filter((l) => T(l.created_at) >= since);
  const fn = funnel(L), valid = fn[1][1];
  const fr = L.filter((l) => l.first_response_min != null).map((l) => l.first_response_min);
  const med = median(fr);
  const won = L.filter((l) => kind(l.stage) === 'won'), wonV = won.reduce((a, l) => a + l.value, 0);
  const lost = L.filter((l) => kind(l.stage) === 'lost'), junk = L.filter((l) => kind(l.stage) === 'junk');
  const K = [['الليدات', L.length, range ? `آخر ${range} يوم` : 'كل الفترة'], ['ليدات صالحة', valid, pct(valid, L.length) + '% من الليدات'], ['تم التواصل', fn[2][1], pct(fn[2][1], valid) + '% من الصالحة'],
    ['مهتم', fn[3][1], pct(fn[3][1], valid) + '% من الصالحة'], ['اجتماعات', fn[4][1], pct(fn[4][1], fn[3][1]) + '% من المهتمين'], ['عروض أسعار', fn[5][1], pct(fn[5][1], fn[4][1]) + '% من الاجتماعات'],
    ['تعاقدات', won.length, pct(won.length, valid) + '% من الصالحة'], ['قيمة العقود', money(wonV), won.length ? 'متوسط ' + money(Math.round(wonV / won.length)) : '—'],
    ['وسيط أول رد', med == null ? '—' : med + ' د', fr.length ? `${pct(fr.filter((x) => x <= S.sla).length, fr.length)}% خلال ${S.sla} د` : 'لسه مافيش ردود'], ['خسارة / غير صالح', lost.length + junk.length, `${lost.length} خسارة · ${junk.length} غير صالح`]];
  const speed = [['أقل من 5 د', fr.filter((x) => x < 5).length], ['5 لـ 15 د', fr.filter((x) => x >= 5 && x < 15).length], ['15 لـ 60 د', fr.filter((x) => x >= 15 && x < 60).length], ['أكتر من ساعة', fr.filter((x) => x >= 60).length]];
  const dims = { agent: ['البياع', (l) => uName(l.agent_id)], src: ['المصدر', (l) => SRC[l.src] || l.src], campaign: ['الحملة', (l) => l.campaign || 'بدون'], form: ['الفورم', (l) => l.form || 'بدون'], ...Object.fromEntries(S.fields.filter((f) => f.t === 'select').map((f) => ['cf:' + f.id, [f.n, (l) => (l.cf || {})[f.id] || 'غير محدد']])) };
  if (!dims[bdDim]) bdDim = 'agent';
  const [dn, dfn] = dims[bdDim];
  const groups = uniq(L.map(dfn)).map((g) => [g, L.filter((l) => dfn(l) === g)]).sort((a, b) => b[1].length - a[1].length);
  const brow = (name, M, cls = '') => { const f = funnel(M), m = median(M.filter((l) => l.first_response_min != null).map((l) => l.first_response_min)); const lj = M.filter((l) => ['lost', 'junk'].includes(kind(l.stage))).length; const rev = M.filter((l) => kind(l.stage) === 'won').reduce((a, l) => a + l.value, 0);
    return `<tr class="${cls}"><td>${esc(name)}</td><td class="n">${f[0][1]}</td><td class="n">${pct(f[1][1], f[0][1])}%</td><td class="n">${pct(f[2][1], f[1][1])}%</td><td class="n">${f[3][1]}</td><td class="n">${f[4][1]}</td><td class="n">${f[5][1]}</td><td class="n"><b>${f[6][1]}</b></td><td class="n">${pct(f[6][1], f[1][1])}%</td><td class="n">${m == null ? '—' : m + ' د'}</td><td class="n">${lj}</td><td class="n">${money(rev)}</td></tr>`; };
  const st = agentStats(L);
  return `<div class="page"><div class="bar"><h2>الأرقام</h2><span class="end"><div class="seg">${[[7, '7 أيام'], [30, '30 يوم'], [90, '90 يوم'], [0, 'الكل']].map(([v, n]) => `<button data-rg="${v}" aria-pressed="${range === v}">${n}</button>`).join('')}</div></span></div>
<div class="kpis">${K.map(([l, v, s]) => `<div class="kpi"><span class="l">${l}</span><span class="v num">${v}</span><span class="s">${s}</span></div>`).join('')}</div>
<div class="dgrid">
 <div class="box"><div class="panel-h"><h3>الفانل مرحلة بمرحلة</h3><p>العدد · من اللي قبلها · من الإجمالي</p></div>
 ${fn.map(([n, v], i) => `<div class="fr"><span>${n}</span><div class="track"><div class="fill" style="width:${(v / Math.max(1, fn[0][1])) * 100}%"></div></div><span class="val"><b>${v}</b><span>${i ? pct(v, fn[i - 1][1]) + '%' : '—'}</span><span>${pct(v, fn[0][1])}%</span></span></div>`).join('')}</div>
 <div class="box"><div class="panel-h"><h3>سرعة أول رد</h3><p>المهلة ${S.sla} دقيقة</p></div>${hbars(speed)}</div>
</div>
<div class="grid2">
 <div class="box"><div class="panel-h"><h3>أسباب الخسارة</h3><p>عملاء حقيقيين ماكملوش</p></div>${hbars(countBy(lost, (l) => l.close_reason || 'بدون سبب'), '#c53030')}</div>
 <div class="box"><div class="panel-h"><h3>أسباب غير صالح</h3></div>${hbars(countBy(junk, (l) => l.close_reason || 'بدون سبب'), '#9aa0bd')}</div>
 <div class="box"><div class="panel-h"><h3>الخسارة بتحصل فين</h3><p>حسب آخر مرحلة وصلها</p></div>${hbars(countBy(lost, (l) => { for (let i = ORDER.length - 2; i >= 0; i--) if (reached(l, ORDER[i])) return stName(ORDER[i]); return stName('new'); }), '#c53030')}</div>
</div>
<div class="box"><div class="panel-h"><h3>انضباط البياعين</h3><p>الأحمر محتاج متابعة</p></div><div class="tbl"><table><thead><tr><th>البياع</th><th class="n">ليدات</th><th class="n">وسيط أول رد</th><th class="n">الرد خلال ${S.sla}د</th><th class="n">متوسط المحاولات</th><th class="n">جديد ماتلمسش</th><th class="n">تاسكات متأخرة</th><th class="n">مستني رد</th><th class="n">3 محاولات</th><th class="n">تعاقدات</th></tr></thead><tbody>${st.map((s) => { const w = (v) => `<td class="n"${v ? ' style="color:var(--bad);font-weight:700"' : ''}>${v}</td>`; return `<tr><td><span class="av">${ini(s.a.name)}</span> ${esc(s.a.name)}</td><td class="n">${s.n}</td><td class="n">${s.med == null ? '—' : s.med + ' د'}</td><td class="n">${s.inS}</td><td class="n">${s.att}</td>${w(s.untouched)}${w(s.tOver)}${w(s.late)}${w(s.esc)}<td class="n">${s.won}</td></tr>`; }).join('') || '<tr><td colspan="10" class="empty">مافيش بياعين في التوزيع</td></tr>'}</tbody></table></div></div>
<div class="box"><div class="panel-h"><h3>التفصيل</h3><p>نفس أعمدة الفانل لكل بُعد</p></div><div class="tabs" role="tablist">${Object.entries(dims).map(([k, [n]]) => `<button role="tab" data-bd="${esc(k)}" aria-selected="${k === bdDim}">${esc(n)}</button>`).join('')}</div>
<div class="tbl"><table><thead><tr><th>${esc(dn)}</th><th class="n">ليدات</th><th class="n">صالحة</th><th class="n">تواصل</th><th class="n">مهتم</th><th class="n">اجتماعات</th><th class="n">عروض</th><th class="n">تعاقدات</th><th class="n">التحويل</th><th class="n">وسيط أول رد</th><th class="n">خسارة / غير صالح</th><th class="n">قيمة العقود</th></tr></thead><tbody>${groups.map(([g, M]) => brow(g, M)).join('') || '<tr><td colspan="12" class="empty">مافيش بيانات لسه</td></tr>'}${groups.length ? brow('الإجمالي', L, 'total') : ''}</tbody></table></div>
<details><summary class="small muted">طريقة الحساب</summary><ul class="steps"><li><b>ليد صالح:</b> كل الليدات ناقص غير الصالح.</li><li><b>التواصل:</b> ليدات اتردّ عليها أو اتسجلها محاولة ÷ الصالحة.</li><li><b>مهتم / اجتماع / عرض:</b> وصلت المرحلة في أي وقت، حتى لو اتقفلت خسارة بعدها.</li><li><b>التحويل:</b> تعاقدات ÷ ليدات صالحة.</li><li><b>وقت أول رد:</b> الدقايق بين دخول الليد وأول رد على واتساب. بنعرض الوسيط عشان ليد واحد متأخر مايبوظش الرقم.</li></ul></details></div></div>`;
};

// ---------- settings (admin) ----------
const RF = () => [['src', 'المصدر'], ['campaign', 'اسم الحملة'], ['form', 'اسم الفورم'], ['adset', 'المجموعة الإعلانية'], ['ad', 'الإعلان'], ...S.fields.map((f) => ['cf:' + f.id, f.n])];
const STABS = [['dist', 'التوزيع'], ['stages', 'المراحل والأسباب'], ['fields', 'الحقول والوسوم'], ['team', 'الفريق']];
V.settings = () => {
  const P = {
    dist: () => `<div class="grid2">
<div class="box"><h3>طريقة التوزيع</h3><div class="opts">${[['rr', 'بالتناوب', 'كل ليد للبياع اللي عليه الدور'], ['weighted', 'بالوزن', 'حسب الوزن اللي تحدده لكل بياع'], ['load', 'الأقل ضغطاً', 'للبياع اللي عنده أقل ليدات مفتوحة']].map(([k, n, d]) => `<label class="opt"><input type="radio" name="meth" value="${k}"${S.method === k ? ' checked' : ''}><span><b>${n}</b><small>${d}</small></span></label>`).join('')}</div></div>
<div class="box"><h3>المهلة والواتساب</h3><label class="rule">مهلة أول رد <input type="number" id="sla" value="${S.sla}" min="1" style="width:80px"> دقيقة. بعدها الكارت بيحمر ويوصل تنبيه.</label>
<label class="rule"><input type="checkbox" id="waAuto"${S.waAutoCreate ? ' checked' : ''}> أي رقم جديد يبعت على واتساب البياع يتعمله ليد تلقائياً</label>
<p class="small muted">3 محاولات من غير رد لمدة 48 ساعة: بيوصل تنبيه للإدارة بس، ومافيش تحويل تلقائي.</p></div></div>
<div class="box"><h3>قواعد التوجيه <span class="tag">بالترتيب، قبل التوزيع الأساسي</span></h3><p class="small muted">مثال: لو اسم الحملة فيه "TR" يروح للبياع التركي، ولو فيه "AR" يروح للعربي. لو مافيش قاعدة طابقت، بيمشي على طريقة التوزيع. ولو مافيش حد متاح، بيوصل تنبيه للإدارة.</p>
<ol class="rules">${S.routes.map((r, i) => `<li><div class="rule">لو <select data-rf="${i}">${opt(RF(), r.f)}</select><select data-ro="${i}">${opt([['contains', 'فيه'], ['eq', 'بالظبط =']], r.op || 'contains')}</select><input data-rv="${i}" value="${esc(r.v || '')}" placeholder="القيمة" style="width:140px"> وزّع على ${agents().filter((a) => a.in_pool).map((a) => `<label><input type="checkbox" data-ra="${i}" value="${a.id}"${(r.a || []).includes(a.id) ? ' checked' : ''}> ${esc(a.name)}</label>`).join('')}<button class="btn sm bad" data-rd="${i}">حذف</button></div></li>`).join('')}</ol>
${S.routes.length ? '' : '<p class="empty">مافيش قواعد لسه.</p>'}<div><button class="btn" id="addRule">+ إضافة قاعدة</button></div></div>`,
    stages: () => `<div class="box"><h3>مراحل البيع</h3><p class="small muted">الاسم بالعربي، والاسم المختصر بالإنجليزي، والمهلة أو الشرط اللي بيظهر تحت العمود.</p>
${S.stages.map((s, i) => `<div class="srow"><i style="--c:${stC(s.id)}"></i><input data-sn="${i}" value="${esc(s.n)}" aria-label="الاسم"><input data-ss="${i}" value="${esc(s.sla || '')}" placeholder="المهلة أو الشرط" aria-label="المهلة"><span>${['new', 'won', 'lost', 'junk'].includes(s.id) ? `<span class="tag">${KN[s.k || 'open']}</span>` : `<button class="btn sm bad" data-sd="${i}">حذف</button>`}</span></div>`).join('')}
<form class="fadd" id="stAdd"><input id="stN" placeholder="اسم مرحلة جديدة" required><input id="stE" dir="ltr" placeholder="English name"><button class="btn">إضافة مرحلة</button></form></div>
<div class="grid2">
<div class="box"><h3>أسباب الخسارة <span class="tag bad">عميل حقيقي ماكملش</span></h3><form class="fadd" data-rs="lostReasons"><textarea>${esc(S.lostReasons.join('\n'))}</textarea><button class="btn">حفظ</button></form><p class="small muted">سبب في كل سطر.</p></div>
<div class="box"><h3>أسباب غير صالح <span class="tag">ليد مش صالح</span></h3><form class="fadd" data-rs="junkReasons"><textarea>${esc(S.junkReasons.join('\n'))}</textarea><button class="btn">حفظ</button></form><p class="small muted">سبب في كل سطر.</p></div></div>`,
    fields: () => `<div class="box"><h3>الحقول المخصصة</h3><div class="tbl"><table><thead><tr><th>اسم الحقل</th><th>النوع</th><th>الاختيارات</th><th>سؤال فورم فيسبوك</th><th>في الجدول</th><th></th></tr></thead><tbody>${S.fields.map((f, i) => `<tr><td><input data-fn="${i}" value="${esc(f.n)}"></td><td>${FT[f.t]}</td><td>${f.t === 'select' ? `<input data-fo="${i}" value="${esc((f.o || []).join('، '))}" style="width:220px">` : '—'}</td><td><input data-fq="${i}" dir="ltr" value="${esc(f.q || '')}" placeholder="field_key" style="width:140px"></td><td><input type="checkbox" data-fc="${i}"${f.card ? ' checked' : ''} aria-label="يظهر في الجدول"></td><td><button class="btn sm bad" data-fx="${i}">حذف</button></td></tr>`).join('')}</tbody></table></div>
<form class="fadd" id="fAdd"><input id="nfN" placeholder="اسم الحقل، مثلاً: القطاع" required><select id="nfT">${Object.entries(FT).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><input id="nfO" placeholder="الاختيارات مفصولة بفاصلة"><input id="nfQ" dir="ltr" placeholder="مفتاح سؤال الفورم (اختياري)"><label class="rule"><input type="checkbox" id="nfC"> في الجدول</label><button class="btn pri">إضافة حقل</button></form>
<p class="small muted">مفتاح سؤال الفورم هو اسم السؤال في فورم فيسبوك. لو اتكتب، الإجابة بتتملى في الحقل لوحدها.</p></div>
<div class="box"><h3>الوسوم</h3><form class="fadd" id="tagF"><input id="tagsI" value="${esc(S.tags.join('، '))}" style="flex:1"><button class="btn">حفظ الوسوم</button></form><p class="small muted">مفصولة بفاصلة. مثلاً: Round 2، لاحقاً، No-show، VIP.</p></div>`,
    team: () => `<div class="tbl"><table><thead><tr><th>الاسم</th><th>الإيميل</th><th>الصلاحية</th><th>في التوزيع</th><th>الوزن</th><th>اللغة</th><th>واتساب</th><th>نشط</th><th></th></tr></thead><tbody>${USERS.map((u) => { const w = WA.find((x) => x.uid === u.id); return `<tr><td><input data-un="${u.id}" value="${esc(u.name)}"></td><td dir="ltr">${esc(u.email)}</td><td><select data-ur="${u.id}">${opt([['agent', 'بياع'], ['admin', 'مدير']], u.role)}</select></td><td><input type="checkbox" data-up="${u.id}"${u.in_pool ? ' checked' : ''} aria-label="في التوزيع"></td><td><input type="number" min="1" max="10" data-uw="${u.id}" value="${u.weight}" style="width:70px"></td><td><select data-ul="${u.id}">${opt([['ar', 'عربي'], ['tr', 'تركي'], ['en', 'إنجليزي']], u.lang)}</select></td><td>${w?.status === 'open' ? '<span class="tag good">متصل</span>' : '<span class="tag bad">مش متصل</span>'}</td><td><input type="checkbox" data-ua="${u.id}"${u.active ? ' checked' : ''} aria-label="نشط"></td><td><button class="btn sm" data-upw="${u.id}">باسورد جديد</button></td></tr>`; }).join('')}</tbody></table></div>
<div class="box"><h3>إضافة عضو</h3><form class="fadd" id="uAdd"><input id="nuN" placeholder="الاسم" required><input id="nuE" type="email" dir="ltr" placeholder="email@example.com" required><input id="nuP" type="text" dir="ltr" placeholder="باسورد (8 حروف أو أكتر)" required minlength="8"><select id="nuR">${opt([['agent', 'بياع'], ['admin', 'مدير']], 'agent')}</select><select id="nuL">${opt([['ar', 'عربي'], ['tr', 'تركي'], ['en', 'إنجليزي']], 'ar')}</select><button class="btn pri">إضافة</button></form>
<p class="small muted">المدير بيشوف كل الليدات ومابيدخلش في التوزيع غير لو اتعلّم عليه. البياع بيشوف الليدات بتاعته بس.</p></div>`,
  };
  return `<div class="page"><div class="tabs" role="tablist">${STABS.map(([k, n]) => `<button role="tab" data-st2="${k}" aria-selected="${setTab === k}">${n}</button>`).join('')}</div>${P[setTab]()}</div>`;
};
async function saveSettings(patch, msg = 'اتحفظ') { const r = await tryApi(() => api('/api/settings', { method: 'PUT', body: patch }), msg); if (r) { S = r; S.lostReasons = S.lostReasons || []; S.junkReasons = S.junkReasons || []; render(); } }
function bindSettings(v) {
  v.querySelectorAll('[data-st2]').forEach((b) => (b.onclick = () => { setTab = b.dataset.st2; render(); }));
  const on = (id, ev, fn) => { const e = $(id); if (e) e[ev] = fn; };
  v.querySelectorAll('[name=meth]').forEach((r) => (r.onchange = () => saveSettings({ method: r.value })));
  const R = () => structuredClone(S.routes);
  v.querySelectorAll('[data-rf]').forEach((c) => (c.onchange = () => { const r = R(); r[c.dataset.rf].f = c.value; saveSettings({ routes: r }); }));
  v.querySelectorAll('[data-ro]').forEach((c) => (c.onchange = () => { const r = R(); r[c.dataset.ro].op = c.value; saveSettings({ routes: r }); }));
  v.querySelectorAll('[data-rv]').forEach((c) => (c.onchange = () => { const r = R(); r[c.dataset.rv].v = c.value.trim(); saveSettings({ routes: r }); }));
  v.querySelectorAll('[data-ra]').forEach((c) => (c.onchange = () => { const r = R(); const x = r[c.dataset.ra]; x.a = c.checked ? [...(x.a || []), +c.value] : (x.a || []).filter((y) => y != c.value); saveSettings({ routes: r }); }));
  v.querySelectorAll('[data-rd]').forEach((c) => (c.onclick = () => { const r = R(); r.splice(+c.dataset.rd, 1); saveSettings({ routes: r }); }));
  on('addRule', 'onclick', () => saveSettings({ routes: [...S.routes, { f: 'campaign', op: 'contains', v: '', a: [] }] }));
  on('sla', 'onchange', (e) => saveSettings({ sla: Math.max(1, +e.target.value || 15) }));
  on('waAuto', 'onchange', (e) => saveSettings({ waAutoCreate: e.target.checked }));
  const sup = (a, key) => v.querySelectorAll(`[data-${a}]`).forEach((c) => (c.onchange = () => { const st = structuredClone(S.stages); st[+c.dataset[a]][key] = c.value.trim() || (key === 'n' ? st[+c.dataset[a]].n : ''); saveSettings({ stages: st }); }));
  sup('sn', 'n'); sup('ss', 'sla');
  v.querySelectorAll('[data-sd]').forEach((c) => (c.onclick = () => { const st = structuredClone(S.stages); const [x] = st.splice(+c.dataset.sd, 1); if (LEADS.some((l) => l.stage === x.id)) return toast('فيه ليدات في المرحلة دي، انقلهم الأول', true); saveSettings({ stages: st }); }));
  on('stAdd', 'onsubmit', (e) => { e.preventDefault(); const st = structuredClone(S.stages); const i = st.findIndex((s) => s.k && s.k !== 'open'); st.splice(i < 0 ? st.length : i, 0, { id: 's' + Date.now().toString(36), n: $('stN').value.trim(), en: $('stE').value.trim(), sla: '', k: 'open' }); saveSettings({ stages: st }); });
  v.querySelectorAll('[data-rs]').forEach((f) => (f.onsubmit = (e) => { e.preventDefault(); const list = f.querySelector('textarea').value.split('\n').map((x) => x.trim()).filter(Boolean); if (!list.length) return toast('لازم سبب واحد على الأقل', true); saveSettings({ [f.dataset.rs]: list }); }));
  on('tagF', 'onsubmit', (e) => { e.preventDefault(); saveSettings({ tags: $('tagsI').value.split(/[،,]/).map((x) => x.trim()).filter(Boolean) }); });
  const up = (a, fn) => v.querySelectorAll(`[data-${a}]`).forEach((e) => (e.onchange = () => { const f = structuredClone(S.fields); fn(f[+e.dataset[a]], e); saveSettings({ fields: f }); }));
  up('fn', (f, e) => (f.n = e.value.trim() || f.n)); up('fo', (f, e) => (f.o = e.value.split(/[،,]/).map((x) => x.trim()).filter(Boolean))); up('fq', (f, e) => (f.q = e.value.trim())); up('fc', (f, e) => (f.card = e.checked));
  v.querySelectorAll('[data-fx]').forEach((b) => (b.onclick = () => { const f = structuredClone(S.fields); const [x] = f.splice(+b.dataset.fx, 1); delete F.cf[x.id]; saveSettings({ fields: f }, 'اتحذف الحقل'); }));
  on('fAdd', 'onsubmit', (e) => { e.preventDefault(); const t = $('nfT').value; const o = $('nfO').value.split(/[،,]/).map((x) => x.trim()).filter(Boolean); if (t === 'select' && !o.length) return toast('اكتب الاختيارات مفصولة بفاصلة', true); saveSettings({ fields: [...S.fields, { id: 'f' + Date.now().toString(36), n: $('nfN').value.trim(), t, o, card: $('nfC').checked, q: $('nfQ').value.trim() }] }, 'اتضاف الحقل'); });
  // team
  const pu = async (id, body, msg = 'اتحفظ') => { await tryApi(() => api('/api/users/' + id, { method: 'PATCH', body }), msg); await refresh(); };
  v.querySelectorAll('[data-un]').forEach((e) => (e.onchange = () => pu(e.dataset.un, { name: e.value })));
  v.querySelectorAll('[data-ur]').forEach((e) => (e.onchange = () => pu(e.dataset.ur, { role: e.value })));
  v.querySelectorAll('[data-up]').forEach((e) => (e.onchange = () => pu(e.dataset.up, { in_pool: e.checked })));
  v.querySelectorAll('[data-uw]').forEach((e) => (e.onchange = () => pu(e.dataset.uw, { weight: +e.value })));
  v.querySelectorAll('[data-ul]').forEach((e) => (e.onchange = () => pu(e.dataset.ul, { lang: e.value })));
  v.querySelectorAll('[data-ua]').forEach((e) => (e.onchange = () => pu(e.dataset.ua, { active: e.checked })));
  v.querySelectorAll('[data-upw]').forEach((b) => (b.onclick = () => {
    const td = b.parentElement; td.innerHTML = `<form class="fadd"><input dir="ltr" minlength="8" required placeholder="باسورد جديد" style="width:150px"><button class="btn sm">حفظ</button></form>`;
    td.querySelector('form').onsubmit = (e) => { e.preventDefault(); pu(b.dataset.upw, { password: td.querySelector('input').value }, 'اتغير الباسورد'); };
  }));
  on('uAdd', 'onsubmit', async (e) => { e.preventDefault(); const r = await tryApi(() => api('/api/users', { method: 'POST', body: { name: $('nuN').value.trim(), email: $('nuE').value.trim(), password: $('nuP').value, role: $('nuR').value, lang: $('nuL').value } }), 'اتضاف العضو'); if (r) refresh(); });
}

// ---------- integrations ----------
function waBlock(u) {
  const w = WA.find((x) => x.uid === u.id) || { status: 'disconnected' };
  const me = u.id === ME.id;
  const st = { open: `<span class="tag good">متصل${w.me ? ' · <bdi dir="ltr">+' + esc(w.me) + '</bdi>' : ''}</span>`, qr: '<span class="tag brand">امسح الكود من الموبايل</span>', connecting: '<span class="tag">بيتصل...</span>', reconnecting: '<span class="tag">بيتصل...</span>', disconnected: '<span class="tag bad">مش متصل</span>' }[w.status] || esc(w.status);
  return `<div class="box"><h3>${me ? 'رقم الواتساب بتاعي' : 'واتساب ' + esc(u.name)} ${st}</h3>${w.error ? `<p class="small" style="color:var(--warn)">${esc(w.error)}</p>` : ''}
${w.status === 'qr' && w.qr ? `<img class="qr" src="${esc(w.qr)}" alt="كود QR لربط واتساب"><ol class="steps"><li>افتح واتساب على الموبايل</li><li>الإعدادات ثم الأجهزة المرتبطة</li><li>ربط جهاز، وامسح الكود ده</li></ol>` : ''}
${w.status === 'open' ? `<p class="small muted">كل رسايل العملاء على الرقم ده بتظهر في المحادثات وجوه كارت كل عميل. البياع يقدر يرد من الموبايل كمان.</p><div><button class="btn sm bad" data-wl="${u.id}">فصل الرقم</button></div>` : w.status === 'disconnected' ? `<div><button class="btn pri" data-wc="${u.id}">ربط واتساب</button></div>` : ''}</div>`;
}
V.integrations = () => {
  const fb = S.fb || {};
  return `<div class="page"><div class="bar"><p class="small muted">الواتساب للقراءة والرد على العملاء واحد واحد. مافيش إرسال جماعي، وفيه حد أقصى 20 رسالة في الدقيقة لكل رقم.</p><span class="end"><button class="btn" id="notifP">تفعيل إشعارات المتصفح</button></span></div>
<div class="integ">${waBlock(ME)}${isAdmin() ? USERS.filter((u) => u.id !== ME.id && u.active).map(waBlock).join('') : ''}</div>
${isAdmin() ? `<div class="box"><h3>فورمز فيسبوك ${fb.enabled ? `<span class="tag good">متصل بصفحة ${esc(fb.pageName || fb.pageId)}</span>` : '<span class="tag bad">مش متصل</span>'}</h3>
${fb.lastPoll ? `<p class="small muted">آخر سحب: ${dt(fb.lastPoll)}${fb.lastImport ? ` · آخر ليدات دخلت: ${fb.lastImport.count} (${dt(fb.lastImport.at)})` : ''}</p>` : ''}
${fb.lastError ? `<p class="small" style="color:var(--bad)">خطأ: ${esc(fb.lastError)}</p>` : ''}
<form class="fadd" id="fbF"><input id="fbPage" dir="ltr" placeholder="Page ID" value="${esc(fb.pageId || '')}" required><input id="fbTok" type="password" dir="ltr" placeholder="${fb.token ? 'التوكن محفوظ، اكتب جديد للتغيير' : 'Page Access Token'}" style="flex:1;min-width:220px"><select id="fbBack">${opt([['0', 'من دلوقتي بس'], ['7', 'اسحب آخر 7 أيام'], ['30', 'اسحب آخر 30 يوم'], ['90', 'اسحب آخر 90 يوم']], '0')}</select><button class="btn pri">ربط وسحب الليدات</button></form>
${fb.enabled ? '<div class="bar"><button class="btn" id="fbPoll">اسحب دلوقتي</button><button class="btn bad" id="fbOff">إيقاف</button></div>' : ''}
${FBF ? `<div class="tbl"><table><thead><tr><th>الفورم</th><th>الحالة</th><th class="n">ليدات</th></tr></thead><tbody>${FBF.map((f) => `<tr><td>${esc(f.name)}</td><td>${esc(f.status)}</td><td class="n">${f.leads_count ?? '—'}</td></tr>`).join('')}</tbody></table></div>` : ''}
<details><summary class="small muted">إزاي أجيب Page ID والتوكن</summary><ol class="steps"><li>من Business Manager: الإعدادات ← System Users ← اعمل System User بصلاحية Admin.</li><li>ضيفله صفحة مرسى الأعمال كأصل بصلاحية كاملة، وضيفله التطبيق بتاعك.</li><li>Generate Token واختار: leads_retrieval, pages_show_list, pages_read_engagement, pages_manage_ads, pages_manage_metadata, ads_read.</li><li>Page ID تلاقيه في إعدادات الصفحة ← About.</li></ol></details></div>` : ''}</div>`;
};
function bindInteg(v) {
  v.querySelectorAll('[data-wc]').forEach((b) => (b.onclick = async () => { b.disabled = true; b.textContent = 'بيجهز الكود...'; const r = await tryApi(() => api('/api/wa/connect', { method: 'POST', body: { uid: +b.dataset.wc } })); if (r) setWA(r); }));
  v.querySelectorAll('[data-wl]').forEach((b) => (b.onclick = async () => { if (!b.dataset.c) { b.dataset.c = 1; b.textContent = 'متأكد؟ اضغط تاني'; return; } await tryApi(() => api('/api/wa/logout', { method: 'POST', body: { uid: +b.dataset.wl } }), 'اتفصل الرقم'); }));
  $('notifP').onclick = async () => { if (!('Notification' in window)) return toast('المتصفح مش بيدعم الإشعارات', true); const p = await Notification.requestPermission(); toast(p === 'granted' ? 'الإشعارات اتفعلت' : 'الإشعارات مش متفعلة', p !== 'granted'); };
  const f = $('fbF');
  if (f) f.onsubmit = async (e) => { e.preventDefault(); const b = f.querySelector('button'); b.disabled = true; b.textContent = 'بيتأكد...'; const r = await tryApi(() => api('/api/fb/connect', { method: 'POST', body: { pageId: $('fbPage').value.trim(), token: $('fbTok').value.trim(), backfillDays: +$('fbBack').value } }), 'اتربطت الصفحة، والليدات بتتسحب'); if (r) FBF = r.forms; await refresh(); };
  if ($('fbPoll')) $('fbPoll').onclick = async () => { await tryApi(() => api('/api/fb/poll', { method: 'POST' }), 'اتسحب'); refresh(); };
  if ($('fbOff')) $('fbOff').onclick = async () => { await tryApi(() => api('/api/fb/disable', { method: 'POST' }), 'اتوقف السحب'); refresh(); };
  if (isAdmin() && S.fb?.enabled && !FBF) api('/api/fb/forms').then((r) => { FBF = r.forms || []; if (view === 'integrations') render(); }).catch(() => {});
}
function setWA(w) { const i = WA.findIndex((x) => x.uid === w.uid); if (i >= 0) WA[i] = w; else WA.push(w); if (view === 'integrations' || (view === 'settings' && setTab === 'team')) render(); }

// ---------- render ----------
const TT = { home: 'الرئيسية', inbox: 'المحادثات', tasks: 'التاسكات', reports: 'التقارير', settings: 'الإعدادات', integrations: 'الربط' };
const ADMIN_ONLY = ['reports', 'settings'];
function renderTop() {
  $('meName').textContent = ME.name; $('meAv').innerHTML = ini(ME.name); $('meRole').textContent = isAdmin() ? 'مدير' : 'بياع';
  document.querySelectorAll('[data-admin]').forEach((a) => (a.style.display = isAdmin() ? '' : 'none'));
  const u = NOTIFS.filter((n) => !n.read).length;
  $('bellN').textContent = u || ''; $('bellN').style.display = u ? '' : 'none';
  $('bellP').innerHTML = `<div class="bellh"><b>التنبيهات</b>${u ? '<button class="btn sm" id="readAll">تعليم الكل كمقروء</button>' : ''}</div>` + (NOTIFS.length ? NOTIFS.map((n) => `<div class="ntf${n.read ? '' : ' unr'}${n.text.includes('3 محاولات') ? ' esc' : ''}" data-nl="${n.lead_id || ''}" data-ni="${n.id}">${fmtNote(n.text)}<small>${ago(T(n.created_at))}</small></div>`).join('') : '<p class="empty" style="padding:14px">مافيش تنبيهات.</p>');
  $('bellP').querySelectorAll('.ntf').forEach((e) => (e.onclick = () => { const n = NOTIFS.find((x) => x.id == e.dataset.ni); if (n && !n.read) { n.read = true; api('/api/notifs/read', { method: 'POST', body: { id: n.id } }); } $('bellP').classList.remove('open'); renderTop(); if (e.dataset.nl) openLead(+e.dataset.nl, []); }));
  const ra = $('readAll'); if (ra) ra.onclick = (e) => { e.stopPropagation(); NOTIFS.forEach((n) => (n.read = true)); api('/api/notifs/read', { method: 'POST', body: {} }); renderTop(); };
  const unr = LEADS.filter((l) => l.unread).length; $('unreadPill').textContent = unr || ''; $('unreadPill').style.display = unr ? '' : 'none';
  const tp = TASKS.filter((t) => !t.done && t.assignee === ME.id && ['over', 'today'].includes(tState(false, t.due_at))).length; $('taskPill').textContent = tp || ''; $('taskPill').style.display = tp ? '' : 'none';
  document.title = (unr ? `(${unr}) ` : '') + 'مرسى الأعمال CRM';
}
function keepFocus(fn) {
  const ae = document.activeElement, id = ae && ae.id, val = ae && 'value' in ae ? ae.value : null;
  let s0 = null, s1 = null; try { s0 = ae.selectionStart; s1 = ae.selectionEnd; } catch {}
  fn();
  if (id) { const el = $(id); if (el && el !== ae && ['INPUT', 'TEXTAREA'].includes(el.tagName) && el.type !== 'checkbox') { el.focus(); if (val != null && !['date', 'datetime-local', 'number'].includes(el.type)) el.value = val; try { el.setSelectionRange(s0, s1); } catch {} } }
}
function render() {
  if (!ME) return;
  if (ADMIN_ONLY.includes(view) && !isAdmin()) view = 'home';
  $('title').textContent = view === 'home' ? (isAdmin() ? 'الرئيسية' : 'أهلاً ' + ME.name.split(' ')[0]) : TT[view];
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('on', a.dataset.v === view));
  renderTop();
  keepFocus(() => { const v = $('view'); const sc = v.scrollTop; const bs = v.querySelector('.board')?.scrollLeft; const cs = v.querySelector('.convs')?.scrollTop; v.innerHTML = V[view](); v.scrollTop = sc; const b = v.querySelector('.board'); if (b && bs != null) b.scrollLeft = bs; const c = v.querySelector('.convs'); if (c && cs != null) c.scrollTop = cs; bind(); });
}
const ids = (v, sel) => [...new Set([...v.querySelectorAll(sel)].map((e) => +e.dataset.id))];
function bind() {
  const v = $('view');
  // home
  v.querySelectorAll('[data-kq]').forEach((b) => (b.onclick = () => { kq = kq === b.dataset.kq ? '' : b.dataset.kq; if (kq && homeView === 'board') homeView = 'day'; render(); }));
  v.querySelectorAll('[data-hv]').forEach((b) => (b.onclick = () => { homeView = b.dataset.hv; render(); }));
  v.querySelectorAll('[data-ag]').forEach((b) => (b.onclick = () => { agentF = b.dataset.ag; render(); }));
  v.querySelectorAll('[data-clr]').forEach((b) => (b.onclick = () => { CHIPS[+b.dataset.clr]?.[1](); render(); }));
  const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
  on('pin', () => { LS.set('view', homeView); toast('الفيو ده بقى الافتراضي لما تفتح السيستم'); render(); });
  on('fBtn', (e) => { e.stopPropagation(); filterOpen = !filterOpen; render(); });
  on('pfOk', () => { filterOpen = false; render(); });
  on('pfClr', () => { F = F0(); render(); });
  v.querySelectorAll('[data-pf]').forEach((e) => (e.onchange = () => { F[e.dataset.pf] = e.type === 'checkbox' ? e.checked : e.value; render(); }));
  v.querySelectorAll('[data-pcf]').forEach((e) => (e.onchange = () => { F.cf[e.dataset.pcf] = e.value; render(); }));
  on('newLead', newLeadForm);
  on('showClosed', () => { showClosed = true; render(); });
  on('hideClosed', () => { showClosed = false; render(); });
  const openFrom = (sel) => v.querySelectorAll(sel).forEach((c) => c.addEventListener('click', (e) => { if (e.target.closest('input,button,a')) return; openLead(+c.dataset.id, ids(v, sel)); }));
  openFrom('.qi'); openFrom('.kc'); openFrom('tbody tr[data-id]');
  const dropbar = $('dropbar');
  v.querySelectorAll('.kc').forEach((c) => { c.ondragstart = (e) => { e.dataTransfer.setData('text', c.dataset.id); if (dropbar) dropbar.hidden = false; }; c.ondragend = () => { if (dropbar) dropbar.hidden = true; }; });
  v.querySelectorAll('.col[data-st],.dropbar [data-st]').forEach((c) => {
    c.ondragover = (e) => { e.preventDefault(); c.classList.add(c.classList.contains('col') ? 'drop' : 'on'); };
    c.ondragleave = () => c.classList.remove('drop', 'on');
    c.ondrop = (e) => { e.preventDefault(); c.classList.remove('drop', 'on'); if (dropbar) dropbar.hidden = true; const l = LEADS.find((x) => x.id == e.dataTransfer.getData('text')); if (l) moveStage(l, c.dataset.st); };
  });
  v.querySelectorAll('th[data-s]').forEach((t) => (t.onclick = () => { sortD = sortK === t.dataset.s ? -sortD : -1; sortK = t.dataset.s; render(); }));
  if ($('all')) $('all').onchange = (e) => v.querySelectorAll('.sel').forEach((s) => (s.checked = e.target.checked));
  on('bulkGo', async () => { const a = +$('bulkAg').value; const sel = [...v.querySelectorAll('.sel:checked')].map((s) => +s.value); if (!a || !sel.length) return toast('اختار ليدات وبياع الأول', true); await tryApi(() => api('/api/leads/bulk-assign', { method: 'POST', body: { ids: sel, agent_id: a } }), `اتوزع ${sel.length} ليد`); refresh(); });
  // inbox
  v.querySelectorAll('.conv').forEach((c) => (c.onclick = () => { if (curChat !== +c.dataset.c) { curChat = +c.dataset.c; draft = ''; chatMode = 'wa'; CD = null; render(); loadChat(); } }));
  if ($('iq')) $('iq').oninput = (e) => { inboxQ = e.target.value; render(); };
  v.querySelectorAll('[data-if]').forEach((b) => (b.onclick = () => { inboxF = b.dataset.if; render(); }));
  if (view === 'inbox' && CD && CD.id === curChat) { bindConvo(v, CD, 'i', () => keepFocus(render)); bindSide(v, CD); on('iOpen', () => openLead(CD.id, [...v.querySelectorAll('.conv')].map((e) => +e.dataset.c))); }
  // tasks
  if (view === 'tasks') {
    v.querySelectorAll('[data-td]').forEach((c) => (c.onchange = async () => { await tryApi(() => api('/api/tasks/' + c.dataset.td, { method: 'PATCH', body: { done: c.checked } }), c.checked ? 'التاسك اتقفل' : null); refreshSoon(); }));
    v.querySelectorAll('[data-ol]').forEach((a) => (a.onclick = () => openLead(+a.dataset.ol, [])));
    v.querySelectorAll('[data-tf]').forEach((b) => (b.onclick = () => { TF.ag = b.dataset.tf; render(); }));
    $('tfDone').onchange = (e) => { TF.done = e.target.checked; render(); };
  }
  // reports
  v.querySelectorAll('[data-rg]').forEach((b) => (b.onclick = () => { range = +b.dataset.rg; render(); }));
  v.querySelectorAll('[data-bd]').forEach((b) => (b.onclick = () => { bdDim = b.dataset.bd; render(); }));
  if (view === 'settings') bindSettings(v);
  if (view === 'integrations') bindInteg(v);
}

// ---------- data ----------
const normL = (l) => ({ ...l, value: Number(l.value) || 0, attempts: l.attempts || 0, reached: l.reached || {} });
async function refresh() {
  const b = await api('/api/bootstrap');
  ME = b.me; USERS = b.users; S = b.settings; LEADS = b.leads.map(normL); NOTIFS = b.notifs;
  S.lostReasons = S.lostReasons || []; S.junkReasons = S.junkReasons || [];
  [TASKS, WA] = await Promise.all([api('/api/tasks'), api('/api/wa')]);
  render();
}
let rT = null;
function refreshSoon() { clearTimeout(rT); rT = setTimeout(async () => { if (!ME) return; try { LEADS = (await api('/api/leads')).map(normL); TASKS = await api('/api/tasks'); render(); } catch {} }, 400); }
function notifyBrowser(title, body, leadId) {
  try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted') { const n = new Notification(title, { body }); n.onclick = () => { window.focus(); if (leadId) openLead(leadId, []); }; } } catch {}
}
function live() {
  if (es) es.close();
  es = new EventSource('/api/events');
  es.addEventListener('lead', (e) => { const d = JSON.parse(e.data); refreshSoon(); if (openId === d.id || (view === 'inbox' && curChat === d.id)) reloadOpen(); });
  es.addEventListener('notifs-read', (e) => { const { ids } = JSON.parse(e.data); NOTIFS.forEach((n) => { if (ids.includes(n.id)) n.read = true; }); renderTop(); });
  es.addEventListener('notif', (e) => { const n = JSON.parse(e.data); NOTIFS.unshift(n); renderTop(); toast(n.text); notifyBrowser('مرسى الأعمال CRM', n.text, n.lead_id); });
  es.addEventListener('msg', (e) => { const d = JSON.parse(e.data); if (openId !== d.lead && !(view === 'inbox' && curChat === d.lead)) toast(`رسالة من ${d.name}: ${d.text}`); notifyBrowser(d.name, d.text, d.lead); });
  es.addEventListener('wa', (e) => setWA(JSON.parse(e.data)));
  es.addEventListener('settings', () => refresh().catch(() => {}));
}
// ---------- shell ----------
function showLogin() { ME = null; $('login').hidden = false; $('app').hidden = true; closeLead(); closeDialog(); if (es) { es.close(); es = null; } }
$('loginF').onsubmit = async (e) => {
  e.preventDefault(); $('loginErr').textContent = '';
  try { await api('/api/login', { method: 'POST', body: { email: $('lE').value.trim(), password: $('lP').value } }); await start(); }
  catch (err) { $('loginErr').textContent = err.message; }
};
$('logout').onclick = async () => { await api('/api/logout', { method: 'POST' }).catch(() => {}); ME = null; showLogin(); };
$('bell').onclick = (e) => { e.stopPropagation(); $('bellP').classList.toggle('open'); };
document.addEventListener('click', (e) => {
  if (!e.target.closest('.bellw')) $('bellP').classList.remove('open');
  if (filterOpen && e.target.isConnected && !e.target.closest('.popw')) { filterOpen = false; render(); }
  if (menuOpen && e.target.isConnected && !e.target.closest('.menuw')) { menuOpen = false; if (LD) drawLead(); }
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if ($('modal').classList.contains('open')) { closeDialog(); if (openId && LD) drawLead(); }
  else if (menuOpen) { menuOpen = false; drawLead(); }
  else if (filterOpen) { filterOpen = false; render(); }
  else if (openId) closeLead();
});
$('q').oninput = () => { if (view !== 'home') { view = 'home'; history.replaceState(null, '', '#home'); } render(); };
async function start() {
  await refresh();
  $('login').hidden = true; $('app').hidden = false;
  if (isAdmin()) { inboxF = 'all'; TF.ag = ''; }
  live();
  route();
}
const OLD = { dashboard: 'home', board: 'home', leads: 'home' };
const route = () => { let h = location.hash.slice(1); if (OLD[h]) { if (h !== 'dashboard') homeView = h === 'board' ? 'board' : 'table'; h = 'home'; } view = TT[h] ? h : 'home'; render(); };
window.addEventListener('hashchange', route);
setInterval(() => { if (ME && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) render(); }, 60000); // keep "ago" labels and SLA colours fresh
start().catch(() => showLogin());
}
