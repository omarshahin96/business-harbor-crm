// Lead card: header + pipeline bar, details column, tabs (all / WhatsApp / notes / tasks / log), and the lead dialogs
let openId = null, LD = null, lpTab = 'all', comp = 'wa', draft = '', navList = [], lpMenu = false, editNote = null;

async function openLead(id, list) {
  if (list && list.length) navList = list;
  if (openId !== id) { comp = 'wa'; draft = ''; editNote = null; if (lpTab === 'log') lpTab = 'all'; }
  openId = id; lpMenu = false;
  const d = await tryApi(() => api('/api/leads/' + id));
  if (!d || openId !== id) { if (!d) closeLead(); return; }
  LD = normL(d); drawLead();
  $('lp').classList.add('open'); $('scrim').classList.add('open');
  if (location.hash.indexOf('lead=') < 0) history.replaceState(null, '', location.hash.split('?')[0] + '?lead=' + id);
}
function closeLead() {
  openId = null; LD = null; lpMenu = false; $('lp').classList.remove('open');
  if (!$('fpanel').classList.contains('open')) $('scrim').classList.remove('open');
  if (location.hash.includes('lead=')) history.replaceState(null, '', location.hash.split('?')[0]);
  if (ME) refreshSoon();
}
async function reloadOpen() {
  if (openId) { const d = await tryApi(() => api('/api/leads/' + openId)); if (d && openId === d.id) { LD = normL(d); keepFocus(drawLead); } }
  if (view === 'inbox' && IB.cur) { const d = await tryApi(() => api('/api/leads/' + IB.cur)); if (d && IB.cur === d.id) { IB.CD = normL(d); keepFocus(render); } }
  refreshSoon();
}
function nextStage(l) {
  if (isClosed(l)) return null;
  const os = openStages(), i = os.findIndex((s) => s.id === l.stage);
  return os.slice(i + 1).find((s) => s.id !== 'noans') || stO(firstOf('won'));
}

// ---------- the panel ----------
function drawLead() {
  const l = LD, k = kind(l.stage), el = $('lp');
  const i = navList.indexOf(l.id), nx = nextStage(l);
  const os = openStages(), ci = os.findIndex((s) => s.id === l.stage);
  const notes = (l.messages || []).filter((m) => m.dir === 'nt'), openT = (l.tasks || []).filter((t) => !t.done);
  el.innerHTML = `<div class="lph"><div class="r1">
${avatar(l.name, undefined, 'lg')}
<div class="nm"><h2><span dir="auto">${esc(l.name)}</span>${stTag(l.stage)}${l.close_reason ? `<span class="tag ${k === 'lost' ? 'bad' : 'o'}">${esc(l.close_reason)}</span>` : ''}${(l.tags || []).map((t) => `<span class="tag sec">${esc(t)}</span>`).join('')}</h2>
<div class="meta">${l.phone ? `<a data-copy="+${esc(l.phone)}" title="نسخ الرقم">${ico('phone', 's')}${phoneH(l.phone)}</a><a href="${waLink(l.phone)}" target="_blank" rel="noopener">${ico('wa', 's')}واتساب</a>` : '<span>بدون رقم</span>'}${l.email ? `<a href="mailto:${esc(l.email)}">${ico('mail', 's')}<bdi dir="ltr">${esc(l.email)}</bdi></a>` : ''}<span>${esc(SRC[l.src] || l.src)}${l.campaign ? ' · ' + esc(l.campaign) : ''}</span><span>${avatar(uName(l.agent_id), l.agent_id, 'sm')} ${esc(uName(l.agent_id))}</span><span>دخل ${dt(l.created_at)}</span></div></div>
<div class="acts">
${k === 'open' ? `<button class="btn" id="lpCall">${ico('phone', 's')}اتصلت${l.attempts ? ` <span class="k">${l.attempts}/3</span>` : ''}</button>` : ''}
<button class="btn" id="lpTask">${ico('clock', 's')}متابعة</button>
${nx ? `<button class="btn ${kind(nx.id) === 'won' ? 'good' : 'pri'}" id="lpNext">${kind(nx.id) === 'won' ? 'تم التعاقد' : 'نقل لـ ' + esc(nx.n)}</button>` : ''}
<div class="popw"><button class="ib" id="lpMenuB" aria-label="إجراءات تانية">${ico('dots')}</button>${lpMenu ? `<div class="pop end">
${k !== 'open' ? `<button class="mi" data-go="${esc(os[1]?.id || 'new')}">إعادة فتح الكارت</button><hr>` : ''}
<button class="mi" id="lpCopyLink">${ico('link', 's')}نسخ لينك الكارت</button>
${isAdmin() ? `<hr><button class="mi danger" id="lpDel">${ico('trash', 's')}حذف الليد نهائياً</button>` : ''}</div>` : ''}</div>
<button class="ib" id="lpPrev" aria-label="الليد اللي قبله" ${i <= 0 ? 'disabled' : ''}>${ico('right')}</button><button class="ib" id="lpNextL" aria-label="الليد اللي بعده" ${i < 0 || i >= navList.length - 1 ? 'disabled' : ''}>${ico('left')}</button>
<button class="x" id="lpX" aria-label="إغلاق">×</button></div></div>
<div class="pipe">${os.map((s, j) => `<button data-go="${esc(s.id)}" class="${s.id === l.stage ? 'cur' : k === 'open' && j < ci ? 'done' : ''}" title="${esc(s.sla || s.n)}">${esc(s.n)}</button>`).join('')}<span class="sepx"></span>
${closedStages().map((s) => `<button data-go="${esc(s.id)}" class="end ${s.k}${s.id === l.stage ? ' cur' : ''}">${esc(s.n)}</button>`).join('')}</div></div>
${l.escalated && !isClosed(l) ? `<div class="escbar">${ico('flag', 's')}<b>3 محاولات من غير رد من 48 ساعة.</b> ${isAdmin() ? `حوّله لـ <select id="escA" style="height:30px">${opt(agents().filter((a) => a.id !== l.agent_id && a.in_pool).map((a) => [a.id, a.name]), '')}</select><button class="btn sm" id="escGo">تحويل (Round 2)</button>` : 'الإدارة وصلها تنبيه.'}</div>` : ''}
<div class="lpb"><div class="lpd">${detailsHTML(l)}</div>
<div class="lpm"><div class="tabs" role="tablist">${[['all', 'كل النشاط'], ['wa', 'واتساب'], ['notes', `ملاحظات${notes.length ? ` <span class="tag">${notes.length}</span>` : ''}`], ['tasks', `تاسكات${openT.length ? ` <span class="tag ${openT.some((t) => tState(false, t.due_at) === 'over') ? 'bad' : 'pri'}">${openT.length}</span>` : ''}`], ['log', 'السجل']].map(([kk, n]) => `<button role="tab" data-lt="${kk}" aria-selected="${lpTab === kk}">${n}</button>`).join('')}</div>
${tabBody(l, 'l')}</div></div>`;
  bindLead(el, l);
}

