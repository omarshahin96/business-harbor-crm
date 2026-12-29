// ---------- PR workspace: Meryem's B2B / PR pipeline, events and associations ----------
// Private: only the people in the access list (set by someone who already has it) see this page or its data.

const L2 = (ar, en) => (LANG === 'en' ? en : ar);
let PR = null; // { items, access, conf }
const PRV = { tab: 'board', q: '', track: '', prio: '', persona: '', status: '' };
const PR_STAGES = ['Not Contacted', 'Contacted', 'Replied', 'Meeting Booked', 'Meeting Held', 'Proposal Sent', 'Advanced Stage', 'Deal Won', 'Key Person Agreed', 'Partner Signed', 'Partner Active', 'Lost', 'On Hold'];
const PR_STC = { 'Not Contacted': '#868e96', Contacted: '#3b5bdb', Replied: '#1c7ed6', 'Meeting Booked': '#0b7285', 'Meeting Held': '#0ca678', 'Proposal Sent': '#7048e8', 'Advanced Stage': '#e67700', 'Deal Won': '#16824b', 'Key Person Agreed': '#2b8a3e', 'Partner Signed': '#5c940d', 'Partner Active': '#087f5b', Lost: '#c2410c', 'On Hold': '#a61e4d' };
const PRL = {
  persona: ['1. Company Owner', '2. Executive / Decision-maker', '3. Individual Investor', '4. Key Person', '5. Formation Firm'],
  track: ['Key Persons & Network', 'Events & Associations', 'LinkedIn', 'B2B Formation Firms', 'Inbound (Ads)'],
  priority: ['A', 'B', 'C'],
  data_source: ['Google Maps', 'Google Search', 'Instagram', 'LinkedIn', 'Published List', 'Event', 'Referral', 'Personal Network', 'Ads'],
  channel: ['WhatsApp', 'Phone', 'LinkedIn', 'Email', 'In Person', 'Event', 'Referral'],
  service: ['Company Formation', 'Operations Relocation', 'Real Estate Investment', 'Premium Residency', 'Post-formation Services', 'Partner Program'],
  status: PR_STAGES,
  ev_type: ['Business Forum', 'Chamber / Association Event', 'Trade Fair', 'Networking', 'Seminar', 'Other'],
  ev_status: ['Planned', 'Registered', 'Attended', 'Cancelled'],
  as_type: ['Business Association', 'Chamber', 'Business Council', 'Sector Association', 'Exporters Union', 'Other'],
  relevance: ['High', 'Medium', 'Low'],
  membership: ['Researching', 'Applied', 'Member', 'Guest Only', 'Not Pursuing'],
  yn: ['Y', 'N'],
};
// [key, Arabic label, English label (= the sheet's column), type, list]
const PRF = {
  contact: [['name', 'الاسم', 'Name'], ['company', 'الشركة', 'Company'], ['role', 'المسمى', 'Role / Title'], ['persona', 'الشخصية', 'Persona', 'select', 'persona'], ['track', 'المسار', 'Track', 'select', 'track'],
    ['priority', 'الأولوية', 'Priority', 'select', 'priority'], ['source', 'الفعالية / الجمعية', 'Source Event / Association', 'source'], ['data_source', 'مصدر البيانات', 'Data Source', 'select', 'data_source'], ['channel', 'القناة', 'Channel', 'select', 'channel'],
    ['phone', 'الهاتف / واتساب', 'Phone / WhatsApp', 'tel'], ['email', 'البريد', 'Email', 'email'], ['linkedin', 'لينكدإن', 'LinkedIn URL', 'url'], ['website', 'الموقع', 'Website', 'url'], ['instagram', 'إنستجرام', 'Instagram'],
    ['city', 'المدينة / الحي', 'City / District'], ['address', 'العنوان', 'Address'], ['service', 'الخدمة', 'Service Interest', 'select', 'service'], ['referred_by', 'عن طريق', 'Referred By'], ['status', 'الحالة', 'Status', 'select', 'status'],
    ['first_contact', 'أول تواصل', 'First Contact Date', 'date'], ['last_contact', 'آخر تواصل', 'Last Contact Date', 'date'], ['next_step', 'الخطوة التالية', 'Next Step'], ['followup', 'موعد المتابعة', 'Follow-up Date', 'date'], ['meeting', 'موعد الاجتماع', 'Meeting Date', 'date'], ['notes', 'ملاحظات', 'Notes', 'long']],
  event: [['date', 'التاريخ', 'Date', 'date'], ['name', 'اسم الفعالية', 'Event Name'], ['organizer', 'المنظّم / الجمعية', 'Organizer / Association'], ['location', 'المكان', 'Location'], ['type', 'النوع', 'Type', 'select', 'ev_type'], ['status', 'الحالة', 'Status', 'select', 'ev_status'],
    ['cost', 'التكلفة (TRY)', 'Cost (TRY)', 'number'], ['contacts', 'جهات تواصل', 'Contacts Made', 'number'], ['followups', 'تمت المتابعة', 'Follow-ups Done (Y/N)', 'select', 'yn'], ['notes', 'ملاحظات', 'Notes', 'long']],
  assoc: [['name', 'الجمعية', 'Association'], ['type', 'النوع', 'Type', 'select', 'as_type'], ['relevance', 'الصلة بالسعودية', 'Saudi Relevance', 'select', 'relevance'], ['membership', 'العضوية', 'Membership Status', 'select', 'membership'],
    ['fee', 'الرسوم (TRY / سنة)', 'Membership Fee (TRY / year)', 'number'], ['renewal', 'التجديد', 'Renewal Date', 'date'], ['contact', 'جهة الاتصال', 'Key Contact'], ['contact_info', 'هاتف / بريد', 'Contact Phone / Email'], ['website', 'الموقع', 'Website', 'url'], ['next_event', 'الفعالية القادمة', 'Next Event'], ['notes', 'ملاحظات', 'Notes', 'long']],
};
const prPhone = (p) => { let x = String(p || '').replace(/\D/g, ''); if (x.startsWith('0')) x = '90' + x.slice(1); else if (x.length === 10) x = '90' + x; return x; };
const prLabel = (f) => L2(f[1], f[2]);
const prItems = (kind) => (PR?.items || []).filter((x) => x.kind === kind);
const prSources = () => [...prItems('event').map((e) => e.data.name), ...prItems('assoc').map((a) => a.data.name)].filter(Boolean);
const leadsFrom = (name) => prItems('contact').filter((c) => c.data.source && c.data.source === name).length;
const today0 = () => dayS(Date.now());
const dT = (s) => (s ? T(s + 'T12:00:00') : null);
const isInbound = (c) => c.data.track === 'Inbound (Ads)';
const fuState = (c) => { const t = dT(c.data.followup); if (!t || ['Lost', 'Deal Won'].includes(c.data.status)) return ''; const d = dayS(t); return d < today0() ? 'late' : d === today0() ? 'today' : ''; };

