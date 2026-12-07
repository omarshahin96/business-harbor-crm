{
const $ = (id) => document.getElementById(id);
const MIN = 60000, H = 60 * MIN, D = 24 * H;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const T = (x) => (x ? new Date(x).getTime() : 0);
const SRC = { fb: 'فورم فيسبوك', wa: 'واتساب', manual: 'يدوي' };
const FT = { text: 'نص', number: 'رقم', date: 'تاريخ', select: 'قائمة اختيارات' };

let ME = null, USERS = [], S = null, LEADS = [], NOTIFS = [], TASKS = [], WA = [], FBF = null;
let view = 'board', curChat = null, noteMode = false, draft = '', openId = null, LD = null, es = null;
const F = { stage: '', agent: '', src: '', cmp: '', form: '', tag: '', from: '', to: '', unread: false, late: false, min: '', task: '', cf: {}, sort: 'created', dir: -1, _adv: false };
const TF = { ag: 'me', done: false };

// ---------- api ----------
async function api(path, opts = {}) {
  const r = await fetch(path, { method: opts.method || 'GET', headers: opts.body ? { 'Content-Type': 'application/json' } : {}, body: opts.body ? JSON.stringify(opts.body) : undefined, credentials: 'same-origin' });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/api/login') { showLogin(); throw new Error(j.error || 'سجّل دخول'); }
  if (!r.ok) throw new Error(j.error || 'حصل خطأ');
  return j;
}
const toast = (t, bad) => { const e = $('toast'); e.textContent = t; e.style.background = bad ? 'var(--red)' : ''; e.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => e.classList.remove('show'), 3600); };
const tryApi = async (fn, okMsg) => { try { const r = await fn(); if (okMsg) toast(okMsg); return r; } catch (e) { toast(e.message, true); return null; } };

