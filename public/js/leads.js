// Leads: pipeline board (kanban) + list, advanced filters on every field, saved views, bulk actions, CSV export
const DEF_COLS = ['name', 'phone', 'stage', 'agent', 'src', 'campaign', 'task', 'last_act', 'created_at', 'value'];
const LV = Object.assign({ mode: 'board', filter: { logic: 'and', conds: [] }, quick: '', sort: { k: 'last_act', d: -1 }, cols: DEF_COLS, showClosed: false, viewId: '' }, LS.get('lv', {}));
LV.q = ''; LV.page = 0; LV.sel = new Set(); LV.more = {};
let FD = null; // filter draft while the panel is open
let lvMenu = '';
const saveLV = () => LS.set('lv', { mode: LV.mode, filter: LV.filter, quick: LV.quick, sort: LV.sort, cols: LV.cols, showClosed: LV.showClosed, viewId: LV.viewId });

const QF = {
  mine: ['عملائي', (l) => l.agent_id === ME.id, () => isAdmin()],
  wait: ['بانتظار الرد', needsReply], late: ['تجاوز المهلة', isLate], new: ['جديد', (l) => l.stage === 'new'],
  over: ['متابعة متأخرة', (l) => !isClosed(l) && taskSt(l) === 'over'], today: ['متابعات اليوم', (l) => !isClosed(l) && taskSt(l) === 'today'],
  notask: ['بدون متابعة', (l) => !isClosed(l) && !l.next_task], unread: ['غير مقروء', (l) => l.unread > 0], esc: ['3 محاولات', (l) => l.escalated && !isClosed(l)],
};
const prio = (l) => (isLate(l) ? 0 : needsReply(l) ? 1 : l.escalated && !isClosed(l) ? 2 : taskSt(l) === 'over' ? 3 : 4);
const closedFilterUsed = () => (LV.filter.conds || []).some((c) => condOk(c) && ['stage', 'status', 'won_at', 'lost_at', 'close_reason'].includes(c.k));
function leadsBase() {
  let L = searchLeads(LEADS, LV.q);
  L = applyFilter(L, LV.filter);
  if (LV.quick && QF[LV.quick]) L = L.filter(QF[LV.quick][1]);
  return L;
}
function leadsList() { const L = leadsBase(); return LV.showClosed || closedFilterUsed() ? L : L.filter((l) => !isClosed(l)); }
const allViews = () => [...(PREFS.views || []).map((v) => ({ ...v, mine: true })), ...(S.views || []).map((v) => ({ ...v, shared: true }))];

V.leads = () => {
  const L = leadsList();
  const cur = allViews().find((v) => v.id === LV.viewId);
  const conds = (LV.filter.conds || []).filter(condOk);
  const qn = (k) => searchLeads(LEADS, LV.q).filter(QF[k][1]).length;
  return `<div class="page full">
<div class="tb">
 <div class="popw"><button class="btn" id="lvViews">${ico('star', 's')}${esc(cur?.name || 'جميع العملاء')}${ico('down', 's')}</button>${lvMenu === 'views' ? viewsMenu(cur) : ''}</div>
 <div class="seg" role="group" aria-label="طريقة العرض"><button data-lm="board" aria-pressed="${LV.mode === 'board'}">${ico('kanban', 's')}مسار المبيعات</button><button data-lm="list" aria-pressed="${LV.mode === 'list'}">${ico('list', 's')}قائمة</button></div>
 <div class="srch"><input id="lvQ" type="search" placeholder="البحث في العملاء" value="${esc(LV.q)}">${ico('search', 's')}</div>
 <button class="btn${conds.length ? ' on' : ''}" id="lvF">${ico('filter', 's')}تصفية متقدمة${conds.length ? ` <span class="k">${conds.length}</span>` : ''}</button>
 <span class="end">
  <span class="sm muted">${L.length} عميل محتمل${L.length ? ` · ${money(L.reduce((a, l) => a + (l.value || 0), 0))}` : ''}</span>
  ${LV.mode === 'list' ? `<div class="popw"><button class="btn" id="lvCols">${ico('cols', 's')}الأعمدة</button>${lvMenu === 'cols' ? colsMenu() : ''}</div>` : `<button class="btn" id="lvCard">${ico('cols', 's')}تخصيص البطاقة</button><label class="chk sm"><input type="checkbox" id="lvClosed"${LV.showClosed ? ' checked' : ''}> عرض المغلق</label>`}
  <button class="btn" id="lvExport" title="تصدير CSV">${ico('dl', 's')}تصدير</button>
 </span>
</div>
<div class="tb2">${Object.entries(QF).filter(([, q]) => !q[2] || q[2]()).map(([k, [n]]) => { const c = qn(k); return `<button class="qf" data-qf="${k}" aria-pressed="${LV.quick === k}">${n}${c && ['wait', 'late', 'over', 'esc', 'unread'].includes(k) ? ` <b>${c}</b>` : c ? ` <span class="faint">${c}</span>` : ''}</button>`; }).join('')}
${conds.length ? `<span style="width:1px;height:20px;background:var(--line2);margin:0 4px"></span>${conds.map((c, i) => `<span class="chip">${esc(condLabel(c))}<button data-rmc="${i}" aria-label="إزالة الشرط">${ico('x', 's')}</button></span>`).join('')}${conds.length > 1 ? `<span class="tag o">${LV.filter.logic === 'or' ? 'أي شرط' : 'كل الشروط'}</span>` : ''}<button class="btn ghost sm" id="lvClr">مسح عوامل التصفية</button>` : ''}</div>
${LV.mode === 'board' ? boardView(L) : listView(L)}
</div>`;
};