async function prLoad() { PR = await api('/api/pr').catch((e) => ({ err: e.message, items: [] })); if (view === 'pr') render(); }
function prSet(x) {
  if (!PR) return;
  if (x.reload) return prLoad();
  const i = PR.items.findIndex((y) => y.id === x.id);
  if (x.deleted) { if (i >= 0) PR.items.splice(i, 1); } else if (i >= 0) PR.items[i] = x; else PR.items.push(x);
}

V.pr = () => {
  if (!ME.pr) return `<div class="page"><p class="empty">${L2('هذه الصفحة غير متاحة', 'This page is not available')}</p></div>`;
  if (!PR) { prLoad(); return `<div class="page"><p class="empty">${L2('جارٍ التحميل…', 'Loading…')}</p></div>`; }
  const tabs = [['board', L2('اللوحة', 'Board')], ['list', L2('القائمة', 'List')], ['events', L2('الفعاليات', 'Events')], ['assoc', L2('الجمعيات', 'Associations')], ['score', L2('النتائج الأسبوعية', 'Weekly scorecard')]];
  const C = prItems('contact'), late = C.filter((c) => fuState(c) === 'late').length, due = C.filter((c) => fuState(c) === 'today').length;
  const newKind = PRV.tab === 'events' ? 'event' : PRV.tab === 'assoc' ? 'assoc' : 'contact';
  const body = PRV.tab === 'board' ? prBoard() : PRV.tab === 'list' ? prList() : PRV.tab === 'events' ? prTable('event') : PRV.tab === 'assoc' ? prTable('assoc') : prScore();
  return `<div class="page wide" translate="no"><div class="ph"><div><h2>${L2('العلاقات العامة والشراكات', 'PR & Partnerships')} <span class="tag">${ico('key', 's')}${L2('خاص', 'Private')}</span></h2>
<p>${C.length} ${L2('جهة', 'contacts')} · ${prItems('event').length} ${L2('فعالية', 'events')} · ${prItems('assoc').length} ${L2('جمعية', 'associations')}${late ? ` · <b style="color:var(--bad)">${late} ${L2('متابعة متأخرة', 'overdue follow-ups')}</b>` : ''}${due ? ` · <b>${due} ${L2('متابعة اليوم', 'due today')}</b>` : ''}</p></div>
<div class="act"><button class="btn" id="prImp">${ico('dl', 's')}${L2('استيراد من الشيت', 'Import from sheet')}</button>${isAdmin() ? `<button class="btn" id="prAcc">${ico('users', 's')}${L2('من يرى هذه الصفحة', 'Who can see this')}</button>` : ''}<button class="btn pri" id="prNew">${ico('plus', 's')}${newKind === 'event' ? L2('فعالية جديدة', 'New event') : newKind === 'assoc' ? L2('جمعية جديدة', 'New association') : L2('جهة جديدة', 'New contact')}</button></div></div>
<div class="tb"><div class="seg">${tabs.map(([k, n]) => `<button data-prt="${k}" aria-pressed="${PRV.tab === k}">${n}</button>`).join('')}</div>
${['board', 'list'].includes(PRV.tab) ? `<div class="srch">${ico('search', 's')}<input id="prQ" value="${esc(PRV.q)}" placeholder="${L2('ابحث بالاسم أو الشركة أو الرقم', 'Search name, company or phone')}"></div>
<select id="prTr">${opt(PRL.track.map((x) => [x, x]), PRV.track, L2('كل المسارات', 'All tracks'))}</select><select id="prPr">${opt(PRL.priority.map((x) => [x, x]), PRV.prio, L2('كل الأولويات', 'All priorities'))}</select><select id="prPe">${opt(PRL.persona.map((x) => [x, x]), PRV.persona, L2('كل الشخصيات', 'All personas'))}</select>` : ''}</div>
${body}</div>`;
};
function prFiltered() {
  const q = PRV.q.trim().toLowerCase();
  return prItems('contact').filter((c) => { const d = c.data; return (!PRV.track || d.track === PRV.track) && (!PRV.prio || d.priority === PRV.prio) && (!PRV.persona || d.persona === PRV.persona)
    && (!q || `${d.name} ${d.company} ${d.phone} ${d.email} ${d.city}`.toLowerCase().includes(q)); });
}
const prioRank = { A: 0, B: 1, C: 2 };
function prCard(c) {
  const d = c.data, fu = fuState(c);
  return `<div class="kc dc prc" draggable="true" data-prid="${c.id}"><div class="r1"><b dir="auto">${esc(d.company || d.name || '—')}</b>${d.priority ? `<span class="tag ${d.priority === 'A' ? 'good' : ''}">${esc(d.priority)}</span>` : ''}</div>
${d.name && d.company ? `<div class="r2" dir="auto">${esc(d.name)}${d.role ? ' · ' + esc(d.role) : ''}</div>` : ''}
<div class="r2" dir="auto">${esc(String(d.persona || '').replace(/^\d+\.\s*/, ''))}${d.city ? ' · ' + esc(d.city) : ''}</div>
${d.next_step ? `<div class="r2 nx" dir="auto">→ ${esc(d.next_step)}</div>` : ''}
<div class="r3">${d.followup ? `<span class="due ${fu}">${ico('clock', 's')}${dShort(dT(d.followup))}</span>` : ''}${d.meeting ? `<span class="due">${ico('cal', 's')}${dShort(dT(d.meeting))}</span>` : ''}</div></div>`;
}
function prBoard() {
  const C = prFiltered();
  return `<div class="board"><div class="cols">${PR_STAGES.map((s) => { const c = C.filter((x) => (x.data.status || 'Not Contacted') === s).sort((a, b) => (prioRank[a.data.priority] ?? 3) - (prioRank[b.data.priority] ?? 3));
    return `<div class="col" data-prs="${esc(s)}" style="--c:${PR_STC[s]}"><div class="ch"><div class="t"><b>${esc(s)}</b><span class="n">${c.length}</span><button class="add" data-pradd="${esc(s)}">${ico('plus', 's')}</button></div></div>
<div class="cards">${c.slice(0, 150).map(prCard).join('') || `<p class="empty" style="padding:16px 4px">—</p>`}</div></div>`; }).join('')}</div></div>`;
}
function prList() {
  const C = prFiltered();
  const cols = ['company', 'name', 'persona', 'track', 'priority', 'phone', 'city', 'status', 'first_contact', 'next_step', 'followup', 'meeting'];
  const F = Object.fromEntries(PRF.contact.map((f) => [f[0], f]));
  return `<div class="tw"><table><thead><tr>${cols.map((k) => `<th>${prLabel(F[k])}</th>`).join('')}</tr></thead><tbody>
${C.map((c) => `<tr data-prid="${c.id}" class="clk">${cols.map((k) => { const v = c.data[k] || ''; if (k === 'status') return `<td><span class="tag" style="--c:${PR_STC[v] || '#868e96'};background:color-mix(in srgb,var(--c) 14%,transparent);color:var(--c)">${esc(v || 'Not Contacted')}</span></td>`;
    if (['first_contact', 'followup', 'meeting'].includes(k)) return `<td class="sm ${k === 'followup' ? fuState(c) : ''}">${v ? dShort(dT(v)) : '—'}</td>`; return `<td dir="auto" class="${k === 'next_step' ? 'sm' : ''}">${esc(v) || '<span class="faint">—</span>'}</td>`; }).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length}" class="empty">${L2('لا توجد جهات', 'No contacts')}</td></tr>`}</tbody></table></div>`;
}
function prTable(kind) {
  const R = prItems(kind).sort((a, b) => (kind === 'event' ? (dT(b.data.date) || 0) - (dT(a.data.date) || 0) : 0));
  const cols = PRF[kind].filter((f) => f[0] !== 'notes');
  return `<div class="tw"><table><thead><tr>${cols.map((f) => `<th>${prLabel(f)}</th>`).join('')}<th class="n">${L2('ليدات', 'Leads')}</th><th>${L2('ملاحظات', 'Notes')}</th></tr></thead><tbody>
${R.map((x) => `<tr data-prid="${x.id}" class="clk">${cols.map((f) => { const v = x.data[f[0]] || ''; return `<td dir="auto">${f[3] === 'date' ? (v ? dShort(dT(v)) : '—') : esc(v) || '<span class="faint">—</span>'}</td>`; }).join('')}<td class="n"><b>${leadsFrom(x.data.name)}</b></td><td class="sm" dir="auto">${esc((x.data.notes || '').slice(0, 120))}</td></tr>`).join('')
  || `<tr><td colspan="${cols.length + 2}" class="empty">${kind === 'event' ? L2('سجّل كل فعالية فور معرفتك بها (Planned)، ثم حدّثها إلى Registered ثم Attended', 'Log every event as soon as you find it (Planned), then update it to Registered and Attended') : L2('لا توجد جمعيات بعد', 'No associations yet')}</td></tr>`}</tbody></table></div>`;
}
// weekly scorecard: same rules as the sheet. Contacts = first contact date in the week, meetings = meeting date in the week, both without Inbound (Ads)
function prScore() {
  const cf = PR.conf || {}, start = cf.start || '2026-11-09', ct = cf.contactsTarget ?? 25;
  const mts = String(cf.meetingTargets ?? '0,2,3,4,5').split(/[,\s]+/).filter(Boolean).map(Number);
  const C = prItems('contact'), E = prItems('event'), s0 = dayS(T(start + 'T12:00:00'));
  const wk = (t) => (t == null ? -1 : Math.floor((dayS(t) - s0) / (7 * D)));
  const nowW = wk(Date.now()), W = Math.max(13, nowW + 2);
  const rows = Array.from({ length: W }, (_, i) => {
    const out = C.filter((c) => !isInbound(c)), cA = out.filter((c) => wk(dT(c.data.first_contact)) === i).length, mA = out.filter((c) => wk(dT(c.data.meeting)) === i).length;
    const inb = C.filter((c) => isInbound(c) && wk(dT(c.data.meeting)) === i).length, ev = E.filter((e) => e.data.status === 'Attended' && wk(dT(e.data.date)) === i).length;
    const mT = mts[Math.min(i, mts.length - 1)] ?? 0;
    return { i, from: s0 + i * 7 * D, cA, mA, inb, ev, mT };
  });
  const p = (a, t) => (t ? Math.round((a / t) * 100) + '%' : '-');
  const cnt = (st, f = () => true) => C.filter((c) => c.data.status === st && f(c)).length;
  const results = [[L2('أشخاص مفتاحيون انضموا (تراكمي)', 'Key Persons signed up (cumulative)'), '10', '20', cnt('Key Person Agreed')],
    [L2('شركات تأسيس وقّعت اتفاقية', 'Formation firms with a signed agreement'), '3', '5', cnt('Partner Signed') + cnt('Partner Active')],
    [L2('شركاء يجلبون عملاء فعلاً', 'Partners actually bringing clients'), '1', '3', cnt('Partner Active')],
    [L2('صفقات في مرحلة متقدمة', 'Deals at an advanced stage'), '1', '-', cnt('Advanced Stage')],
    [L2('صفقات مغلقة (تواصل مباشر)', 'Deals closed (outreach)'), '-', '2', cnt('Deal Won', (c) => !isInbound(c))],
    [L2('صفقات مغلقة (إعلانات، منفصلة)', 'Deals closed (Inbound Ads, tracked separately)'), '-', '-', cnt('Deal Won', isInbound)],
    [L2('جمعيات بعضوية فعّالة', 'Associations with active membership'), '-', '-', prItems('assoc').filter((a) => a.data.membership === 'Member').length]];
  return `<div class="card" style="margin-bottom:14px"><div class="bd"><form id="prCf" class="row wrap" style="gap:12px;align-items:end">
<label class="stack" style="gap:4px"><span class="sm muted">${L2('بداية الخطة (اثنين الأسبوع الأول)', 'Plan start (Monday of week 1)')}</span><input type="date" id="prCs" value="${esc(start)}"></label>
<label class="stack" style="gap:4px"><span class="sm muted">${L2('هدف التواصل أسبوعياً', 'Contacts target / week')}</span><input type="number" id="prCt" value="${ct}" style="width:110px"></label>
<label class="stack grow" style="gap:4px"><span class="sm muted">${L2('أهداف الاجتماعات لكل أسبوع (يتكرر الأخير)', 'Meeting targets per week (last one repeats)')}</span><input id="prMt" dir="ltr" value="${esc(mts.join(', '))}"></label>
<button class="btn">${L2('حفظ', 'Save')}</button></form></div></div>
<div class="tw"><table><thead><tr><th>${L2('الأسبوع', 'Week')}</th><th>${L2('من', 'Start')}</th><th>${L2('إلى', 'End')}</th><th class="n">${L2('هدف التواصل', 'Contacts target')}</th><th class="n">${L2('تواصل فعلي', 'Contacts actual')}</th><th class="n">%</th><th class="n">${L2('هدف الاجتماعات', 'Meetings target')}</th><th class="n">${L2('اجتماعات فعلية', 'Meetings actual')}</th><th class="n">%</th><th class="n">${L2('اجتماعات من الإعلانات', 'Inbound meetings')}</th><th class="n">${L2('فعاليات حضرتها', 'Events attended')}</th></tr></thead><tbody>
${rows.map((r) => `<tr${r.i === nowW ? ' style="background:var(--s2);font-weight:600"' : ''}><td>${r.i + 1}</td><td class="sm">${dShort(r.from)}</td><td class="sm">${dShort(r.from + 6 * D)}</td><td class="n">${ct}</td><td class="n">${r.cA}</td><td class="n ${r.i <= nowW && ct && r.cA < ct ? 'worst' : ''}">${p(r.cA, ct)}</td><td class="n">${r.mT}</td><td class="n">${r.mA}</td><td class="n">${p(r.mA, r.mT)}</td><td class="n">${r.inb}</td><td class="n">${r.ev}</td></tr>`).join('')}</tbody></table></div>
<p class="sm muted" style="margin:8px 0 16px">${L2('التواصل والاجتماعات لا تشمل ليدات الإعلانات (Inbound (Ads))، وتظهر منفصلة. الفعاليات المحسوبة هي ما حالته Attended. الهدف: فعالية واحدة على الأقل كل أسبوعين.', 'Contacts and meetings exclude Inbound (Ads) leads, which are shown separately. Events Attended counts events with Status = Attended. Events target: at least 1 every 2 weeks.')}</p>
<div class="tw"><table><thead><tr><th>${L2('النتيجة', 'Metric')}</th><th class="n">${L2('هدف الشهر 2', 'Month 2 target')}</th><th class="n">${L2('هدف الشهر 3', 'Month 3 target')}</th><th class="n">${L2('الحالي', 'Current')}</th></tr></thead><tbody>${results.map((r) => `<tr><td>${r[0]}</td><td class="n">${r[1]}</td><td class="n">${r[2]}</td><td class="n"><b>${r[3]}</b></td></tr>`).join('')}</tbody></table></div>`;
}

