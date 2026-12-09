// Conversations: list with tabs + filters, chat in the middle, lead details on the side
const IB = { tab: 'all', q: '', f: { agent: '', stage: '', src: '', tag: '', when: '', cmp: '' }, cur: null, CD: null, fopen: false };
const ITABS = {
  all: ['الكل', () => true],
  unread: ['غير مقروء', (l) => l.unread > 0],
  wait: ['بانتظار الرد', needsReply],
  late: ['تجاوز المهلة', isLate],
  done: ['تم الرد', (l) => l.last_msg_dir === 'out' || (!needsReply(l) && l.last_msg_dir === 'in')],
};
function inboxBase() {
  const f = IB.f, now = Date.now();
  return searchLeads(LEADS.filter((l) => l.last_msg_at), IB.q).filter((l) =>
    (!f.agent || (f.agent === 'none' ? !l.agent_id : String(l.agent_id) === f.agent)) && (!f.stage || l.stage === f.stage) && (!f.src || l.src === f.src)
    && (!f.tag || (l.tags || []).includes(f.tag)) && (!f.cmp || l.campaign === f.cmp)
    && (!f.when || (f.when === 'today' ? T(l.last_msg_at) >= dayS(now) : T(l.last_msg_at) >= now - +f.when * D)));
}
V.inbox = () => {
  const Bs = inboxBase();
  const L = Bs.filter(ITABS[IB.tab][1]).sort((a, b) => (IB.tab === 'wait' || IB.tab === 'late' ? T(a.last_in_at) - T(b.last_in_at) : T(b.last_msg_at) - T(a.last_msg_at)));
  const nf = Object.values(IB.f).filter(Boolean).length;
  if (!IB.cur && L[0] && !matchMedia('(max-width:820px)').matches) { IB.cur = L[0].id; loadChat(); }
  const l = IB.CD && IB.CD.id === IB.cur ? IB.CD : null;
  const f = IB.f;
  return `<div class="page full"><div class="inbox${l && matchMedia('(max-width:820px)').matches ? ' chat' : ''}">
<div class="ilist"><div class="hd"><div class="row"><input id="ibQ" type="search" placeholder="بحث بالاسم أو الرقم" value="${esc(IB.q)}"><div class="popw"><button class="btn${nf ? ' on' : ''}" id="ibF" title="تصفية">${ico('filter', 's')}${nf ? `<span class="k">${nf}</span>` : ''}</button>${IB.fopen ? `<div class="pop end" style="width:280px;padding:12px"><div class="form">
<label class="f"><span>المندوب</span><select data-if="agent">${opt([['none', 'غير موزّع'], ...agents().map((a) => [String(a.id), a.name])], f.agent, 'الكل')}</select></label>
<label class="f"><span>المرحلة</span><select data-if="stage">${opt(S.stages.map((s) => [s.id, s.n]), f.stage, 'الكل')}</select></label>
<label class="f"><span>المصدر</span><select data-if="src">${opt(Object.entries(SRC), f.src, 'الكل')}</select></label>
<label class="f"><span>الحملة</span><select data-if="cmp">${opt(uOpts('campaign'), f.cmp, 'الكل')}</select></label>
<label class="f"><span>الوسم</span><select data-if="tag">${opt(S.tags.map((t) => [t, t]), f.tag, 'الكل')}</select></label>
<label class="f"><span>آخر تفاعل</span><select data-if="when">${opt([['today', 'اليوم'], ['7', 'آخر 7 أيام'], ['30', 'آخر 30 يوماً']], f.when, 'أي وقت')}</select></label>
<button class="btn sm" id="ibClr">مسح عوامل التصفية</button></div></div>` : ''}</div></div>
<div class="tabsm">${Object.entries(ITABS).map(([k, [n, fn]]) => { const c = Bs.filter(fn).length; return `<button data-it="${k}" aria-pressed="${IB.tab === k}">${n}${c && ['unread', 'wait', 'late'].includes(k) ? `<span class="c">${c}</span>` : ''}</button>`; }).join('')}</div></div>
<div class="convs">${L.slice(0, 500).map((x) => { const late = isLate(x), w = needsReply(x); return `<div class="cv${x.id === IB.cur ? ' on' : ''}${x.unread ? ' unr' : ''}" data-c="${x.id}">${lav(x)}<div class="tx"><div class="l1"><b dir="auto">${esc(x.name)}${x.wa_username ? ` <bdi class="wun" dir="ltr">@${esc(x.wa_username)}</bdi>` : ''}</b><small class="${late ? 'hot' : x.unread ? 'u' : ''}">${ago(T(x.last_msg_at))}</small></div>
<div class="l2"><span dir="auto">${x.last_msg_dir === 'out' ? 'أنت: ' : ''}${esc(x.last_msg_text)}</span>${x.unread ? `<span class="ubadge">${x.unread}</span>` : ''}</div>
<div class="l3">${stTag(x.stage)}${late ? '<span class="tag bad">تجاوز المهلة</span>' : w ? '<span class="tag warn">بانتظار الرد</span>' : ''}${isAdmin() ? `<span class="tag o">${esc(uName(x.agent_id))}</span>` : ''}</div></div></div>`; }).join('') || `<div class="empty"><b>${Bs.length ? 'لا توجد محادثات هنا' : 'لا توجد محادثات بعد'}</b>${Bs.length ? 'جرّب تبويباً آخر أو امسح عوامل التصفية' : 'بمجرد ربط رقم واتساب ووصول الرسائل، ستظهر هنا'}</div>`}</div></div>
${l ? `<div class="ichat"><div class="ch"><button class="ib" id="ibBack" aria-label="رجوع" style="display:${matchMedia('(max-width:820px)').matches ? 'grid' : 'none'}">${ico('right')}</button>${lav(l)}<div class="tx"><b dir="auto">${esc(l.name)}</b>${l.wa_username ? ` <bdi class="faint sm" dir="ltr">@${esc(l.wa_username)}</bdi>` : ""}<b hidden></b><small>${phoneH(l.phone)} ${stTag(l.stage)} ${isAdmin() ? esc(uName(l.agent_id)) : ''}</small></div>
${!isClosed(l) ? `<button class="btn sm" id="ibCall">${ico('phone', 's')}اتصلت</button>` : ''}<button class="btn sm" id="ibTask">${ico('clock', 's')}متابعة</button><button class="btn sm pri" id="ibOpen">فتح البطاقة</button></div>
<div class="feed" id="iFeed">${feedItems(l, 'all')}</div>${composer(l, 'i', ['wa', 'nt'])}</div>
<div class="iside lpd">${detailsHTML(l)}</div>` : '<div class="blank"><b>اختر محادثة</b><span>تظهر الرسائل هنا فورياً</span></div><div class="iside"></div>'}
</div></div>`;
};
async function loadChat() { if (!IB.cur) return; const id = IB.cur; const d = await tryApi(() => api('/api/leads/' + id)); if (d && IB.cur === id) { IB.CD = normL(d); if (view === 'inbox') render(); } }
B.inbox = (v) => {
  const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
  v.querySelectorAll('.cv').forEach((c) => (c.onclick = () => { if (IB.cur !== +c.dataset.c) { IB.cur = +c.dataset.c; draft = ''; comp = 'wa'; IB.CD = null; render(); loadChat(); } }));
  const q = $('ibQ'); if (q) q.oninput = () => { IB.q = q.value; keepFocus(render); };
  v.querySelectorAll('[data-it]').forEach((b) => (b.onclick = () => { IB.tab = b.dataset.it; render(); }));
  on('ibF', (e) => { e.stopPropagation(); IB.fopen = !IB.fopen; render(); });
  v.querySelectorAll('[data-if]').forEach((s) => (s.onchange = () => { IB.f[s.dataset.if] = s.value; render(); }));
  on('ibClr', () => { IB.f = { agent: '', stage: '', src: '', tag: '', when: '', cmp: '' }; render(); });
  on('ibBack', () => { IB.cur = null; IB.CD = null; render(); });
  const l = IB.CD;
  if (l && l.id === IB.cur) {
    const saveTab = lpTab; lpTab = 'all';
    bindConvo(v, l, 'i', () => keepFocus(render));
    lpTab = saveTab;
    bindDetails(v.querySelector('.iside'), l);
    on('ibOpen', () => openLead(l.id, [...v.querySelectorAll('.cv')].map((e) => +e.dataset.c)));
    on('ibCall', () => callDialog(l));
    on('ibTask', () => taskDialog(null, l));
  }
};