function detailsHTML(l) {
  const cf = l.cf || {};
  const fIn = (f) => {
    const v = cf[f.id] ?? '';
    if (f.t === 'select') return `<select data-cf="${esc(f.id)}">${opt((f.o || []).map((x) => [x, x]), v, '—')}</select>`;
    if (f.t === 'multi') { const sel = cfList(v); return `<div class="ms">${(f.o || []).map((x) => `<label><input type="checkbox" data-cfm="${esc(f.id)}" value="${esc(x)}"${sel.includes(x) ? ' checked' : ''}>${esc(x)}</label>`).join('')}</div>`; }
    if (f.t === 'bool') return `<select data-cf="${esc(f.id)}">${opt([['true', 'نعم'], ['false', 'لا']], v === true ? 'true' : v === false ? 'false' : v, '—')}</select>`;
    if (f.t === 'longtext') return `<textarea data-cf="${esc(f.id)}" dir="auto" placeholder="—">${esc(v)}</textarea>`;
    const ty = { number: 'number', money: 'number', date: 'date', url: 'url', phone: 'tel' }[f.t] || 'text';
    return `<input data-cf="${esc(f.id)}" type="${ty}" value="${esc(v)}" placeholder="—" dir="${ty === 'url' || ty === 'tel' ? 'ltr' : 'auto'}">`;
  };
  const ans = Object.entries(l.answers || {});
  const journey = [['دخل', l.created_at], ['أول تواصل', l.reached?.contacted], ...S.stages.filter((s) => s.id !== 'new').map((s) => [s.n, l.reached?.[s.id]])].filter((x) => x[1]);
  return `<div class="sec"><h4>البيانات</h4><div class="fl">
<span>الاسم</span><input data-lf="name" value="${esc(l.name)}" dir="auto">
<span>الرقم</span><input data-lf="phone" dir="ltr" value="${esc(l.phone || '')}" placeholder="—">
<span>الإيميل</span><input data-lf="email" dir="ltr" type="email" value="${esc(l.email || '')}" placeholder="—">
<span>البياع</span>${isAdmin() ? `<select data-lf="agent_id">${opt(agents().map((a) => [a.id, a.name]), l.agent_id, l.agent_id ? null : 'غير موزع')}</select>` : `<span class="ro">${esc(uName(l.agent_id))}</span>`}
<span>القيمة</span><input data-lf="value" type="number" value="${l.value || ''}" placeholder="—">
</div></div>
${S.fields.length ? `<div class="sec"><h4>الحقول${isAdmin() ? `<a class="act xs" href="#settings?tab=fields">تعديل الحقول</a>` : ''}</h4><div class="fl">${S.fields.map((f) => `<span>${esc(f.n)}</span>${fIn(f)}`).join('')}</div></div>` : ''}
<div class="sec"><h4>الوسوم</h4><div class="tagp">${S.tags.map((t) => `<label><input type="checkbox" data-tg="${esc(t)}"${(l.tags || []).includes(t) ? ' checked' : ''}>${esc(t)}</label>`).join('') || '<span class="sm faint">مفيش وسوم. ضيفها من الإعدادات.</span>'}</div></div>
${ans.length ? `<div class="sec"><h4>${ico('fb', 's')}إجابات الفورم</h4><div class="kv">${ans.map(([k, v]) => `<span>${esc(k.replace(/_/g, ' '))}</span><b dir="auto">${esc(v)}</b>`).join('')}</div></div>` : ''}
<div class="sec"><h4>المصدر</h4><div class="kv"><span>المصدر</span><b>${esc(SRC[l.src] || l.src)}</b>${[['campaign', 'الحملة'], ['adset', 'المجموعة'], ['ad', 'الإعلان'], ['form', 'الفورم']].filter(([kk]) => l[kk]).map(([kk, n]) => `<span>${n}</span><b dir="auto">${esc(l[kk])}</b>`).join('')}<span>البياع الأول</span><b>${esc(uName(l.first_agent || l.agent_id))}${l.first_agent && l.first_agent !== l.agent_id ? ' <span class="tag sec">Round 2</span>' : ''}</b></div></div>
<div class="sec"><h4>رحلة الليد</h4><div class="kv"><span>محاولات الاتصال</span><b><span class="num">${l.attempts || 0}</span> من 3</b><span>وقت أول رد</span><b>${l.first_response_min != null ? l.first_response_min + ' دقيقة' : '—'}</b>${journey.map(([n, t]) => `<span>${esc(n)}</span><b>${dt(t)}</b>`).join('')}${l.won_at ? `<span>تاريخ التعاقد</span><b>${dt(l.won_at)}</b>` : ''}</div></div>`;
}