function prFieldIn(f, v) {
  const [k, , , t, list] = f;
  if (t === 'select') return `<select data-prf="${k}" dir="auto">${opt(PRL[list].map((x) => [x, x]), v || (list === 'status' ? 'Not Contacted' : ''), '—')}</select>`;
  if (t === 'long') return `<textarea data-prf="${k}" dir="auto" rows="3">${esc(v || '')}</textarea>`;
  if (t === 'source') return `<input data-prf="${k}" list="prSrcL" dir="auto" value="${esc(v || '')}"><datalist id="prSrcL">${prSources().map((s) => `<option value="${esc(s)}"></option>`).join('')}</datalist>`;
  const ty = { date: 'date', number: 'number', email: 'email', url: 'url', tel: 'tel' }[t] || 'text';
  return `<input data-prf="${k}" type="${ty}" value="${esc(v || '')}" dir="${['email', 'url', 'tel'].includes(ty) ? 'ltr' : 'auto'}">`;
}
function prDialog(kind, x, preset = {}) {
  const d = { ...preset, ...(x?.data || {}) }, isNew = !x;
  const title = kind === 'event' ? L2('فعالية', 'Event') : kind === 'assoc' ? L2('جمعية', 'Association') : L2('جهة تواصل', 'Contact');
  dialog(`${dHead((isNew ? L2('جديد: ', 'New ') : '') + title, isNew ? '' : esc(d.company || d.name || ''))}<div class="db" translate="no"><div class="g2 mform">${PRF[kind].map((f) => `<label${f[3] === 'long' ? ' style="grid-column:1/-1"' : ''}>${prLabel(f)}${prFieldIn(f, d[f[0]])}</label>`).join('')}</div>
${kind === 'contact' && d.phone ? `<p class="sm" style="margin-top:10px"><a href="${waLink(prPhone(d.phone))}" target="_blank" rel="noopener">${ico('wa', 's')}${L2('مراسلة على واتساب', 'Message on WhatsApp')}</a></p>` : ''}</div>
<div class="df"><button class="btn pri" id="prSave">${isNew ? L2('إضافة', 'Add') : L2('حفظ', 'Save')}</button><button class="btn" data-close>${L2('إلغاء', 'Cancel')}</button>${!isNew ? `<span class="grow"></span><button class="btn danger" id="prDel">${ico('trash', 's')}${L2('حذف', 'Delete')}</button>` : ''}</div>`, true);
  bindClose();
  $('prSave').onclick = async () => {
    const data = {}; $('dlg').querySelectorAll('[data-prf]').forEach((i) => { data[i.dataset.prf] = i.value.trim(); });
    if (kind === 'contact' && !data.name && !data.company) return toast(L2('اكتب الاسم أو الشركة', 'Enter a name or a company'), true);
    if (kind === 'contact' && isNew && data.status && data.status !== 'Not Contacted' && !data.first_contact) data.first_contact = new Date().toISOString().slice(0, 10);
    const r = await tryApi(() => isNew ? api('/api/pr/items', { method: 'POST', body: { kind, data } }) : api('/api/pr/items/' + x.id, { method: 'PATCH', body: { data } }), L2('تم الحفظ', 'Saved'));
    if (r) { prSet(r); closeDialog(); render(); }
  };
  const del = $('prDel');
  if (del) del.onclick = async () => { if (!del.dataset.c) { del.dataset.c = 1; del.textContent = L2('اضغط مرة أخرى للحذف', 'Press again to delete'); return; }
    const r = await tryApi(() => api('/api/pr/items/' + x.id, { method: 'DELETE' })); if (r) { prSet({ id: x.id, deleted: true }); closeDialog(); render(); } };
}
async function prMove(c, status) {
  if ((c.data.status || 'Not Contacted') === status) return;
  const patch = { status, last_contact: new Date().toISOString().slice(0, 10) };
  if (!c.data.first_contact && status !== 'Not Contacted') patch.first_contact = patch.last_contact;
  const r = await tryApi(() => api('/api/pr/items/' + c.id, { method: 'PATCH', body: { data: patch } }), `→ ${status}`);
  if (r) prSet(r); render();
}

