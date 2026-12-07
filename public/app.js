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

let ME = null, USERS = [], S = null, LEADS = [], NOTIFS = [], TASKS = [], WA = [], FBF = null;
let view = 'board', curChat = null, chatMode = 'wa', leadTab = 'info', draft = '', openId = null, LD = null, es = null;
let inboxQ = '', inboxF = 'all', range = 30, bdDim = 'agent';
const F = { stage: '', agent: '', src: '', cmp: '', form: '', tag: '', from: '', to: '', unread: false, late: false, min: '', task: '', cf: {}, sort: 'created', dir: -1, _adv: false, closed: true };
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
const firstOf = (k) => S.stages.find((s) => s.k === k)?.id;
const cfVal = (f, v) => (f.t === 'number' && v !== '' && v != null ? (+v).toLocaleString('ar-EG') : v);
const money = (v) => (v ? Number(v).toLocaleString('en-US') : '—');
const isLate = (l) => l.last_msg_dir === 'in' && !isClosed(l) && Date.now() - T(l.last_in_at) > (S.sla || 15) * MIN;
const fmtNote = (x) => { let h = esc(x); USERS.forEach((u) => { const n = esc(u.name); h = h.split('@' + n).join(`<span class="mn">@${n}</span>`); }); return h; };
const opt = (arr, val, all) => (all != null ? `<option value="">${all}</option>` : '') + arr.map(([v, n]) => `<option value="${esc(v)}"${String(v) === String(val) ? ' selected' : ''}>${esc(n)}</option>`).join('');
const uniq = (a) => [...new Set(a.filter(Boolean))].sort();
const agents = () => USERS.filter((u) => u.active);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const phoneH = (p) => (p ? `<bdi dir="ltr">+${esc(p)}</bdi>` : 'بدون رقم');
const chip = (id, on, label) => `<button type="button" class="chip" id="${id}" aria-pressed="${!!on}">${label}</button>`;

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
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };

// ---------- filtering ----------
function filtered() {
  const q = $('q').value.trim(), qd = q.replace(/\D/g, '');
  return LEADS.filter((l) => (!q || (l.name || '').toLowerCase().includes(q.toLowerCase()) || (qd.length > 3 && (l.phone || '').includes(qd)))
    && (!F.stage || l.stage === F.stage) && (!F.agent || l.agent_id == F.agent) && (!F.src || l.src === F.src)
    && (!F.cmp || l.campaign === F.cmp) && (!F.form || l.form === F.form) && (!F.tag || (l.tags || []).includes(F.tag))
    && (!F.from || T(l.created_at) >= new Date(F.from + 'T00:00').getTime()) && (!F.to || T(l.created_at) <= new Date(F.to + 'T23:59').getTime())
    && (!F.unread || l.unread > 0) && (!F.late || isLate(l)) && (!F.min || l.value >= +F.min)
    && (!F.task || (F.task === 'none' ? !l.next_task : l.next_task && tState(false, l.next_task.due) === F.task))
    && Object.entries(F.cf).every(([k, v]) => !v || String((l.cf || {})[k] ?? '') === v));
}
function filterBar(n) {
  return `<div class="toolbar">
<select id="fStage" aria-label="المرحلة">${opt(S.stages.map((s) => [s.id, s.n]), F.stage, 'كل المراحل')}</select>
${isAdmin() ? `<select id="fAgent" aria-label="البياع">${opt(agents().map((a) => [a.id, a.name]), F.agent, 'كل البياعين')}</select>` : ''}
<select id="fSrc" aria-label="المصدر">${opt(Object.entries(SRC), F.src, 'كل المصادر')}</select>
<select id="fTask" aria-label="المتابعة">${opt([['over', 'تاسك متأخر'], ['today', 'تاسك النهارده'], ['later', 'تاسك قادم'], ['none', 'بدون تاسك']], F.task, 'كل التاسكات')}</select>
${chip('fUnread', F.unread, 'غير مقروء')}${chip('fLate', F.late, 'متأخر في الرد')}${view === 'board' ? chip('fClosed', F.closed, 'إظهار الكروت المغلقة') : ''}
${chip('advBtn', F._adv, 'فلترة متقدمة')}<button class="btn sm" id="clr">مسح</button>
<span class="count">${n} ليد</span>
${F._adv ? `<div class="adv">
<select id="fCmp">${opt(uniq(LEADS.map((l) => l.campaign)).map((c) => [c, c]), F.cmp, 'كل الحملات')}</select>
<select id="fForm">${opt(uniq(LEADS.map((l) => l.form)).map((c) => [c, c]), F.form, 'كل الفورمز')}</select>
<select id="fTag">${opt(S.tags.map((t) => [t, t]), F.tag, 'كل الوسوم')}</select>
<label>من <input type="date" id="fFrom" value="${F.from}"></label><label>إلى <input type="date" id="fTo" value="${F.to}"></label>
<label>قيمة أكبر من <input type="number" id="fMin" value="${F.min}" style="width:110px"></label>
${S.fields.filter((f) => f.t === 'select').map((f) => `<select data-fcf="${esc(f.id)}">${opt((f.o || []).map((x) => [x, x]), F.cf[f.id] || '', 'كل ' + esc(f.n))}</select>`).join('')}
</div>` : ''}</div>`;
}
function bindFilters(r) {
  const m = { fStage: 'stage', fAgent: 'agent', fSrc: 'src', fCmp: 'cmp', fForm: 'form', fTag: 'tag', fFrom: 'from', fTo: 'to', fMin: 'min', fTask: 'task' };
  for (const k in m) { const e = $(k); if (e) e.onchange = () => { F[m[k]] = e.value; render(); }; }
  r.querySelectorAll('[data-fcf]').forEach((e) => (e.onchange = () => { F.cf[e.dataset.fcf] = e.value; render(); }));
  const tg = (id, k) => { const e = $(id); if (e) e.onclick = () => { F[k] = !F[k]; render(); }; };
  tg('fUnread', 'unread'); tg('fLate', 'late'); tg('fClosed', 'closed'); tg('advBtn', '_adv');
  $('clr').onclick = () => { Object.assign(F, { stage: '', agent: '', src: '', cmp: '', form: '', tag: '', from: '', to: '', unread: false, late: false, min: '', task: '', cf: {} }); $('q').value = ''; render(); };
}

