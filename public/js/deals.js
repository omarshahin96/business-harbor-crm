// ---------- the deal board: its own stages, each deal tied to one lead ----------
let DEALS = [];
const DV = (() => { try { return { q: '', agent: '', filter: { logic: 'and', conds: [] }, ...JSON.parse(localStorage.getItem('bh5.dv') || '{}'), q: '' }; } catch { return { q: '', agent: '', filter: { logic: 'and', conds: [] } }; } })();
const saveDV = () => { try { localStorage.setItem('bh5.dv', JSON.stringify({ agent: DV.agent, filter: DV.filter })); } catch {} };
// advanced filter fields for deals: the deal's own, then every lead field (custom fields included) through its lead
let DFC = null, DFC_AT = 0;
function DFIELDS() {
  if (DFC && Date.now() - DFC_AT < 2000) return DFC;
  const LM = new Map(LEADS.map((l) => [l.id, l]));
  const nt = (d) => (d.next_task ? tState(false, d.next_task.due_at) : 'none');
  const F = [
    { k: 'title', n: 'عنوان الصفقة', t: 'text' },
    { k: 'stage', n: 'مرحلة الصفقة', t: 'select', o: () => DST().map((s) => [s.id, s.n]) },
    { k: 'dstatus', n: 'حالة الصفقة', t: 'select', o: () => [['open', 'مفتوحة'], ['won', 'تم التعاقد'], ['lost', 'خسارة']], g: (d) => dKind(d.stage) },
    { k: 'agent', n: 'المسؤول', t: 'select', o: () => [['none', 'غير محدد'], ...USERS.map((u) => [String(u.id), u.name])], g: (d) => (d.agent_id ? String(d.agent_id) : 'none') },
    { k: 'value', n: 'قيمة الصفقة', t: 'number' },
    { k: 'dtask', n: 'المهمة الجاية', t: 'select', o: () => [['over', 'متأخرة'], ['today', 'اليوم'], ['later', 'قادمة'], ['none', 'لا توجد مهمة']], g: nt },
    { k: 'notes', n: 'ملاحظات الصفقة', t: 'text' },
    { k: 'expected_at', n: 'تاريخ الإغلاق المتوقع', t: 'date', g: (d) => (d.expected_at ? d.expected_at + 'T12:00:00' : null) },
    { k: 'created_at', n: 'تاريخ إنشاء الصفقة', t: 'date' },
    { k: 'updated_at', n: 'آخر تحديث للصفقة', t: 'date' },
    { k: 'won_at', n: 'تاريخ التعاقد', t: 'date' },
    { k: 'closed_at', n: 'تاريخ الإغلاق', t: 'date' },
    ...FIELDS().filter((f) => !['wait', 'late', 'unread', 'esc', 'won_at'].includes(f.k)).map((f) => ({ ...f, k: 'l:' + f.k, n: f.k === 'stage' ? 'مرحلة العميل' : f.k === 'agent' ? 'مندوب العميل' : f.k === 'value' ? 'قيمة العميل' : f.n, lead: true, g: (d) => { const l = LM.get(d.lead_id); return l ? f.g(l) : (f.k === 'name' ? d.lead_name : f.k === 'phone' ? d.lead_phone : null); } })),
  ];
  for (const f of F) if (!f.g) f.g = (d) => d[f.k];
  DFC = F; DFC_AT = Date.now();
  return F;
}
const dealFilterTarget = () => ({
  get: () => DV.filter || { logic: 'and', conds: [] }, set: (f) => { DV.filter = f; saveDV(); }, fields: DFIELDS,
  count: (f) => applyFilter(dealsBase(false), f, DFIELDS()).length,
  title: 'على أي حقل في الصفقة أو في العميل بتاعها، بما فيها الحقول المخصصة',
  noun: [(n) => `عرض ${n} صفقة`, 'اعرض الصفقات اللي فيها'],
  groups: (F) => [['الصفقة', F.filter((f) => !f.lead && f.t !== 'date')], ['تواريخ الصفقة', F.filter((f) => !f.lead && f.t === 'date')],
    ['العميل', F.filter((f) => f.lead && !f.k.startsWith('l:cf:') && !f.k.startsWith('l:ans:') && f.t !== 'date')], ['تواريخ العميل', F.filter((f) => f.lead && f.t === 'date')],
    ['الحقول المخصصة', F.filter((f) => f.k.startsWith('l:cf:'))], ['إجابات نموذج فيسبوك', F.filter((f) => f.k.startsWith('l:ans:'))]],
});
const DST = () => S.dealStages || [];
const dKind = (id) => DST().find((s) => s.id === id)?.k || 'open';
const dStName = (id) => DST().find((s) => s.id === id)?.n || id;
const dColor = (id) => { const k = dKind(id); if (k === 'won') return '#16824b'; if (k === 'lost') return '#c2410c'; const os = DST().filter((s) => (s.k || 'open') === 'open'); const pal = ['#3b5bdb', '#0b7285', '#7048e8', '#e67700', '#c2255c', '#2b8a3e', '#5f3dc4']; return pal[Math.max(0, os.findIndex((s) => s.id === id)) % pal.length]; };
const normD = (d) => ({ ...d, value: Number(d.value) || 0 });
function setDeal(d) {
  const i = DEALS.findIndex((x) => x.id === d.id);
  if (d.deleted) { if (i >= 0) DEALS.splice(i, 1); }
  else if (i >= 0) DEALS[i] = normD(d); else DEALS.unshift(normD(d));
}
function dealsBase(withFilter = true) {
  const q = DV.q.trim().toLowerCase();
  const L = DEALS.filter((d) => (!DV.agent || String(d.agent_id) === DV.agent) && (!q || `${d.title} ${d.lead_name || ''} ${d.lead_phone || ''}`.toLowerCase().includes(q)));
  return withFilter && DV.filter?.conds?.length ? applyFilter(L, DV.filter, DFIELDS()) : L;
}
function dealCard(d) {
  const late = d.expected_at && dKind(d.stage) === 'open' && T(d.expected_at + 'T23:59:59') < Date.now();
  return `<div class="kc dc" draggable="true" data-did="${d.id}">
<div class="r1"><b dir="auto">${esc(d.title)}</b>${d.value ? `<span class="val">${money(d.value)}</span>` : ''}</div>
<div class="r2"><span dir="auto">${esc(d.lead_name || '—')}</span></div>
${dKind(d.stage) === 'open' ? (d.next_task ? `<div class="r2 sm"><span class="due${T(d.next_task.due_at) < Date.now() ? ' late' : ''}" dir="auto">${ico('clock', 's')}${dShort(T(d.next_task.due_at))} · ${esc(d.next_task.text)}</span></div>`
    : `<div class="r2 sm"><span class="tag bad" data-dtask="${d.id}">${ico('clock', 's')}مفيش مهمة: اضغط لإضافة</span></div>`) : ''}
<div class="r3">${avatar(uName(d.agent_id), d.agent_id, 'sm')}<span class="sm muted">${esc(uName(d.agent_id))}</span><span class="grow"></span>${d.expected_at ? `<span class="due ${late ? 'late' : ''}" title="تاريخ الإغلاق المتوقع">${ico('cal', 's')}${dShort(T(d.expected_at + 'T12:00:00'))}</span>` : ''}</div></div>`;
}
V.deals = () => {
  const L = dealsBase(), open = L.filter((d) => dKind(d.stage) === 'open');
  const sum = (a) => a.reduce((t, d) => t + d.value, 0);
  const won = L.filter((d) => dKind(d.stage) === 'won');
  const col = (s) => {
    const c = L.filter((d) => d.stage === s.id);
    return `<div class="col${(s.k || 'open') !== 'open' ? ' closed' : ''}" data-dst="${esc(s.id)}" style="--c:${dColor(s.id)}"><div class="ch"><div class="t"><b>${esc(s.n)}</b><span class="n">${c.length}</span><button class="add" data-dadd="${esc(s.id)}" title="صفقة جديدة في هذه المرحلة">${ico('plus', 's')}</button></div>
<div class="sla">${sum(c) ? money(sum(c)) : '&nbsp;'}</div></div>
<div class="cards">${c.map(dealCard).join('') || '<p class="empty" style="padding:16px 4px">لا يوجد</p>'}</div></div>`;
  };
  return `<div class="page wide"><div class="ph"><div><h2>الصفقات</h2><p>${open.length} صفقة مفتوحة${sum(open) ? ` · ${money(sum(open))} قيمة مفتوحة` : ''}${won.length ? ` · ${won.length} مغلقة بنجاح (${money(sum(won))})` : ''}</p></div>
<div class="act"><button class="btn pri" id="dNew">${ico('plus', 's')}صفقة جديدة</button></div></div>
<div class="tb"><div class="srch">${ico('search', 's')}<input id="dQ" value="${esc(DV.q)}" placeholder="ابحث في الصفقات بالعنوان أو اسم العميل"></div>
${isAdmin() ? `<select id="dAg">${opt(agents().map((a) => [a.id, a.name]), DV.agent, 'كل المندوبين')}</select>` : ''}
<button class="btn${DV.filter?.conds?.length ? ' on' : ''}" id="dF">${ico('filter', 's')}تصفية متقدمة${DV.filter?.conds?.length ? ` <span class="k">${DV.filter.conds.length}</span>` : ''}</button>
${isAdmin() ? `<a class="btn sm ghost" href="#settings?tab=stages">${ico('gear', 's')}مراحل الصفقات</a>` : ''}</div>
${DV.filter?.conds?.length ? `<div class="row wrap" style="margin:-4px 0 10px;gap:6px">${DV.filter.conds.map((c, i) => `<span class="chip">${esc(condLabel(c, DFIELDS()))}<button data-drc="${i}" aria-label="إزالة الشرط">${ico('x', 's')}</button></span>`).join('')}${DV.filter.conds.length > 1 ? `<span class="sm muted">${DV.filter.logic === 'or' ? 'أي شرط' : 'كل الشروط'}</span>` : ''}<button class="btn xs ghost" id="dFclr">مسح التصفية</button></div>` : ''}
<div class="board" role="region" aria-label="لوحة الصفقات" tabindex="0"><div class="cols">${DST().map(col).join('')}</div></div></div>`;
};
B.deals = (v) => {
  const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
  on('dNew', () => dealDialog({ stage: DST()[0]?.id }));
  v.querySelectorAll('[data-dadd]').forEach((b) => (b.onclick = () => dealDialog({ stage: b.dataset.dadd })));
  const q = $('dQ'); if (q) q.oninput = () => { DV.q = q.value; keepFocus(render); };
  const ag = $('dAg'); if (ag) ag.onchange = () => { DV.agent = ag.value; saveDV(); render(); };
  on('dF', () => openFilter(dealFilterTarget()));
  on('dFclr', () => { DV.filter = { logic: 'and', conds: [] }; saveDV(); render(); });
  v.querySelectorAll('[data-drc]').forEach((b) => (b.onclick = () => { DV.filter.conds.splice(+b.dataset.drc, 1); saveDV(); render(); }));
  v.querySelectorAll('.dc').forEach((c) => {
    c.onclick = (e) => { const d = DEALS.find((x) => x.id === +c.dataset.did); if (e.target.closest('[data-dtask]')) return dealTaskDialog(d); DLEAD = d.id; openLead(d.lead_id, []); };
    c.ondragstart = (e) => { e.dataTransfer.setData('text', 'd' + c.dataset.did); c.classList.add('dragging'); };
    c.ondragend = () => c.classList.remove('dragging');
  });
  v.querySelectorAll('[data-dst]').forEach((c) => {
    c.ondragover = (e) => { e.preventDefault(); c.classList.add('drop'); };
    c.ondragleave = () => c.classList.remove('drop');
    c.ondrop = (e) => { e.preventDefault(); c.classList.remove('drop'); const id = +String(e.dataTransfer.getData('text')).replace(/^d/, ''); const d = DEALS.find((x) => x.id === id); if (d) moveDeal(d, c.dataset.dst); };
  });
};
async function moveDeal(d, stage, task) {
  if (d.stage === stage) return;
  if (dKind(stage) === 'open' && !d.next_task && !task) return dealTaskDialog(d, (t) => moveDeal(d, stage, t), `${dStName(stage)}: كل صفقة لازم يكون عليها مهمة`);
  const old = d.stage; d.stage = stage; render();
  const body = task && task.skip ? { stage, skip_task: true } : { stage, task };
  const r = await tryApi(() => api('/api/deals/' + d.id, { method: 'PATCH', body }), `نُقلت إلى ${dStName(stage)}`);
  if (r) setDeal(r); else d.stage = old;
  render(); if (typeof LD !== 'undefined' && LD && LD.id === d.lead_id) drawLead();
}