// paste rows copied from the Google Sheet (with the header row); columns are matched by their names
function sheetDate(v) {
  v = String(v || '').trim(); if (!v) return '';
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v); if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v); if (m) return m[0];
  const t = Date.parse(v); return Number.isNaN(t) ? '' : new Date(t + 12 * 3600e3).toISOString().slice(0, 10);
}
function parseTSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; continue; }
    if (ch === '"' && cell === '') q = true; else if (ch === '\t') { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}
function prImportDialog() {
  dialog(`${dHead(L2('استيراد من Google Sheet', 'Import from Google Sheet'))}<div class="db" translate="no">
<p class="sm"><b>${L2('من رابط الشيت (الأسهل)', 'From the sheet link (easiest)')}</b><br><span class="muted">${L2('يسحب Leads وEvents وAssociations مرة واحدة. الشيت لازم يكون مفتوح لأي حد معاه الرابط. الصفوف الموجودة بالفعل تُتخطى، فتقدر تسحب تاني بعد ما يتضاف جديد.', 'Pulls Leads, Events and Associations at once. The sheet must be open to anyone with the link. Rows already here are skipped, so you can pull again later.')}</span></p>
<div class="row" style="gap:8px;margin-bottom:16px"><input id="impU" class="grow" dir="ltr" placeholder="https://docs.google.com/spreadsheets/d/…" value="${esc(PR.conf?.sheet ? 'https://docs.google.com/spreadsheets/d/' + PR.conf.sheet : '')}"><button class="btn pri" id="impUGo" type="button">${L2('سحب من الرابط', 'Pull from link')}</button></div>
<p class="sm"><b>${L2('أو انسخ والصق تبويب', 'Or copy and paste a tab')}</b></p>
<div class="seg" style="margin-bottom:10px">${[['contact', 'Leads'], ['event', 'Events'], ['assoc', 'Associations']].map(([k, n], i) => `<button type="button" data-ik="${k}" aria-pressed="${i === 0}">${n}</button>`).join('')}</div>
<ol class="steps sm"><li>${L2('افتح التبويب المطلوب في الشيت (Leads أو Events أو Associations).', 'Open the tab in the sheet (Leads, Events or Associations).')}</li><li>${L2('حدّد الجدول كله مع صف العناوين (Ctrl+A) وانسخه (Ctrl+C).', 'Select the whole table with the header row (Ctrl+A) and copy it (Ctrl+C).')}</li><li>${L2('ألصقه هنا. الأعمدة تُطابق بأسمائها، وصفوف EX (أمثلة) تُتجاهل.', 'Paste it here. Columns are matched by name; EX (example) rows are skipped.')}</li></ol>
<textarea id="impT" rows="9" dir="ltr" placeholder="#\tName\tCompany\t…" style="width:100%;font-family:monospace;font-size:12px"></textarea><p class="sm muted" id="impInfo"></p></div>
<div class="df"><button class="btn pri" id="impGo" disabled>${L2('استيراد', 'Import')}</button><button class="btn" data-close>${L2('إلغاء', 'Cancel')}</button></div>`, true);
  bindClose();
  let kind = 'contact', parsed = [];
  const parse = () => {
    const rows = parseTSV($('impT').value); parsed = [];
    if (rows.length < 2) { $('impInfo').textContent = ''; $('impGo').disabled = true; return; }
    const H = rows[0].map((h) => h.trim().toLowerCase()), map = {};
    PRF[kind].forEach((f) => { const i = H.indexOf(f[2].toLowerCase()); if (i >= 0) map[f[0]] = i; });
    const have = new Set(prItems(kind).map((x) => `${(x.data.company || '').toLowerCase()}|${(x.data.name || '').toLowerCase()}|${x.data.date || ''}`));
    let dup = 0;
    for (const r of rows.slice(1)) {
      if (/^EX$/i.test((r[0] || '').trim())) continue;
      const d = {}; for (const [k, i] of Object.entries(map)) { let v = (r[i] || '').trim(); if (PRF[kind].find((f) => f[0] === k)[3] === 'date') v = sheetDate(v); if (v) d[k] = v; }
      if (!Object.keys(d).length || (!d.name && !d.company)) continue;
      if (have.has(`${(d.company || '').toLowerCase()}|${(d.name || '').toLowerCase()}|${d.date || ''}`)) { dup++; continue; }
      parsed.push(d);
    }
    const miss = PRF[kind].filter((f) => !(f[0] in map)).map((f) => f[2]);
    $('impInfo').textContent = `${parsed.length} ${L2('صف جاهز للاستيراد', 'rows ready')}${dup ? ` · ${dup} ${L2('موجود بالفعل، سيتم تخطيه', 'already here, skipped')}` : ''}${miss.length ? ` · ${L2('أعمدة غير موجودة', 'missing columns')}: ${miss.join(', ')}` : ''}`;
    $('impGo').disabled = !parsed.length;
  };
  $('impT').oninput = parse;
  $('dlg').querySelectorAll('[data-ik]').forEach((b) => (b.onclick = () => { kind = b.dataset.ik; $('dlg').querySelectorAll('[data-ik]').forEach((x) => x.setAttribute('aria-pressed', x === b)); parse(); }));
  $('impUGo').onclick = async () => { const b = $('impUGo'); b.disabled = true; b.textContent = L2('جارٍ السحب…', 'Pulling…');
    const r = await tryApi(() => api('/api/pr/import-sheet', { method: 'POST', body: { url: $('impU').value.trim() } }));
    b.disabled = false; b.textContent = L2('سحب من الرابط', 'Pull from link');
    if (r) { toast(`${L2('جهات', 'Contacts')} ${r.contact} · ${L2('فعاليات', 'Events')} ${r.event} · ${L2('جمعيات', 'Associations')} ${r.assoc}`); closeDialog(); await prLoad(); } };
  $('impGo').onclick = async () => { const r = await tryApi(() => api('/api/pr/import', { method: 'POST', body: { kind, rows: parsed } })); if (r) { toast(`${L2('تم استيراد', 'Imported')} ${r.added}`); closeDialog(); PRV.tab = kind === 'event' ? 'events' : kind === 'assoc' ? 'assoc' : 'board'; await prLoad(); } };
}
function prAccessDialog() {
  const ids = new Set(PR.access || []);
  dialog(`${dHead(L2('من يرى صفحة العلاقات العامة', 'Who can see the PR page'), L2('لا يراها أحد غير المحددين هنا، ولا حتى باقي المديرين', 'Nobody else sees it, not even other managers'))}<div class="db" translate="no">
${USERS.filter((u) => u.active).map((u) => `<label class="chk" style="display:flex;padding:6px 0"><input type="checkbox" data-pa="${u.id}"${ids.has(u.id) ? ' checked' : ''}${u.id === ME.id ? ' disabled' : ''}> ${avatar(u.name, u.id, 'sm')} <span dir="auto">${esc(u.name)}</span> <small class="muted">${u.role === 'admin' ? L2('مدير', 'Manager') : L2('مندوب', 'Agent')}</small></label>`).join('')}</div>
<div class="df"><button class="btn pri" id="paSave">${L2('حفظ', 'Save')}</button><button class="btn" data-close>${L2('إلغاء', 'Cancel')}</button></div>`);
  bindClose();
  $('paSave').onclick = async () => { const sel = [...$('dlg').querySelectorAll('[data-pa]')].filter((c) => c.checked).map((c) => +c.dataset.pa); const r = await tryApi(() => api('/api/pr/access', { method: 'PUT', body: { ids: sel } }), L2('تم الحفظ', 'Saved')); if (r) { PR.access = r.access; closeDialog(); } };
}