// ---------- feed / tabs ----------
function noteHTML(m) {
  const mine = m.by_user === ME.id || isAdmin();
  if (editNote === m.id) return `<div class="note"><form data-nedit="${m.id}"><textarea id="ne${m.id}" dir="auto">${esc(m.body)}</textarea><div class="row" style="margin-top:6px"><button class="btn sm pri">حفظ</button><button type="button" class="btn sm" data-ncancel>إلغاء</button></div></form></div>`;
  return `<div class="note${m.pinned ? ' pin' : ''}"><div class="nh">${avatar(m.by_user ? uName(m.by_user) : 'النظام', m.by_user || 0, 'sm')}<b>${m.by_user ? esc(uName(m.by_user)) : 'النظام'}</b><span>${dt(m.created_at)}${m.edited_at ? ' · اتعدلت' : ''}</span>${m.pinned ? `<span class="tag warn">${ico('pin', 's')}متثبتة</span>` : ''}
<span class="acts"><button data-npin="${m.id}" title="${m.pinned ? 'إلغاء التثبيت' : 'تثبيت فوق'}">${ico('pin', 's')}</button>${mine ? `<button data-nedit2="${m.id}" title="تعديل">${ico('edit', 's')}</button><button data-ndel="${m.id}" title="حذف">${ico('trash', 's')}</button>` : ''}</span></div><div class="bx" dir="auto">${fmtNote(m.body)}</div></div>`;
}
function msgHTML(m) {
  if (m.dir === 'nt') return noteHTML(m);
  if (m.dir === 'sys') return `<div class="msg sys" dir="auto">${esc(m.body)}<time>${dt(m.created_at)}</time></div>`;
  return `<div class="msg ${m.dir}" dir="auto">${esc(m.body)}<time>${hm(T(m.created_at))}${m.dir === 'out' && m.by_user ? ' · ' + esc(uName(m.by_user)) : ''}</time></div>`;
}
function evtHTML(a) {
  if (a.text.startsWith('اتصال:')) { const no = a.text.includes('مردش'); return `<div class="callc${no ? ' no' : ''}"><span class="ic">${ico('phone', 's')}</span><div><b>${esc(a.text.replace('اتصال: ', ''))}</b><div class="xs muted">${a.user_id ? esc(uName(a.user_id)) + ' · ' : ''}${dt(a.created_at)}</div></div></div>`; }
  return `<div class="evt">${esc(a.text)}${a.user_id ? ' · ' + esc(uName(a.user_id)) : ''} · ${hm(T(a.created_at))}</div>`;
}
function feedItems(l, what) {
  let items = [];
  const M = l.messages || [];
  if (what === 'all') items = M.filter((m) => !(m.dir === 'nt' && m.pinned)).map((m) => [T(m.created_at), msgHTML(m)]).concat((l.activity || []).filter((a) => !a.text.startsWith('ملاحظة داخلية')).map((a) => [T(a.created_at), evtHTML(a)]));
  if (what === 'wa') items = M.filter((m) => m.dir !== 'nt').map((m) => [T(m.created_at), msgHTML(m)]);
  items.sort((a, b) => a[0] - b[0]);
  let day = 0;
  const pinned = what === 'all' ? M.filter((m) => m.dir === 'nt' && m.pinned).map(noteHTML).join('') : '';
  return pinned + (items.map(([t, h]) => { const d = dayS(t); const sep = d !== day ? `<div class="daysep">${new Date(t).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}</div>` : ''; day = d; return sep + h; }).join('') || `<div class="empty"><b>${what === 'wa' ? 'مافيش رسايل واتساب لسه' : 'مافيش نشاط لسه'}</b></div>`);
}
function composer(l, p, modes) {
  const m = modes.includes(comp) ? comp : modes[0];
  const waOff = m === 'wa' && !l.wa_open;
  return `${waOff ? `<div class="warnbar">${ico('wa', 's')}واتساب البياع مش متصل، فالرسالة مش هتتبعت من هنا. <a href="#integrations">اربطه</a> أو <a href="${waLink(l.phone) || '#'}" target="_blank" rel="noopener">افتح واتساب</a>، أو اكتب ملاحظة.</div>` : ''}
<div class="comp${m === 'nt' ? ' nt' : ''}">${modes.length > 1 || m === 'nt' ? `<div class="hint">${modes.length > 1 ? `<div class="seg">${modes.map((x) => `<button type="button" data-cm="${x}" aria-pressed="${m === x}">${x === 'wa' ? ico('wa', 's') + 'رسالة واتساب' : ico('note', 's') + 'ملاحظة داخلية'}</button>`).join('')}</div>` : ''}${m === 'nt' ? `<span>منشن:</span>${USERS.filter((u) => u.active && u.id !== ME.id).map((u) => `<button type="button" data-mn="${esc(u.name)}">@${esc(u.name)}</button>`).join('')}` : ''}</div>` : ''}
<form id="${p}SF"><textarea id="${p}SI" rows="1" placeholder="${m === 'nt' ? 'ملاحظة للفريق، العميل مش هيشوفها. استخدم @ للمنشن' : 'اكتب رسالة واتساب… (Enter للإرسال، Shift+Enter لسطر جديد)'}" dir="auto">${esc(draft)}</textarea><button class="btn pri" id="${p}SB" data-mode="${m}">${m === 'nt' ? 'حفظ' : 'إرسال'}</button></form></div>`;
}
function tasksTab(l, p) {
  const ts = [...(l.tasks || [])].sort((a, b) => a.done - b.done || T(a.due_at) - T(b.due_at));
  return `<div class="tlist">${ts.map((t) => taskRow({ ...t, lead_name: l.name }, false)).join('') || '<div class="empty"><b>مافيش تاسكات</b>كل ليد مفتوح لازم يبقى ليه خطوة جاية بميعاد</div>'}
<button class="btn" id="${p}AddT" style="align-self:flex-start">${ico('plus', 's')}تاسك جديد</button></div>`;
}
function tabBody(l, p) {
  if (lpTab === 'tasks') return tasksTab(l, p);
  if (lpTab === 'log') return `<div class="feed plain">${(l.activity || []).slice().reverse().map(evtHTML).join('') || '<div class="empty">مافيش سجل</div>'}</div>`;
  if (lpTab === 'notes') { const ns = (l.messages || []).filter((m) => m.dir === 'nt').sort((a, b) => b.pinned - a.pinned || T(b.created_at) - T(a.created_at)); return `<div class="feed plain" id="${p}Feed">${ns.map(noteHTML).join('') || '<div class="empty"><b>مافيش ملاحظات</b>اكتب ملاحظة للفريق تحت، واستخدم @ عشان تنبه حد</div>'}</div>${composer(l, p, ['nt'])}`; }
  return `<div class="feed" id="${p}Feed">${feedItems(l, lpTab === 'wa' ? 'wa' : 'all')}</div>${composer(l, p, lpTab === 'wa' ? ['wa'] : ['wa', 'nt'])}`;
}
function taskRow(t, showLead) {
  const s = tState(t.done, t.due_at), ty = TTYPE[t.type] || TTYPE.followup;
  return `<div class="trow${t.done ? ' done' : ''}"><span class="pr ${t.priority || ''}"></span><input type="checkbox" data-td="${t.id}"${t.done ? ' checked' : ''} aria-label="تم"><span class="ty" title="${ty[0]}">${ico(ty[1], 's')}</span>
<div class="tx" data-tedit="${t.id}"><b dir="auto">${esc(t.text)}</b><small>${showLead ? `<a data-ol="${t.lead_id}">${esc(t.lead_name)}</a>` : ''}<span class="due ${s}">${ico('clock', 's')}${fmtDue(T(t.due_at))}</span><span>${avatar(uName(t.assignee), t.assignee, 'sm')} ${esc(uName(t.assignee))}</span>${t.priority === 'high' ? '<span class="tag bad">أولوية عالية</span>' : ''}${t.auto ? '<span class="tag o">تلقائي</span>' : ''}${t.descr ? `<span class="faint">${esc(t.descr.slice(0, 60))}</span>` : ''}</small></div></div>`;
}