// ---------- views menu ----------
function viewsMenu(cur) {
  const vs = allViews();
  return `<div class="pop" style="min-width:260px"><button class="mi${!LV.viewId ? ' on' : ''}" data-vw="">${ico('users', 's')}جميع العملاء</button>
${vs.length ? '<hr>' : ''}${vs.map((v) => `<button class="mi${v.id === LV.viewId ? ' on' : ''}" data-vw="${esc(v.id)}">${ico(v.mode === 'list' ? 'list' : 'kanban', 's')}${esc(v.name)}${v.shared ? '<small>مشترك</small>' : ''}</button>`).join('')}
<hr><button class="mi" id="vwSave">${ico('save', 's')}حفظ التصفية الحالية كعرض جديد</button>
${cur && (cur.mine || isAdmin()) ? `<button class="mi" id="vwUpd">${ico('edit', 's')}تحديث "${esc(cur.name)}" بالتصفية الحالية</button><button class="mi danger" id="vwDel">${ico('trash', 's')}حذف العرض</button>` : ''}</div>`;
}
function snapshot() { return { mode: LV.mode, filter: structuredClone(LV.filter), quick: LV.quick, cols: [...LV.cols], showClosed: LV.showClosed, sort: { ...LV.sort } }; }
function applyView(v) { if (!v) { LV.viewId = ''; LV.filter = { logic: 'and', conds: [] }; LV.quick = ''; } else { Object.assign(LV, structuredClone({ mode: v.mode, filter: v.filter || { logic: 'and', conds: [] }, quick: v.quick || '', cols: v.cols || DEF_COLS, showClosed: !!v.showClosed, sort: v.sort || LV.sort })); LV.viewId = v.id; } LV.page = 0; saveLV(); }
async function saveViewDialog() {
  dialog(`${dHead('حفظ كعرض', 'يحفظ العرض التصفية وطريقة العرض والأعمدة، وتجده في القائمة مباشرة')}<form id="vwF"><div class="db">
<label class="form f"><span>اسم العرض</span><input id="vwN" required placeholder="مثلاً: عملاء تركيا المهتمون"></label>
${isAdmin() ? '<label class="chk"><input type="checkbox" id="vwSh"> مشترك مع كل الفريق</label>' : ''}</div>
<div class="df"><button class="btn pri">حفظ</button><button type="button" class="btn" data-close>إلغاء</button></div></form>`);
  bindClose();
  $('vwF').onsubmit = async (e) => {
    e.preventDefault();
    const v = { id: 'v' + Date.now().toString(36), name: $('vwN').value.trim(), ...snapshot() };
    if ($('vwSh')?.checked) { const r = await tryApi(() => api('/api/settings', { method: 'PUT', body: { views: [...(S.views || []), v] } }), 'تم حفظ العرض لكل الفريق'); if (r) S = { ...S, views: r.views }; }
    else { savePrefs({ views: [...(PREFS.views || []), v] }); toast('تم حفظ العرض'); }
    LV.viewId = v.id; saveLV(); closeDialog(); render();
  };
}
async function updateView(del) {
  const v = allViews().find((x) => x.id === LV.viewId); if (!v) return;
  const ch = (arr) => (del ? arr.filter((x) => x.id !== v.id) : arr.map((x) => (x.id === v.id ? { ...x, ...snapshot() } : x)));
  if (v.shared) { const r = await tryApi(() => api('/api/settings', { method: 'PUT', body: { views: ch(S.views || []) } }), del ? 'تم حذف العرض' : 'تم تحديث العرض'); if (r) S = { ...S, views: r.views }; }
  else { savePrefs({ views: ch(PREFS.views || []) }); toast(del ? 'تم حذف العرض' : 'تم تحديث العرض'); }
  if (del) LV.viewId = '';
  saveLV(); render();
}