// every open deal needs its next task
function dealTaskDialog(d, cb, sub) {
  dialog(`${dHead('مهمة للصفقة: ' + esc(d.title), sub || 'الخطوة الجاية وموعدها')}<form id="dtF"><div class="db">${dealTaskFields()}</div>
<div class="df"><button class="btn pri">حفظ</button><button type="button" class="btn" id="dtSkip">تخطي المهمة</button><button type="button" class="btn ghost" data-close>إلغاء</button></div></form>`);
  bindClose();
  $('dtSkip').onclick = () => { closeDialog(); if (cb) cb({ skip: true }); };
  $('dtF').onsubmit = async (e) => {
    e.preventDefault(); const t = dealTaskBody(); closeDialog();
    if (cb) return cb(t);
    const r = await tryApi(() => api('/api/deals/' + d.id, { method: 'PATCH', body: { task: t } }), 'تمت إضافة المهمة');
    if (r) { setDeal(r); render(); if (LD && LD.id === d.lead_id) drawLead(); }
  };
}
// new or existing deal; for a new one from the board, pick the lead first
function dealDialog(d0) {
  const d = d0 || {}, isNew = !d.id;
  const leadOpts = isNew && !d.lead_id ? LEADS.slice(0, 3000).map((l) => `<option value="${esc(l.name)}${l.phone ? ' · +' + esc(l.phone) : ''} #${l.id}"></option>`).join('') : '';
  const lead = d.lead_id ? LEADS.find((l) => l.id === d.lead_id) : null;
  dialog(`${dHead(isNew ? 'صفقة جديدة' : 'الصفقة', isNew ? '' : esc(d.lead_name || ''))}<div class="db"><form id="dF" class="mform">
${isNew && !d.lead_id ? `<label>العميل<input id="dLead" list="dLeadL" dir="auto" placeholder="ابحث بالاسم أو الرقم" autocomplete="off" required><datalist id="dLeadL">${leadOpts}</datalist></label>`
    : `<label>العميل<span class="ro row">${lav(lead || { name: d.lead_name })}<a data-dl="${d.lead_id}" dir="auto">${esc(lead?.name || d.lead_name || '')}</a></span></label>`}
<label>عنوان الصفقة<input id="dT" dir="auto" value="${esc(d.title || '')}" placeholder="${esc(lead?.name || 'مثال: تأسيس شركة في الرياض')}"></label>
<div class="g2"><label>القيمة<input id="dVal" type="number" min="0" value="${d.value || ''}" placeholder="0"></label>
<label>المرحلة<select id="dSt">${opt(DST().map((s) => [s.id, s.n]), d.stage || DST()[0]?.id)}</select></label>
${isAdmin() ? `<label>المسؤول<select id="dAgt">${opt(agents().map((a) => [a.id, a.name]), d.agent_id || lead?.agent_id || '', 'مندوب العميل')}</select></label>` : ''}
<label>تاريخ الإغلاق المتوقع<input id="dExp" type="date" value="${esc((d.expected_at || '').slice(0, 10))}"></label></div>
<label>ملاحظات<textarea id="dN" dir="auto" rows="3" placeholder="—">${esc(d.notes || '')}</textarea></label>
${isNew ? `<div id="dTaskW">${dealTaskFields()}</div>` : d.next_task ? `<p class="sm muted">${ico('clock', 's')} المهمة الجاية: ${esc(d.next_task.text)} · ${dShort(T(d.next_task.due_at))}</p>`
    : dKind(d.stage) === 'open' ? `<p class="sm" style="color:var(--bad)">${ico('clock', 's')} مفيش مهمة على الصفقة دي: هنطلب منك تضيفها لما تقفل الكارت</p>` : ''}
</form></div>
<div class="df"><button class="btn pri" id="dSave">${isNew ? 'إنشاء الصفقة' : 'حفظ'}</button>${isNew ? '<button class="btn" id="dSkipT">إنشاء من غير مهمة</button>' : ''}${!isNew ? `<button class="btn" data-dl="${d.lead_id}">${ico('user', 's')}بطاقة العميل</button><span class="grow"></span><button class="btn danger" id="dDel">${ico('trash', 's')}حذف</button>` : '<button class="btn" data-close>إلغاء</button>'}</div>`);
  bindClose();
  // an open deal with no task: ask for its next task once the card is closed, not before
  if (!isNew && !(LD && LD.id === d.lead_id)) DLG_AFTER = () => { const x = DEALS.find((y) => y.id === d.id); if (x && !x.next_task && dKind(x.stage) === 'open') dealTaskDialog(x, null, 'كل صفقة لازم يكون عليها مهمة: الخطوة الجاية وموعدها'); };
  $('dlg').querySelectorAll('[data-dl]').forEach((a) => (a.onclick = () => { DLG_AFTER = null; closeDialog(); openLead(+a.dataset.dl, []); }));
  const save = async (skip) => {
    let lead_id = d.lead_id;
    if (!lead_id) { const m = /#(\d+)$/.exec($('dLead').value.trim()); lead_id = m && +m[1]; if (!lead_id) return toast('اختر العميل من القائمة', true); }
    const body = { title: $('dT').value.trim(), value: +$('dVal').value || 0, stage: $('dSt').value, expected_at: $('dExp').value || null, notes: $('dN').value };
    if ($('dAgt')) body.agent_id = $('dAgt').value || null;
    if ($('dtX') && (dKind(body.stage) === 'open')) { if ($('dtX').value.trim() && $('dtD').value) body.task = dealTaskBody(); else if (skip) body.skip_task = true; else return toast('كل صفقة لازم يكون عليها مهمة: اكتب الخطوة الجاية وموعدها', true); }
    const r = await tryApi(() => isNew ? api('/api/deals', { method: 'POST', body: { ...body, lead_id } }) : api('/api/deals/' + d.id, { method: 'PATCH', body }), isNew ? 'تم إنشاء الصفقة' : 'تم الحفظ');
    if (r) { setDeal(r); closeDialog(); render(); if (LD && LD.id === r.lead_id) drawLead(); }
  };
  $('dSave').onclick = () => save(false);
  const sk = $('dSkipT'); if (sk) sk.onclick = () => save(true);
  const del = $('dDel');
  if (del) del.onclick = async () => {
    if (!del.dataset.c) { del.dataset.c = 1; del.textContent = 'اضغط مرة أخرى للحذف'; return; }
    const r = await tryApi(() => api('/api/deals/' + d.id, { method: 'DELETE' }), 'تم حذف الصفقة');
    if (r) { DLG_AFTER = null; setDeal({ id: d.id, deleted: true }); closeDialog(); render(); if (LD && LD.id === d.lead_id) drawLead(); }
  };
}

// the lead card's "Deals" box: open deals in full (stage, task, value), closed ones as a line
let DLEAD = null; // the deal whose card opened this lead panel: ask for its task when the panel closes
function leadDealsHTML(l) {
  const ds = DEALS.filter((d) => d.lead_id === l.id);
  const full = (d) => `<div class="ldx${DLEAD === d.id ? ' on' : ''}" style="--c:${dColor(d.stage)}">
<div class="row"><b dir="auto" class="grow">${esc(d.title)}</b>${d.value ? `<span class="val">${money(d.value)}</span>` : ''}<button class="btn xs ghost" data-ldeal="${d.id}">تعديل</button></div>
<div class="dstg">${DST().map((s) => `<button type="button" data-dmv="${d.id}:${esc(s.id)}" aria-pressed="${s.id === d.stage}" style="--c:${dColor(s.id)}">${esc(s.n)}</button>`).join('')}</div>
<div class="sm muted">${esc(uName(d.agent_id))}${d.expected_at ? ' · الإغلاق المتوقع ' + dShort(T(d.expected_at + 'T12:00:00')) : ''}</div>
${d.next_task ? `<div class="sm"><span class="due${T(d.next_task.due_at) < Date.now() ? ' late' : ''}" dir="auto">${ico('clock', 's')}${dShort(T(d.next_task.due_at))} · ${esc(d.next_task.text)}</span></div>`
    : `<div class="row sm"><span class="tag bad">${ico('clock', 's')}مفيش مهمة على الصفقة</span><button class="btn xs" data-dtk="${d.id}">${ico('plus', 's')}إضافة مهمة</button></div>`}
${d.notes ? `<div class="sm" dir="auto" style="white-space:pre-wrap">${esc(d.notes)}</div>` : ''}</div>`;
  const line = (d) => `<a class="ldeal" data-ldeal="${d.id}" style="--c:${dColor(d.stage)}"><span dir="auto"><b>${esc(d.title)}</b><small>${esc(dStName(d.stage))}${d.expected_at ? ' · ' + dShort(T(d.expected_at + 'T12:00:00')) : ''}</small></span>${d.value ? `<span class="val">${money(d.value)}</span>` : ''}</a>`;
  return `<div class="sec"><h4>الصفقات${ds.length ? ` <span class="tag">${ds.length}</span>` : ''}<a class="act xs" id="lpDealAdd">${ico('plus', 's')}صفقة جديدة</a></h4>
${ds.map((d) => (dKind(d.stage) === 'open' || DLEAD === d.id ? full(d) : line(d))).join('') || '<p class="sm faint" style="margin:0">لا توجد صفقات لهذا العميل</p>'}</div>`;
}
function bindLeadDeals(el, l) {
  const a = el.querySelector('#lpDealAdd'); if (a) a.onclick = () => dealDialog({ lead_id: l.id, lead_name: l.name, stage: DST()[0]?.id, agent_id: l.agent_id });
  el.querySelectorAll('[data-ldeal]').forEach((x) => (x.onclick = () => dealDialog(DEALS.find((d) => d.id === +x.dataset.ldeal))));
  el.querySelectorAll('[data-dmv]').forEach((b) => (b.onclick = () => { const [id, st] = b.dataset.dmv.split(':'); const d = DEALS.find((x) => x.id === +id); if (d) moveDeal(d, st); }));
  el.querySelectorAll('[data-dtk]').forEach((b) => (b.onclick = () => dealTaskDialog(DEALS.find((x) => x.id === +b.dataset.dtk))));
}
// closing a lead panel that a deal card opened: suggest the deal's next task if it has none
function afterDealPanel() {
  const id = DLEAD; DLEAD = null; if (!id) return;
  const d = DEALS.find((x) => x.id === id);
  if (d && !d.next_task && dKind(d.stage) === 'open') dealTaskDialog(d, null, 'الصفقة دي مالهاش مهمة: حط الخطوة الجاية وموعدها');
}

// settings: the deal stages (rename, reorder, add, delete); the won / lost ones stay last
function dealStagesCard() {
  const st = DST();
  return scard('مراحل الصفقات', 'مراحل لوحة الصفقات، منفصلة عن مراحل العملاء. المرحلتان الأخيرتان (نجاح / خسارة) تُغلقان الصفقة.', `${st.map((s, i) => `<div class="srow"><i class="dot" style="background:${dColor(s.id)}"></i><input data-dsn="${i}" value="${esc(s.n)}" aria-label="الاسم"><input data-dse="${i}" value="${esc(s.en || '')}" placeholder="الاسم بالإنجليزية" dir="ltr" aria-label="بالإنجليزية"><span>${(s.k || 'open') !== 'open' ? `<span class="tag ${s.k === 'won' ? 'good' : 'bad'}">${s.k === 'won' ? 'نجاح' : 'خسارة'}</span>` : `<span class="row" style="gap:2px">${i > 0 ? `<button class="btn xs ghost" data-dsm="${i}" data-dir="-1" title="للأعلى">▲</button>` : ''}${(st[i + 1]?.k || 'open') === 'open' && st[i + 1] ? `<button class="btn xs ghost" data-dsm="${i}" data-dir="1" title="للأسفل">▼</button>` : ''}</span>`}</span><span>${(s.k || 'open') === 'open' && st.filter((x) => (x.k || 'open') === 'open').length > 1 ? `<button class="btn xs danger" data-dsd="${i}">${ico('trash', 's')}</button>` : ''}</span></div>`).join('')}
<form id="dsAdd" class="row" style="margin-top:10px"><input id="dsAddN" placeholder="اسم مرحلة جديدة" required><button class="btn">${ico('plus', 's')}إضافة</button></form>`);
}
function bindDealStages(v) {
  const save = (st) => saveSettings({ dealStages: st });
  const sup = (a, key) => v.querySelectorAll(`[data-${a}]`).forEach((c) => (c.onchange = () => { const st = structuredClone(DST()); const i = +c.getAttribute('data-' + a); st[i][key] = c.value.trim() || (key === 'n' ? st[i].n : ''); save(st); }));
  sup('dsn', 'n'); sup('dse', 'en');
  v.querySelectorAll('[data-dsm]').forEach((b) => (b.onclick = () => { const st = structuredClone(DST()); const i = +b.dataset.dsm, j = i + +b.dataset.dir; [st[i], st[j]] = [st[j], st[i]]; save(st); }));
  v.querySelectorAll('[data-dsd]').forEach((b) => (b.onclick = () => { const st = structuredClone(DST()); const [x] = st.splice(+b.dataset.dsd, 1); if (DEALS.some((d) => d.stage === x.id)) return toast('انقل الصفقات من هذه المرحلة أولاً', true); save(st); }));
  const f = $('dsAdd'); if (f) f.onsubmit = (e) => { e.preventDefault(); const st = structuredClone(DST()); const i = st.findIndex((s) => s.k && s.k !== 'open'); st.splice(i < 0 ? st.length : i, 0, { id: 'd' + Date.now().toString(36), n: $('dsAddN').value.trim(), k: 'open' }); save(st); };
}