// ---------- pieces ----------
const cfCard = (l) => { const a = S.fields.filter((f) => f.card && l.cf && l.cf[f.id] !== '' && l.cf[f.id] != null); return a.length ? `<div class="cfl">${a.map((f) => `<span>${esc(f.n)}: <b>${esc(cfVal(f, l.cf[f.id]))}</b></span>`).join('')}</div>` : ''; };
const fuCard = (l) => { const t = l.next_task; if (!t || isClosed(l)) return ''; const s = tState(false, t.due); return `<div class="fu ${s}">${s === 'over' ? 'متأخر: ' : ''}${esc(t.text)} · ${fmtDue(T(t.due))}</div>`; };
function card(l) {
  const late = isLate(l);
  const snippet = l.last_msg_text ? (l.last_msg_dir === 'out' ? 'أنت: ' : '') + l.last_msg_text : (l.campaign || l.form || '');
  const tags = [`<span class="tag ${SRCT[l.src] || ''}">${SRC[l.src] || esc(l.src)}</span>`];
  if (l.stage === 'noans' || (l.attempts && !isClosed(l))) tags.push(`<span class="tag ${l.attempts >= 3 ? 'warn' : ''}">محاولة ${l.attempts || 0} من 3</span>`);
  if (l.close_reason) tags.push(`<span class="tag ${kind(l.stage) === 'lost' ? 'bad' : ''}">${esc(l.close_reason)}</span>`);
  (l.tags || []).forEach((t) => tags.push(`<span class="tag ${t === 'Round 2' ? 'p' : ''}">${esc(t)}</span>`));
  if (l.value) tags.push(`<span class="tag good num">${money(l.value)}</span>`);
  return `<div class="kc${late ? ' late' : ''}" draggable="true" data-id="${l.id}">
<div class="t"><span dir="auto">${esc(l.name)}</span>${l.unread ? `<span class="unread">${l.unread}</span>` : ''}</div>
<div class="row">${tags.join('')}</div>
${snippet ? `<div class="snip" dir="auto">${esc(snippet)}</div>` : ''}${cfCard(l)}${fuCard(l)}
<div class="foot"><span class="who2"><span class="av">${ini(uName(l.agent_id))}</span>${esc(uName(l.agent_id))}</span>${late ? `<span class="late-t">بدون رد ${ago(T(l.last_in_at))}</span>` : `<span>${ago(T(l.last_msg_at || l.created_at))}</span>`}</div></div>`;
}
function taskRow(t, showLead) {
  const s = tState(t.done, t.due_at);
  return `<div class="task ${s === 'done' ? 'done' : ''}"><input type="checkbox" data-td="${t.id}"${t.done ? ' checked' : ''} aria-label="تم"><div><span class="tx">${esc(t.text)}</span><small>${showLead ? esc(t.lead_name) + ' · ' : ''}${esc(uName(t.assignee))}</small></div><span class="due ${s}">${fmtDue(T(t.due_at))}</span>${showLead ? `<button class="btn sm" data-ol="${t.lead_id}">فتح الكارت</button>` : `<button class="x" data-tdel="${t.id}" aria-label="حذف">×</button>`}</div>`;
}
function bindTasks(r) {
  r.querySelectorAll('[data-td]').forEach((c) => (c.onchange = async () => { await tryApi(() => api('/api/tasks/' + c.dataset.td, { method: 'PATCH', body: { done: c.checked } }), c.checked ? 'التاسك اتقفل' : null); if (openId) reloadOpen(); else refreshSoon(); }));
  r.querySelectorAll('[data-tdel]').forEach((c) => (c.onclick = async () => { await tryApi(() => api('/api/tasks/' + c.dataset.tdel, { method: 'DELETE' })); reloadOpen(); }));
  r.querySelectorAll('[data-ol]').forEach((c) => (c.onclick = () => openLead(+c.dataset.ol)));
}
function msgH(m) {
  if (m.dir === 'nt') return `<div class="b nt"><small>ملاحظة داخلية · ${esc(uName(m.by_user))} · العميل مش بيشوفها</small>${fmtNote(m.body)}<time>${hm(T(m.created_at))}</time></div>`;
  if (m.dir === 'sys') return `<div class="b sysm">${esc(m.body)}<time>${dt(m.created_at)}</time></div>`;
  return `<div class="b ${m.dir}"><span dir="auto">${esc(m.body)}</span><time>${hm(T(m.created_at))}${m.dir === 'out' && m.by_user ? ' · ' + esc(uName(m.by_user)) : ''}</time></div>`;
}
function chatHTML(l, inInbox) {
  const nm = chatMode === 'nt';
  return `<div class="chat">${inInbox ? `<div class="chath"><span class="av">${ini(l.name)}</span><div style="flex:1"><b>${esc(l.name)}</b><small>${phoneH(l.phone)} · ${stTag(l.stage)} · ${esc(uName(l.agent_id))}</small></div><button class="btn sm${nm ? '' : ''}" id="noteT" aria-pressed="${nm}">ملاحظة داخلية</button><button class="btn sm pri" data-open="${l.id}">فتح الكارت</button></div>` : ''}
<div class="msgs" id="msgs">${(l.messages || []).map(msgH).join('') || '<p class="empty">مافيش رسايل لسه</p>'}</div>
${!nm && !l.wa_open ? '<div class="wawarn">واتساب البياع مش متصل، فمش هتقدر تبعت دلوقتي. اربطه من صفحة "الربط"، أو اكتب ملاحظة داخلية.</div>' : ''}
${nm ? `<div class="mchips">منشن: ${USERS.filter((u) => u.active && u.id !== ME.id).map((u) => `<button type="button" data-m="${esc(u.name)}">@${esc(u.name)}</button>`).join('')}</div>` : ''}
<form class="send${nm ? ' nm' : ''}" id="sendF"><input id="sendI" placeholder="${nm ? 'ملاحظة للفريق، العميل مش هيشوفها. استخدم @ للمنشن' : 'اكتب رسالة واتساب...'}" autocomplete="off"><button class="btn pri" id="sendB">${nm ? 'حفظ الملاحظة' : 'إرسال'}</button></form></div>`;
}
function bindChat(r, l, after) {
  const q = (x) => r.querySelector(x);
  const m = q('#msgs'); if (m) m.scrollTop = m.scrollHeight;
  const inp = q('#sendI'); if (!inp) return;
  inp.value = draft; inp.oninput = () => (draft = inp.value);
  const nt = q('#noteT'); if (nt) nt.onclick = () => { chatMode = chatMode === 'nt' ? 'wa' : 'nt'; after(); r.querySelector('#sendI')?.focus(); };
  r.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { draft = (inp.value.trim() + ' @' + b.dataset.m + ' ').trimStart(); inp.value = draft; inp.focus(); }));
  q('#sendF').onsubmit = async (e) => {
    e.preventDefault(); const v = inp.value.trim(); if (!v) return;
    const btn = q('#sendB'); btn.disabled = true;
    const res = await tryApi(() => api(`/api/leads/${l.id}/messages`, { method: 'POST', body: { body: v, note: chatMode === 'nt' } }));
    btn.disabled = false;
    if (res) { draft = ''; inp.value = ''; if (res.mentioned?.length) toast('وصل تنبيه لـ ' + res.mentioned.join(' و ')); await reloadOpen(); }
  };
  const o = q('[data-open]'); if (o) o.onclick = () => openLead(+o.dataset.open);
}
const head = (eb, h, p, side = '') => `<div class="sec-head"><div>${eb ? `<span class="eyebrow">${eb}</span>` : ''}<h2>${h}</h2>${p ? `<p>${p}</p>` : ''}</div>${side}</div>`;
function hbars(rows, color) {
  const mx = Math.max(1, ...rows.map((r) => r[1])), tot = rows.reduce((a, r) => a + r[1], 0);
  return rows.length ? `<div class="hbars">${rows.map(([n, v]) => `<div class="hb"><span class="lab">${esc(n)}</span><div class="track"><div class="bar" style="width:${(v / mx) * 100}%;${color ? '--c:' + color : ''}" title="${esc(n)}: ${v} (${pct(v, tot)}%)"></div></div><span class="v">${v}</span></div>`).join('')}</div>` : '<p class="empty">مافيش بيانات لسه</p>';
}
const countBy = (L, fn) => { const m = {}; L.forEach((l) => { const k = fn(l); if (k) m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };

// ---------- views ----------
const V = {};
V.dashboard = () => {
  const since = range ? Date.now() - range * D : 0;
  const L = LEADS.filter((l) => T(l.created_at) >= since);
  const fn = funnel(L), valid = fn[1][1];
  const fr = L.filter((l) => l.first_response_min != null).map((l) => l.first_response_min);
  const med = median(fr), avg = fr.length ? Math.round(fr.reduce((a, b) => a + b, 0) / fr.length) : null;
  const won = L.filter((l) => kind(l.stage) === 'won'), wonV = won.reduce((a, l) => a + l.value, 0);
  const lost = L.filter((l) => kind(l.stage) === 'lost'), junk = L.filter((l) => kind(l.stage) === 'junk');
  const late = LEADS.filter(isLate).length, untouched = LEADS.filter((l) => !isClosed(l) && !reached(l, 'contacted')).length;
  const open = TASKS.filter((t) => !t.done), tOver = open.filter((t) => tState(false, t.due_at) === 'over').length;
  const K = [['الليدات', L.length, range ? `آخر ${range} يوم` : 'كل الفترة'], ['ليدات صالحة', valid, pct(valid, L.length) + '% من الليدات'], ['تم التواصل', fn[2][1], pct(fn[2][1], valid) + '% من الصالحة'],
    ['مهتم', fn[3][1], pct(fn[3][1], valid) + '% من الصالحة'], ['اجتماعات', fn[4][1], pct(fn[4][1], fn[3][1]) + '% من المهتمين'], ['عروض أسعار', fn[5][1], pct(fn[5][1], fn[4][1]) + '% من الاجتماعات'],
    ['تعاقدات', won.length, pct(won.length, valid) + '% من الصالحة'], ['قيمة العقود', money(wonV), won.length ? 'متوسط ' + money(Math.round(wonV / won.length)) : '—'],
    ['وسيط أول رد', med == null ? '—' : med + ' د', avg == null ? 'لسه مافيش ردود' : 'المتوسط ' + avg + ' د'], ['Lost / Junk', lost.length + junk.length, `${lost.length} Lost · ${junk.length} Junk`]];
  const speed = [['أقل من 5 د', fr.filter((x) => x < 5).length], ['5 لـ 15 د', fr.filter((x) => x >= 5 && x < 15).length], ['15 لـ 60 د', fr.filter((x) => x >= 15 && x < 60).length], ['أكتر من ساعة', fr.filter((x) => x >= 60).length]];
  const today = dayS(Date.now()), days = [...Array(14)].map((_, i) => { const s = today - (13 - i) * D; return { d: new Date(s), c: LEADS.filter((l) => T(l.created_at) >= s && T(l.created_at) < s + D).length }; });
  const mx = Math.max(...days.map((x) => x.c), 1);
  return `<div class="page">${head('لوحة الأرقام', 'الفانل من أول رسالة لحد التعاقد', 'الأرقام محسوبة من تواريخ كل مرحلة، فالفانل بيفضل كامل حتى لو الكارت اتقفل Lost بعدها.',
    `<div class="toolbar">${[[7, '7 أيام'], [30, '30 يوم'], [90, '90 يوم'], [0, 'كل الفترة']].map(([v, n]) => `<button class="chip" data-rg="${v}" aria-pressed="${range === v}">${n}</button>`).join('')}</div>`)}
<div class="dash">
<div class="kpis">${K.map(([l, v, s], i) => `<div class="kpi"><span class="l">${l}</span><span class="v num${i === 9 && v ? '' : ''}">${v}</span><span class="s">${s}</span></div>`).join('')}</div>
<div class="dgrid">
 <div class="panel"><div class="panel-h"><h3>الفانل مرحلة بمرحلة</h3><p>العدد · من المرحلة السابقة · من الإجمالي</p></div>
 <div class="funnel">${fn.map(([n, v], i) => { const prev = i ? fn[i - 1][1] : v; return `<div class="fr"><span class="lab">${n}</span><div class="track"><div class="bar" style="width:${(v / Math.max(1, fn[0][1])) * 100}%"></div></div><span class="val"><b>${v}</b><span>${i ? pct(v, prev) + '%' : '—'}</span><span>${pct(v, fn[0][1])}%</span></span></div>`; }).join('')}</div></div>
 <div class="panel"><div class="panel-h"><h3>سرعة أول رد</h3><p>مهلة الرد ${S.sla} دقيقة</p></div>${hbars(speed)}
 <div class="minis"><div class="mini"><span class="small muted">الرد خلال ${S.sla} دقيقة</span><span class="big">${fr.length ? pct(fr.filter((x) => x <= S.sla).length, fr.length) + '%' : '—'}</span></div>
 <div class="mini"><span class="small muted">ليدات لم يلمسها أحد</span><span class="big${untouched ? ' warn' : ''}">${untouched}</span></div>
 <div class="mini"><span class="small muted">مستنيين رد دلوقتي</span><span class="big${late ? ' warn' : ''}">${late}</span></div>
 <div class="mini"><span class="small muted">تاسكات متأخرة</span><span class="big${tOver ? ' warn' : ''}">${tOver}</span></div></div></div>
</div>
<div class="dgrid">
 <div class="panel"><div class="panel-h"><h3>أسباب Lost</h3><p>عملاء حقيقيين لم يكملوا</p></div>${hbars(countBy(lost, (l) => l.close_reason || 'بدون سبب'), '#c53030')}</div>
 <div class="panel"><div class="panel-h"><h3>أسباب Junk</h3><p>ليدات غير صالحة</p></div>${hbars(countBy(junk, (l) => l.close_reason || 'بدون سبب'), '#9aa0bd')}</div>
</div>
<div class="dgrid">
 <div class="panel"><div class="panel-h"><h3>الليدات الداخلة يومياً</h3><p>آخر 14 يوم</p></div><div class="spark">${days.map((x, i) => `<div class="${i === 13 ? 'today' : ''}" style="height:${(x.c / mx) * 100}%"><i>${x.c || ''}</i></div>`).join('')}</div><div class="sx">${days.map((x, i) => `<span>${i % 2 ? '' : x.d.getDate()}</span>`).join('')}</div></div>
 <div class="panel"><div class="panel-h"><h3>أين تقع الخسارة</h3><p>Lost حسب آخر مرحلة وصلها</p></div>${hbars(countBy(lost, (l) => { for (let i = ORDER.length - 2; i >= 0; i--) if (reached(l, ORDER[i])) return stName(ORDER[i]); return stName('new'); }), '#c53030')}</div>
</div>
<div class="panel"><div class="panel-h"><h3>انضباط البياعين</h3><p>متابعة يومية</p></div>${disciplineTable()}</div>
</div></div>`;
};
function agentStats(L = LEADS) {
  return agents().filter((a) => a.in_pool || L.some((l) => l.agent_id === a.id)).map((a) => {
    const M = L.filter((l) => l.agent_id === a.id), fr = M.filter((l) => l.first_response_min != null).map((l) => l.first_response_min);
    const won = M.filter((l) => kind(l.stage) === 'won');
    return { a, n: M.length, med: median(fr), in15: fr.length ? pct(fr.filter((x) => x <= S.sla).length, fr.length) + '%' : '—',
      att: M.length ? (M.reduce((s, l) => s + (l.attempts || 0), 0) / M.length).toFixed(1) : '—', untouched: M.filter((l) => !isClosed(l) && !reached(l, 'contacted')).length,
      tOver: TASKS.filter((t) => !t.done && t.assignee === a.id && tState(false, t.due_at) === 'over').length, late: M.filter(isLate).length, won: won.length, rev: won.reduce((s, l) => s + l.value, 0) };
  });
}
function disciplineTable() {
  const rows = agentStats();
  return `<div class="tbl"><table><thead><tr><th>البياع</th><th class="n">ليدات</th><th class="n">وسيط أول رد</th><th class="n">الرد خلال ${S.sla}د</th><th class="n">متوسط المحاولات</th><th class="n">لم تُلمس</th><th class="n">تاسكات متأخرة</th><th class="n">مستني رد</th><th class="n">تعاقدات</th></tr></thead><tbody>${rows.map((s) => `<tr><td><span class="av">${ini(s.a.name)}</span> ${esc(s.a.name)}</td><td class="n">${s.n}</td><td class="n">${s.med == null ? '—' : s.med + ' د'}</td><td class="n">${s.in15}</td><td class="n">${s.att}</td><td class="n${s.untouched ? ' warn' : ''}">${s.untouched}</td><td class="n${s.tOver ? ' warn' : ''}">${s.tOver}</td><td class="n${s.late ? ' warn' : ''}">${s.late}</td><td class="n">${s.won}</td></tr>`).join('') || '<tr><td colspan="9" class="empty">مافيش بياعين في التوزيع</td></tr>'}</tbody></table></div>`;
}
V.board = () => {
  const L = filtered();
  const cols = S.stages.filter((s) => F.closed || (s.k || 'open') === 'open' || s.k === 'won');
  let firstClosed = true;
  return `<div class="page">${head('مسار البيع', 'من أول رسالة لحد التعاقد', 'اسحب الكارت بين الأعمدة. Lost / Junk بيطلبوا سبب إجباري. افتح أي كارت عشان تشوف المحادثة والتاسكات جواه.', `<button class="btn pri" id="newLead">+ ليد جديد</button>`)}
${filterBar(L.length)}
<div class="board" role="region" aria-label="لوحة مسار البيع" tabindex="0"><div class="cols">${cols.map((s) => {
    const c = L.filter((l) => l.stage === s.id); const v = c.reduce((a, l) => a + l.value, 0); const k = s.k || 'open';
    const side = (k === 'lost' || k === 'junk') && firstClosed ? ((firstClosed = false), ' side') : '';
    return `<div class="col ${k}${side}" data-st="${esc(s.id)}" style="--c:${stC(s.id)}"><div class="col-h"><b>${esc(s.n)}</b><span class="cnt">${c.length}</span></div><div class="sla"><span>${esc(s.sla || '')}</span><span class="num">${v ? money(v) : ''}</span></div><div class="stack">${c.slice(0, 300).map(card).join('') || '<p class="empty">مافيش كروت</p>'}</div></div>`;
  }).join('')}</div></div></div>`;
};
V.leads = () => {
  const key = { created: 'created_at', name: 'name', stage: 'stage', agent: 'agent_id', value: 'value', attempts: 'attempts' }[F.sort] || 'created_at';
  const L = filtered().sort((a, b) => { const x = a[key] ?? '', y = b[key] ?? ''; return (x > y ? 1 : x < y ? -1 : 0) * F.dir; });
  const th = (k, n, c) => `<th data-s="${k}" class="${c || ''}">${n}${F.sort === k ? (F.dir > 0 ? ' ↑' : ' ↓') : ''}</th>`;
  const cardF = S.fields.filter((f) => f.card);
  return `<div class="page">${head('كل الليدات', 'جدول الليدات', 'كل عمود قابل للفلترة والترتيب.', `<div class="toolbar">${isAdmin() ? `<select id="bulkAg">${opt(agents().map((a) => [a.id, a.name]), '', 'توزيع المحدد على...')}</select><button class="btn" id="bulkGo">توزيع</button>` : ''}<button class="btn pri" id="newLead">+ ليد جديد</button></div>`)}
${filterBar(L.length)}
<div class="tbl"><table><thead><tr>${isAdmin() ? '<th><input type="checkbox" id="all" aria-label="تحديد الكل"></th>' : ''}${th('name', 'الاسم')}<th>الرقم</th>${th('stage', 'المرحلة')}${th('agent', 'البياع')}<th>المصدر</th><th>الحملة / الفورم</th>${cardF.map((f) => `<th>${esc(f.n)}</th>`).join('')}${th('attempts', 'المحاولات', 'n')}<th>التاسك القادم</th>${th('value', 'القيمة', 'n')}${th('created', 'تاريخ الإنشاء', 'n')}</tr></thead><tbody>${L.slice(0, 1000).map((l) => `<tr data-id="${l.id}">${isAdmin() ? `<td><input type="checkbox" class="sel" value="${l.id}"></td>` : ''}<td><b>${esc(l.name)}</b>${l.unread ? ` <span class="unread">${l.unread}</span>` : ''}</td><td>${phoneH(l.phone)}</td><td>${stTag(l.stage)}${l.close_reason ? ` <span class="tag">${esc(l.close_reason)}</span>` : ''}</td><td>${esc(uName(l.agent_id))}</td><td><span class="tag ${SRCT[l.src] || ''}">${SRC[l.src] || esc(l.src)}</span></td><td>${esc(l.campaign || l.form || '—')}</td>${cardF.map((f) => `<td>${esc(cfVal(f, (l.cf || {})[f.id])) || '—'}</td>`).join('')}<td class="n">${l.attempts || 0}</td><td>${l.next_task ? `<span class="due ${tState(false, l.next_task.due)}">${fmtDue(T(l.next_task.due))}</span>` : '—'}</td><td class="n">${money(l.value)}</td><td class="n">${new Date(T(l.created_at)).toLocaleDateString('en-GB')}</td></tr>`).join('') || `<tr><td colspan="12" class="empty">مافيش ليدات</td></tr>`}</tbody></table></div></div>`;
};
V.inbox = () => {
  const q = inboxQ.trim().toLowerCase();
  const L = LEADS.filter((l) => l.last_msg_at && (!q || (l.name || '').toLowerCase().includes(q) || (l.phone || '').includes(q.replace(/\D/g, '') || '~'))
    && (inboxF === 'all' || (inboxF === 'unread' && l.unread) || (inboxF === 'late' && isLate(l)) || (inboxF === 'open' && !isClosed(l))))
    .sort((a, b) => T(b.last_msg_at) - T(a.last_msg_at));
  if (!curChat && L[0]) { curChat = L[0].id; loadChat(); }
  const l = LD && LD.id === curChat ? LD : null;
  return `<div class="page">${head('واتساب', 'كل المحادثات في مكان واحد', 'نفس رقم الواتساب اللي على موبايل البياع، جوه الـ CRM. أي رسالة جديدة من رقم مش موجود بتعمل ليد تلقائياً.')}
<div class="inbox"><div class="convs"><div class="cs"><input id="iq" type="search" placeholder="بحث في المحادثات" value="${esc(inboxQ)}"><div class="toolbar">${[['all', 'الكل'], ['unread', 'غير مقروء'], ['late', 'متأخر'], ['open', 'مفتوح']].map(([k, n]) => `<button class="chip" data-if="${k}" aria-pressed="${inboxF === k}">${n}</button>`).join('')}</div></div>
${L.slice(0, 400).map((x) => `<div class="conv${x.id === curChat ? ' on' : ''}" data-c="${x.id}"><span class="av">${ini(x.name)}</span><div><div class="n"><span>${esc(x.name)}</span><small class="${x.unread ? 'u' : ''}">${ago(T(x.last_msg_at))}</small></div><p><span dir="auto">${x.last_msg_dir === 'out' ? 'أنت: ' : ''}${esc(x.last_msg_text)}</span>${x.unread ? `<span class="unread">${x.unread}</span>` : isLate(x) ? '<span class="tag bad">متأخر</span>' : ''}</p></div></div>`).join('') || '<p class="empty" style="padding:16px">مافيش محادثات لسه. أول ما رقم واتساب يتربط والرسايل توصل، هتظهر هنا.</p>'}</div>
${l ? chatHTML(l, true) : '<div class="blank"><b>اختار محادثة</b><span>المحادثات بتظهر هنا لحظياً</span></div>'}</div></div>`;
};
async function loadChat() { if (!curChat) return; LD = await tryApi(() => api('/api/leads/' + curChat)); if (view === 'inbox') render(); }
V.tasks = () => {
  const mine = TF.ag === 'me' ? ME.id : +TF.ag;
  const all = TASKS.filter((t) => TF.ag === '' || t.assignee === mine).map((t) => ({ t, s: tState(t.done, t.due_at) }));
  const g = [['over', 'متأخرة', 'bad'], ['today', 'النهارده', 'brand'], ['later', 'الجاية', '']]; if (TF.done) g.push(['done', 'اتعملت', 'good']);
  return `<div class="page">${head('التاسكات', 'المتابعات المطلوبة', 'كل تاسك مربوط بكارت عميل. التذكير بيوصل في ميعاده كإشعار.', `<div class="toolbar"><select id="tfAg"><option value="me"${TF.ag === 'me' ? ' selected' : ''}>تاسكاتي</option>${isAdmin() ? `<option value=""${TF.ag === '' ? ' selected' : ''}>كل الفريق</option>${agents().map((a) => `<option value="${a.id}"${String(TF.ag) === String(a.id) ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}` : ''}</select>${chip('tfDone', TF.done, 'اعرض اللي اتعمل')}</div>`)}
<div class="grid2">${g.map(([k, n, c]) => { const a = all.filter((x) => x.s === k).sort((x, y) => T(x.t.due_at) - T(y.t.due_at)); return `<div class="box"><h3>${n} <span class="tag ${c}">${a.length}</span></h3><div>${a.map((x) => taskRow(x.t, true)).join('') || '<p class="empty">مافيش.</p>'}</div></div>`; }).join('')}</div></div>`;
};
V.reports = () => {
  const dims = { agent: ['البياع', (l) => uName(l.agent_id)], src: ['المصدر', (l) => SRC[l.src] || l.src], campaign: ['الحملة', (l) => l.campaign || 'بدون'], form: ['الفورم', (l) => l.form || 'بدون'], ...Object.fromEntries(S.fields.filter((f) => f.t === 'select').map((f) => ['cf:' + f.id, [f.n, (l) => (l.cf || {})[f.id] || 'غير محدد']])) };
  if (!dims[bdDim]) bdDim = 'agent';
  const [dn, fn] = dims[bdDim];
  const groups = uniq(LEADS.map(fn)).map((g) => { const L = LEADS.filter((l) => fn(l) === g); return [g, L]; }).sort((a, b) => b[1].length - a[1].length);
  const row = (name, L, cls = '') => { const f = funnel(L), fr = median(L.filter((l) => l.first_response_min != null).map((l) => l.first_response_min)); const lj = L.filter((l) => ['lost', 'junk'].includes(kind(l.stage))).length; const rev = L.filter((l) => kind(l.stage) === 'won').reduce((a, l) => a + l.value, 0);
    return `<tr class="${cls}"><td>${esc(name)}</td><td class="n">${f[0][1]}</td><td class="n">${pct(f[1][1], f[0][1])}%</td><td class="n">${pct(f[2][1], f[1][1])}%</td><td class="n">${f[3][1]} <span class="faint">(${pct(f[3][1], f[1][1])}%)</span></td><td class="n">${f[4][1]}</td><td class="n">${f[5][1]}</td><td class="n"><b>${f[6][1]}</b></td><td class="n">${pct(f[6][1], f[1][1])}%</td><td class="n">${fr == null ? '—' : fr + ' د'}</td><td class="n">${lj}</td><td class="n">${money(rev)}</td></tr>`; };
  return `<div class="page">${head('التقارير', 'التفصيل حسب كل بُعد', 'نفس أعمدة الفانل لكل بياع ومصدر وحملة وفورم وأي حقل اختيارات.')}
<div class="dash"><div class="tabs" role="tablist">${Object.entries(dims).map(([k, [n]]) => `<button role="tab" data-bd="${esc(k)}" aria-selected="${k === bdDim}">${esc(n)}</button>`).join('')}</div>
<div class="tbl"><table><thead><tr><th>${esc(dn)}</th><th class="n">ليدات</th><th class="n">صالحة</th><th class="n">تواصل</th><th class="n">مهتم</th><th class="n">اجتماعات</th><th class="n">عروض</th><th class="n">تعاقدات</th><th class="n">التحويل</th><th class="n">وسيط أول رد</th><th class="n">Lost / Junk</th><th class="n">قيمة العقود</th></tr></thead><tbody>${groups.map(([g, L]) => row(g, L)).join('') || '<tr><td colspan="12" class="empty">مافيش بيانات لسه</td></tr>'}${groups.length ? row('الإجمالي', LEADS, 'total') : ''}</tbody></table></div></div>
<div class="tbl"><table><thead><tr><th>المؤشر</th><th>طريقة الحساب</th></tr></thead><tbody>
<tr><td><b>ليد صالح</b></td><td>كل الليدات ناقص Junk</td></tr><tr><td><b>نسبة التواصل</b></td><td>ليدات اتردّ عليها أو اتسجل لها محاولة ÷ ليدات صالحة</td></tr>
<tr><td><b>مهتم / اجتماع / عرض</b></td><td>الليدات اللي وصلت المرحلة دي في أي وقت، حتى لو اتقفلت Lost بعدها</td></tr><tr><td><b>نسبة التحويل</b></td><td>تعاقدات ÷ ليدات صالحة</td></tr>
<tr><td><b>وقت أول رد</b></td><td>الدقائق بين دخول الليد وأول رد من البياع على واتساب. بيتعرض الوسيط مش المتوسط عشان ليد واحد متأخر مايبوظش الرقم</td></tr></tbody></table></div></div>`;
};
const RF = () => [['src', 'المصدر'], ['campaign', 'اسم الحملة'], ['form', 'اسم الفورم'], ['adset', 'المجموعة الإعلانية'], ['ad', 'الإعلان'], ...S.fields.map((f) => ['cf:' + f.id, f.n])];
V.settings = () => `<div class="page">${head('الإدارة', 'التوزيع والمراحل', 'التغييرات بتتطبق على الفريق كله فوراً.')}
<div class="grid2">
<div class="box"><h3>طريقة التوزيع الأساسية</h3><div class="opts">${[['rr', 'بالتناوب', 'كل ليد للبياع اللي عليه الدور'], ['weighted', 'بالوزن', 'حسب الوزن اللي تحدده لكل بياع'], ['load', 'الأقل ضغطاً', 'للبياع اللي عنده أقل ليدات مفتوحة']].map(([k, n, d]) => `<label class="opt"><input type="radio" name="meth" value="${k}"${S.method === k ? ' checked' : ''}><span><b>${n}</b><small>${d}</small></span></label>`).join('')}</div></div>
<div class="box"><h3>مهلة الرد والواتساب</h3><label class="rule">مهلة أول رد <input type="number" id="sla" value="${S.sla}" min="1" style="width:80px"> دقيقة. بعدها الكارت بيتعلّم أحمر ويوصل تنبيه.</label>
<label class="rule"><input type="checkbox" id="waAuto"${S.waAutoCreate ? ' checked' : ''}> أي رقم جديد يبعت على واتساب البياع يتعمله ليد تلقائياً</label></div>
</div>
<div class="box"><h3>قواعد التوجيه <span class="tag">بالترتيب، قبل التوزيع الأساسي</span></h3><p class="small muted">مثال: لو اسم الحملة فيه "TR" يروح للبياع التركي، ولو فيه "AR" يروح للعربي.</p>
<ol class="rules">${S.routes.map((r, i) => `<li><div class="rule">لو <select data-rf="${i}">${opt(RF(), r.f)}</select><select data-ro="${i}">${opt([['contains', 'فيه'], ['eq', 'بالظبط =']], r.op || 'contains')}</select><input data-rv="${i}" value="${esc(r.v || '')}" placeholder="القيمة" style="width:140px"> وزّع على ${agents().filter((a) => a.in_pool).map((a) => `<label><input type="checkbox" data-ra="${i}" value="${a.id}"${(r.a || []).includes(a.id) ? ' checked' : ''}> ${esc(a.name)}</label>`).join('')}<button class="btn sm lost" data-rd="${i}">حذف</button></div></li>`).join('')}</ol>
${S.routes.length ? '' : '<p class="empty">مافيش قواعد لسه.</p>'}<div><button class="btn" id="addRule">+ إضافة قاعدة</button></div></div>
<div class="box"><h3>مراحل مسار البيع</h3><p class="small muted">الاسم بالعربي، والاسم المختصر بالإنجليزي، والمهلة أو الشرط اللي بيظهر تحت العمود.</p>
${S.stages.map((s, i) => `<div class="srow"><span class="st" style="--c:${stC(s.id)}">${esc(s.en || s.id)} · ${{ open: 'مفتوحة', won: 'Won', lost: 'Lost', junk: 'Junk' }[s.k || 'open']}</span><input data-sn="${i}" value="${esc(s.n)}" aria-label="الاسم"><input data-se="${i}" dir="ltr" value="${esc(s.en || '')}" aria-label="الاسم بالإنجليزي"><input data-ss="${i}" value="${esc(s.sla || '')}" placeholder="المهلة أو الشرط" aria-label="المهلة"><span>${['new', 'won', 'lost', 'junk'].includes(s.id) ? '<span class="tag">أساسية</span>' : `<button class="btn sm lost" data-sd="${i}">حذف</button>`}</span></div>`).join('')}
<form class="fadd" id="stAdd"><input id="stN" placeholder="اسم مرحلة جديدة" required><input id="stE" dir="ltr" placeholder="English name"><button class="btn">إضافة مرحلة</button></form></div>
<div class="grid2">
<div class="box"><h3>أسباب Lost <span class="tag bad">عميل حقيقي لم يكمل</span></h3><form class="fadd" data-rs="lostReasons"><textarea>${esc(S.lostReasons.join('\n'))}</textarea><button class="btn">حفظ</button></form><p class="small muted">سبب في كل سطر.</p></div>
<div class="box"><h3>أسباب Junk <span class="tag">ليد غير صالح</span></h3><form class="fadd" data-rs="junkReasons"><textarea>${esc(S.junkReasons.join('\n'))}</textarea><button class="btn">حفظ</button></form><p class="small muted">سبب في كل سطر.</p></div>
</div>
<div class="box"><h3>الوسوم</h3><form class="fadd" id="tagF"><input id="tagsI" value="${esc(S.tags.join('، '))}" style="flex:1"><button class="btn">حفظ الوسوم</button></form><p class="small muted">مثلاً: Round 2 للتحويل لبياع تاني، لاحقاً، No-show، BD/PR.</p></div>
<div class="box"><h3>الحقول المخصصة</h3><div class="tbl"><table><thead><tr><th>اسم الحقل</th><th>النوع</th><th>الاختيارات</th><th>سؤال فورم فيسبوك</th><th>على الكارت</th><th></th></tr></thead><tbody>${S.fields.map((f, i) => `<tr><td><input data-fn="${i}" value="${esc(f.n)}"></td><td>${FT[f.t]}</td><td>${f.t === 'select' ? `<input data-fo="${i}" value="${esc((f.o || []).join('، '))}" style="width:220px">` : '—'}</td><td><input data-fq="${i}" dir="ltr" value="${esc(f.q || '')}" placeholder="field_key" style="width:140px"></td><td><input type="checkbox" data-fc="${i}"${f.card ? ' checked' : ''} aria-label="يظهر على الكارت"></td><td><button class="btn sm lost" data-fx="${i}">حذف</button></td></tr>`).join('')}</tbody></table></div>
<form class="fadd" id="fAdd"><input id="nfN" placeholder="اسم الحقل، مثلاً: القطاع" required><select id="nfT">${Object.entries(FT).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><input id="nfO" placeholder="الاختيارات مفصولة بفاصلة"><input id="nfQ" dir="ltr" placeholder="مفتاح سؤال الفورم (اختياري)"><label class="rule"><input type="checkbox" id="nfC"> على الكارت</label><button class="btn pri">إضافة حقل</button></form>
<p class="small muted">مفتاح سؤال الفورم هو اسم السؤال في فورم فيسبوك. لو اتكتب، الإجابة بتتملى في الحقل لوحدها. اقتراح من مخطط SCALEN: اللغة، القطاع، النشاط في السعودية، حجم الشركة، صاحب القرار، الخدمة.</p></div></div>`;
V.team = () => `<div class="page">${head('الإدارة', 'الفريق', 'المدير بيشوف كل الليدات ومابيدخلش في التوزيع. البياع بيشوف الليدات بتاعته بس.')}
<div class="tbl"><table><thead><tr><th>الاسم</th><th>الإيميل</th><th>الصلاحية</th><th>في التوزيع</th><th>الوزن</th><th>اللغة</th><th>واتساب</th><th>نشط</th><th></th></tr></thead><tbody>${USERS.map((u) => { const w = WA.find((x) => x.uid === u.id); return `<tr><td><input data-un="${u.id}" value="${esc(u.name)}"></td><td dir="ltr">${esc(u.email)}</td><td><select data-ur="${u.id}">${opt([['agent', 'بياع'], ['admin', 'مدير']], u.role)}</select></td><td><input type="checkbox" data-up="${u.id}"${u.in_pool ? ' checked' : ''} aria-label="في التوزيع"></td><td><input type="number" min="1" max="10" data-uw="${u.id}" value="${u.weight}" style="width:70px"></td><td><select data-ul="${u.id}">${opt([['ar', 'عربي'], ['tr', 'تركي'], ['en', 'إنجليزي']], u.lang)}</select></td><td>${w?.status === 'open' ? '<span class="tag good">متصل</span>' : '<span class="tag bad">مش متصل</span>'}</td><td><input type="checkbox" data-ua="${u.id}"${u.active ? ' checked' : ''} aria-label="نشط"></td><td><button class="btn sm" data-upw="${u.id}">باسورد جديد</button></td></tr>`; }).join('')}</tbody></table></div>
<div class="box"><h3>إضافة عضو</h3><form class="fadd" id="uAdd"><input id="nuN" placeholder="الاسم" required><input id="nuE" type="email" dir="ltr" placeholder="email@example.com" required><input id="nuP" type="text" dir="ltr" placeholder="باسورد (8 حروف أو أكتر)" required minlength="8"><select id="nuR">${opt([['agent', 'بياع'], ['admin', 'مدير']], 'agent')}</select><select id="nuL">${opt([['ar', 'عربي'], ['tr', 'تركي'], ['en', 'إنجليزي']], 'ar')}</select><button class="btn pri">إضافة</button></form></div></div>`;
function waBlock(u) {
  const w = WA.find((x) => x.uid === u.id) || { status: 'disconnected' };
  const me = u.id === ME.id;
  const st = { open: `<span class="tag good">متصل${w.me ? ' · <bdi dir="ltr">+' + esc(w.me) + '</bdi>' : ''}</span>`, qr: '<span class="tag brand">امسح الكود من الموبايل</span>', connecting: '<span class="tag">بيتصل...</span>', reconnecting: '<span class="tag">بيتصل...</span>', disconnected: '<span class="tag bad">مش متصل</span>' }[w.status] || esc(w.status);
  return `<div class="box"><h3>${me ? 'رقم الواتساب بتاعي' : 'واتساب ' + esc(u.name)} ${st}</h3>${w.error ? `<p class="warn small">${esc(w.error)}</p>` : ''}
${w.status === 'qr' && w.qr ? `<img class="qr" src="${esc(w.qr)}" alt="كود QR لربط واتساب"><ol class="steps"><li>افتح واتساب على الموبايل</li><li>الإعدادات ثم الأجهزة المرتبطة</li><li>ربط جهاز، وامسح الكود ده</li></ol>` : ''}
${w.status === 'open' ? `<p class="small muted">كل رسايل العملاء على الرقم ده بتظهر في صفحة واتساب وجوه كارت كل عميل. البياع يقدر يكمل يرد من الموبايل كمان.</p><div><button class="btn sm lost" data-wl="${u.id}">فصل الرقم</button></div>` : w.status === 'disconnected' ? `<div><button class="btn pri" data-wc="${u.id}">ربط واتساب</button></div>` : ''}</div>`;
}
V.integrations = () => {
  const fb = S.fb || {};
  return `<div class="page">${head('الربط', 'واتساب وفورمز فيسبوك', 'الواتساب للقراءة والرد على العملاء واحد واحد. مافيش إرسال جماعي، وفيه حد أقصى 20 رسالة في الدقيقة لكل رقم.', '<button class="btn" id="notifP">تفعيل إشعارات المتصفح</button>')}
<div class="integ">${waBlock(ME)}${isAdmin() ? USERS.filter((u) => u.id !== ME.id && u.active).map(waBlock).join('') : ''}</div>
${isAdmin() ? `<div class="box"><h3>فورمز فيسبوك ${fb.enabled ? `<span class="tag good">متصل بصفحة ${esc(fb.pageName || fb.pageId)}</span>` : '<span class="tag bad">مش متصل</span>'}</h3>
${fb.lastPoll ? `<p class="small muted">آخر سحب: ${dt(fb.lastPoll)}${fb.lastImport ? ` · آخر ليدات دخلت: ${fb.lastImport.count} (${dt(fb.lastImport.at)})` : ''}</p>` : ''}
${fb.lastError ? `<p class="warn small">خطأ: ${esc(fb.lastError)}</p>` : ''}
<form class="fadd" id="fbF"><input id="fbPage" dir="ltr" placeholder="Page ID" value="${esc(fb.pageId || '')}" required><input id="fbTok" type="password" dir="ltr" placeholder="${fb.token ? 'التوكن محفوظ، اكتب جديد للتغيير' : 'Page Access Token'}" style="flex:1;min-width:220px"><select id="fbBack">${opt([['0', 'من دلوقتي بس'], ['7', 'اسحب آخر 7 أيام'], ['30', 'اسحب آخر 30 يوم'], ['90', 'اسحب آخر 90 يوم']], '0')}</select><button class="btn pri">ربط وسحب الليدات</button></form>
${fb.enabled ? '<div class="toolbar"><button class="btn" id="fbPoll">اسحب دلوقتي</button><button class="btn lost" id="fbOff">إيقاف</button></div>' : ''}
${FBF ? `<div class="tbl"><table><thead><tr><th>الفورم</th><th>الحالة</th><th class="n">ليدات</th></tr></thead><tbody>${FBF.map((f) => `<tr><td>${esc(f.name)}</td><td>${esc(f.status)}</td><td class="n">${f.leads_count ?? '—'}</td></tr>`).join('')}</tbody></table></div>` : ''}
<details><summary>إزاي أجيب Page ID والتوكن</summary><ol class="steps"><li>من Business Manager: الإعدادات ← System Users ← اعمل System User بصلاحية Admin.</li><li>ضيفله صفحة مرسى الأعمال كأصل بصلاحية كاملة، وضيفله التطبيق بتاعك.</li><li>Generate Token واختار: leads_retrieval, pages_show_list, pages_read_engagement, pages_manage_ads, pages_manage_metadata, ads_read.</li><li>Page ID تلاقيه في إعدادات الصفحة ← About.</li></ol></details></div>` : ''}</div>`;
};
const TT = { dashboard: 'لوحة الأرقام', board: 'مسار البيع', leads: 'كل الليدات', inbox: 'واتساب', tasks: 'التاسكات', reports: 'التقارير', settings: 'التوزيع والمراحل', team: 'الفريق', integrations: 'الربط' };
const ADMIN_ONLY = ['settings', 'team'];

// ---------- lead card ----------
async function openLead(id) {
  openId = id; draft = ''; chatMode = 'wa'; leadTab = 'info';
  const d = await tryApi(() => api('/api/leads/' + id));
  if (!d) { openId = null; return; }
  LD = d; $('sheet').className = 'sheet'; drawLead(); $('modal').classList.add('open');
}
async function reloadOpen() {
  if (openId > 0) { const d = await tryApi(() => api('/api/leads/' + openId)); if (d) { LD = d; keepFocus(drawLead); } }
  else if (view === 'inbox' && curChat) { const d = await tryApi(() => api('/api/leads/' + curChat)); if (d) { LD = d; keepFocus(render); } }
  refreshSoon();
}
function drawLead() {
  const l = LD, k = kind(l.stage);
  const open = openStages(), oi = ORDER.indexOf(l.stage);
  const sb = [...open, ...S.stages.filter((s) => s.k === 'won')].map((s) => { const cur = s.id === l.stage; const done = !cur && (reached(l, s.id) || (oi >= 0 && ORDER.indexOf(s.id) >= 0 && ORDER.indexOf(s.id) < oi)); return `<button data-go="${esc(s.id)}" class="${cur ? 'cur ' + k : done ? 'done' : ''}" title="${esc(s.en || '')}">${esc(s.n)}</button>`; }).join('')
    + '<span class="gap"></span>' + S.stages.filter((s) => s.k === 'lost' || s.k === 'junk').map((s) => `<button data-go="${esc(s.id)}" class="${s.id === l.stage ? 'cur ' + s.k : ''}">${esc(s.n)}</button>`).join('');
  const tabs = [['info', 'بيانات العميل'], ['src', 'المصدر والمتابعة'], ['deal', 'الصفقة'], ['log', 'السجل']];
  const cf = (f) => f.t === 'select' ? `<select data-cf="${esc(f.id)}">${opt((f.o || []).map((x) => [x, x]), (l.cf || {})[f.id] || '', '—')}</select>` : `<input data-cf="${esc(f.id)}" type="${f.t === 'number' ? 'number' : f.t === 'date' ? 'date' : 'text'}" value="${esc((l.cf || {})[f.id] ?? '')}">`;
  const P = {
    info: `<dl class="kv"><dt>الاسم</dt><dd><input id="dName" value="${esc(l.name)}"></dd><dt>الجوال / واتساب</dt><dd><input id="dPhone" dir="ltr" value="${esc(l.phone || '')}"></dd>${l.email ? `<dt>الإيميل</dt><dd dir="ltr">${esc(l.email)}</dd>` : ''}${S.fields.map((f) => `<dt>${esc(f.n)}</dt><dd>${cf(f)}</dd>`).join('')}<dt>الوسوم</dt><dd><div class="tagpick">${S.tags.map((t) => `<label><input type="checkbox" data-tg="${esc(t)}"${(l.tags || []).includes(t) ? ' checked' : ''}>${esc(t)}</label>`).join('')}</div></dd></dl>
<div><b class="small">ملاحظات ثابتة</b><textarea id="dNote" placeholder="معلومات مهمة عن العميل">${esc(l.notes)}</textarea></div>`,
    src: `<dl class="kv"><dt>المصدر</dt><dd><span class="tag ${SRCT[l.src] || ''}">${SRC[l.src] || esc(l.src)}</span></dd><dt>الحملة</dt><dd>${esc(l.campaign || '—')}</dd><dt>المجموعة الإعلانية</dt><dd>${esc(l.adset || '—')}</dd><dt>الإعلان</dt><dd>${esc(l.ad || '—')}</dd><dt>الفورم</dt><dd>${esc(l.form || '—')}</dd>
<dt>مدير الحساب</dt><dd><select id="dAg">${opt(agents().map((a) => [a.id, a.name]), l.agent_id, l.agent_id ? null : 'غير موزع')}</select></dd><dt>البياع الأول</dt><dd>${l.first_agent && l.first_agent !== l.agent_id ? esc(uName(l.first_agent)) + ' <span class="tag p">Round 2</span>' : esc(uName(l.first_agent || l.agent_id))}</dd>
<dt>محاولات التواصل</dt><dd class="att"><b class="num">${l.attempts || 0}</b> من 3 <button class="btn sm" id="dAtt">+ سجّل محاولة</button></dd><dt>وقت أول رد</dt><dd>${l.first_response_min != null ? l.first_response_min + ' دقيقة' : '—'}</dd><dt>تاريخ الدخول</dt><dd>${dt(l.created_at)}</dd></dl>`,
    deal: `<dl class="kv"><dt>المرحلة</dt><dd>${stTag(l.stage)}${l.close_reason ? ` <span class="tag ${k === 'lost' ? 'bad' : ''}">${esc(l.close_reason)}</span>` : ''}</dd><dt>قيمة العرض</dt><dd><input type="number" id="dVal" value="${l.value || ''}" placeholder="0"></dd>
${[['contacted', 'أول تواصل'], ...S.stages.filter((s) => s.id !== 'new').map((s) => [s.id, s.n])].map(([id, n]) => `<dt>تاريخ ${esc(n)}</dt><dd class="${l.reached?.[id] ? '' : 'faint'}">${l.reached?.[id] ? dt(l.reached[id]) : '—'}</dd>`).join('')}</dl>`,
    log: `<div class="log">${l.activity.map((g) => `<div>${esc(g.text)}${g.user_id ? ' · ' + esc(uName(g.user_id)) : ''}<small>${dt(g.created_at)}</small></div>`).join('') || '<p class="empty">مافيش نشاط</p>'}</div>${isAdmin() ? '<div><button class="btn sm lost" id="dDel">حذف الليد</button></div>' : ''}`,
  };
  const openT = l.tasks.filter((t) => !t.done).length;
  const right = chatMode === 'task'
    ? `<div class="tasksbox">${l.tasks.map((t) => taskRow(t, false)).join('') || '<p class="empty">مافيش تاسكات على الكارت ده.</p>'}</div>
<form class="tadd" id="tAdd"><input id="tX" placeholder="مثلاً: متابعة القوائم المالية والتوكيل" required><select id="tA">${opt(agents().map((a) => [a.id, a.name]), l.agent_id || ME.id)}</select><input type="datetime-local" id="tD" value="${dtLocal(Date.now() + H)}" required><button class="btn pri">إضافة</button></form>
<div class="quick">بسرعة: ${[['بعد ساعة', 'h'], ['بكرة 10 الصبح', 'tm'], ['بعد 3 أيام', 'd3']].map(([n, v]) => `<button type="button" class="btn sm" data-qd="${v}">${n}</button>`).join('')}</div>`
    : chatHTML(l, false);
  $('sheet').innerHTML = `<div class="cm-top"><div class="cm-title"><div><h3>${esc(l.name)}</h3><span class="sub">${phoneH(l.phone)} · ${SRC[l.src] || esc(l.src)}${l.campaign ? ' · ' + esc(l.campaign) : ''} · ${esc(uName(l.agent_id))}</span></div>
<div class="cm-btns">${k === 'open' ? `<button class="btn sm" id="hAtt">+ محاولة (${l.attempts || 0}/3)</button>` : ''}${k !== 'won' ? `<button class="btn sm won" data-go="${firstOf('won')}">Won</button>` : ''}${k === 'open' ? `<button class="btn sm lost" data-go="${firstOf('lost')}">Lost</button><button class="btn sm" data-go="${firstOf('junk')}">Junk</button>` : ''}<button class="x" id="cls" aria-label="إغلاق">×</button></div></div>
<div class="stagebar" role="group" aria-label="المرحلة">${sb}</div></div>
<div class="cm-body"><div class="cm-fields"><div class="tabs" role="tablist">${tabs.map(([t, n]) => `<button role="tab" data-tab="${t}" aria-selected="${leadTab === t}">${n}</button>`).join('')}</div>${P[leadTab]}</div>
<div class="chatter"><div class="ch-actions">${[['wa', 'واتساب'], ['nt', 'ملاحظة داخلية'], ['task', `تاسكات (${openT})`]].map(([m, n]) => `<button data-cm="${m}" class="${m === 'nt' ? 'nt' : ''}" aria-pressed="${chatMode === m}">${n}</button>`).join('')}<span class="sp">${l.wa_open ? 'واتساب متصل' : 'واتساب مش متصل'}</span></div>${right}</div></div>`;
  const sh = $('sheet');
  if (chatMode !== 'task') bindChat(sh, l, drawLead); else bindTasks(sh);
  $('cls').onclick = closeLead;
  const patch = async (body, msg) => { const r = await tryApi(() => api('/api/leads/' + l.id, { method: 'PATCH', body }), msg); reloadOpen(); return r; };
  sh.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => moveStage(l, b.dataset.go)));
  sh.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { leadTab = b.dataset.tab; drawLead(); }));
  sh.querySelectorAll('[data-cm]').forEach((b) => (b.onclick = () => { chatMode = b.dataset.cm; drawLead(); sh.querySelector('#sendI,#tX')?.focus(); }));
  const on = (id, ev, fn) => { const e = $(id); if (e) e[ev] = fn; };
  const att = () => patch({ attempt: true }, 'اتسجلت محاولة تواصل');
  on('hAtt', 'onclick', att); on('dAtt', 'onclick', att);
  on('dAg', 'onchange', (e) => patch({ agent_id: +e.target.value }, 'اتحول الليد'));
  on('dVal', 'onchange', (e) => patch({ value: +e.target.value || 0 }));
  on('dName', 'onchange', (e) => patch({ name: e.target.value }));
  on('dPhone', 'onchange', (e) => patch({ phone: e.target.value }));
  on('dNote', 'onchange', (e) => patch({ notes: e.target.value }, 'اتحفظت الملاحظات'));
  sh.querySelectorAll('[data-tg]').forEach((c) => (c.onchange = () => { const t = c.dataset.tg; const tags = c.checked ? [...(l.tags || []), t] : (l.tags || []).filter((x) => x !== t); patch({ tags }); }));
  sh.querySelectorAll('[data-cf]').forEach((e) => (e.onchange = () => patch({ cf: { [e.dataset.cf]: e.value } })));
  sh.querySelectorAll('[data-qd]').forEach((b) => (b.onclick = () => { const d = new Date(); if (b.dataset.qd === 'h') d.setTime(Date.now() + H); else if (b.dataset.qd === 'tm') { d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); } else { d.setDate(d.getDate() + 3); d.setHours(11, 0, 0, 0); } $('tD').value = dtLocal(d.getTime()); }));
  on('tAdd', 'onsubmit', async (e) => { e.preventDefault(); const r = await tryApi(() => api(`/api/leads/${l.id}/tasks`, { method: 'POST', body: { text: $('tX').value.trim(), due: new Date($('tD').value).toISOString(), assignee: +$('tA').value } }), 'اتضاف التاسك، والتذكير هيوصل في ميعاده'); if (r) reloadOpen(); });
  const del = $('dDel'); if (del) del.onclick = async () => { if (del.dataset.c) { await tryApi(() => api('/api/leads/' + l.id, { method: 'DELETE' }), 'اتحذف الليد'); closeLead(); } else { del.dataset.c = 1; del.textContent = 'متأكد؟ اضغط تاني للحذف'; } };
}
// Lost / Junk need a reason from the list (SCALEN plan): ask before moving
async function moveStage(l, id) {
  if (!id || id === l.stage) return;
  const k = kind(id);
  if (k === 'lost' || k === 'junk') return reasonDialog(l, id);
  const r = await tryApi(() => api('/api/leads/' + l.id, { method: 'PATCH', body: { stage: id } }), `${l.name} ← ${stName(id)}`);
  if (r && openId === l.id) reloadOpen(); else refreshSoon();
}
function reasonDialog(l, id) {
  const k = kind(id), list = k === 'lost' ? S.lostReasons : S.junkReasons;
  const back = openId === l.id ? l.id : null;
  $('sheet').className = 'sheet small';
  $('sheet').innerHTML = `<div class="cm-top"><div class="cm-title"><div><h3>نقل ${esc(l.name)} إلى ${esc(stName(id))}</h3><span class="sub">${k === 'lost' ? 'عميل حقيقي لم يكمل' : 'ليد غير صالح، بيتشال من الليدات الصالحة في التقارير'}</span></div><button class="x" id="cls" aria-label="إلغاء">×</button></div></div>
<form id="rsF" style="padding:16px 20px;display:grid;gap:8px"><b class="small">السبب (إجباري)</b><div class="opts">${list.map((r, i) => `<label class="opt"><input type="radio" name="rs" value="${esc(r)}"${i ? '' : ' required'}><span><b>${esc(r)}</b></span></label>`).join('')}</div>
<div class="toolbar" style="margin-top:8px"><button class="btn pri">تأكيد</button><button type="button" class="btn" id="rsC">إلغاء</button></div></form>`;
  $('modal').classList.add('open'); if (!back) openId = -1;
  const cancel = () => { if (back) { $('sheet').className = 'sheet'; drawLead(); } else closeLead(); };
  $('cls').onclick = cancel; $('rsC').onclick = cancel;
  $('rsF').onsubmit = async (e) => { e.preventDefault(); const rs = $('rsF').querySelector('input:checked')?.value; const r = await tryApi(() => api('/api/leads/' + l.id, { method: 'PATCH', body: { stage: id, close_reason: rs } }), `${l.name} ← ${stName(id)} · ${rs}`);
    if (!r) return; if (back) { $('sheet').className = 'sheet'; reloadOpen(); } else closeLead(); };
}
function closeLead() { $('modal').classList.remove('open'); $('sheet').className = 'sheet'; openId = null; if (view !== 'inbox') LD = null; refreshSoon(); render(); }
$('modal').onclick = (e) => { if (e.target.id === 'modal') closeLead(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openId) closeLead(); });

function newLeadForm() {
  $('sheet').className = 'sheet small';
  $('sheet').innerHTML = `<div class="cm-top"><div class="cm-title"><h3>ليد جديد</h3><button class="x" id="cls" aria-label="إغلاق">×</button></div></div>
<form id="nlF" style="padding:16px 20px 20px;display:grid;gap:12px"><dl class="kv"><dt>الاسم</dt><dd><input id="nlN" required></dd><dt>رقم الواتساب</dt><dd><input id="nlP" dir="ltr" placeholder="+90 5xx xxx xx xx"></dd><dt>الإيميل</dt><dd><input id="nlE" dir="ltr" type="email"></dd>
${isAdmin() ? `<dt>البياع</dt><dd><select id="nlA">${opt(agents().filter((a) => a.in_pool).map((a) => [a.id, a.name]), '', 'توزيع تلقائي')}</select></dd>` : ''}</dl>
<button class="btn pri">إضافة</button></form>`;
  $('modal').classList.add('open'); openId = -1;
  $('cls').onclick = closeLead;
  $('nlF').onsubmit = async (e) => { e.preventDefault(); const r = await tryApi(() => api('/api/leads', { method: 'POST', body: { name: $('nlN').value, phone: $('nlP').value, email: $('nlE').value, agent_id: $('nlA')?.value || null } }), 'اتضاف الليد'); if (r) { await refresh(); openLead(r.id); } };
}

// ---------- render ----------
function renderTop() {
  $('meName').textContent = ME.name; $('meAv').innerHTML = ini(ME.name); $('meRole').textContent = isAdmin() ? 'مدير' : 'بياع';
  document.querySelectorAll('[data-admin]').forEach((a) => (a.style.display = isAdmin() ? '' : 'none'));
  const u = NOTIFS.filter((n) => !n.read).length;
  $('bellN').textContent = u || ''; $('bellN').style.display = u ? '' : 'none';
  $('bellP').innerHTML = `<div class="bellh"><b>التنبيهات</b>${u ? '<button class="btn sm" id="readAll">تعليم الكل كمقروء</button>' : ''}</div>` + (NOTIFS.length ? NOTIFS.map((n) => `<div class="ntf${n.read ? '' : ' unr'}" data-nl="${n.lead_id || ''}" data-ni="${n.id}">${fmtNote(n.text)}<small>${ago(T(n.created_at))}</small></div>`).join('') : '<p class="empty" style="padding:14px">مافيش تنبيهات.</p>');
  $('bellP').querySelectorAll('.ntf').forEach((e) => (e.onclick = () => { const n = NOTIFS.find((x) => x.id == e.dataset.ni); if (n && !n.read) { n.read = true; api('/api/notifs/read', { method: 'POST', body: { id: n.id } }); } $('bellP').classList.remove('open'); renderTop(); if (e.dataset.nl) openLead(+e.dataset.nl); }));
  const ra = $('readAll'); if (ra) ra.onclick = (e) => { e.stopPropagation(); NOTIFS.forEach((n) => (n.read = true)); api('/api/notifs/read', { method: 'POST', body: {} }); renderTop(); };
  const unr = LEADS.filter((l) => l.unread).length; $('unreadPill').textContent = unr || ''; $('unreadPill').style.display = unr ? '' : 'none';
  const tp = TASKS.filter((t) => !t.done && t.assignee === ME.id && ['over', 'today'].includes(tState(false, t.due_at))).length; $('taskPill').textContent = tp || ''; $('taskPill').style.display = tp ? '' : 'none';
  document.title = (unr ? `(${unr}) ` : '') + 'مرسى الأعمال CRM';
}
function keepFocus(fn) {
  const ae = document.activeElement, id = ae && ae.id, val = ae && 'value' in ae ? ae.value : null;
  let s0 = null, s1 = null; try { s0 = ae.selectionStart; s1 = ae.selectionEnd; } catch {}
  fn();
  if (id) { const el = $(id); if (el && el !== ae && ['INPUT', 'TEXTAREA'].includes(el.tagName) && el.type !== 'checkbox') { el.focus(); if (val != null && el.type !== 'date' && el.type !== 'datetime-local') el.value = val; try { el.setSelectionRange(s0, s1); } catch {} } }
}
function render() {
  if (!ME) return;
  if (ADMIN_ONLY.includes(view) && !isAdmin()) view = 'board';
  $('title').textContent = TT[view];
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('on', a.dataset.v === view));
  renderTop();
  keepFocus(() => { const v = $('view'); const sc = v.scrollTop; const bs = v.querySelector('.board')?.scrollLeft; v.innerHTML = V[view](); v.scrollTop = sc; const b = v.querySelector('.board'); if (b && bs != null) b.scrollLeft = bs; bind(); });
}
function bind() {
  const v = $('view');
  if ($('fStage')) bindFilters(v);
  v.querySelectorAll('.kc,tbody tr[data-id]').forEach((c) => c.addEventListener('click', (e) => { if (e.target.matches('input')) return; openLead(+c.dataset.id); }));
  v.querySelectorAll('.kc').forEach((c) => (c.ondragstart = (e) => e.dataTransfer.setData('text', c.dataset.id)));
  v.querySelectorAll('.col').forEach((c) => {
    c.ondragover = (e) => { e.preventDefault(); c.classList.add('drop'); };
    c.ondragleave = () => c.classList.remove('drop');
    c.ondrop = (e) => { e.preventDefault(); c.classList.remove('drop'); const l = LEADS.find((x) => x.id == e.dataTransfer.getData('text')); if (l) moveStage(l, c.dataset.st); };
  });
  v.querySelectorAll('th[data-s]').forEach((t) => (t.onclick = () => { F.dir = F.sort === t.dataset.s ? -F.dir : 1; F.sort = t.dataset.s; render(); }));
  v.querySelectorAll('[data-rg]').forEach((b) => (b.onclick = () => { range = +b.dataset.rg; render(); }));
  v.querySelectorAll('[data-bd]').forEach((b) => (b.onclick = () => { bdDim = b.dataset.bd; render(); }));
  if ($('all')) $('all').onchange = (e) => v.querySelectorAll('.sel').forEach((s) => (s.checked = e.target.checked));
  if ($('newLead')) $('newLead').onclick = newLeadForm;
  if ($('bulkGo')) $('bulkGo').onclick = async () => { const a = +$('bulkAg').value; const ids = [...v.querySelectorAll('.sel:checked')].map((s) => +s.value); if (!a || !ids.length) return toast('اختار ليدات وبياع الأول', true); await tryApi(() => api('/api/leads/bulk-assign', { method: 'POST', body: { ids, agent_id: a } }), `اتوزع ${ids.length} ليد`); refresh(); };
  v.querySelectorAll('.conv').forEach((c) => (c.onclick = () => { curChat = +c.dataset.c; draft = ''; chatMode = 'wa'; LD = null; render(); loadChat(); }));
  if ($('iq')) $('iq').oninput = (e) => { inboxQ = e.target.value; render(); };
  v.querySelectorAll('[data-if]').forEach((b) => (b.onclick = () => { inboxF = b.dataset.if; render(); }));
  if (view === 'inbox' && LD && LD.id === curChat) bindChat(v, LD, render);
  if (view === 'tasks') { bindTasks(v); $('tfAg').onchange = (e) => { TF.ag = e.target.value; render(); }; $('tfDone').onclick = () => { TF.done = !TF.done; render(); }; }
  if (view === 'settings') bindSettings(v);
  if (view === 'team') bindTeam(v);
  if (view === 'integrations') bindInteg(v);
}
async function saveSettings(patch, msg = 'اتحفظ') { const r = await tryApi(() => api('/api/settings', { method: 'PUT', body: patch }), msg); if (r) { S = r; render(); } }
function bindSettings(v) {
  v.querySelectorAll('[name=meth]').forEach((r) => (r.onchange = () => saveSettings({ method: r.value })));
  const R = () => structuredClone(S.routes);
  v.querySelectorAll('[data-rf]').forEach((c) => (c.onchange = () => { const r = R(); r[c.dataset.rf].f = c.value; saveSettings({ routes: r }); }));
  v.querySelectorAll('[data-ro]').forEach((c) => (c.onchange = () => { const r = R(); r[c.dataset.ro].op = c.value; saveSettings({ routes: r }); }));
  v.querySelectorAll('[data-rv]').forEach((c) => (c.onchange = () => { const r = R(); r[c.dataset.rv].v = c.value.trim(); saveSettings({ routes: r }); }));
  v.querySelectorAll('[data-ra]').forEach((c) => (c.onchange = () => { const r = R(); const x = r[c.dataset.ra]; x.a = c.checked ? [...(x.a || []), +c.value] : (x.a || []).filter((y) => y != c.value); saveSettings({ routes: r }); }));
  v.querySelectorAll('[data-rd]').forEach((c) => (c.onclick = () => { const r = R(); r.splice(+c.dataset.rd, 1); saveSettings({ routes: r }); }));
  $('addRule').onclick = () => saveSettings({ routes: [...S.routes, { f: 'campaign', op: 'contains', v: '', a: [] }] });
  $('sla').onchange = (e) => saveSettings({ sla: Math.max(1, +e.target.value || 15) });
  $('waAuto').onchange = (e) => saveSettings({ waAutoCreate: e.target.checked });
  const sup = (a, key) => v.querySelectorAll(`[data-${a}]`).forEach((c) => (c.onchange = () => { const st = structuredClone(S.stages); st[+c.dataset[a]][key] = c.value.trim() || (key === 'n' ? st[+c.dataset[a]].n : ''); saveSettings({ stages: st }); }));
  sup('sn', 'n'); sup('se', 'en'); sup('ss', 'sla');
  v.querySelectorAll('[data-sd]').forEach((c) => (c.onclick = () => { const st = structuredClone(S.stages); const [x] = st.splice(+c.dataset.sd, 1); if (LEADS.some((l) => l.stage === x.id)) return toast('فيه ليدات في المرحلة دي، انقلهم الأول', true); saveSettings({ stages: st }); }));
  $('stAdd').onsubmit = (e) => { e.preventDefault(); const st = structuredClone(S.stages); const i = st.findIndex((s) => s.k && s.k !== 'open'); st.splice(i < 0 ? st.length : i, 0, { id: 's' + Date.now().toString(36), n: $('stN').value.trim(), en: $('stE').value.trim(), sla: '', k: 'open' }); saveSettings({ stages: st }); };
  v.querySelectorAll('[data-rs]').forEach((f) => (f.onsubmit = (e) => { e.preventDefault(); const list = f.querySelector('textarea').value.split('\n').map((x) => x.trim()).filter(Boolean); if (!list.length) return toast('لازم سبب واحد على الأقل', true); saveSettings({ [f.dataset.rs]: list }); }));
  $('tagF').onsubmit = (e) => { e.preventDefault(); saveSettings({ tags: $('tagsI').value.split(/[،,]/).map((x) => x.trim()).filter(Boolean) }); };
  const up = (a, fn) => v.querySelectorAll(`[data-${a}]`).forEach((e) => (e.onchange = () => { const f = structuredClone(S.fields); fn(f[+e.dataset[a]], e); saveSettings({ fields: f }); }));
  up('fn', (f, e) => (f.n = e.value.trim() || f.n)); up('fo', (f, e) => (f.o = e.value.split(/[،,]/).map((x) => x.trim()).filter(Boolean))); up('fq', (f, e) => (f.q = e.value.trim())); up('fc', (f, e) => (f.card = e.checked));
  v.querySelectorAll('[data-fx]').forEach((b) => (b.onclick = () => { const f = structuredClone(S.fields); const [x] = f.splice(+b.dataset.fx, 1); delete F.cf[x.id]; saveSettings({ fields: f }, 'اتحذف الحقل'); }));
  $('fAdd').onsubmit = (e) => { e.preventDefault(); const t = $('nfT').value; const o = $('nfO').value.split(/[،,]/).map((x) => x.trim()).filter(Boolean); if (t === 'select' && !o.length) return toast('اكتب الاختيارات مفصولة بفاصلة', true); saveSettings({ fields: [...S.fields, { id: 'f' + Date.now().toString(36), n: $('nfN').value.trim(), t, o, card: $('nfC').checked, q: $('nfQ').value.trim() }] }, 'اتضاف الحقل'); };
}
function bindTeam(v) {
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
  $('uAdd').onsubmit = async (e) => { e.preventDefault(); const r = await tryApi(() => api('/api/users', { method: 'POST', body: { name: $('nuN').value.trim(), email: $('nuE').value.trim(), password: $('nuP').value, role: $('nuR').value, lang: $('nuL').value } }), 'اتضاف العضو'); if (r) refresh(); };
}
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
function setWA(w) { const i = WA.findIndex((x) => x.uid === w.uid); if (i >= 0) WA[i] = w; else WA.push(w); if (view === 'integrations' || view === 'team') render(); }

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
function refreshSoon() { clearTimeout(rT); rT = setTimeout(async () => { try { LEADS = (await api('/api/leads')).map(normL); TASKS = await api('/api/tasks'); if (!openId || openId > 0) render(); } catch {} }, 400); }
function notifyBrowser(title, body, leadId) {
  try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted') { const n = new Notification(title, { body }); n.onclick = () => { window.focus(); if (leadId) openLead(leadId); }; } } catch {}
}
function live() {
  if (es) es.close();
  es = new EventSource('/api/events');
  es.addEventListener('lead', (e) => { const d = JSON.parse(e.data); refreshSoon(); if ((openId && openId === d.id) || (view === 'inbox' && curChat === d.id && !openId)) reloadOpen(); });
  es.addEventListener('notif', (e) => { const n = JSON.parse(e.data); NOTIFS.unshift(n); renderTop(); toast(n.text); notifyBrowser('مرسى الأعمال CRM', n.text, n.lead_id); });
  es.addEventListener('msg', (e) => { const d = JSON.parse(e.data); if (openId !== d.lead && !(view === 'inbox' && curChat === d.lead)) toast(`رسالة من ${d.name}: ${d.text}`); notifyBrowser(d.name, d.text, d.lead); });
  es.addEventListener('wa', (e) => setWA(JSON.parse(e.data)));
  es.addEventListener('settings', () => refresh().catch(() => {}));
}

// ---------- login ----------
function showLogin() { $('login').hidden = false; $('app').hidden = true; if (es) { es.close(); es = null; } }
$('loginF').onsubmit = async (e) => {
  e.preventDefault(); $('loginErr').textContent = '';
  try { await api('/api/login', { method: 'POST', body: { email: $('lE').value.trim(), password: $('lP').value } }); await start(); }
  catch (err) { $('loginErr').textContent = err.message; }
};
$('logout').onclick = async () => { await api('/api/logout', { method: 'POST' }).catch(() => {}); ME = null; showLogin(); };
$('bell').onclick = (e) => { e.stopPropagation(); $('bellP').classList.toggle('open'); };
document.addEventListener('click', (e) => { if (!e.target.closest('.bellw')) $('bellP').classList.remove('open'); });
$('q').oninput = () => render();
async function start() {
  await refresh();
  $('login').hidden = true; $('app').hidden = false;
  live();
  route();
}
const route = () => { const h = location.hash.slice(1); view = TT[h] ? h : (isAdmin() ? 'dashboard' : 'board'); render(); };
window.addEventListener('hashchange', route);
setInterval(() => { if (ME && !openId) render(); }, 60000); // keep "ago" labels and SLA colours fresh
start().catch(() => showLogin());
}