// ---------- board ----------
// ---------- card layout (what shows on a pipeline card) ----------
const CARD_FIXED = [
  ['src', 'المصدر والحملة', 'line'], ['msg', 'آخر رسالة', 'line'], ['phone', 'الرقم', 'chip'], ['email', 'البريد الإلكتروني', 'chip'],
  ['campaign', 'الحملة', 'chip'], ['adset', 'المجموعة الإعلانية', 'chip'], ['ad', 'الإعلان', 'chip'], ['form', 'النموذج', 'chip'],
  ['created', 'تاريخ الدخول', 'chip'], ['frt', 'وقت الرد الأول', 'chip'], ['tags', 'الوسوم', 'chip'],
  ['time', 'آخر نشاط', 'head'], ['agent', 'المندوب', 'foot'], ['status', 'شارات الحالة', 'foot'], ['task', 'المتابعة القادمة', 'foot'], ['value', 'القيمة', 'foot'], ['quick', 'أزرار سريعة عند المرور', 'hover'],
];
const cardEls = () => [...CARD_FIXED.slice(0, 11), ...S.fields.map((f) => ['cf:' + f.id, f.n, 'chip']), ...CARD_FIXED.slice(11)];
const CARD_BUILTIN = () => ({ items: ['src', 'msg', ...S.fields.filter((f) => f.card).map((f) => 'cf:' + f.id), 'tags', 'time', 'agent', 'status', 'task', 'value', 'quick'], labels: true });
const cardCfg = () => { const c = PREFS.card || S.card || CARD_BUILTIN(); const ok = new Set(cardEls().map((e) => e[0])); return { labels: c.labels !== false, items: (c.items || []).filter((k) => ok.has(k)) }; };
function cardPart(l, k, labels) {
  const chip = (n, v, cls = '') => (v === '' || v == null ? '' : `<span class="${cls}">${labels && n ? `<i>${esc(n)}:</i> ` : ''}${v}</span>`);
  if (k === 'src') return `<div class="sub">${l.src === 'wa' ? ico('wa', 's') : l.src === 'fb' ? ico('fb', 's') : ico('phone', 's')}<span>${esc(l.campaign || l.form || SRC[l.src] || '')}</span></div>`;
  if (k === 'msg') return l.last_msg_text ? `<div class="msg${l.last_msg_dir === 'in' ? ' in' : ''}" dir="auto">${l.last_msg_dir === 'out' ? 'أنت: ' : ''}${esc(l.last_msg_text)}</div>` : '';
  if (k === 'phone') return l.phone ? chip('', `<bdi dir="ltr">+${esc(l.phone)}</bdi>`) : l.pn_hidden ? '<span class="tag warn">رقم مخفي</span>' : '';
  if (k === 'email') return chip('', l.email ? `<bdi dir="ltr">${esc(l.email)}</bdi>` : '');
  if (['campaign', 'adset', 'ad', 'form'].includes(k)) return chip(cardEls().find((e) => e[0] === k)[1], l[k] ? esc(l[k]) : '');
  if (k === 'created') return chip('دخل', dShort(l.created_at));
  if (k === 'frt') return chip('الرد الأول', l.first_response_min ? fmtMin(l.first_response_min) : '');
  if (k === 'tags') return (l.tags || []).map((t) => `<span class="tag sec">${esc(t)}</span>`).join('');
  if (k.startsWith('cf:')) { const f = S.fields.find((x) => 'cf:' + x.id === k); const v = (l.cf || {})[f.id]; return v === '' || v == null ? '' : chip(f.n, esc(cfList(v).join('، '))); }
  return '';
}
function card(l, cfg = cardCfg()) {
  const late = isLate(l), w = needsReply(l);
  const ts = taskSt(l);
  const on = new Set(cfg.items), kind = Object.fromEntries(cardEls().map((e) => [e[0], e[2]]));
  // body: lines and chips in the chosen order; neighbouring chips share one row
  let body = '', chips = '';
  // postponed: always show until when (red once the date has come)
  if (l.postponed_until && stO(l.stage).date) { const due = T(l.postponed_until) <= Date.now(); chips += `<span class="tag${due ? ' bad' : ''}" title="مؤجل حتى">${ico('clock', 's')}${dShort(T(l.postponed_until))}</span>`; }
  for (const k of cfg.items) {
    if (!['line', 'chip'].includes(kind[k])) continue;
    const h = cardPart(l, k, cfg.labels);
    if (kind[k] === 'chip') { chips += h; continue; }
    if (chips) { body += `<div class="flds">${chips}</div>`; chips = ''; }
    body += h;
  }
  if (chips) body += `<div class="flds">${chips}</div>`;
  const badges = [];
  if (on.has('status')) {
    if (late) badges.push(`<span class="tag bad">بانتظار ${ago(T(l.last_in_at))}</span>`);
    else if (w) badges.push('<span class="tag warn">بانتظار الرد</span>');
    if (l.escalated && !isClosed(l)) badges.push('<span class="tag warn">3 محاولات</span>');
    else if (l.attempts && !isClosed(l) && !w) badges.push(`<span class="tag o">محاولة ${l.attempts}/3</span>`);
    if (l.close_reason) badges.push(`<span class="tag o">${esc(l.close_reason)}</span>`);
  }
  const foot = `${on.has('agent') ? `<span class="who">${avatar(uName(l.agent_id), l.agent_id, 'sm')}${esc(uName(l.agent_id))}</span>` : '<span class="grow"></span>'}${badges.join('')}${on.has('task') ? (l.next_task ? `<span class="due ${ts}">${ico('clock', 's')}${fmtDue(T(l.next_task.due))}</span>` : !isClosed(l) ? '<span class="due faint">بدون متابعة</span>' : '') : ''}${on.has('value') && l.value ? `<span class="tag good num">${money(l.value)}</span>` : ''}`;
  return `<div class="kc${late ? ' late' : ''}" draggable="true" data-id="${l.id}">
<div class="t"><b dir="auto">${esc(l.name)}</b>${l.unread ? `<span class="ubadge">${l.unread}</span>` : on.has('time') ? `<span class="tm">${ago(lastAct(l))}</span>` : ''}</div>
${body}${/class="(who|tag|due)/.test(foot) ? `<div class="ft">${foot}</div>` : ''}
${on.has('quick') ? `<div class="qa">${l.phone ? `<button data-qcall="${l.id}" title="تسجيل مكالمة">${ico('phone', 's')}</button><a href="${waLink(l.phone)}" target="_blank" rel="noopener" title="فتح في واتساب">${ico('wa', 's')}</a>` : ''}<button data-qtask="${l.id}" title="متابعة جديدة">${ico('clock', 's')}</button></div>` : ''}
</div>`;
}
let CD = null; // card layout being edited
function cardDialog() {
  if (!CD) CD = structuredClone(cardCfg());
  const els = cardEls(), name = Object.fromEntries(els.map((e) => [e[0], e[1]]));
  const kindN = { line: 'سطر', chip: 'شارة', head: 'سطر الاسم', foot: 'أسفل البطاقة', hover: 'عند المرور' };
  const kind = Object.fromEntries(els.map((e) => [e[0], e[2]]));
  const off = els.filter((e) => !CD.items.includes(e[0]));
  const sample = [...LEADS].sort((a, b) => Object.keys(b.cf || {}).length + (b.tags || []).length + (b.last_msg_text ? 2 : 0) - (Object.keys(a.cf || {}).length + (a.tags || []).length + (a.last_msg_text ? 2 : 0)))[0];
  const src = PREFS.card ? 'تخصيصك الشخصي' : S.card ? 'الافتراضي المعتمد للفريق' : 'الافتراضي';
  dialog(`${dHead('تخصيص البطاقة', `اختر ما يظهر على بطاقة العميل في مسار المبيعات ورتّبه. المطبّق الآن: ${src}`)}
<div class="db cdg"><div class="cdl">
<div class="h">ظاهر على البطاقة <span class="faint">(${CD.items.length})</span></div>
${CD.items.map((k, i) => `<div class="cdi on"><input type="checkbox" checked data-cdk="${esc(k)}"><span class="grow">${esc(name[k])}</span><small class="faint">${kindN[kind[k]]}</small><button class="ib xs" data-up="${i}" ${i ? '' : 'disabled'} aria-label="أعلى">↑</button><button class="ib xs" data-dn="${i}" ${i < CD.items.length - 1 ? '' : 'disabled'} aria-label="أسفل">↓</button></div>`).join('')}
<div class="h" style="margin-top:10px">مخفي</div>
${off.map((e) => `<label class="cdi"><input type="checkbox" data-cdk="${esc(e[0])}"><span class="grow">${esc(e[1])}</span><small class="faint">${kindN[e[2]]}</small></label>`).join('') || '<p class="sm faint">لا شيء</p>'}
<label class="chk sm" style="margin-top:10px"><input type="checkbox" id="cdLab" ${CD.labels ? 'checked' : ''}> إظهار أسماء الحقول (مثل "المدينة:")</label>
</div><div class="cdp"><div class="h">معاينة</div><div class="cdpv">${sample ? card(sample, CD) : '<p class="empty">لا يوجد عملاء للمعاينة</p>'}</div><p class="sm faint">الترتيب يطبَّق على الأسطر والشارات. المندوب والحالة والمتابعة والقيمة تبقى أسفل البطاقة.</p></div></div>
<div class="df"><button class="btn pri" id="cdSave">حفظ لي</button>${isAdmin() ? '<button class="btn" id="cdTeam">اعتماد للفريق كله</button>' : ''}<button class="btn ghost" id="cdReset">استعادة الافتراضي</button><span class="grow"></span><button class="btn" data-close id="cdX">إلغاء</button></div>`, true);
  bindClose();
  const d = $('dlg');
  $('cdX').onclick = () => { CD = null; closeDialog(); };
  d.querySelector('[data-close].x')?.addEventListener('click', () => (CD = null));
  d.querySelectorAll('[data-cdk]').forEach((c) => (c.onchange = () => { const k = c.dataset.cdk; CD.items = c.checked ? [...CD.items, k] : CD.items.filter((x) => x !== k); cardDialog(); }));
  d.querySelectorAll('[data-up]').forEach((b) => (b.onclick = () => { const i = +b.dataset.up; [CD.items[i - 1], CD.items[i]] = [CD.items[i], CD.items[i - 1]]; cardDialog(); }));
  d.querySelectorAll('[data-dn]').forEach((b) => (b.onclick = () => { const i = +b.dataset.dn; [CD.items[i + 1], CD.items[i]] = [CD.items[i], CD.items[i + 1]]; cardDialog(); }));
  $('cdLab').onchange = (e) => { CD.labels = e.target.checked; cardDialog(); };
  const done = (msg) => { CD = null; closeDialog(); toast(msg); render(); };
  $('cdSave').onclick = async () => { PREFS.card = CD; await tryApi(() => api('/api/me/prefs', { method: 'PUT', body: { card: CD } })); done('تم حفظ شكل البطاقة ✓'); };
  if ($('cdTeam')) $('cdTeam').onclick = async () => { const c = CD; PREFS.card = null; await tryApi(() => api('/api/me/prefs', { method: 'PUT', body: { card: null } })); await tryApi(() => api('/api/settings', { method: 'PUT', body: { card: c } })); S.card = c; done('أصبح هذا الشكل الافتراضي للفريق ✓'); };
  $('cdReset').onclick = () => { CD = structuredClone((PREFS.card && S.card) || CARD_BUILTIN()); cardDialog(); };
}
function boardView(L) {
  const col = (s) => {
    const c = L.filter((l) => l.stage === s.id).sort(s.date ? (a, b) => (T(a.postponed_until) || 9e15) - (T(b.postponed_until) || 9e15)
      : (a, b) => prio(a) - prio(b) || lastAct(b) - lastAct(a));
    const v = c.reduce((a, l) => a + (l.value || 0), 0);
    const lim = LV.more[s.id] || 60;
    return `<div class="col${isClosedId(s.id) ? ' closed' : ''}" data-st="${esc(s.id)}" style="--c:${stC(s.id)}"><div class="ch"><div class="t"><b>${esc(s.n)}</b><span class="n">${c.length}</span><button class="add" data-addst="${esc(s.id)}" title="عميل جديد في هذه المرحلة">${ico('plus', 's')}</button></div><div class="s">${v ? `<span class="num">${money(v)}</span>` : ''}${s.sla ? `<span>${esc(s.sla)}</span>` : ''}</div></div>
<div class="cards">${c.slice(0, lim).map((l) => card(l)).join('') || '<p class="empty" style="padding:16px 4px">لا يوجد</p>'}${c.length > lim ? `<button class="btn sm ghost" data-more="${esc(s.id)}">عرض ${Math.min(60, c.length - lim)} أيضاً</button>` : ''}</div></div>`;
  };
  const cs = closedStages(), all = leadsBase();
  const closed = LV.showClosed || closedFilterUsed() ? cs.map(col).join('')
    : cs.map((s) => `<div class="col shut" data-st="${esc(s.id)}" data-open-closed style="--c:${stC(s.id)}" title="عرض ${esc(s.n)}"><span class="n tag">${all.filter((l) => l.stage === s.id).length}</span><span class="vt">${esc(s.n)}</span></div>`).join('');
  return `<div class="board" role="region" aria-label="مسار المبيعات" tabindex="0"><div class="cols">${openStages().map(col).join('')}${closed}</div></div>
<div class="dropbar" id="dropbar" hidden>${[['won', 'w', 'تم التعاقد'], ['lost', 'l', 'خسارة'], ['junk', 'j', 'غير صالح']].filter(([k]) => firstOf(k)).map(([k, c, n]) => `<div class="${c}" data-st="${esc(firstOf(k))}">${n}</div>`).join('')}</div>`;
}
const isClosedId = (id) => kind(id) !== 'open';