// ---------- binding (lead panel and inbox share the convo part) ----------
function bindConvo(r, l, p, redraw) {
  const q = (id) => r.querySelector('#' + p + id);
  const fd = q('Feed'); if (fd && lpTab !== 'notes') fd.scrollTop = fd.scrollHeight;
  r.querySelectorAll('[data-cm]').forEach((b) => (b.onclick = () => { comp = b.dataset.cm; redraw(); q('SI')?.focus(); }));
  const inp = q('SI');
  if (inp) {
    const grow = () => { inp.style.height = 'auto'; inp.style.height = Math.min(180, inp.scrollHeight + 2) + 'px'; };
    grow(); inp.oninput = () => { draft = inp.value; grow(); };
    inp.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); q('SF').requestSubmit(); } };
    r.querySelectorAll('[data-mn]').forEach((b) => (b.onclick = () => { draft = (inp.value.trim() + ' @' + b.dataset.mn + ' ').trimStart(); inp.value = draft; inp.focus(); }));
    q('SF').onsubmit = async (e) => {
      e.preventDefault(); const v = inp.value.trim(); if (!v) return;
      const btn = q('SB'), note = btn.dataset.mode === 'nt'; btn.disabled = true;
      const res = await tryApi(() => api(`/api/leads/${l.id}/messages`, { method: 'POST', body: { body: v, note } }));
      btn.disabled = false;
      if (res) { draft = ''; inp.value = ''; if (res.mentioned?.length) toast('وصل تنبيه لـ ' + res.mentioned.join(' و ')); else if (note) toast('اتحفظت الملاحظة'); await reloadOpen(); }
    };
  }
  // notes
  r.querySelectorAll('[data-npin]').forEach((b) => (b.onclick = async () => { const m = l.messages.find((x) => x.id === +b.dataset.npin); await tryApi(() => api('/api/messages/' + m.id, { method: 'PATCH', body: { pinned: !m.pinned } }), m.pinned ? 'اتشالت من فوق' : 'اتثبتت فوق'); reloadOpen(); }));
  r.querySelectorAll('[data-nedit2]').forEach((b) => (b.onclick = () => { editNote = +b.dataset.nedit2; redraw(); }));
  r.querySelectorAll('[data-ncancel]').forEach((b) => (b.onclick = () => { editNote = null; redraw(); }));
  r.querySelectorAll('[data-nedit]').forEach((f) => (f.onsubmit = async (e) => { e.preventDefault(); const id = +f.dataset.nedit; const ok = await tryApi(() => api('/api/messages/' + id, { method: 'PATCH', body: { body: $('ne' + id).value } }), 'اتعدلت'); if (ok) { editNote = null; reloadOpen(); } }));
  r.querySelectorAll('[data-ndel]').forEach((b) => (b.onclick = async () => { if (!b.dataset.c) { b.dataset.c = 1; b.style.color = 'var(--bad)'; b.title = 'اضغط تاني للحذف'; toast('اضغط تاني عشان تمسح الملاحظة'); return; } await tryApi(() => api('/api/messages/' + b.dataset.ndel, { method: 'DELETE' }), 'اتمسحت الملاحظة'); reloadOpen(); }));
  bindTaskRows(r, () => reloadOpen());
  const at = q('AddT'); if (at) at.onclick = () => taskDialog(null, l);
}
function bindTaskRows(r, after) {
  r.querySelectorAll('[data-td]').forEach((c) => (c.onchange = async () => { await tryApi(() => api('/api/tasks/' + c.dataset.td, { method: 'PATCH', body: { done: c.checked } }), c.checked ? 'تم ✓' : 'رجعت مفتوحة'); after(); }));
  r.querySelectorAll('[data-tedit]').forEach((x) => (x.onclick = (e) => { if (e.target.closest('a')) return; const id = +x.dataset.tedit; const t = (LD?.tasks || []).find((y) => y.id === id) || (IB.CD?.tasks || []).find((y) => y.id === id) || TASKS.find((y) => y.id === id); if (t) taskDialog(t); }));
  r.querySelectorAll('[data-ol]').forEach((a) => (a.onclick = (e) => { e.stopPropagation(); openLead(+a.dataset.ol, []); }));
}
const patchLead = async (l, body, msg) => { const r = await tryApi(() => api('/api/leads/' + l.id, { method: 'PATCH', body }), msg); await reloadOpen(); return r; };
function bindDetails(r, l) {
  r.querySelectorAll('[data-lf]').forEach((e) => (e.onchange = () => { const k = e.dataset.lf; const v = k === 'value' ? +e.value || 0 : k === 'agent_id' ? +e.value : e.value; patchLead(l, { [k]: v }, k === 'agent_id' ? 'اتحول الليد لـ ' + uName(v) : 'اتحفظ'); }));
  r.querySelectorAll('[data-cf]').forEach((e) => (e.onchange = () => patchLead(l, { cf: { [e.dataset.cf]: e.value } }, 'اتحفظ')));
  r.querySelectorAll('[data-cfm]').forEach((e) => (e.onchange = () => { const id = e.dataset.cfm; const vals = [...r.querySelectorAll(`[data-cfm="${CSS.escape(id)}"]:checked`)].map((x) => x.value); patchLead(l, { cf: { [id]: vals.join('، ') } }, 'اتحفظ'); }));
  r.querySelectorAll('[data-tg]').forEach((c) => (c.onchange = () => { const t = c.dataset.tg; patchLead(l, { tags: c.checked ? [...(l.tags || []), t] : (l.tags || []).filter((x) => x !== t) }); }));
  r.querySelectorAll('[data-copy]').forEach((a) => (a.onclick = () => copy(a.dataset.copy)));
}
function bindLead(el, l) {
  const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
  on('lpX', closeLead);
  on('lpCall', () => callDialog(l));
  on('lpTask', () => taskDialog(null, l));
  on('lpNext', () => moveStage(l, nextStage(l).id));
  on('lpMenuB', (e) => { e.stopPropagation(); lpMenu = !lpMenu; drawLead(); });
  on('lpPrev', () => openLead(navList[navList.indexOf(l.id) - 1]));
  on('lpNextL', () => openLead(navList[navList.indexOf(l.id) + 1]));
  on('lpCopyLink', () => { lpMenu = false; copy(`${location.origin}/#leads?lead=${l.id}`); drawLead(); });
  on('escGo', () => { const a = +$('escA').value; if (!a) return; patchLead(l, { agent_id: a, tags: uniq([...(l.tags || []), 'Round 2']) }, 'اتحول لـ ' + uName(a)); });
  el.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { lpMenu = false; moveStage(l, b.dataset.go); }));
  el.querySelectorAll('[data-lt]').forEach((b) => (b.onclick = () => { lpTab = b.dataset.lt; if (lpTab === 'notes') comp = 'nt'; else if (lpTab === 'wa') comp = 'wa'; editNote = null; drawLead(); }));
  const del = $('lpDel'); if (del) del.onclick = async (e) => { e.stopPropagation(); if (!del.dataset.c) { del.dataset.c = 1; del.textContent = 'متأكد؟ اضغط تاني للحذف'; return; } await tryApi(() => api('/api/leads/' + l.id, { method: 'DELETE' }), 'اتحذف الليد'); closeLead(); };
  bindDetails(el, l);
  bindConvo(el, l, 'l', () => keepFocus(drawLead));
}