// ---------- helpers ----------
const isAdmin = () => ME?.role === 'admin';
const uName = (id) => USERS.find((u) => u.id === id)?.name || 'غير موزع';
const ini = (n) => esc(String(n || '?').split(' ').map((w) => w[0]).join('').slice(0, 2));
const ago = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / MIN)); return m < 60 ? m + ' د' : m < 1440 ? Math.round(m / 60) + ' س' : Math.round(m / 1440) + ' يوم'; };
const hm = (t) => new Date(t).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
const dayS = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const fmtDue = (t) => { const diff = Math.round((dayS(t) - dayS(Date.now())) / D); const h = hm(t); return diff === 0 ? 'النهارده ' + h : diff === 1 ? 'بكرة ' + h : diff === -1 ? 'امبارح ' + h : new Date(t).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }) + ' ' + h; };
const tState = (done, due) => done ? 'done' : T(due) < Date.now() ? 'over' : dayS(T(due)) === dayS(Date.now()) ? 'today' : 'later';
const dtLocal = (t) => { const d = new Date(t); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const stName = (id) => S.stages.find((s) => s.id === id)?.n || id;
const cfVal = (f, v) => (f.t === 'number' && v !== '' && v != null ? (+v).toLocaleString('ar-EG') : v);
const isLate = (l) => l.last_msg_dir === 'in' && !['won', 'lost'].includes(l.stage) && Date.now() - T(l.last_in_at) > (S.sla || 15) * MIN;
const fmtNote = (x) => { let h = esc(x); USERS.forEach((u) => { const n = esc(u.name); h = h.split('@' + n).join(`<span class="mn">@${n}</span>`); }); return h; };
const opt = (arr, val, all) => (all != null ? `<option value="">${all}</option>` : '') + arr.map(([v, n]) => `<option value="${esc(v)}"${String(v) === String(val) ? ' selected' : ''}>${esc(n)}</option>`).join('');
const uniq = (a) => [...new Set(a.filter(Boolean))].sort();
const agents = () => USERS.filter((u) => u.active);

// ---------- filtering ----------
function filtered() {
  const q = $('q').value.trim(), qd = q.replace(/\D/g, '');
  return LEADS.filter((l) => (!q || (l.name || '').includes(q) || (qd.length > 3 && (l.phone || '').includes(qd)))
    && (!F.stage || l.stage === F.stage) && (!F.agent || l.agent_id == F.agent) && (!F.src || l.src === F.src)
    && (!F.cmp || l.campaign === F.cmp) && (!F.form || l.form === F.form) && (!F.tag || (l.tags || []).includes(F.tag))
    && (!F.from || T(l.created_at) >= new Date(F.from + 'T00:00').getTime()) && (!F.to || T(l.created_at) <= new Date(F.to + 'T23:59').getTime())
    && (!F.unread || l.unread > 0) && (!F.late || isLate(l)) && (!F.min || l.value >= +F.min)
    && (!F.task || (F.task === 'none' ? !l.next_task : l.next_task && tState(false, l.next_task.due) === F.task))
    && Object.entries(F.cf).every(([k, v]) => !v || String((l.cf || {})[k] ?? '') === v));
}
function filterBar(n) {
  return `<div class="filters">
<select id="fStage">${opt(S.stages.map((s) => [s.id, s.n]), F.stage, 'كل المراحل')}</select>
${isAdmin() ? `<select id="fAgent">${opt(agents().map((a) => [a.id, a.name]), F.agent, 'كل البياعين')}</select>` : ''}
<select id="fSrc">${opt(Object.entries(SRC), F.src, 'كل المصادر')}</select>
<label><input type="checkbox" id="fUnread"${F.unread ? ' checked' : ''}> غير مقروء</label>
<label><input type="checkbox" id="fLate"${F.late ? ' checked' : ''}> متأخر في الرد</label>
<select id="fTask">${opt([['over', 'متابعة متأخرة'], ['today', 'متابعة النهارده'], ['later', 'متابعة قادمة'], ['none', 'بدون متابعة']], F.task, 'كل المتابعات')}</select>
<button class="btn" id="advBtn">فلترة متقدمة</button><button class="btn" id="clr">مسح</button>
<span class="count">${n} ليد</span>
<div class="adv${F._adv ? ' open' : ''}" id="adv">
<select id="fCmp">${opt(uniq(LEADS.map((l) => l.campaign)).map((c) => [c, c]), F.cmp, 'كل الحملات')}</select>
<select id="fForm">${opt(uniq(LEADS.map((l) => l.form)).map((c) => [c, c]), F.form, 'كل الفورمز')}</select>
<select id="fTag">${opt(S.tags.map((t) => [t, t]), F.tag, 'كل التاجز')}</select>
<label>من <input type="date" id="fFrom" value="${F.from}"></label>
<label>إلى <input type="date" id="fTo" value="${F.to}"></label>
<label>قيمة أكبر من <input type="number" id="fMin" value="${F.min}" style="width:110px"></label>
${S.fields.filter((f) => f.t === 'select').map((f) => `<select data-fcf="${esc(f.id)}">${opt((f.o || []).map((x) => [x, x]), F.cf[f.id] || '', 'كل ' + esc(f.n))}</select>`).join('')}
</div></div>`;
}
function bindFilters(r) {
  const m = { fStage: 'stage', fAgent: 'agent', fSrc: 'src', fCmp: 'cmp', fForm: 'form', fTag: 'tag', fFrom: 'from', fTo: 'to', fMin: 'min', fTask: 'task' };
  for (const k in m) { const e = $(k); if (e) e.onchange = () => { F[m[k]] = e.value; render(); }; }
  r.querySelectorAll('[data-fcf]').forEach((e) => (e.onchange = () => { F.cf[e.dataset.fcf] = e.value; render(); }));
  $('fUnread').onchange = (e) => { F.unread = e.target.checked; render(); };
  $('fLate').onchange = (e) => { F.late = e.target.checked; render(); };
  $('advBtn').onclick = () => { F._adv = !F._adv; $('adv').classList.toggle('open'); };
  $('clr').onclick = () => { Object.assign(F, { stage: '', agent: '', src: '', cmp: '', form: '', tag: '', from: '', to: '', unread: false, late: false, min: '', task: '', cf: {} }); $('q').value = ''; render(); };
}

// ---------- pieces ----------
const cfCard = (l) => { const a = S.fields.filter((f) => f.card && l.cf && l.cf[f.id] !== '' && l.cf[f.id] != null); return a.length ? `<div class="cfl">${a.map((f) => `<span>${esc(f.n)}: <b>${esc(cfVal(f, l.cf[f.id]))}</b></span>`).join('')}</div>` : ''; };
const fuCard = (l) => { const t = l.next_task; if (!t) return ''; const s = tState(false, t.due); return `<div class="fu ${s}">${s === 'over' ? 'متابعة متأخرة' : 'متابعة'}: ${esc(t.text)} · ${fmtDue(T(t.due))}</div>`; };
function card(l) {
  const late = isLate(l);
  const snippet = l.last_msg_text ? (l.last_msg_dir === 'out' ? 'أنت: ' : '') + l.last_msg_text : (l.form || l.campaign || l.phone || '');
  return `<div class="card${late ? ' late' : ''}" draggable="true" data-id="${l.id}">
<div class="n"><span>${esc(l.name)}</span>${l.unread ? `<span class="unread">${l.unread}</span>` : ''}</div>
<div class="msg">${esc(snippet)}</div>
<div class="meta"><span class="src">${SRC[l.src] || esc(l.src)}</span>${(l.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}${l.value ? `<span>${l.value.toLocaleString('ar-EG')}</span>` : ''}</div>${cfCard(l)}${fuCard(l)}
<div class="meta" style="margin-top:6px;justify-content:space-between"><span style="display:flex;gap:6px;align-items:center"><span class="av">${ini(uName(l.agent_id))}</span>${esc(uName(l.agent_id))}</span>${late ? `<span class="sla">بدون رد ${ago(T(l.last_in_at))}</span>` : `<span>${ago(T(l.last_msg_at || l.created_at))}</span>`}</div></div>`;
}
function taskRow(t, showLead) {
  const s = tState(t.done, t.due);
  return `<div class="task ${s === 'done' ? 'done' : ''}"><input type="checkbox" data-td="${t.id}"${t.done ? ' checked' : ''} aria-label="تم"><div><span class="tx">${esc(t.text)}</span><small>${showLead ? esc(t.lead_name) + ' · ' : ''}${esc(uName(t.assignee))}</small></div><span class="due ${s}">${fmtDue(T(t.due_at))}</span>${showLead ? `<button class="btn" data-ol="${t.lead_id}">فتح</button>` : `<button class="x" data-tdel="${t.id}" aria-label="حذف">×</button>`}</div>`;
}
function bindTasks(r) {
  r.querySelectorAll('[data-td]').forEach((c) => (c.onchange = async () => { await tryApi(() => api('/api/tasks/' + c.dataset.td, { method: 'PATCH', body: { done: c.checked } }), c.checked ? 'المتابعة اتقفلت' : null); refreshSoon(); }));
  r.querySelectorAll('[data-tdel]').forEach((c) => (c.onclick = async () => { await tryApi(() => api('/api/tasks/' + c.dataset.tdel, { method: 'DELETE' })); refreshSoon(); }));
  r.querySelectorAll('[data-ol]').forEach((c) => (c.onclick = () => openLead(+c.dataset.ol)));
}
function msgH(m) {
  if (m.dir === 'nt') return `<div class="b nt"><small>ملاحظة داخلية من ${esc(uName(m.by_user))} · العميل مش بيشوفها</small>${fmtNote(m.body)}<time>${hm(T(m.created_at))}</time></div>`;
  if (m.dir === 'sys') return `<div class="b sysm">${esc(m.body)}<time>${new Date(T(m.created_at)).toLocaleString('ar-EG')}</time></div>`;
  return `<div class="b ${m.dir}">${esc(m.body)}<time>${hm(T(m.created_at))}${m.dir === 'out' && m.by_user ? ' · ' + esc(uName(m.by_user)) : ''}</time></div>`;
}
function chatHTML(l, inInbox) {
  return `<div class="chat"><div class="chath"><span class="av" style="width:34px;height:34px">${ini(l.name)}</span><div style="flex:1"><b>${esc(l.name)}</b><div class="note"><bdi dir="ltr">${l.phone ? '+' + esc(l.phone) : 'بدون رقم'}</bdi> · ${esc(uName(l.agent_id))}</div></div>${inInbox ? `<button class="btn" data-open="${l.id}">فتح الكارت</button>` : ''}</div>
<div class="msgs" id="msgs">${(l.messages || []).map(msgH).join('') || '<p class="note" style="text-align:center">مافيش رسايل لسه</p>'}</div>
${!noteMode && !l.wa_open ? '<div class="wawarn">واتساب البياع مش متصل، فمش هتقدر تبعت دلوقتي. اربطه من صفحة "الربط"، أو اكتب ملاحظة داخلية.</div>' : ''}
${noteMode ? `<div class="mchips">منشن: ${USERS.filter((u) => u.active && u.id !== ME.id).map((u) => `<button type="button" data-m="${esc(u.name)}">@${esc(u.name)}</button>`).join('')}</div>` : ''}
<form class="send${noteMode ? ' nm' : ''}" id="sendF"><button type="button" class="btn" id="noteT" aria-pressed="${noteMode}">ملاحظة داخلية</button><input id="sendI" placeholder="${noteMode ? 'ملاحظة للفريق، العميل مش هيشوفها' : 'اكتب رسالة واتساب...'}" autocomplete="off"><button class="btn pri" id="sendB">${noteMode ? 'حفظ' : 'إرسال'}</button></form></div>`;
}
function bindChat(r, l, after) {
  const q = (x) => r.querySelector(x);
  const m = q('#msgs'); if (m) m.scrollTop = m.scrollHeight;
  const inp = q('#sendI'); inp.value = draft; inp.oninput = () => (draft = inp.value);
  q('#noteT').onclick = () => { noteMode = !noteMode; after(); const i = r.querySelector('#sendI'); if (i) i.focus(); };
  r.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { draft = (inp.value.trim() + ' @' + b.dataset.m + ' ').trimStart(); inp.value = draft; inp.focus(); }));
  q('#sendF').onsubmit = async (e) => {
    e.preventDefault(); const v = inp.value.trim(); if (!v) return;
    const btn = q('#sendB'); btn.disabled = true;
    const res = await tryApi(() => api(`/api/leads/${l.id}/messages`, { method: 'POST', body: { body: v, note: noteMode } }));
    btn.disabled = false;
    if (res) { draft = ''; inp.value = ''; if (res.mentioned?.length) toast('وصل تنبيه لـ ' + res.mentioned.join(' و ')); await reloadOpen(); }
  };
  const o = q('[data-open]'); if (o) o.onclick = () => openLead(+o.dataset.open);
}