// ---------- list ----------
function colDefs() {
  const base = { name: 'الاسم', ...Object.fromEntries(FIELDS().map((f) => [f.k, f.n])) };
  delete base.wait; delete base.late; delete base.unread; delete base.esc; delete base.has_chat; delete base.status;
  return base;
}
function cell(l, k) {
  switch (k) {
    case 'name': return `<div class="nm">${lav(l)}<span dir="auto">${esc(l.name)}${l.wa_username ? `<bdi class="wun" dir="ltr">@${esc(l.wa_username)}</bdi>` : ''}</span>${l.unread ? `<span class="ubadge">${l.unread}</span>` : ''}${isLate(l) ? '<span class="tag bad">تجاوز المهلة</span>' : needsReply(l) ? '<span class="tag warn">بانتظار الرد</span>' : ''}</div>`;
    case 'phone': return phoneH(l.phone);
    case 'stage': return stTag(l.stage) + (l.close_reason ? ` <span class="tag o">${esc(l.close_reason)}</span>` : '');
    case 'agent': return `<span class="row">${avatar(uName(l.agent_id), l.agent_id, 'sm')}${esc(uName(l.agent_id))}</span>`;
    case 'src': return `<span class="tag ${SRCT[l.src] || ''}">${esc(SRC[l.src] || l.src)}</span>`;
    case 'tags': return (l.tags || []).map((t) => `<span class="tag sec">${esc(t)}</span>`).join(' ') || '<span class="faint">—</span>';
    case 'task': return l.next_task ? `<span class="due ${taskSt(l)}">${fmtDue(T(l.next_task.due))}</span> <span class="sm muted">${esc(l.next_task.text)}</span>` : '<span class="faint">—</span>';
    case 'value': return `<span class="num">${money(l.value)}</span>`;
    case 'last_act': return ago(lastAct(l));
    case 'created_at': case 'won_at': case 'lost_at': case 'last_in_at': return l[k] ? dShort(l[k]) : '<span class="faint">—</span>';
  }
  const f = FIELD(k); if (!f) return '';
  const v = f.g(l);
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '<span class="faint">—</span>';
  if (f.t === 'bool') return v ? 'نعم' : 'لا';
  if (f.t === 'select' && f.o) { const o = Object.fromEntries(f.o()); return esc(o[v] || v); }
  if (Array.isArray(v)) return esc(v.join('، '));
  if (f.t === 'date') return dShort(v);
  return `<span dir="auto">${esc(v)}</span>`;
}
const cellText = (l, k) => { const d = document.createElement('div'); d.innerHTML = cell(l, k); return d.textContent.replace(/\s+/g, ' ').trim().replace(/^—$/, ''); };
function sortKey(k) {
  if (k === 'name') return (l) => (l.name || '').toLowerCase();
  if (k === 'stage') return (l) => S.stages.findIndex((s) => s.id === l.stage);
  if (k === 'agent') return (l) => uName(l.agent_id);
  if (k === 'task') return (l) => (l.next_task ? T(l.next_task.due) : Infinity);
  const f = FIELD(k); if (!f) return lastAct;
  return (l) => { const v = f.g(l); return f.t === 'date' ? (typeof v === 'number' ? v : T(v)) : Array.isArray(v) ? v.join(',') : v ?? ''; };
}
function listView(L) {
  const key = sortKey(LV.sort.k), d = LV.sort.d;
  L = [...L].sort((a, b) => { const x = key(a), y = key(b); return (x > y ? 1 : x < y ? -1 : 0) * d; });
  const per = 100, pages = Math.max(1, Math.ceil(L.length / per)); if (LV.page >= pages) LV.page = 0;
  const P = L.slice(LV.page * per, LV.page * per + per);
  const cd = colDefs(), cols = LV.cols.filter((c) => cd[c]);
  const nsel = LV.sel.size;
  const allOn = P.length && P.every((l) => LV.sel.has(l.id));
  return `${nsel ? `<div class="bulk"><b>${nsel} محدد</b>
<select id="bkStage">${opt(S.stages.map((s) => [s.id, s.n]), '', 'نقل إلى مرحلة…')}</select>
${isAdmin() ? `<select id="bkAg">${opt(agents().map((a) => [a.id, a.name]), '', 'تحويل إلى مندوب…')}</select>` : ''}
<select id="bkTag">${opt(S.tags.map((t) => [t, t]), '', 'إضافة وسم…')}</select>
<button class="btn sm" id="bkCsv">${ico('dl', 's')}تصدير المحدد</button>
${isAdmin() ? `<button class="btn sm danger" id="bkDel">${ico('trash', 's')}حذف</button>` : ''}
<button class="x" id="bkX" aria-label="إلغاء التحديد">×</button></div>` : ''}
<div class="tw"><table><thead><tr><th class="cb"><input type="checkbox" id="lvAll"${allOn ? ' checked' : ''} aria-label="تحديد الكل"></th>${cols.map((c) => `<th class="s${['value', 'attempts', 'first_response_min'].includes(c) ? ' n' : ''}" data-sort="${esc(c)}">${esc(cd[c])}${LV.sort.k === c ? ` <span class="ar">${d > 0 ? '↑' : '↓'}</span>` : ''}</th>`).join('')}</tr></thead>
<tbody>${P.map((l) => `<tr data-id="${l.id}" class="${LV.sel.has(l.id) ? 'sel' : ''}"><td class="cb"><input type="checkbox" data-sel="${l.id}"${LV.sel.has(l.id) ? ' checked' : ''} aria-label="تحديد"></td>${cols.map((c) => `<td class="${['value', 'attempts', 'first_response_min'].includes(c) ? 'n' : ''}">${cell(l, c)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length + 1}"><div class="empty"><b>لا يوجد عملاء بهذه التصفية</b>جرّب إزالة شرط أو تغيير العرض</div></td></tr>`}</tbody></table></div>
${pages > 1 ? `<div class="pager">${LV.page * per + 1}–${Math.min(L.length, LV.page * per + per)} من ${L.length}<button class="btn sm" data-pg="-1"${LV.page ? '' : ' disabled'}>${ico('right', 's')}</button><button class="btn sm" data-pg="1"${LV.page < pages - 1 ? '' : ' disabled'}>${ico('left', 's')}</button></div>` : ''}`;
}
function colsMenu() {
  const cd = colDefs();
  const groups = [['أساسي', Object.keys(cd).filter((k) => !k.startsWith('cf:') && !k.startsWith('ans:'))], ['الحقول المخصصة', Object.keys(cd).filter((k) => k.startsWith('cf:'))], ['إجابات النموذج', Object.keys(cd).filter((k) => k.startsWith('ans:'))]];
  return `<div class="pop end" style="width:280px;max-height:60vh;overflow:auto">${groups.filter((g) => g[1].length).map(([n, ks]) => `<div class="h">${n}</div>${ks.map((k) => `<label class="mi"><input type="checkbox" data-col="${esc(k)}"${LV.cols.includes(k) ? ' checked' : ''}${k === 'name' ? ' disabled' : ''}> ${esc(cd[k])}</label>`).join('')}`).join('')}<hr><button class="mi" id="colReset">استعادة الأعمدة الافتراضية</button></div>`;
}
function exportCsv(L) {
  const cd = colDefs(), cols = LV.cols.filter((c) => cd[c]);
  const extra = ['email', 'adset', 'ad', 'form'].filter((c) => !cols.includes(c));
  const all = [...cols, ...extra];
  const rows = [['ID', ...all.map((c) => cd[c] || c)], ...L.map((l) => [l.id, ...all.map((c) => (c === 'phone' ? (l.phone ? '+' + l.phone : '') : c === 'last_act' ? new Date(lastAct(l)).toISOString().slice(0, 16).replace('T', ' ') : cellText(l, c)))])];
  download(`leads-${new Date().toISOString().slice(0, 10)}.csv`, csv(rows));
  toast(`تم التصدير ${L.length} عميل محتمل`);
}

// ---------- advanced filter panel ----------
let FTGT = null; // who the filter panel is editing: null = the leads page, or { get, set, count, fields?, groups?, title?, noun? }
const PF = () => (FTGT && FTGT.fields ? FTGT.fields() : FIELDS());
function openFilter(tgt = null) { FTGT = tgt && tgt.get ? tgt : null; FD = structuredClone(FTGT ? FTGT.get() : LV.filter); if (!FD.conds.length) FD.conds.push({ k: 'stage', op: 'in', v: [] }); drawFilter(); $('fpanel').classList.add('open'); $('scrim').classList.add('open'); }
function closeFilter() { FD = null; $('fpanel').classList.remove('open'); if (!$('lp').classList.contains('open')) $('scrim').classList.remove('open'); }
function fieldSelect(c, i) {
  const F = PF().filter((f) => !['last_in_at'].includes(f.k));
  const g = FTGT && FTGT.groups ? FTGT.groups(F) : [['البيانات', F.filter((f) => ['name', 'phone', 'email', 'stage', 'status', 'agent', 'tags', 'value', 'close_reason'].includes(f.k))],
    ['المصدر والإعلان', F.filter((f) => ['src', 'campaign', 'adset', 'ad', 'form'].includes(f.k))],
    ['المتابعة والتواصل', F.filter((f) => ['task', 'wait', 'late', 'unread', 'esc', 'has_chat', 'attempts', 'first_response_min'].includes(f.k))],
    ['التواريخ', F.filter((f) => f.t === 'date')],
    ['الحقول المخصصة', F.filter((f) => f.k.startsWith('cf:'))], ['إجابات نموذج فيسبوك', F.filter((f) => f.k.startsWith('ans:'))]];
  return `<select data-fk="${i}" aria-label="الحقل">${g.filter((x) => x[1].length).map(([n, fs]) => `<optgroup label="${n}">${fs.map((f) => `<option value="${esc(f.k)}"${f.k === c.k ? ' selected' : ''}>${esc(f.n)}</option>`).join('')}</optgroup>`).join('')}</select>`;
}
function valInput(c, i, f) {
  if (NOVAL.includes(c.op)) return '<span></span>';
  if (f.t === 'select' || f.t === 'multi') { const sel = Array.isArray(c.v) ? c.v : []; const o = f.o(); return o.length ? `<div class="vals">${o.map(([v, n]) => `<label><input type="checkbox" data-fv="${i}" value="${esc(v)}"${sel.includes(String(v)) ? ' checked' : ''}>${esc(n)}</label>`).join('')}</div>` : '<span class="sm faint">لا توجد قيم بعد</span>'; }
  if (f.t === 'number') return c.op === 'btw' ? `<div class="two"><input type="number" data-fv2="${i}:0" value="${esc((c.v || [])[0] ?? '')}" placeholder="من"><input type="number" data-fv2="${i}:1" value="${esc((c.v || [])[1] ?? '')}" placeholder="إلى"></div>` : `<input type="number" data-fvt="${i}" value="${esc(c.v ?? '')}">`;
  if (f.t === 'date') return c.op === 'btw' ? `<div class="two"><input type="date" data-fv2="${i}:0" value="${esc((c.v || [])[0] || '')}"><input type="date" data-fv2="${i}:1" value="${esc((c.v || [])[1] || '')}"></div>` : `<input type="number" min="1" data-fvt="${i}" value="${esc(c.v ?? (c.op === 'older' ? 30 : 7))}" placeholder="عدد الأيام">`;
  return `<input data-fvt="${i}" value="${esc(c.v ?? '')}" placeholder="القيمة" dir="auto">`;
}
function drawFilter() {
  const n = FTGT ? FTGT.count(FD) : applyFilter(searchLeads(LEADS, LV.q), FD).length, F = PF();
  $('fpanel').innerHTML = `<div class="hd"><div><h3>تصفية متقدمة</h3><p class="sm muted">${FTGT && FTGT.title ? FTGT.title : 'على أي حقل في العميل، بما في ذلك الحقول المخصصة وإجابات النموذج'}</p></div><button class="x" id="fpX" style="margin-inline-start:auto" aria-label="إغلاق">×</button></div>
<div class="bd"><div class="row" style="margin-bottom:12px"><span class="sm b">${FTGT && FTGT.noun ? FTGT.noun[1] : 'اعرض العملاء الذين لديهم'}</span><div class="seg"><button data-lg="and" aria-pressed="${FD.logic !== 'or'}">كل الشروط</button><button data-lg="or" aria-pressed="${FD.logic === 'or'}">أي شرط</button></div></div>
${FD.conds.map((c, i) => { const f = FIELD(c.k, F) || F[0]; return `<div class="cond">${fieldSelect(c, i)}<select data-fo="${i}" aria-label="الشرط">${opt(OPS[f.t], c.op)}</select>${valInput(c, i, f)}<button class="x" data-frm="${i}" aria-label="إزالة">×</button></div>`; }).join('')}
<button class="btn sm" id="fpAdd">${ico('plus', 's')}إضافة شرط</button></div>
<div class="ft"><button class="btn pri" id="fpOk">${FTGT && FTGT.noun ? FTGT.noun[0](n) : `عرض ${n} عميل محتمل`}</button><button class="btn" id="fpClr">مسح الكل</button><span class="grow"></span>${FTGT ? '' : `<button class="btn ghost" id="fpSave">${ico('save', 's')}حفظ كعرض</button>`}</div>`;
  const p = $('fpanel'), on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
  on('fpX', closeFilter);
  on('fpAdd', () => { FD.conds.push(FTGT && FTGT.fields ? { k: 'stage', op: 'in', v: [] } : { k: 'campaign', op: 'in', v: [] }); drawFilter(); });
  on('fpClr', () => { FD.conds = []; drawFilter(); });
  on('fpOk', () => { const f = { logic: FD.logic, conds: FD.conds.filter((c) => condOk(c, PF())) }; if (FTGT) { FTGT.set(f); closeFilter(); render(); return; } LV.filter = f; LV.page = 0; saveLV(); closeFilter(); render(); });
  on('fpSave', () => { LV.filter = { logic: FD.logic, conds: FD.conds.filter(condOk) }; closeFilter(); saveViewDialog(); });
  p.querySelectorAll('[data-lg]').forEach((b) => (b.onclick = () => { FD.logic = b.dataset.lg; drawFilter(); }));
  p.querySelectorAll('[data-fk]').forEach((s) => (s.onchange = () => { const f = FIELD(s.value, PF()); FD.conds[+s.dataset.fk] = { k: s.value, op: OPS[f.t][0][0], v: f.t === 'select' || f.t === 'multi' ? [] : '' }; drawFilter(); }));
  p.querySelectorAll('[data-fo]').forEach((s) => (s.onchange = () => { const c = FD.conds[+s.dataset.fo]; c.op = s.value; if (['btw'].includes(c.op)) c.v = []; else if (Array.isArray(c.v) && !['select', 'multi'].includes(FIELD(c.k, PF()).t)) c.v = ''; drawFilter(); }));
  p.querySelectorAll('[data-frm]').forEach((b) => (b.onclick = () => { FD.conds.splice(+b.dataset.frm, 1); drawFilter(); }));
  p.querySelectorAll('[data-fv]').forEach((x) => (x.onchange = () => { const c = FD.conds[+x.dataset.fv]; const s = new Set(Array.isArray(c.v) ? c.v : []); x.checked ? s.add(x.value) : s.delete(x.value); c.v = [...s]; keepFocus(drawFilter); }));
  p.querySelectorAll('[data-fvt]').forEach((x) => (x.oninput = () => { FD.conds[+x.dataset.fvt].v = x.value; keepFocus(drawFilter); }));
  p.querySelectorAll('[data-fv2]').forEach((x) => (x.onchange = () => { const [i, j] = x.dataset.fv2.split(':').map(Number); const c = FD.conds[i]; const a = Array.isArray(c.v) ? [...c.v] : []; a[j] = x.value; c.v = a; keepFocus(drawFilter); }));
}

// ---------- binder ----------
B.leads = (v) => {
  const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
  v.querySelectorAll('[data-lm]').forEach((b) => (b.onclick = () => { LV.mode = b.dataset.lm; LV.sel.clear(); saveLV(); render(); }));
  v.querySelectorAll('[data-qf]').forEach((b) => (b.onclick = () => { LV.quick = LV.quick === b.dataset.qf ? '' : b.dataset.qf; LV.page = 0; saveLV(); render(); }));
  v.querySelectorAll('[data-rmc]').forEach((b) => (b.onclick = () => { LV.filter.conds = LV.filter.conds.filter(condOk); LV.filter.conds.splice(+b.dataset.rmc, 1); saveLV(); render(); }));
  on('lvClr', () => { LV.filter = { logic: 'and', conds: [] }; LV.quick = ''; saveLV(); render(); });
  on('lvF', openFilter);
  const q = $('lvQ'); if (q) q.oninput = () => { LV.q = q.value; LV.page = 0; keepFocus(render); };
  on('lvViews', (e) => { e.stopPropagation(); lvMenu = lvMenu === 'views' ? '' : 'views'; render(); });
  on('lvCols', (e) => { e.stopPropagation(); lvMenu = lvMenu === 'cols' ? '' : 'cols'; render(); });
  v.querySelectorAll('[data-vw]').forEach((b) => (b.onclick = () => { lvMenu = ''; applyView(allViews().find((x) => x.id === b.dataset.vw)); render(); }));
  on('vwSave', () => { lvMenu = ''; saveViewDialog(); });
  on('vwUpd', () => { lvMenu = ''; updateView(false); });
  on('vwDel', () => { lvMenu = ''; updateView(true); });
  v.querySelectorAll('[data-col]').forEach((c) => (c.onchange = () => { const k = c.dataset.col; LV.cols = c.checked ? [...LV.cols, k] : LV.cols.filter((x) => x !== k); saveLV(); render(); }));
  on('colReset', () => { LV.cols = [...DEF_COLS]; saveLV(); render(); });
  const cdb = $('lvCard'); if (cdb) cdb.onclick = () => { CD = null; cardDialog(); };
  const cl = $('lvClosed'); if (cl) cl.onchange = () => { LV.showClosed = cl.checked; saveLV(); render(); };
  v.querySelectorAll('[data-open-closed]').forEach((c) => (c.onclick = () => { LV.showClosed = true; saveLV(); render(); }));
  on('lvExport', () => exportCsv(LV.mode === 'list' && LV.sel.size ? LEADS.filter((l) => LV.sel.has(l.id)) : leadsList()));
  v.querySelectorAll('[data-more]').forEach((b) => (b.onclick = () => { LV.more[b.dataset.more] = (LV.more[b.dataset.more] || 60) + 60; render(); }));
  v.querySelectorAll('[data-addst]').forEach((b) => (b.onclick = () => newLeadForm({ stage: b.dataset.addst })));
  v.querySelectorAll('[data-qcall]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const l = LEADS.find((x) => x.id === +b.dataset.qcall); if (l) callDialog(l, true); }));
  v.querySelectorAll('[data-qtask]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const l = LEADS.find((x) => x.id === +b.dataset.qtask); if (l) taskDialog(null, l); }));
  v.querySelectorAll('.kc a').forEach((a) => a.addEventListener('click', (e) => e.stopPropagation()));
  // open lead
  const ids = (sel) => [...v.querySelectorAll(sel)].map((e) => +e.dataset.id);
  v.querySelectorAll('.kc').forEach((c) => c.addEventListener('click', (e) => { if (e.target.closest('button,a,input')) return; openLead(+c.dataset.id, ids('.kc')); }));
  v.querySelectorAll('tbody tr[data-id]').forEach((r) => r.addEventListener('click', (e) => { if (e.target.closest('button,a,input')) return; openLead(+r.dataset.id, ids('tbody tr[data-id]')); }));
  // drag & drop
  const dropbar = $('dropbar');
  v.querySelectorAll('.kc').forEach((c) => { c.ondragstart = (e) => { e.dataTransfer.setData('text', c.dataset.id); c.classList.add('dragging'); if (dropbar) dropbar.hidden = false; }; c.ondragend = () => { c.classList.remove('dragging'); if (dropbar) dropbar.hidden = true; }; });
  v.querySelectorAll('.col[data-st],.dropbar [data-st]').forEach((c) => {
    c.ondragover = (e) => { e.preventDefault(); c.classList.add(c.classList.contains('col') ? 'drop' : 'on'); };
    c.ondragleave = () => c.classList.remove('drop', 'on');
    c.ondrop = (e) => { e.preventDefault(); c.classList.remove('drop', 'on'); if (dropbar) dropbar.hidden = true; const l = LEADS.find((x) => x.id == e.dataTransfer.getData('text')); if (l) moveStage(l, c.dataset.st); };
  });
  // list: sort, select, bulk, pages
  v.querySelectorAll('th[data-sort]').forEach((t) => (t.onclick = () => { const k = t.dataset.sort; LV.sort = { k, d: LV.sort.k === k ? -LV.sort.d : -1 }; saveLV(); render(); }));
  v.querySelectorAll('[data-sel]').forEach((c) => (c.onchange = () => { c.checked ? LV.sel.add(+c.dataset.sel) : LV.sel.delete(+c.dataset.sel); render(); }));
  const all = $('lvAll'); if (all) all.onchange = () => { v.querySelectorAll('[data-sel]').forEach((c) => (all.checked ? LV.sel.add(+c.dataset.sel) : LV.sel.delete(+c.dataset.sel))); render(); };
  v.querySelectorAll('[data-pg]').forEach((b) => (b.onclick = () => { LV.page += +b.dataset.pg; render(); v.querySelector('.tw').scrollTop = 0; }));
  on('bkX', () => { LV.sel.clear(); render(); });
  on('bkCsv', () => exportCsv(LEADS.filter((l) => LV.sel.has(l.id))));
  const bulk = async (action, value, reason, until) => { const r = await tryApi(() => api('/api/leads/bulk', { method: 'POST', body: { ids: [...LV.sel], action, value, reason, until } })); if (r) { toast(`نُفِّذ على ${r.n} عميل محتمل`); LV.sel.clear(); refreshSoon(); } };
  const bs = $('bkStage'); if (bs) bs.onchange = () => { const id = bs.value; if (!id) return; const k = kind(id); if (k === 'lost' || k === 'junk') reasonDialog(null, id, (rs) => bulk('stage', id, rs)); else if (stO(id).date) postponeDialog(null, id, (u) => bulk('stage', id, null, u)); else bulk('stage', id); };
  const ba = $('bkAg'); if (ba) ba.onchange = () => ba.value && bulk('assign', ba.value);
  const bt = $('bkTag'); if (bt) bt.onchange = () => bt.value && bulk('tag', bt.value);
  on('bkDel', () => dialog(`${dHead('حذف ' + LV.sel.size + ' عميل نهائياً؟', 'ستُحذف أيضاً المحادثات والمهام والسجل الخاص بهم. لا يمكن التراجع.')}<div class="df"><button class="btn danger fill" id="bkDelOk">حذف</button><button class="btn" data-close>إلغاء</button></div>`) || (bindClose(), ($('bkDelOk').onclick = () => { closeDialog(); bulk('delete'); })));
};