B.pr = (v) => {
  if (!PR || PR.err) return;
  const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
  v.querySelectorAll('[data-prt]').forEach((b) => (b.onclick = () => { PRV.tab = b.dataset.prt; render(); }));
  on('prNew', () => prDialog(PRV.tab === 'events' ? 'event' : PRV.tab === 'assoc' ? 'assoc' : 'contact', null));
  on('prImp', prImportDialog); on('prAcc', prAccessDialog);
  const q = $('prQ'); if (q) q.oninput = () => { PRV.q = q.value; keepFocus(render); };
  [['prTr', 'track'], ['prPr', 'prio'], ['prPe', 'persona']].forEach(([id, k]) => { const e = $(id); if (e) e.onchange = () => { PRV[k] = e.value; render(); }; });
  v.querySelectorAll('[data-pradd]').forEach((b) => (b.onclick = () => prDialog('contact', null, { status: b.dataset.pradd })));
  v.querySelectorAll('[data-prid]').forEach((c) => {
    c.onclick = () => { const x = PR.items.find((y) => y.id === +c.dataset.prid); if (x) prDialog(x.kind, x); };
    if (c.classList.contains('prc')) { c.ondragstart = (e) => { e.dataTransfer.setData('text', 'pr' + c.dataset.prid); c.classList.add('dragging'); }; c.ondragend = () => c.classList.remove('dragging'); }
  });
  v.querySelectorAll('[data-prs]').forEach((c) => {
    c.ondragover = (e) => { e.preventDefault(); c.classList.add('drop'); };
    c.ondragleave = () => c.classList.remove('drop');
    c.ondrop = (e) => { e.preventDefault(); c.classList.remove('drop'); const id = +String(e.dataTransfer.getData('text')).replace(/^pr/, ''); const x = PR.items.find((y) => y.id === id); if (x) prMove(x, c.dataset.prs); };
  });
  const cf = $('prCf'); if (cf) cf.onsubmit = async (e) => { e.preventDefault(); const r = await tryApi(() => api('/api/pr/conf', { method: 'PUT', body: { start: $('prCs').value, contactsTarget: +$('prCt').value, meetingTargets: $('prMt').value } }), L2('تم الحفظ', 'Saved')); if (r) { PR.conf = r; render(); } };
};