// ---------- views ----------
const V = {};
V.dashboard = () => {
  const L = LEADS, today = dayS(Date.now());
  const tL = L.filter((l) => T(l.created_at) >= today).length;
  const fr = L.filter((l) => l.first_response_min != null);
  const avg = fr.length ? Math.round(fr.reduce((a, l) => a + l.first_response_min, 0) / fr.length) : 0;
  const won = L.filter((l) => l.stage === 'won');
  const late = L.filter(isLate).length;
  const open = TASKS.filter((t) => !t.done);
  const tToday = open.filter((t) => tState(false, t.due_at) === 'today').length, tOver = open.filter((t) => tState(false, t.due_at) === 'over').length;
  const days = [...Array(14)].map((_, i) => { const s = today - (13 - i) * D; return { d: new Date(s), c: L.filter((l) => T(l.created_at) >= s && T(l.created_at) < s + D).length }; });
  const mx = Math.max(...days.map((x) => x.c), 1);
  const bySt = S.stages.map((s) => ({ n: s.n, c: L.filter((l) => l.stage === s.id).length })); const mS = Math.max(...bySt.map((x) => x.c), 1);
  const bySrc = Object.entries(SRC).map(([k, n]) => ({ n, c: L.filter((l) => l.src === k).length })); const mSr = Math.max(...bySrc.map((x) => x.c), 1);
  const rows = (a, m) => a.map((x) => `<div class="row"><span>${esc(x.n)}</span><div class="tr"><i style="width:${(x.c / m) * 100}%"></i></div><b>${x.c}</b></div>`).join('');
  return `<div class="kpis"><div class="kpi"><b>${tL}</b><span>ليدز النهارده</span></div><div class="kpi"><b>${avg} د</b><span>متوسط زمن أول رد</span></div><div class="kpi"><b>${L.length ? ((won.length / L.length) * 100).toFixed(1) : 0}%</b><span>نسبة التحويل لبيع</span></div><div class="kpi hot"><b>${late}</b><span>مستنيين رد (أكتر من ${S.sla} د)</span></div><div class="kpi"><b>${tToday}</b><span>متابعات النهارده</span></div><div class="kpi"><b class="${tOver ? 'warn' : ''}">${tOver}</b><span>متابعات متأخرة</span></div></div>
<div class="grid2"><div class="panel"><h2>الليدز الداخلة يومياً، آخر 14 يوم</h2><div class="bars">${days.map((x, i) => `<div class="${i === 13 ? 'today' : ''}" style="height:${(x.c / mx) * 100}%"><i>${x.c}</i></div>`).join('')}</div><div class="bx">${days.map((x, i) => `<span>${i % 2 ? '' : x.d.getDate()}</span>`).join('')}</div></div>
<div class="panel"><h2>الليدز حسب المرحلة</h2>${rows(bySt, mS)}</div></div>
<div class="grid2"><div class="panel"><h2>أداء البياعين</h2>${agentTable()}</div><div class="panel"><h2>الليدز حسب المصدر</h2>${rows(bySrc, mSr)}</div></div>`;
};
function agentStats() {
  return agents().filter((a) => a.in_pool || LEADS.some((l) => l.agent_id === a.id)).map((a) => {
    const L = LEADS.filter((l) => l.agent_id === a.id); const fr = L.filter((l) => l.first_response_min != null); const won = L.filter((l) => l.stage === 'won');
    return { a, n: L.length, c: fr.length, avg: fr.length ? Math.round(fr.reduce((s, l) => s + l.first_response_min, 0) / fr.length) : '—', won: won.length, rev: won.reduce((s, l) => s + l.value, 0), late: L.filter(isLate).length, cr: L.length ? ((won.length / L.length) * 100).toFixed(1) + '%' : '—' };
  });
}
function agentTable() {
  return `<div class="scroll"><table><thead><tr><th>البياع</th><th class="num">ليدز</th><th class="num">أول رد</th><th class="num">مبيعات</th><th class="num">تحويل</th><th class="num">مستني رد</th></tr></thead><tbody>${agentStats().map((s) => `<tr><td>${esc(s.a.name)}</td><td class="num">${s.n}</td><td class="num">${s.avg}${s.avg === '—' ? '' : ' د'}</td><td class="num">${s.won}</td><td class="num">${s.cr}</td><td class="num${s.late ? ' warn' : ''}">${s.late}</td></tr>`).join('')}</tbody></table></div>`;
}
V.board = () => {
  const L = filtered();
  return filterBar(L.length) + `<div class="board">${S.stages.map((s) => { const c = L.filter((l) => l.stage === s.id); const v = c.reduce((a, l) => a + l.value, 0); return `<div class="col" data-st="${esc(s.id)}"><div class="colh"><span>${esc(s.n)} <small>${c.length}</small></span><small>${v ? v.toLocaleString('ar-EG') : ''}</small></div><div class="cards">${c.slice(0, 300).map(card).join('') || '<p class="note" style="text-align:center">مافيش ليدز</p>'}</div></div>`; }).join('')}</div>`;
};
V.leads = () => {
  const key = { created: 'created_at', name: 'name', stage: 'stage', agent: 'agent_id', value: 'value' }[F.sort] || 'created_at';
  const L = filtered().sort((a, b) => { const x = a[key] ?? '', y = b[key] ?? ''; return (x > y ? 1 : x < y ? -1 : 0) * F.dir; });
  const th = (k, n, c) => `<th data-s="${k}" class="${c || ''}">${n}${F.sort === k ? (F.dir > 0 ? ' ↑' : ' ↓') : ''}</th>`;
  const cardF = S.fields.filter((f) => f.card);
  return filterBar(L.length) + `<div class="filters"><button class="btn pri" id="newLead">+ ليد جديد</button>${isAdmin() ? `<span class="note">توزيع المحدد على:</span><select id="bulkAg">${opt(agents().map((a) => [a.id, a.name]), '', 'اختار بياع')}</select><button class="btn" id="bulkGo">توزيع</button>` : ''}</div>
<div class="scroll"><table class="stack"><thead><tr>${isAdmin() ? '<th><input type="checkbox" id="all" aria-label="تحديد الكل"></th>' : ''}${th('name', 'الاسم')}<th>الرقم</th>${th('stage', 'المرحلة')}${th('agent', 'البياع')}<th>المصدر</th><th>الحملة / الفورم</th>${cardF.map((f) => `<th>${esc(f.n)}</th>`).join('')}<th>المتابعة القادمة</th>${th('value', 'القيمة', 'num')}${th('created', 'تاريخ الإنشاء', 'num')}</tr></thead><tbody>${L.slice(0, 1000).map((l) => `<tr data-id="${l.id}">${isAdmin() ? `<td><input type="checkbox" class="sel" value="${l.id}"></td>` : ''}<td><b>${esc(l.name)}</b>${l.unread ? ` <span class="unread">${l.unread}</span>` : ''}</td><td><bdi dir="ltr">${l.phone ? '+' + esc(l.phone) : '—'}</bdi></td><td>${esc(stName(l.stage))}</td><td>${esc(uName(l.agent_id))}</td><td>${SRC[l.src] || esc(l.src)}</td><td>${esc(l.campaign || l.form || '—')}</td>${cardF.map((f) => `<td>${esc(cfVal(f, (l.cf || {})[f.id])) || '—'}</td>`).join('')}<td>${l.next_task ? `<span class="due ${tState(false, l.next_task.due)}">${fmtDue(T(l.next_task.due))}</span>` : '—'}</td><td class="num">${l.value ? l.value.toLocaleString('ar-EG') : '—'}</td><td class="num">${new Date(T(l.created_at)).toLocaleDateString('ar-EG')}</td></tr>`).join('')}</tbody></table></div>`;
};
V.inbox = () => {
  const L = filtered().filter((l) => l.last_msg_at).sort((a, b) => T(b.last_msg_at) - T(a.last_msg_at));
  if (!curChat && L[0]) { curChat = L[0].id; loadChat(); }
  const l = LD && LD.id === curChat ? LD : null;
  return `<div class="inbox"><div class="convs">${L.slice(0, 400).map((x) => `<div class="conv${x.id === curChat ? ' on' : ''}" data-c="${x.id}"><div class="n"><span>${esc(x.name)}</span><small class="note">${ago(T(x.last_msg_at))}</small></div><p>${x.unread ? `<span class="unread">${x.unread}</span> ` : ''}${x.last_msg_dir === 'out' ? 'أنت: ' : ''}${esc(x.last_msg_text)}</p></div>`).join('') || '<p class="note" style="padding:16px">مافيش محادثات لسه. أول ما رقم واتساب يتربط والرسايل توصل، هتظهر هنا.</p>'}</div>${l ? chatHTML(l, true) : '<p class="note" style="padding:20px">اختار محادثة</p>'}</div>`;
};
async function loadChat() { if (!curChat) return; LD = await tryApi(() => api('/api/leads/' + curChat)); if (view === 'inbox') render(); }
V.tasks = () => {
  const mine = TF.ag === 'me' ? ME.id : +TF.ag;
  const all = TASKS.filter((t) => TF.ag === '' || t.assignee === mine).map((t) => ({ t, s: tState(t.done, t.due_at) }));
  const g = [['over', 'متأخرة'], ['today', 'النهارده'], ['later', 'الجاية']]; if (TF.done) g.push(['done', 'اتعملت']);
  return `<div class="filters"><select id="tfAg"><option value="me"${TF.ag === 'me' ? ' selected' : ''}>متابعاتي</option>${isAdmin() ? `<option value=""${TF.ag === '' ? ' selected' : ''}>كل الفريق</option>${agents().map((a) => `<option value="${a.id}"${String(TF.ag) === String(a.id) ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}` : ''}</select><label><input type="checkbox" id="tfDone"${TF.done ? ' checked' : ''}> اعرض اللي اتعمل</label><span class="count">${all.filter((x) => x.s !== 'done').length} متابعة مفتوحة</span></div>` +
    g.map(([k, n]) => { const a = all.filter((x) => x.s === k).sort((x, y) => T(x.t.due_at) - T(y.t.due_at)); return `<div class="panel"><h2 class="grp">${n} <small class="note">${a.length}</small></h2>${a.map((x) => taskRow(x.t, true)).join('') || '<p class="note">مافيش.</p>'}</div>`; }).join('');
};
V.reports = () => {
  const grp = (key) => uniq(LEADS.map((l) => l[key] || 'بدون')).map((c) => { const L = LEADS.filter((l) => (l[key] || 'بدون') === c); const qn = L.filter((l) => !['new', 'contacted', 'lost'].includes(l.stage)).length; const w = L.filter((l) => l.stage === 'won'); return { c, n: L.length, q: qn, w: w.length, rev: w.reduce((a, l) => a + l.value, 0) }; }).sort((a, b) => b.n - a.n);
  const tbl = (title, rows) => `<div class="panel"><h2>${title}</h2><div class="scroll"><table><thead><tr><th>الاسم</th><th class="num">ليدز</th><th class="num">مؤهل</th><th class="num">% مؤهل</th><th class="num">مبيعات</th><th class="num">% تحويل</th><th class="num">إيراد</th></tr></thead><tbody>${rows.map((x) => `<tr><td>${esc(x.c)}</td><td class="num">${x.n}</td><td class="num">${x.q}</td><td class="num">${((x.q / x.n) * 100).toFixed(0)}%</td><td class="num">${x.w}</td><td class="num">${((x.w / x.n) * 100).toFixed(1)}%</td><td class="num">${x.rev.toLocaleString('ar-EG')}</td></tr>`).join('') || '<tr><td colspan="7" class="note">مافيش بيانات لسه</td></tr>'}</tbody></table></div></div>`;
  return tbl('الحملات: من الليد لحد البيع', grp('campaign')) + tbl('الفورمز', grp('form')) +
    `<div class="panel"><h2>البياعين: السرعة والتحويل والإيراد</h2><div class="scroll"><table><thead><tr><th>البياع</th><th class="num">ليدز</th><th class="num">اتردّ عليهم</th><th class="num">متوسط أول رد</th><th class="num">مبيعات</th><th class="num">تحويل</th><th class="num">إيراد</th></tr></thead><tbody>${agentStats().map((s) => `<tr><td>${esc(s.a.name)}</td><td class="num">${s.n}</td><td class="num">${s.c}</td><td class="num">${s.avg}${s.avg === '—' ? '' : ' د'}</td><td class="num">${s.won}</td><td class="num">${s.cr}</td><td class="num">${s.rev.toLocaleString('ar-EG')}</td></tr>`).join('')}</tbody></table></div></div>`;
};
const RF = () => [['src', 'المصدر'], ['campaign', 'اسم الحملة'], ['form', 'اسم الفورم'], ['adset', 'المجموعة الإعلانية'], ['ad', 'الإعلان'], ...S.fields.map((f) => ['cf:' + f.id, f.n])];
V.settings = () => `<div class="rules">
<div class="panel"><h2>طريقة التوزيع الأساسية</h2><div class="opts">${[['rr', 'بالدور', 'كل ليد للبياع اللي عليه الدور'], ['weighted', 'بالوزن', 'حسب الوزن اللي تحدده لكل بياع'], ['load', 'الأقل ضغطاً', 'للبياع اللي عنده أقل ليدز مفتوحة']].map(([k, n, d]) => `<label class="opt"><input type="radio" name="meth" value="${k}"${S.method === k ? ' checked' : ''}><span><b>${n}</b><small>${d}</small></span></label>`).join('')}</div></div>
<div class="panel"><h2>قواعد التوجيه</h2><p class="note">بتتطبق بالترتيب قبل التوزيع الأساسي. مثال: لو اسم الحملة فيه "TR" يروح للبياع التركي.</p>${S.routes.map((r, i) => `<div class="rule">لو <select data-rf="${i}">${opt(RF(), r.f)}</select><select data-ro="${i}">${opt([['contains', 'فيه'], ['eq', 'بالظبط =']], r.op || 'contains')}</select><input data-rv="${i}" value="${esc(r.v || '')}" placeholder="القيمة" style="min-height:36px;border:1px solid var(--line);border-radius:8px;padding:0 8px;width:150px"> وزّع على <span style="display:flex;gap:8px;flex-wrap:wrap">${agents().filter((a) => a.in_pool).map((a) => `<label><input type="checkbox" data-ra="${i}" value="${a.id}"${(r.a || []).includes(a.id) ? ' checked' : ''}> ${esc(a.name)}</label>`).join('')}</span><button class="btn" data-rd="${i}">حذف</button></div>`).join('') || '<p class="note">مافيش قواعد لسه.</p>'}<button class="btn" id="addRule">+ إضافة قاعدة</button></div>
<div class="panel"><h2>مهلة الرد والواتساب</h2><div class="fld"><span>مهلة أول رد</span><label><input type="number" id="sla" value="${S.sla}" min="1" style="width:80px;min-height:36px;border:1px solid var(--line);border-radius:8px;padding:0 8px"> دقيقة. بعدها الكارت بيتعلّم أحمر ويوصل تنبيه للبياع.</label></div>
<div class="fld"><span>ليد من واتساب</span><label><input type="checkbox" id="waAuto"${S.waAutoCreate ? ' checked' : ''}> أي رقم جديد يبعت على واتساب البياع يتعمله ليد تلقائياً</label></div></div>
<div class="panel"><h2>المراحل</h2>${S.stages.map((s, i) => `<div class="rule"><input data-sn="${i}" value="${esc(s.n)}" style="min-height:36px;border:1px solid var(--line);border-radius:8px;padding:0 8px">${['new', 'won', 'lost'].includes(s.id) ? '<span class="note">مرحلة أساسية</span>' : `<button class="btn" data-sd="${i}">حذف</button>`}</div>`).join('')}<form class="fadd" id="stAdd"><input id="stN" placeholder="اسم مرحلة جديدة" required><button class="btn">إضافة مرحلة</button></form>
<h2 class="sec">التاجز</h2><form class="fadd" id="tagF"><input id="tagsI" value="${esc(S.tags.join('، '))}" style="flex:1"><button class="btn">حفظ التاجز</button></form></div>
<div class="panel"><h2>الحقول المخصصة</h2><div class="scroll"><table class="ftab"><thead><tr><th>اسم الحقل</th><th>النوع</th><th>الاختيارات</th><th>سؤال فورم فيسبوك</th><th>على الكارت</th><th></th></tr></thead><tbody>${S.fields.map((f, i) => `<tr><td><input data-fn="${i}" value="${esc(f.n)}"></td><td>${FT[f.t]}</td><td>${f.t === 'select' ? `<input data-fo="${i}" value="${esc((f.o || []).join('، '))}" style="width:220px">` : '—'}</td><td><input data-fq="${i}" dir="ltr" value="${esc(f.q || '')}" placeholder="field_key" style="width:140px"></td><td><input type="checkbox" data-fc="${i}"${f.card ? ' checked' : ''} aria-label="يظهر على الكارت"></td><td><button class="btn" data-fx="${i}">حذف</button></td></tr>`).join('')}</tbody></table></div>
<form class="fadd" id="fAdd"><input id="nfN" placeholder="اسم الحقل، مثلاً: نوع الخدمة" required><select id="nfT">${Object.entries(FT).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><input id="nfO" placeholder="الاختيارات مفصولة بفاصلة"><input id="nfQ" dir="ltr" placeholder="مفتاح سؤال الفورم (اختياري)"><label><input type="checkbox" id="nfC"> على الكارت</label><button class="btn pri">إضافة حقل</button></form>
<p class="note">مفتاح سؤال الفورم هو اسم السؤال في فورم فيسبوك (زي city أو اسم السؤال المخصص). لو اتكتب، الإجابة بتتملى في الحقل لوحدها.</p></div></div>`;
V.team = () => `<div class="panel"><h2>الفريق</h2><div class="scroll"><table class="ftab"><thead><tr><th>الاسم</th><th>الإيميل</th><th>الصلاحية</th><th>في التوزيع</th><th>الوزن</th><th>اللغة</th><th>واتساب</th><th>نشط</th><th></th></tr></thead><tbody>${USERS.map((u) => { const w = WA.find((x) => x.uid === u.id); return `<tr><td><input data-un="${u.id}" value="${esc(u.name)}"></td><td>${esc(u.email)}</td><td><select data-ur="${u.id}">${opt([['agent', 'بياع'], ['admin', 'مدير']], u.role)}</select></td><td><input type="checkbox" data-up="${u.id}"${u.in_pool ? ' checked' : ''} aria-label="في التوزيع"></td><td><input type="number" min="1" max="10" data-uw="${u.id}" value="${u.weight}" style="width:70px"></td><td><select data-ul="${u.id}">${opt([['ar', 'عربي'], ['tr', 'تركي'], ['en', 'إنجليزي']], u.lang)}</select></td><td>${w?.status === 'open' ? `<span class="ok">متصل</span>` : '<span class="warn">مش متصل</span>'}</td><td><input type="checkbox" data-ua="${u.id}"${u.active ? ' checked' : ''} aria-label="نشط"></td><td><button class="btn" data-upw="${u.id}">باسورد جديد</button></td></tr>`; }).join('')}</tbody></table></div>
<h2 class="sec">إضافة عضو</h2><form class="fadd" id="uAdd"><input id="nuN" placeholder="الاسم" required><input id="nuE" type="email" dir="ltr" placeholder="email@example.com" required><input id="nuP" type="text" dir="ltr" placeholder="باسورد (8 حروف أو أكتر)" required minlength="8"><select id="nuR">${opt([['agent', 'بياع'], ['admin', 'مدير']], 'agent')}</select><select id="nuL">${opt([['ar', 'عربي'], ['tr', 'تركي'], ['en', 'إنجليزي']], 'ar')}</select><button class="btn pri">إضافة</button></form>
<p class="note">المدير بيشوف كل الليدز ومابيدخلش في التوزيع. البياع بيشوف الليدز بتاعته بس.</p></div>`;
function waBlock(u) {
  const w = WA.find((x) => x.uid === u.id) || { status: 'disconnected' };
  const me = u.id === ME.id;
  const st = { open: `<span class="ok">متصل${w.me ? ': <bdi dir="ltr">+' + esc(w.me) + '</bdi>' : ''}</span>`, qr: '<span>امسح الكود من الموبايل</span>', connecting: '<span class="note">بيتصل...</span>', reconnecting: '<span class="note">بيتصل...</span>', disconnected: '<span class="warn">مش متصل</span>' }[w.status] || esc(w.status);
  return `<div class="panel"><h2>${me ? 'رقم الواتساب بتاعي' : 'واتساب ' + esc(u.name)}</h2><p>${st}</p>${w.error ? `<p class="warn">${esc(w.error)}</p>` : ''}
${w.status === 'qr' && w.qr ? `<img class="qr" src="${esc(w.qr)}" alt="كود QR لربط واتساب"><ol class="note"><li>افتح واتساب على الموبايل</li><li>الإعدادات ثم الأجهزة المرتبطة</li><li>ربط جهاز، وامسح الكود ده</li></ol>` : ''}
${w.status === 'open' ? `<button class="btn" data-wl="${u.id}">فصل الرقم</button>` : w.status === 'disconnected' ? `<button class="btn pri" data-wc="${u.id}">ربط واتساب</button>` : ''}</div>`;
}
V.integrations = () => {
  const fb = S.fb || {};
  return `<div class="integ">${waBlock(ME)}${isAdmin() ? USERS.filter((u) => u.id !== ME.id && u.active).map(waBlock).join('') : ''}</div>
<p class="note">الواتساب هنا للقراءة والرد على العملاء واحد واحد. مافيش إرسال جماعي، وفيه حد أقصى 20 رسالة في الدقيقة لكل رقم. الرسايل اللي البياع بيبعتها من الموبايل بتظهر هنا كمان.</p>
<p><button class="btn" id="notifP">تفعيل إشعارات المتصفح</button></p>
${isAdmin() ? `<div class="panel"><h2>فورمز فيسبوك</h2>${fb.enabled ? `<p class="ok">متصل بصفحة ${esc(fb.pageName || fb.pageId)}</p>` : '<p class="warn">مش متصل</p>'}
${fb.lastPoll ? `<p class="note">آخر سحب: ${new Date(fb.lastPoll).toLocaleString('ar-EG')}${fb.lastImport ? ` · آخر ليدز دخلت: ${fb.lastImport.count} (${new Date(fb.lastImport.at).toLocaleString('ar-EG')})` : ''}</p>` : ''}
${fb.lastError ? `<p class="warn">خطأ: ${esc(fb.lastError)}</p>` : ''}
<form class="fadd" id="fbF"><input id="fbPage" dir="ltr" placeholder="Page ID" value="${esc(fb.pageId || '')}" required><input id="fbTok" type="password" dir="ltr" placeholder="${fb.token ? 'التوكن محفوظ، اكتب جديد للتغيير' : 'Page Access Token'}" style="flex:1;min-width:220px"><select id="fbBack">${opt([['0', 'من دلوقتي بس'], ['7', 'اسحب آخر 7 أيام'], ['30', 'اسحب آخر 30 يوم'], ['90', 'اسحب آخر 90 يوم']], '0')}</select><button class="btn pri">ربط وسحب الليدز</button></form>
${fb.enabled ? '<p><button class="btn" id="fbPoll">اسحب دلوقتي</button> <button class="btn" id="fbOff">إيقاف</button></p>' : ''}
${FBF ? `<h2 class="sec">الفورمز على الصفحة</h2>${FBF.map((f) => `<div class="fld"><span>${esc(f.status)}</span><span>${esc(f.name)} <small class="note">(${f.leads_count ?? '—'} ليد)</small></span></div>`).join('')}` : ''}
<details><summary>إزاي أجيب Page ID والتوكن</summary><ol class="note"><li>من Business Manager: الإعدادات ← System Users ← اعمل System User بصلاحية Admin.</li><li>ضيفله صفحة مرسى الأعمال كأصل (Asset) بصلاحية كاملة، وضيفله التطبيق بتاعك.</li><li>Generate Token واختار الصلاحيات: leads_retrieval, pages_show_list, pages_read_engagement, pages_manage_ads, pages_manage_metadata, ads_read.</li><li>Page ID تلاقيه في إعدادات الصفحة ← About / Page transparency.</li><li>System User token بيطلع User token: السيستم بيستخدمه مباشرة، أو استخدم Page token من /me/accounts.</li></ol></details></div>` : ''}`;
};
const TT = { dashboard: 'لوحة التحكم', board: 'بورد الليدز', leads: 'كل الليدز', inbox: 'محادثات واتساب', tasks: 'المتابعات', reports: 'التقارير', settings: 'التوزيع والإعدادات', team: 'الفريق', integrations: 'الربط' };
const ADMIN_ONLY = ['settings', 'team'];

// ---------- lead modal ----------
async function openLead(id) {
  openId = id; draft = ''; noteMode = false;
  const d = await tryApi(() => api('/api/leads/' + id));
  if (!d) { openId = null; return; }
  LD = d; drawLead(); $('modal').classList.add('open');
}
async function reloadOpen() {
  if (openId) { const d = await tryApi(() => api('/api/leads/' + openId)); if (d) { LD = d; keepFocus(drawLead); } }
  else if (view === 'inbox' && curChat) { const d = await tryApi(() => api('/api/leads/' + curChat)); if (d) { LD = d; render(); } }
  refreshSoon();
}
function drawLead() {
  const l = LD;
  $('sheet').innerHTML = chatHTML(l, false) + `<div class="det"><div style="display:flex;justify-content:space-between;align-items:start"><div><h3>${esc(l.name)}</h3><span class="note">${SRC[l.src] || esc(l.src)}${l.form ? ' · ' + esc(l.form) : ''}${l.campaign ? ' · ' + esc(l.campaign) : ''}</span></div><button class="x" id="cls" aria-label="إغلاق">×</button></div>
<div class="fld"><span>الاسم</span><input id="dName" value="${esc(l.name)}"></div>
<div class="fld"><span>الرقم</span><input id="dPhone" dir="ltr" value="${esc(l.phone || '')}"></div>
${l.email ? `<div class="fld"><span>الإيميل</span><bdi dir="ltr">${esc(l.email)}</bdi></div>` : ''}
${l.adset || l.ad ? `<div class="fld"><span>الإعلان</span><span class="note">${esc(l.adset || '')}${l.ad ? ' · ' + esc(l.ad) : ''}</span></div>` : ''}
<div class="fld"><span>المرحلة</span><select id="dSt">${S.stages.map((s) => `<option value="${esc(s.id)}"${s.id === l.stage ? ' selected' : ''}>${esc(s.n)}</option>`).join('')}</select></div>
<div class="fld"><span>البياع</span><select id="dAg">${opt(agents().map((a) => [a.id, a.name]), l.agent_id, l.agent_id ? null : 'غير موزع')}</select></div>
<div class="fld"><span>القيمة</span><input type="number" id="dVal" value="${l.value || ''}"></div>
<div class="fld"><span>التاجز</span><span style="display:flex;flex-wrap:wrap;gap:6px">${S.tags.map((t) => `<label class="tag"><input type="checkbox" data-tg="${esc(t)}"${(l.tags || []).includes(t) ? ' checked' : ''}> ${esc(t)}</label>`).join('')}</span></div>
<div class="fld"><span>ملاحظات</span><textarea id="dNote">${esc(l.notes)}</textarea></div>
<h2 class="sec">المهام والمتابعات</h2>${l.tasks.length ? l.tasks.map((t) => taskRow(t, false)).join('') : '<p class="note">مافيش متابعات على الليد ده.</p>'}
<form class="tadd" id="tAdd"><input id="tX" placeholder="مثلاً: كلّمه يأكد الميعاد" required><select id="tA">${opt(agents().map((a) => [a.id, a.name]), l.agent_id || ME.id)}</select><input type="datetime-local" id="tD" value="${dtLocal(Date.now() + H)}" required><button class="btn pri">إضافة متابعة</button></form>
<div class="filters" style="margin-top:6px"><span class="note">بسرعة:</span>${[['بعد ساعة', 'h'], ['بكرة 10 الصبح', 'tm'], ['بعد 3 أيام', 'd3']].map(([n, v]) => `<button type="button" class="btn" data-qd="${v}">${n}</button>`).join('')}</div>
${S.fields.length ? `<h2 class="sec">بيانات إضافية</h2>${S.fields.map((f) => `<div class="fld"><span>${esc(f.n)}</span>${f.t === 'select' ? `<select data-cf="${esc(f.id)}">${opt((f.o || []).map((x) => [x, x]), (l.cf || {})[f.id] || '', '—')}</select>` : `<input data-cf="${esc(f.id)}" type="${f.t === 'number' ? 'number' : f.t === 'date' ? 'date' : 'text'}" value="${esc((l.cf || {})[f.id] ?? '')}">`}</div>`).join('')}` : ''}
<h2 class="sec">سجل النشاط</h2>${l.activity.map((g) => `<div class="log">${esc(g.text)}${g.user_id ? ' · ' + esc(uName(g.user_id)) : ''}<br><small>${new Date(T(g.created_at)).toLocaleString('ar-EG')}</small></div>`).join('')}
${isAdmin() ? '<p style="margin-top:20px"><button class="btn" id="dDel">حذف الليد</button></p>' : ''}</div>`;
  const sh = $('sheet');
  bindChat(sh, l, drawLead); bindTasks(sh);
  $('cls').onclick = closeLead;
  const patch = async (body, msg) => { await tryApi(() => api('/api/leads/' + l.id, { method: 'PATCH', body }), msg); reloadOpen(); };
  $('dSt').onchange = (e) => patch({ stage: e.target.value });
  $('dAg').onchange = (e) => patch({ agent_id: +e.target.value }, 'اتحول الليد');
  $('dVal').onchange = (e) => patch({ value: +e.target.value || 0 });
  $('dName').onchange = (e) => patch({ name: e.target.value });
  $('dPhone').onchange = (e) => patch({ phone: e.target.value });
  $('dNote').onchange = (e) => patch({ notes: e.target.value }, 'اتحفظت الملاحظات');
  sh.querySelectorAll('[data-tg]').forEach((c) => (c.onchange = () => { const t = c.dataset.tg; const tags = c.checked ? [...(l.tags || []), t] : (l.tags || []).filter((x) => x !== t); patch({ tags }); }));
  sh.querySelectorAll('[data-cf]').forEach((e) => (e.onchange = () => patch({ cf: { [e.dataset.cf]: e.value } })));
  sh.querySelectorAll('[data-qd]').forEach((b) => (b.onclick = () => { const d = new Date(); if (b.dataset.qd === 'h') d.setTime(Date.now() + H); else if (b.dataset.qd === 'tm') { d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); } else { d.setDate(d.getDate() + 3); d.setHours(11, 0, 0, 0); } $('tD').value = dtLocal(d.getTime()); }));
  $('tAdd').onsubmit = async (e) => { e.preventDefault(); const r = await tryApi(() => api(`/api/leads/${l.id}/tasks`, { method: 'POST', body: { text: $('tX').value.trim(), due: new Date($('tD').value).toISOString(), assignee: +$('tA').value } }), 'اتضافت المتابعة، والتذكير هيوصل في ميعادها'); if (r) reloadOpen(); };
  const del = $('dDel'); if (del) del.onclick = async () => { if (del.dataset.c) { await tryApi(() => api('/api/leads/' + l.id, { method: 'DELETE' }), 'اتحذف الليد'); closeLead(); } else { del.dataset.c = 1; del.textContent = 'متأكد؟ اضغط تاني للحذف'; } };
}
function closeLead() { $('modal').classList.remove('open'); openId = null; if (view !== 'inbox') LD = null; render(); }
$('modal').onclick = (e) => { if (e.target.id === 'modal') closeLead(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openId) closeLead(); });

function newLeadForm() {
  $('sheet').innerHTML = `<div class="det" style="grid-column:1/-1;border:0;max-width:520px;margin:0 auto;width:100%"><div style="display:flex;justify-content:space-between"><h3>ليد جديد</h3><button class="x" id="cls" aria-label="إغلاق">×</button></div>
<form id="nlF"><div class="fld"><span>الاسم</span><input id="nlN" required></div><div class="fld"><span>رقم الواتساب</span><input id="nlP" dir="ltr" placeholder="+90 5xx xxx xx xx"></div><div class="fld"><span>الإيميل</span><input id="nlE" dir="ltr" type="email"></div>
${isAdmin() ? `<div class="fld"><span>البياع</span><select id="nlA">${opt(agents().filter((a) => a.in_pool).map((a) => [a.id, a.name]), '', 'توزيع تلقائي')}</select></div>` : ''}
<button class="btn pri" style="margin-top:10px">إضافة</button></form></div>`;
  $('modal').classList.add('open'); openId = -1;
  $('cls').onclick = closeLead;
  $('nlF').onsubmit = async (e) => { e.preventDefault(); const r = await tryApi(() => api('/api/leads', { method: 'POST', body: { name: $('nlN').value, phone: $('nlP').value, email: $('nlE').value, agent_id: $('nlA')?.value || null } }), 'اتضاف الليد'); if (r) { await refresh(); openLead(r.id); } };
}

// ---------- render ----------
function renderTop() {
  $('meName').textContent = ME.name;
  document.querySelectorAll('[data-admin]').forEach((a) => (a.style.display = isAdmin() ? '' : 'none'));
  const u = NOTIFS.filter((n) => !n.read).length;
  $('bellN').textContent = u || ''; $('bellN').style.display = u ? '' : 'none';
  $('bellP').innerHTML = (u ? '<button class="btn" id="readAll" style="margin:8px">تعليم الكل كمقروء</button>' : '') + (NOTIFS.length ? NOTIFS.map((n) => `<div class="ntf${n.read ? '' : ' unr'}" data-nl="${n.lead_id || ''}" data-ni="${n.id}">${fmtNote(n.text)}<small>${ago(T(n.created_at))}</small></div>`).join('') : '<p class="note" style="padding:12px">مافيش تنبيهات.</p>');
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
  v.querySelectorAll('.card,tbody tr[data-id]').forEach((c) => c.addEventListener('click', (e) => { if (e.target.matches('input')) return; openLead(+c.dataset.id); }));
  v.querySelectorAll('.card').forEach((c) => (c.ondragstart = (e) => e.dataTransfer.setData('text', c.dataset.id)));
  v.querySelectorAll('.col').forEach((c) => {
    c.ondragover = (e) => { e.preventDefault(); c.classList.add('drop'); };
    c.ondragleave = () => c.classList.remove('drop');
    c.ondrop = async (e) => { e.preventDefault(); const l = LEADS.find((x) => x.id == e.dataTransfer.getData('text')); if (l && l.stage !== c.dataset.st) { l.stage = c.dataset.st; render(); await tryApi(() => api('/api/leads/' + l.id, { method: 'PATCH', body: { stage: l.stage } }), `${l.name} ← ${stName(l.stage)}`); refreshSoon(); } else render(); };
  });
  v.querySelectorAll('th[data-s]').forEach((t) => (t.onclick = () => { F.dir = F.sort === t.dataset.s ? -F.dir : 1; F.sort = t.dataset.s; render(); }));
  if ($('all')) $('all').onchange = (e) => v.querySelectorAll('.sel').forEach((s) => (s.checked = e.target.checked));
  if ($('newLead')) $('newLead').onclick = newLeadForm;
  if ($('bulkGo')) $('bulkGo').onclick = async () => { const a = +$('bulkAg').value; const ids = [...v.querySelectorAll('.sel:checked')].map((s) => +s.value); if (!a || !ids.length) return toast('اختار ليدز وبياع الأول', true); await tryApi(() => api('/api/leads/bulk-assign', { method: 'POST', body: { ids, agent_id: a } }), `اتوزع ${ids.length} ليد`); refresh(); };
  v.querySelectorAll('.conv').forEach((c) => (c.onclick = () => { curChat = +c.dataset.c; draft = ''; LD = null; render(); loadChat(); }));
  if (view === 'inbox' && LD && LD.id === curChat) bindChat(v, LD, render);
  if (view === 'tasks') { bindTasks(v); $('tfAg').onchange = (e) => { TF.ag = e.target.value; render(); }; $('tfDone').onchange = (e) => { TF.done = e.target.checked; render(); }; }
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
  v.querySelectorAll('[data-sn]').forEach((c) => (c.onchange = () => { const st = structuredClone(S.stages); st[+c.dataset.sn].n = c.value.trim() || st[+c.dataset.sn].n; saveSettings({ stages: st }); }));
  v.querySelectorAll('[data-sd]').forEach((c) => (c.onclick = () => { const st = structuredClone(S.stages); const [x] = st.splice(+c.dataset.sd, 1); if (LEADS.some((l) => l.stage === x.id)) return toast('فيه ليدز في المرحلة دي، انقلهم الأول', true); saveSettings({ stages: st }); }));
  $('stAdd').onsubmit = (e) => { e.preventDefault(); const st = structuredClone(S.stages); const i = st.findIndex((s) => s.id === 'won'); st.splice(i, 0, { id: 's' + Date.now().toString(36), n: $('stN').value.trim() }); saveSettings({ stages: st }); };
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
    const td = b.parentElement; td.innerHTML = `<form class="pwf" style="display:flex;gap:6px"><input dir="ltr" minlength="8" required placeholder="باسورد جديد" style="width:150px"><button class="btn">حفظ</button></form>`;
    td.querySelector('form').onsubmit = (e) => { e.preventDefault(); pu(b.dataset.upw, { password: td.querySelector('input').value }, 'اتغير الباسورد'); };
  }));
  $('uAdd').onsubmit = async (e) => { e.preventDefault(); const r = await tryApi(() => api('/api/users', { method: 'POST', body: { name: $('nuN').value.trim(), email: $('nuE').value.trim(), password: $('nuP').value, role: $('nuR').value, lang: $('nuL').value } }), 'اتضاف العضو'); if (r) refresh(); };
}
function bindInteg(v) {
  v.querySelectorAll('[data-wc]').forEach((b) => (b.onclick = async () => { b.disabled = true; b.textContent = 'بيجهز الكود...'; const r = await tryApi(() => api('/api/wa/connect', { method: 'POST', body: { uid: +b.dataset.wc } })); if (r) setWA(r); }));
  v.querySelectorAll('[data-wl]').forEach((b) => (b.onclick = async () => { if (!b.dataset.c) { b.dataset.c = 1; b.textContent = 'متأكد؟ اضغط تاني'; return; } await tryApi(() => api('/api/wa/logout', { method: 'POST', body: { uid: +b.dataset.wl } }), 'اتفصل الرقم'); }));
  $('notifP').onclick = async () => { if (!('Notification' in window)) return toast('المتصفح مش بيدعم الإشعارات', true); const p = await Notification.requestPermission(); toast(p === 'granted' ? 'الإشعارات اتفعلت' : 'الإشعارات مش متفعلة', p !== 'granted'); };
  const f = $('fbF');
  if (f) f.onsubmit = async (e) => { e.preventDefault(); const b = f.querySelector('button'); b.disabled = true; b.textContent = 'بيتأكد...'; const r = await tryApi(() => api('/api/fb/connect', { method: 'POST', body: { pageId: $('fbPage').value.trim(), token: $('fbTok').value.trim(), backfillDays: +$('fbBack').value } }), 'اتربطت الصفحة، والليدز بتتسحب'); if (r) FBF = r.forms; await refresh(); };
  if ($('fbPoll')) $('fbPoll').onclick = async () => { await tryApi(() => api('/api/fb/poll', { method: 'POST' }), 'اتسحب'); refresh(); };
  if ($('fbOff')) $('fbOff').onclick = async () => { await tryApi(() => api('/api/fb/disable', { method: 'POST' }), 'اتوقف السحب'); refresh(); };
  if (isAdmin() && S.fb?.enabled && !FBF) api('/api/fb/forms').then((r) => { FBF = r.forms || []; if (view === 'integrations') render(); }).catch(() => {});
}
function setWA(w) { const i = WA.findIndex((x) => x.uid === w.uid); if (i >= 0) WA[i] = w; else WA.push(w); if (view === 'integrations' || view === 'team') render(); }

// ---------- data ----------
async function refresh() {
  const b = await api('/api/bootstrap');
  ME = b.me; USERS = b.users; S = b.settings; LEADS = b.leads.map((l) => ({ ...l, value: Number(l.value) || 0 })); NOTIFS = b.notifs;
  [TASKS, WA] = await Promise.all([api('/api/tasks'), api('/api/wa')]);
  render();
}
let rT = null;
function refreshSoon() { clearTimeout(rT); rT = setTimeout(async () => { try { LEADS = (await api('/api/leads')).map((l) => ({ ...l, value: Number(l.value) || 0 })); TASKS = await api('/api/tasks'); if (!openId || openId > 0) render(); } catch {} }, 400); }
function notifyBrowser(title, body, leadId) {
  try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted') { const n = new Notification(title, { body }); n.onclick = () => { window.focus(); if (leadId) openLead(leadId); }; } } catch {}
}
function live() {
  if (es) es.close();
  es = new EventSource('/api/events');
  es.addEventListener('lead', (e) => { const d = JSON.parse(e.data); refreshSoon(); if ((openId && openId === d.id) || (view === 'inbox' && curChat === d.id && !openId)) reloadOpen(); });
  es.addEventListener('notif', (e) => { const n = JSON.parse(e.data); NOTIFS.unshift(n); renderTop(); toast(n.text); notifyBrowser('مرسى الأعمال CRM', n.text, n.lead_id); });
  es.addEventListener('msg', (e) => { const d = JSON.parse(e.data); if (openId !== d.lead) toast(`رسالة من ${d.name}: ${d.text}`); notifyBrowser(d.name, d.text, d.lead); });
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
const route = () => { const h = location.hash.slice(1); view = TT[h] ? h : (isAdmin() ? 'dashboard' : 'board'); if (view !== 'inbox') curChat = curChat; render(); };
window.addEventListener('hashchange', route);
setInterval(() => { if (ME && !openId) render(); }, 60000); // keep "ago" labels and SLA colours fresh
start().catch(() => showLogin());
}