// ---------- stage moves & dialogs ----------
async function moveStage(l, id) {
  if (!id || id === l.stage) return;
  const k = kind(id);
  if (k === 'lost' || k === 'junk') return reasonDialog(l, id);
  const r = await tryApi(() => api('/api/leads/' + l.id, { method: 'PATCH', body: { stage: id } }), `${l.name} ← ${stName(id)}`);
  if (r) { const x = LEADS.find((y) => y.id === l.id); if (x) x.stage = id; if (view === 'leads') render(); }
  reloadOpen();
}
function reasonDialog(l, id, cb) {
  const k = kind(id), list = k === 'lost' ? S.lostReasons : S.junkReasons;
  dialog(`${dHead(`${l ? esc(l.name) + ' ← ' : ''}${esc(stName(id))}`, k === 'lost' ? 'عميل حقيقي ماكملش. السبب بيظهر في تقرير أسباب الخسارة.' : 'ليد مش صالح. بيتشال من الليدات الصالحة في التقارير.')}
<form id="rsF"><div class="db"><div class="opts">${list.map((r, i) => `<label class="opt"><input type="radio" name="rs" value="${esc(r)}"${i ? '' : ' required'}><span><b>${esc(r)}</b></span></label>`).join('')}</div></div>
<div class="df"><button class="btn pri">تأكيد</button><button type="button" class="btn" data-close>إلغاء</button></div></form>`);
  bindClose();
  $('rsF').onsubmit = async (e) => {
    e.preventDefault(); const rs = $('rsF').querySelector('input:checked')?.value;
    if (cb) { closeDialog(); return cb(rs); }
    const r = await tryApi(() => api('/api/leads/' + l.id, { method: 'PATCH', body: { stage: id, close_reason: rs } }), `${l.name} ← ${stName(id)} · ${rs}`);
    if (r) { closeDialog(); reloadOpen(); }
  };
}
function callDialog(l) {
  const n = (l.attempts || 0) + 1;
  dialog(`${dHead('اتصلت بـ ' + esc(l.name), phoneH(l.phone))}<div class="db"><b>العميل رد؟</b>
<div class="g2"><button class="btn good" id="cYes" style="height:56px;font-size:15px">${ico('phone')}رد</button><button class="btn" id="cNo" style="height:56px;font-size:15px;color:var(--bad)">مردش</button></div>
<p class="sm muted">"مردش" بتتسجل محاولة رقم ${n} من 3${n >= 3 ? '، ولو فضل مش بيرد 48 ساعة الإدارة هيوصلها تنبيه' : ''}.</p></div>`);
  bindClose();
  $('cNo').onclick = async () => {
    const r = await tryApi(() => api(`/api/leads/${l.id}/call`, { method: 'POST', body: { answered: false } }), `اتسجلت محاولة ${n} من 3`);
    if (!r) return;
    closeDialog(); await reloadOpen();
    taskDialog(null, l, { text: 'محاولة اتصال تانية', type: 'call', due: Date.now() + 3 * H });
  };
  $('cYes').onclick = () => {
    const os = openStages(), cur = os.findIndex((s) => s.id === l.stage);
    const fwd = os.filter((s, i) => i > cur && s.id !== 'noans');
    const keep = !['new', 'noans'].includes(l.stage);
    $('dlg').querySelector('.db').outerHTML = `<form id="cF"><div class="db"><b>وصلتوا لإيه؟</b>
<div class="opts">${keep ? `<label class="opt"><input type="radio" name="cs" value="" checked><span><b>لسه في ${esc(stName(l.stage))}</b></span></label>` : ''}${fwd.map((s, i) => `<label class="opt"><input type="radio" name="cs" value="${esc(s.id)}"${!keep && !i ? ' checked' : ''}><span><b>${esc(s.n)}</b>${s.sla ? `<small>${esc(s.sla)}</small>` : ''}</span></label>`).join('')}
<label class="opt"><input type="radio" name="cs" value="${esc(firstOf('won'))}"><span><b style="color:var(--good)">تم التعاقد</b></span></label>
<label class="opt"><input type="radio" name="cs" value="${esc(firstOf('lost'))}"><span><b style="color:var(--bad)">خسارة</b><small>هتختار السبب</small></span></label>
<label class="opt"><input type="radio" name="cs" value="${esc(firstOf('junk'))}"><span><b>غير صالح</b><small>هتختار السبب</small></span></label></div>
<textarea id="cN" placeholder="ملخص المكالمة: اتكلمتوا في إيه؟ (بيتحفظ كملاحظة)" dir="auto"></textarea>
<label class="chk sm"><input type="checkbox" id="cT" checked> حدد الخطوة الجاية بعد الحفظ</label></div>
<div class="df"><button class="btn pri">حفظ</button><button type="button" class="btn" data-close>إلغاء</button></div></form>`;
    bindClose();
    $('cF').onsubmit = async (e) => {
      e.preventDefault();
      const st = $('cF').querySelector('input[name=cs]:checked')?.value || '';
      const nextT = $('cT').checked;
      const r = await tryApi(() => api(`/api/leads/${l.id}/call`, { method: 'POST', body: { answered: true, note: $('cN').value } }), st ? null : 'اتسجلت المكالمة');
      if (!r) return;
      closeDialog();
      if (st) await moveStage(l, st); else await reloadOpen();
      if (nextT && (!st || kind(st) === 'open')) taskDialog(null, l, { text: '', type: 'followup' });
    };
  };
}
function taskDialog(t, l, pre = {}) {
  const ed = !!t;
  const lead = l || (t && LEADS.find((x) => x.id === t.lead_id)) || { id: t?.lead_id, name: t?.lead_name, agent_id: t?.assignee };
  const due = ed ? T(t.due_at) : pre.due || (() => { const d = new Date(Date.now() + H); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0); return d.getTime(); })();
  const ty = ed ? t.type : pre.type || 'followup';
  dialog(`${dHead(ed ? 'تعديل التاسك' : 'تاسك جديد', `${esc(lead.name || '')}`)}<form id="tkF"><div class="db">
<input id="tkX" required placeholder="الخطوة الجاية، مثلاً: كلّمه بخصوص عرض السعر" value="${esc(ed ? t.text : pre.text || '')}" dir="auto">
<div><span class="sm b">النوع</span><div class="row wrap" style="margin-top:6px" id="tkTy">${Object.entries(TTYPE).map(([k, [n, ic]]) => `<button type="button" class="qf" data-ty="${k}" aria-pressed="${ty === k}">${ico(ic, 's')}${n}</button>`).join('')}</div></div>
<div class="g2"><label class="form f"><span>الميعاد</span><input type="datetime-local" id="tkD" value="${dtLocal(due)}" required></label>
<label class="form f"><span>مسؤول</span><select id="tkA">${opt(agents().map((a) => [a.id, a.name]), ed ? t.assignee : lead.agent_id || ME.id)}</select></label></div>
<div class="row wrap">${[['h', 'بعد ساعة'], ['h3', 'بعد 3 ساعات'], ['tm', 'بكرة 10 الصبح'], ['d3', 'بعد 3 أيام'], ['w', 'الأسبوع الجاي']].map(([v, n]) => `<button type="button" class="btn xs" data-qd="${v}">${n}</button>`).join('')}</div>
<label class="form f"><span>الأولوية</span><div class="seg" id="tkP">${Object.entries(TPRI).map(([k, n]) => `<button type="button" data-pr="${k}" aria-pressed="${(ed ? t.priority : 'normal') === k}">${n}</button>`).join('')}</div></label>
<textarea id="tkDs" placeholder="تفاصيل (اختياري)" dir="auto" style="min-height:64px">${esc(ed ? t.descr || '' : '')}</textarea></div>
<div class="df"><button class="btn pri">${ed ? 'حفظ' : 'إضافة التاسك'}</button><button type="button" class="btn" data-close>إلغاء</button>${ed ? `<span class="grow"></span><label class="chk sm"><input type="checkbox" id="tkDone"${t.done ? ' checked' : ''}> اتعمل</label><button type="button" class="btn danger" id="tkDel">${ico('trash', 's')}</button>` : ''}</div></form>`);
  bindClose();
  let type = ty, pr = ed ? t.priority || 'normal' : 'normal';
  $('tkTy').querySelectorAll('[data-ty]').forEach((b) => (b.onclick = () => { type = b.dataset.ty; $('tkTy').querySelectorAll('[data-ty]').forEach((x) => x.setAttribute('aria-pressed', x === b)); }));
  $('tkP').querySelectorAll('[data-pr]').forEach((b) => (b.onclick = () => { pr = b.dataset.pr; $('tkP').querySelectorAll('[data-pr]').forEach((x) => x.setAttribute('aria-pressed', x === b)); }));
  $('dlg').querySelectorAll('[data-qd]').forEach((b) => (b.onclick = () => { const d = new Date(); const v = b.dataset.qd; if (v === 'h') d.setTime(Date.now() + H); else if (v === 'h3') d.setTime(Date.now() + 3 * H); else { d.setDate(d.getDate() + (v === 'tm' ? 1 : v === 'd3' ? 3 : 7)); d.setHours(v === 'tm' ? 10 : 11, 0, 0, 0); } $('tkD').value = dtLocal(d.getTime()); }));
  const del = $('tkDel'); if (del) del.onclick = async () => { if (!del.dataset.c) { del.dataset.c = 1; del.textContent = 'متأكد؟'; return; } await tryApi(() => api('/api/tasks/' + t.id, { method: 'DELETE' }), 'اتحذف التاسك'); closeDialog(); reloadOpen(); };
  $('tkF').onsubmit = async (e) => {
    e.preventDefault();
    const body = { text: $('tkX').value.trim(), due: new Date($('tkD').value).toISOString(), assignee: +$('tkA').value, type, priority: pr, descr: $('tkDs').value };
    const r = ed ? await tryApi(() => api('/api/tasks/' + t.id, { method: 'PATCH', body: { ...body, done: $('tkDone').checked } }), 'اتحفظ')
      : await tryApi(() => api(`/api/leads/${lead.id}/tasks`, { method: 'POST', body }), 'اتضاف التاسك، والتذكير هيوصل في ميعاده');
    if (r) { closeDialog(); reloadOpen(); }
  };
}
function newLeadForm(pre = {}) {
  dialog(`${dHead('ليد جديد', 'لو الرقم أو الإيميل موجود قبل كده هننبهك بدل ما يتعمل كارت مكرر')}<form id="nlF"><div class="db">
<div class="g2"><label class="form f"><span>الاسم</span><input id="nlN" required dir="auto"></label><label class="form f"><span>رقم الواتساب</span><input id="nlP" dir="ltr" placeholder="+90 5xx xxx xx xx"></label></div>
<div class="g2"><label class="form f"><span>الإيميل</span><input id="nlE" dir="ltr" type="email"></label><label class="form f"><span>القيمة المتوقعة</span><input id="nlV" type="number" placeholder="—"></label></div>
<div class="g2"><label class="form f"><span>المرحلة</span><select id="nlS">${opt(openStages().map((s) => [s.id, s.n]), pre.stage || 'new')}</select></label>
${isAdmin() ? `<label class="form f"><span>البياع</span><select id="nlA">${opt(agents().filter((a) => a.in_pool || a.id === ME.id).map((a) => [a.id, a.name]), '', 'توزيع تلقائي حسب القواعد')}</select></label>` : '<span></span>'}</div>
${S.fields.filter((f) => ['select', 'text', 'number', 'money', 'date'].includes(f.t)).slice(0, 6).map((f) => `<label class="form f"><span>${esc(f.n)}</span>${f.t === 'select' ? `<select data-ncf="${esc(f.id)}">${opt((f.o || []).map((x) => [x, x]), '', '—')}</select>` : `<input data-ncf="${esc(f.id)}" type="${f.t === 'date' ? 'date' : ['number', 'money'].includes(f.t) ? 'number' : 'text'}" dir="auto">`}</label>`).join('')}
<textarea id="nlNote" placeholder="ملاحظة (اختياري)" dir="auto" style="min-height:60px"></textarea>
<div id="nlDup"></div></div>
<div class="df"><button class="btn pri" id="nlGo">إضافة وفتح الكارت</button><button type="button" class="btn" data-close>إلغاء</button></div></form>`);
  bindClose();
  const send = async (force) => {
    const cf = {}; $('dlg').querySelectorAll('[data-ncf]').forEach((e) => { if (e.value) cf[e.dataset.ncf] = e.value; });
    try {
      const r = await api('/api/leads', { method: 'POST', body: { name: $('nlN').value, phone: $('nlP').value, email: $('nlE').value, agent_id: $('nlA')?.value || null, stage: $('nlS').value, value: $('nlV').value, note: $('nlNote').value, cf, force } });
      toast('اتضاف الليد'); closeDialog(); await refresh(); openLead(r.id, []);
    } catch (e) {
      if (e.status === 409 && e.data?.existing) {
        const x = e.data.existing;
        $('nlDup').innerHTML = `<div class="escbar" style="border-radius:10px;border:1px solid #f1dcb3">${ico('flag', 's')}<span>العميل ده موجود بالفعل: <b>${esc(x.name)}</b> (تطابق ${esc(x.on)}) مع ${esc(uName(x.agent_id))}.</span><button type="button" class="btn sm" id="nlOpen">افتح الموجود</button><button type="button" class="btn sm ghost" id="nlForce">أضفه برضه</button></div>`;
        $('nlOpen').onclick = () => { closeDialog(); openLead(x.id, []); };
        $('nlForce').onclick = () => send(true);
      } else toast(e.message, true);
    }
  };
  $('nlF').onsubmit = (e) => { e.preventDefault(); send(false); };
}
