// Dashboard (home) and the admin reports page
const DS = LS.get('dash', { p: '30', ag: '', wt: 'wait' });
const PERIODS = [['today', 'اليوم'], ['7', '7 أيام'], ['30', '30 يوم'], ['month', 'هذا الشهر'], ['lmonth', 'الشهر الماضي']];
function periodRange(p) {
  const now = Date.now(), t0 = dayS(now);
  if (p === 'today') return [t0, now, t0 - D, t0];
  if (p === 'month' || p === 'lmonth') {
    const d = new Date(t0); d.setDate(1); const m0 = d.getTime();
    const pd = new Date(m0); pd.setMonth(pd.getMonth() - 1); const pm0 = pd.getTime();
    const ppd = new Date(pm0); ppd.setMonth(ppd.getMonth() - 1);
    return p === 'month' ? [m0, now, pm0, pm0 + (now - m0)] : [pm0, m0, ppd.getTime(), pm0];
  }
  const n = +p || 30, from = t0 - (n - 1) * D;
  return [from, now, from - n * D, from];
}
// funnel: a stage counts as reached if the lead is in it, passed it, or ever touched it
const ORDER = () => [...openStages().map((s) => s.id), firstOf('won')];
function reached(l, id) {
  if (id === 'contacted') return !!(l.reached?.contacted || l.first_response_min != null || l.attempts > 0 || (l.stage !== 'new' && kind(l.stage) !== 'junk'));
  if (l.reached && l.reached[id]) return true;
  const O = ORDER(), a = O.indexOf(l.stage), b = O.indexOf(id);
  if (a >= 0 && b >= 0) return a >= b;
  return O.slice(O.indexOf(id) + 1).some((x) => l.reached?.[x]);
}
function funnel(L) {
  const valid = L.filter((l) => kind(l.stage) !== 'junk');
  const mid = openStages().filter((s) => !['new', 'noans'].includes(s.id));
  return [['العملاء', L.length], ['عملاء صالحون', valid.length], ['تم التواصل', valid.filter((l) => reached(l, 'contacted')).length],
    ...mid.map((s) => [s.n, valid.filter((l) => reached(l, s.id)).length]), ['تعاقد', valid.filter((l) => kind(l.stage) === 'won').length]];
}
const inR = (t, a, b) => { const x = T(t); return x >= a && x < b; };
function hbars(rows, color, total) {
  if (!rows.length) return '<p class="empty">لا توجد بيانات بعد</p>';
  const mx = Math.max(1, ...rows.map((r) => r[1])), tot = total || rows.reduce((a, r) => a + r[1], 0);
  return rows.map(([n, v, c, sub]) => `<div class="hb"><span title="${esc(n)}">${esc(n)}</span><div class="tr"><div class="fi" style="width:${(v / mx) * 100}%;--c:${c || color || 'var(--pri)'}"></div></div><span class="v">${v}<small>${sub ?? pct(v, tot) + '%'}</small></span></div>`).join('');
}
function barChart(days, series) {
  // days: [t0...], series: [{n,c,v:[...]}]
  const W = 720, Hh = 210, pl = 30, pb = 26, pt = 10, n = days.length;
  const mx = Math.max(4, ...series.flatMap((s) => s.v));
  const step = Math.ceil(mx / 4), top = step * 4;
  const bw = (W - pl) / n, y = (v) => pt + (Hh - pt - pb) * (1 - v / top);
  let g = '';
  for (let i = 0; i <= 4; i++) { const yy = y(step * i); g += `<line class="gl" x1="${pl}" x2="${W}" y1="${yy}" y2="${yy}"/><text class="ax" x="${pl - 6}" y="${yy + 3.5}" text-anchor="end">${step * i}</text>`; }
  const every = Math.ceil(n / 10);
  days.forEach((d, i) => {
    const x = pl + i * bw, inner = Math.min(26, bw * 0.7), sw = inner / series.length;
    series.forEach((s, j) => { const v = s.v[i]; if (v) g += `<rect x="${x + (bw - inner) / 2 + j * sw}" y="${y(v)}" width="${Math.max(2, sw - 1.5)}" height="${Hh - pb - y(v)}" rx="3" fill="${s.c}"><title>${new Date(d).toLocaleDateString(LOC, { day: 'numeric', month: 'short' })} · ${s.n}: ${v}</title></rect>`; });
    if (i % every === 0) g += `<text class="ax" x="${x + bw / 2}" y="${Hh - 8}" text-anchor="middle">${new Date(d).toLocaleDateString(LOC, { day: 'numeric', month: 'numeric' })}</text>`;
  });
  return `<div class="chart"><svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="رسم بياني">${g}</svg></div><div class="legend">${series.map((s) => `<span><i style="--c:${s.c}"></i>${s.n} <b>${s.v.reduce((a, b) => a + b, 0)}</b></span>`).join('')}</div>`;
}
function donut(rows) {
  const tot = rows.reduce((a, r) => a + r[1], 0);
  if (!tot) return '<p class="empty">لا توجد بيانات بعد</p>';
  const R = 52, C = 2 * Math.PI * R; let off = 0;
  const arcs = rows.map(([n, v, c]) => { const len = (v / tot) * C; const s = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${c}" stroke-width="22" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"><title>${esc(n)}: ${v}</title></circle>`; off += len; return s; }).join('');
  return `<div class="donut"><svg viewBox="0 0 140 140">${arcs}<text x="70" y="68" text-anchor="middle" style="font:700 22px var(--f);fill:var(--ink)">${tot}</text><text x="70" y="88" text-anchor="middle" style="font:500 11px var(--f);fill:var(--muted)">عميل محتمل</text></svg>
<div class="lg">${rows.map(([n, v, c]) => `<div><i class="dot" style="background:${c}"></i>${esc(n)}<b>${v} <small class="faint">${pct(v, tot)}%</small></b></div>`).join('')}</div></div>`;
}
const kpi = (ic, l, v, s, cl) => `<div class="kpi${cl ? ' cl' : ''}"${cl ? ` data-kgo="${cl}"` : ''}><span class="l"><span class="ic">${ico(ic, 's')}</span>${l}</span><span class="v num">${v}</span><span class="s">${s}</span></div>`;
function dashLeads() { return DS.ag ? LEADS.filter((l) => String(l.agent_id || 'none') === DS.ag) : LEADS; }
const WTABS = {
  wait: ['بانتظار الرد', needsReply, (l) => T(l.last_in_at)],
  over: ['متأخرة', (l) => !isClosed(l) && taskSt(l) === 'over', (l) => T(l.next_task.due)],
  today: ['اليوم', (l) => !isClosed(l) && taskSt(l) === 'today', (l) => T(l.next_task.due)],
  new: ['جديد', (l) => l.stage === 'new' && !l.first_response_min && !l.attempts, (l) => T(l.created_at)],
  notask: ['بدون خطوة', (l) => !isClosed(l) && !l.next_task && l.stage !== 'new', (l) => -lastAct(l)],
};
V.dash = () => {
  const [a, b, pa, pb] = periodRange(DS.p), A = dashLeads();
  const cur = A.filter((l) => inR(l.created_at, a, b)), prev = A.filter((l) => inR(l.created_at, pa, pb));
  const won = A.filter((l) => kind(l.stage) === 'won' && inR(l.won_at || l.closed_at, a, b)), wonP = A.filter((l) => kind(l.stage) === 'won' && inR(l.won_at || l.closed_at, pa, pb));
  const wv = won.reduce((s, l) => s + l.value, 0), wvP = wonP.reduce((s, l) => s + l.value, 0);
  const cnt = (L, id) => L.filter((l) => kind(l.stage) !== 'junk' && reached(l, id)).length;
  const valid = (L) => L.filter((l) => kind(l.stage) !== 'junk').length;
  const fr = (L) => median(L.filter((l) => l.first_response_min != null).map((l) => l.first_response_min));
  const midId = openStages().find((s) => s.id === 'interested')?.id || openStages()[2]?.id, meetId = openStages().find((s) => s.id === 'meeting')?.id;
  const conv = (L) => pct(L.filter((l) => kind(l.stage) === 'won').length, valid(L));
  const m = fr(cur), mP = fr(prev);
  const open = A.filter((l) => !isClosed(l)), openV = open.reduce((s, l) => s + l.value, 0);
  const K = [
    kpi('users', 'عملاء جدد', cur.length, `${delta(cur.length, prev.length)} مقارنةً بالفترة السابقة`, 'new'),
    kpi('phone', 'تم التواصل', pct(cnt(cur, 'contacted'), valid(cur)) + '%', `${cnt(cur, 'contacted')} من ${valid(cur)} عميل صالح`),
    kpi('star', stName(midId) || 'مهتم', cnt(cur, midId), `${delta(cnt(cur, midId), cnt(prev, midId))} · ${pct(cnt(cur, midId), valid(cur))}% من الصالحة`),
    meetId ? kpi('cal', stName(meetId), cnt(cur, meetId), `${delta(cnt(cur, meetId), cnt(prev, meetId))} مقارنةً بالفترة السابقة`) : '',
    kpi('target', 'تعاقدات', won.length, `${delta(won.length, wonP.length)} مقارنةً بالفترة السابقة`, 'won'),
    kpi('money', 'قيمة التعاقدات', money(wv), `${delta(wv, wvP)} ${won.length ? '· متوسط ' + money(Math.round(wv / won.length)) : ''}`),
    kpi('trend', 'معدل التحويل', conv(cur) + '%', 'تعاقدات ÷ عملاء صالحون دخلوا خلال الفترة'),
    kpi('bolt', 'وسيط الرد الأول', fmtMin(m), `${delta(m || 0, mP, true)} · المهلة ${S.sla} د`),
    kpi('kanban', 'مسار المبيعات المفتوح', open.length, openV ? 'قيمة متوقعة ' + money(openV) : 'عميل مفتوح الآن', 'open'),
  ].join('');
  // per-day chart
  const days = []; const d0 = DS.p === 'today' ? dayS(Date.now()) - 13 * D : dayS(a);
  for (let t = d0; t < b && days.length < 92; t += D) days.push(dayS(t + 2 * H));
  const byDay = (L, f) => days.map((d) => L.filter((l) => dayS(T(f(l))) === d).length);
  const chart = barChart(days, [{ n: 'عملاء', c: '#26488A', v: byDay(A, (l) => l.created_at) }, { n: 'تعاقدات', c: '#16824b', v: byDay(A.filter((l) => kind(l.stage) === 'won'), (l) => l.won_at || l.closed_at) }]);
  const pipe = openStages().map((s) => { const L = open.filter((l) => l.stage === s.id); return [s.n, L.length, stC(s.id), L.some((l) => l.value) ? money(L.reduce((x, l) => x + l.value, 0)) : '']; });
  const srcRows = countBy(cur, (l) => l.src).map(([k, v], i) => [SRC[k] || k, v, ['#26488A', '#6E3287', '#0b7285', '#b7791f'][i % 4]]);
  // campaigns
  const camps = uniq(cur.map((l) => l.campaign)).map((c) => { const L = cur.filter((l) => l.campaign === c); return { c, n: L.length, v: valid(L), ct: cnt(L, 'contacted'), q: cnt(L, midId), w: L.filter((l) => kind(l.stage) === 'won').length, j: L.filter((l) => kind(l.stage) === 'junk').length }; }).sort((x, y) => y.n - x.n).slice(0, 8);
  const noC = cur.filter((l) => !l.campaign).length;
  // agents
  const ag = isAdmin() && !DS.ag ? agents().filter((u) => u.in_pool || LEADS.some((l) => l.agent_id === u.id)).map((u) => {
    const L = cur.filter((l) => l.agent_id === u.id), mine = LEADS.filter((l) => l.agent_id === u.id);
    return { u, n: L.length, m: fr(L), w: A.filter((l) => l.agent_id === u.id && kind(l.stage) === 'won' && inR(l.won_at || l.closed_at, a, b)).length, late: mine.filter(isLate).length, over: TASKS.filter((t) => !t.done && t.assignee === u.id && tState(false, t.due_at) === 'over').length, open: mine.filter((l) => !isClosed(l)).length };
  }) : null;
  // work widget
  const mineOnly = isAdmin() ? A : LEADS.filter((l) => l.agent_id === ME.id);
  const wt = WTABS[DS.wt] ? DS.wt : 'wait', [, wf, ws] = WTABS[wt];
  const wl = mineOnly.filter(wf).sort((x, y) => ws(x) - ws(y));
  const upT = TASKS.filter((t) => !t.done && (isAdmin() ? !DS.ag || String(t.assignee) === DS.ag : t.assignee === ME.id)).sort((x, y) => T(x.due_at) - T(y.due_at)).slice(0, 7);
  const hi = new Date().getHours();
  return `<div class="page">
<div class="ph"><div><h2>${hi < 12 ? 'صباح الخير' : 'مساء الخير'}، ${esc(ME.name.split(' ')[0])}</h2><p>${new Date().toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long' })} · ${LEADS.filter(needsReply).length ? `<b style="color:var(--bad)">${LEADS.filter(needsReply).length} عميل بانتظار الرد</b>` : 'لا يوجد أحد بانتظار الرد'}</p></div>
<div class="act">${isAdmin() ? `<select id="dAg" aria-label="المندوب">${opt([['none', 'غير موزّع'], ...agents().map((u) => [String(u.id), u.name])], DS.ag, 'الفريق بالكامل')}</select>` : ''}<div class="seg">${PERIODS.map(([k, n]) => `<button data-dp="${k}" aria-pressed="${DS.p === k}">${n}</button>`).join('')}</div></div></div>
<div class="kpis">${K}</div>
<div class="gd">
 <div class="card"><div class="hd"><h3>العملاء والتعاقدات يوماً بيوم</h3><p>${DS.p === 'today' ? 'آخر 14 يوماً' : PERIODS.find((x) => x[0] === DS.p)[1]}</p></div><div class="bd">${chart}</div></div>
 <div class="card work"><div class="hd"><h3>مهامك الآن</h3></div><div class="bd" style="padding-top:8px"><div class="wtabs" role="tablist">${Object.entries(WTABS).map(([k, [n, f]]) => { const c = mineOnly.filter(f).length; return `<button role="tab" data-wt="${k}" aria-selected="${wt === k}">${n}${c ? `<span class="c${['wait', 'over'].includes(k) ? ' hot' : ''}">${c}</span>` : ''}</button>`; }).join('')}</div>
 ${wl.slice(0, 8).map((l) => `<div class="it" data-id="${l.id}">${lav(l)}<div class="tx"><b dir="auto">${esc(l.name)}</b><small>${wt === 'wait' ? `<span dir="auto">${esc(l.last_msg_text || '')}</span>` : (wt === 'over' || wt === 'today') ? esc(l.next_task.text) + ' · ' + fmtDue(T(l.next_task.due)) : stName(l.stage) + ' · ' + (SRC[l.src] || l.src) + (l.campaign ? ' · ' + esc(l.campaign) : '')}</small></div><small class="${wt === 'wait' && isLate(l) ? 'tag bad' : 'faint'}">${ago(wt === 'wait' ? T(l.last_in_at) : wt === 'new' ? T(l.created_at) : wt === 'notask' ? lastAct(l) : T(l.next_task.due))}</small></div>`).join('') || `<p class="empty"><b>كل شيء على ما يرام هنا</b>لا يوجد شيء في هذه القائمة</p>`}
 ${wl.length > 8 ? `<button class="btn ghost sm" data-wall="${wt}" style="width:100%;margin-top:6px">عرض الـ ${wl.length} في صفحة العملاء</button>` : ''}</div></div>
</div>
<div class="g3" style="margin-top:14px">
 <div class="card"><div class="hd"><h3>مسار المبيعات الآن</h3><p>${open.length} عميل مفتوح</p></div><div class="bd">${hbars(pipe, null, open.length)}</div></div>
 <div class="card"><div class="hd"><h3>مصادر العملاء</h3><p>في الفترة</p></div><div class="bd">${donut(srcRows)}</div></div>
 <div class="card"><div class="hd"><h3>المهام القادمة</h3><div class="act"><a class="btn ghost sm" href="#tasks">الكل</a></div></div><div class="bd tlist" style="padding:12px 14px" id="dTasks">${upT.map((t) => taskRow(t, true)).join('') || '<p class="empty"><b>لا توجد مهام مفتوحة</b>حدّد خطوة قادمة لكل عميل من بطاقته</p>'}</div></div>
</div>
<div class="${ag ? 'g2' : ''}" style="margin-top:14px">
 <div class="card"><div class="hd"><h3>أداء الحملات</h3><p>العملاء الذين دخلوا خلال الفترة</p></div><div class="bd" style="padding:8px 0 0"><div class="tw" style="border:0;box-shadow:none"><table><thead><tr><th>الحملة</th><th class="n">عملاء</th><th class="n">تواصل</th><th class="n">${esc(stName(midId) || 'مهتم')}</th><th class="n">تعاقد</th><th class="n">غير صالح</th></tr></thead><tbody>
 ${camps.map((c) => `<tr data-cmp="${esc(c.c)}" style="cursor:pointer"><td><b>${esc(c.c)}</b></td><td class="n">${c.n}</td><td class="n">${pct(c.ct, c.v)}%</td><td class="n">${c.q}</td><td class="n"><b>${c.w}</b></td><td class="n">${c.j ? pct(c.j, c.n) + '%' : '—'}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">لا يوجد عملاء من حملات في هذه الفترة</td></tr>'}
 ${noC ? `<tr><td class="faint">بدون حملة (واتساب / يدوي)</td><td class="n">${noC}</td><td colspan="4"></td></tr>` : ''}</tbody></table></div></div></div>
 ${ag ? `<div class="card"><div class="hd"><h3>الفريق</h3><p>في الفترة · والحالي الآن</p></div><div class="bd" style="padding:8px 0 0"><div class="tw" style="border:0;box-shadow:none"><table><thead><tr><th>المندوب</th><th class="n">عملاء</th><th class="n">وسيط الرد الأول</th><th class="n">تعاقدات</th><th class="n">مفتوح</th><th class="n">بانتظار الرد</th><th class="n">مهام متأخرة</th></tr></thead><tbody>
 ${ag.map((r) => `<tr data-dag="${r.u.id}" style="cursor:pointer"><td><span style="display:inline-flex;gap:8px;align-items:center">${avatar(r.u.name, r.u.id, 'sm')}${esc(r.u.name)}</span></td><td class="n">${r.n}</td><td class="n" style="${r.m > S.sla ? 'color:var(--bad);font-weight:700' : ''}">${fmtMin(r.m)}</td><td class="n"><b>${r.w}</b></td><td class="n">${r.open}</td><td class="n" style="${r.late ? 'color:var(--bad);font-weight:700' : ''}">${r.late}</td><td class="n" style="${r.over ? 'color:var(--bad);font-weight:700' : ''}">${r.over}</td></tr>`).join('')}</tbody></table></div></div></div>` : ''}
</div></div>`;
};
const saveDS = () => LS.set('dash', DS);
// jump to the leads page with a ready-made filter
function goLeads(conds, quick = '') { LV.filter = { logic: 'and', conds }; LV.quick = quick; LV.viewId = ''; LV.page = 0; LS.set('lv', { ...LV, sel: undefined, q: undefined }); location.hash = '#leads'; }
B.dash = (v) => {
  v.querySelectorAll('[data-dp]').forEach((b) => (b.onclick = () => { DS.p = b.dataset.dp; saveDS(); render(); }));
  v.querySelectorAll('[data-wt]').forEach((b) => (b.onclick = () => { DS.wt = b.dataset.wt; saveDS(); render(); }));
  const ag = $('dAg'); if (ag) ag.onchange = () => { DS.ag = ag.value; saveDS(); render(); };
  const its = [...v.querySelectorAll('.work .it')];
  its.forEach((e) => (e.onclick = () => openLead(+e.dataset.id, its.map((x) => +x.dataset.id))));
  v.querySelectorAll('[data-wall]').forEach((b) => (b.onclick = () => goLeads([], { wait: 'wait', over: 'over', today: 'today', new: 'new', notask: 'notask' }[b.dataset.wall])));
  v.querySelectorAll('[data-cmp]').forEach((r) => (r.onclick = () => goLeads([{ k: 'campaign', op: 'in', v: [r.dataset.cmp] }])));
  v.querySelectorAll('[data-dag]').forEach((r) => (r.onclick = () => goLeads([{ k: 'agent', op: 'in', v: [r.dataset.dag] }])));
  v.querySelectorAll('[data-kgo]').forEach((k) => (k.onclick = () => {
    const [a, b] = periodRange(DS.p), iso = (t) => new Date(t).toISOString().slice(0, 10);
    const ag = DS.ag ? [{ k: 'agent', op: 'in', v: [DS.ag] }] : [];
    const g = k.dataset.kgo;
    if (g === 'new') goLeads([...ag, { k: 'created_at', op: 'btw', v: [iso(a), iso(b)] }]);
    else if (g === 'won') goLeads([...ag, { k: 'won_at', op: 'btw', v: [iso(a), iso(b)] }]);
    else goLeads([...ag, { k: 'status', op: 'in', v: ['open'] }]);
  }));
  bindTaskRows($('dTasks') || v, () => refreshSoon());
};

// ---------- reports (admin) ----------
const RP = Object.assign({ range: 30, bd: 'agent', filter: { logic: 'and', conds: [] }, from: '', to: '' }, LS.get('rp', {}));
RP.tab = 'live'; RP.open = null;
let SAVED = null; const SNAP = {}; // saved reports list, and loaded snapshots
const rpSave = () => LS.set('rp', { range: RP.range, bd: RP.bd, roiLv: RP.roiLv, filter: RP.filter, from: RP.from, to: RP.to });
const rpConds = () => (RP.filter?.conds || []).filter(condOk);
function rpPeriod() {
  if (RP.range === 'c') { const f = RP.from ? T(RP.from + 'T00:00:00') : 0, t = RP.to ? T(RP.to + 'T23:59:59') : Infinity; return [f, t]; }
  return [RP.range ? dayS(Date.now()) - (RP.range - 1) * D : 0, Infinity];
}
const rpPeriodLabel = () => RP.range === 'c' ? `${RP.from || '…'} → ${RP.to || '…'}` : RP.range ? `آخر ${RP.range} يوم` : 'كامل الفترة';
function rpLeads(flt = RP.filter) { const [f, t] = rpPeriod(); return applyFilter(LEADS.filter((l) => T(l.created_at) >= f && T(l.created_at) <= t), flt); }
async function loadSaved() { SAVED = await api('/api/reports').catch(() => []); if (view === 'reports') render(); }

V.reports = () => {
  if (RP.tab === 'saved') return savedListHTML();
  if (RP.tab === 'roi') return roiHTML();
  if (RP.open) { const sn = SNAP[RP.open]; if (!sn) { api('/api/reports/' + RP.open).then((r) => { SNAP[r.id] = r; render(); }).catch((e) => { toast(e.message, 'bad'); RP.open = null; render(); }); return '<div class="page"><p class="empty">جارٍ تحميل التقرير…</p></div>'; }
    return reportHTML(sn.data.leads, sn.data.tasks, sn); }
  return reportHTML(rpLeads(), TASKS, null);
};
function savedListHTML() {
  if (!SAVED) { loadSaved(); }
  const rows = SAVED || [];
  return `<div class="page"><div class="ph"><div><h2>التقارير</h2><p>تقارير محفوظة كما كانت لحظة حفظها</p></div><div class="act">${rpTabs()}</div></div>
<div class="tw"><table><thead><tr><th>التقرير</th><th>الفترة</th><th>التصفية</th><th class="n">عملاء</th><th>حُفظ بواسطة</th><th>تاريخ الحفظ</th><th></th></tr></thead><tbody>
${rows.map((r) => `<tr><td><a data-ro="${r.id}"><b dir="auto">${esc(r.name)}</b></a>${r.note ? `<div class="sm faint" dir="auto">${esc(r.note)}</div>` : ''}</td><td class="sm">${esc(r.meta?.period || '')}</td><td class="sm">${(r.meta?.conds || []).map((c) => `<span class="tag">${esc(c)}</span>`).join(' ') || '<span class="faint">بدون</span>'}</td><td class="n">${r.meta?.n ?? ''}</td><td>${esc(uName(r.created_by))}</td><td class="sm">${dt(r.created_at)}</td><td style="text-align:end;white-space:nowrap"><button class="btn sm" data-ro="${r.id}">فتح</button> <button class="btn sm ghost" data-rdel="${r.id}" title="حذف">${ico('trash', 's')}</button></td></tr>`).join('')
  || `<tr><td colspan="7" class="empty">${SAVED ? 'لا توجد تقارير محفوظة بعد. اضبط التقرير ثم اضغط «حفظ التقرير».' : 'جارٍ التحميل…'}</td></tr>`}</tbody></table></div></div>`;
}
const rpTabs = () => `<div class="seg"><button data-rtab="live" aria-pressed="${RP.tab === 'live' && !RP.open}">التقرير المباشر</button>${isAdmin() ? `<button data-rtab="roi" aria-pressed="${RP.tab === 'roi'}">العائد الإعلاني</button>` : ''}<button data-rtab="saved" aria-pressed="${RP.tab === 'saved' || !!RP.open}">المحفوظة${SAVED?.length ? ` <span class="k">${SAVED.length}</span>` : ''}</button></div>`;
// ad return: Meta spend per campaign / ad set / ad joined with the leads, their stages and contract value
let ROI = {};
function roiDates() {
  const iso = (t) => new Date(t).toISOString().slice(0, 10), today = iso(Date.now());
  if (RP.range === 'c') return [RP.from || iso(Date.now() - 29 * D), RP.to || today];
  return [iso(Date.now() - ((RP.range || 365) - 1) * D), today];
}
function roiHTML() {
  const lv = RP.roiLv || 'campaign', [since, until] = roiDates(), key = `${lv}|${since}|${until}`;
  const r = ROI[key];
  if (!r) { ROI[key] = { loading: true }; api(`/api/meta/spend?level=${lv}&since=${since}&until=${until}`).then((x) => { ROI[key] = x; if (view === 'reports') render(); }).catch((e) => { ROI[key] = { err: e.message }; if (view === 'reports') render(); }); }
  const cur = r?.currency || '';
  const m = (v) => (v == null ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: v < 100 ? 2 : 0 }));
  const rows = r?.rows || [];
  const withLeads = rows.filter((x) => x.spend > 0 && x.qualified > 0);
  const best = withLeads.length > 1 ? Math.min(...withLeads.map((x) => x.cpq)) : null, worst = withLeads.length > 1 ? Math.max(...withLeads.map((x) => x.cpq)) : null;
  const t = r?.total;
  const head = `<div class="ph"><div><h2>التقارير</h2><p>${LANG === 'en' ? 'Meta spend against the actual leads and contracts in the CRM' : 'الصرف من Meta مقابل العملاء والتعاقدات الفعلية في النظام'}</p></div><div class="act">${rpTabs()}</div></div>
<div class="tb rptb"><div class="seg">${[[7, '7 أيام'], [30, '30 يوم'], [90, '90 يوم'], [0, 'سنة'], ['c', 'فترة مخصصة']].map(([v, n]) => `<button data-rg="${v}" aria-pressed="${RP.range === v}">${n}</button>`).join('')}</div>
${RP.range === 'c' ? `<input type="date" id="rpFrom" value="${RP.from || ''}"><input type="date" id="rpTo" value="${RP.to || ''}">` : ''}
<div class="seg">${[['campaign', 'الحملة'], ['adset', 'المجموعة الإعلانية'], ['ad', 'الإعلان']].map(([v, n]) => `<button data-rlv="${v}" aria-pressed="${lv === v}">${n}</button>`).join('')}</div>
<span class="grow"></span><button class="btn sm" id="roiRef">${ico('trend', 's')}تحديث</button>${rows.length ? `<button class="btn sm" id="roiCsv">${ico('dl', 's')}Excel</button>` : ''}</div>`;
  if (!r || r.loading) return `<div class="page">${head}<p class="empty">جارٍ سحب الصرف من Meta…</p></div>`;
  if (r.err) return `<div class="page">${head}<div class="card"><div class="bd"><p>${esc(r.err)}</p><p class="sm muted">أدخل رمز الوصول ورقم الحساب الإعلاني من <a href="#integrations">التكاملات ← إرجاع جودة العملاء إلى Meta</a>.</p></div></div></div>`;
  const K = [kpi('money', 'الصرف', `${m(t.spend)} ${cur}`, `${since} → ${until}`), kpi('users', 'تكلفة الليد', m(t.cpl), `${t.paid.leads} ليد من إعلانات بها صرف`), kpi('check', 'تكلفة الليد المؤهل', m(t.cpq), `${t.paid.qualified} مؤهل · ${pct(t.paid.qualified, t.paid.leads)}%`),
    kpi('target', 'تكلفة التعاقد', m(t.cpw), `${t.paid.won} تعاقد`), kpi('trend', LANG === 'en' ? 'Return on ad spend (ROAS)' : 'العائد على الصرف (ROAS)', t.roas == null ? '—' : t.roas.toFixed(2) + 'x', `قيمة العقود ${m(t.paid.value)}`)];
  return `<div class="page">${head}<div class="kpis">${K.join('')}</div>
<div class="tw roi" style="margin-top:14px"><table><thead><tr><th>${{ campaign: 'الحملة', adset: 'المجموعة الإعلانية', ad: 'الإعلان' }[lv]}</th><th class="n">الصرف</th><th class="n">نقرات</th><th class="n">ليدات</th><th class="n">تكلفة الليد</th><th class="n">مؤهل</th><th class="n">تكلفة المؤهل</th><th class="n">غير صالح</th><th class="n">تعاقد</th><th class="n">تكلفة التعاقد</th><th class="n">قيمة العقود</th><th class="n">ROAS</th></tr></thead><tbody>
${rows.map((x) => `<tr><td dir="auto">${esc(x.name)}${!x.spend && x.leads ? ` <span class="tag" title="${tr('لم يُعثر على صرف بنفس الاسم في Meta')}">${tr('بدون صرف')}</span>` : ''}</td><td class="n">${m(x.spend)}</td><td class="n">${x.clicks || '—'}</td><td class="n">${x.leads}</td><td class="n">${m(x.cpl)}</td><td class="n">${x.qualified} <small class="muted">${pct(x.qualified, x.leads)}%</small></td><td class="n ${x.cpq != null && x.cpq === best ? 'best' : x.cpq != null && x.cpq === worst ? 'worst' : ''}">${m(x.cpq)}</td><td class="n">${x.junk}</td><td class="n">${x.won}</td><td class="n">${m(x.cpw)}</td><td class="n">${m(x.value)}</td><td class="n">${x.roas == null ? '—' : x.roas.toFixed(2) + 'x'}</td></tr>`).join('') || `<tr><td colspan="12" class="empty">لا يوجد صرف أو ليدات في هذه الفترة</td></tr>`}
</tbody>${rows.length ? `<tfoot><tr><td>الإجمالي</td><td class="n">${m(t.spend)}</td><td class="n">${t.clicks}</td><td class="n">${t.leads}</td><td class="n">${m(t.cpl)}</td><td class="n">${t.qualified}</td><td class="n">${m(t.cpq)}</td><td class="n">${t.junk}</td><td class="n">${t.won}</td><td class="n">${m(t.cpw)}</td><td class="n">${m(t.value)}</td><td class="n">${t.roas == null ? '—' : t.roas.toFixed(2) + 'x'}</td></tr></tfoot>` : ''}</table></div>
<p class="sm muted" style="margin-top:10px" translate="no">${LANG === 'en' ? `Matched by name: campaign, ad set and ad as they came with the lead from the Facebook form. "Qualified" = reached "${esc(tr(S.stages.find((x) => x.id === (r.qualified_stage || 'interested'))?.n || 'مهتم'))}" or later. Green is the cheapest cost per qualified lead, red the most expensive. Currency: ${esc(cur || '—')}.` : `الربط بالاسم: الحملة والمجموعة والإعلان كما وصلت مع الليد من نموذج فيسبوك. «مؤهل» = وصل لمرحلة «${esc(S.stages.find((x) => x.id === (r.qualified_stage || 'interested'))?.n || 'مهتم')}» أو بعدها. الأخضر أرخص تكلفة مؤهل، والأحمر أغلاها. العملة: ${esc(cur || '—')}.`}</p></div>`;
}
function reportHTML(L, TK, snap) {
  const fn = funnel(L), validN = fn[1][1];
  const fr = L.filter((l) => l.first_response_min != null).map((l) => l.first_response_min), med = median(fr);
  const won = L.filter((l) => kind(l.stage) === 'won'), wonV = won.reduce((a, l) => a + l.value, 0);
  const lost = L.filter((l) => kind(l.stage) === 'lost'), junk = L.filter((l) => kind(l.stage) === 'junk');
  const K = [kpi('users', 'العملاء', L.length, snap ? snap.meta.period : rpPeriodLabel()), kpi('check', 'عملاء صالحون', validN, pct(validN, L.length) + '% من العملاء'), kpi('phone', 'تم التواصل', fn[2][1], pct(fn[2][1], validN) + '% من الصالحة'),
    kpi('target', 'تعاقدات', won.length, pct(won.length, validN) + '% من الصالحة'), kpi('money', 'قيمة العقود', money(wonV), won.length ? 'متوسط ' + money(Math.round(wonV / won.length)) : '—'),
    kpi('bolt', 'وسيط الرد الأول', fmtMin(med), fr.length ? `${pct(fr.filter((x) => x <= S.sla).length, fr.length)}% خلال ${S.sla} د` : 'لا توجد ردود بعد'), kpi('x', 'خسارة / غير صالح', lost.length + junk.length, `${lost.length} خسارة · ${junk.length} غير صالح`)].join('');
  const speed = [[LANG === 'en' ? 'Under 5 min' : 'أقل من 5 د', fr.filter((x) => x < 5).length, '#16824b'], [LANG === 'en' ? '5–15 min' : 'من 5 إلى 15 د', fr.filter((x) => x >= 5 && x < 15).length, '#0b7285'], [LANG === 'en' ? '15–60 min' : 'من 15 إلى 60 د', fr.filter((x) => x >= 15 && x < 60).length, '#b7791f'], ['أكثر من ساعة', fr.filter((x) => x >= 60).length, '#c63535']];
  const dims = { agent: ['المندوب', (l) => uName(l.agent_id)], src: ['المصدر', (l) => SRC[l.src] || l.src], campaign: ['الحملة', (l) => l.campaign || 'بدون'], adset: ['المجموعة الإعلانية', (l) => l.adset || 'بدون'], ad: ['الإعلان', (l) => l.ad || 'بدون'], form: ['النموذج', (l) => l.form || 'بدون'], ...Object.fromEntries(S.fields.filter((f) => f.t === 'select').map((f) => ['cf:' + f.id, [f.n, (l) => (l.cf || {})[f.id] || 'غير محدد']])) };
  if (!dims[RP.bd]) RP.bd = 'agent';
  const [dn, dfn] = dims[RP.bd];
  const groups = uniq(L.map(dfn)).map((g) => [g, L.filter((l) => dfn(l) === g)]).sort((a, b) => b[1].length - a[1].length);
  const heads = fn.slice(2).map((f) => f[0]);
  const brow = (name, M, cls = '') => { const f = funnel(M), m = median(M.filter((l) => l.first_response_min != null).map((l) => l.first_response_min)); const lj = M.filter((l) => ['lost', 'junk'].includes(kind(l.stage))).length; const rev = M.filter((l) => kind(l.stage) === 'won').reduce((a, l) => a + l.value, 0);
    return `<tr class="${cls}"><td>${esc(name)}</td><td class="n">${f[0][1]}</td><td class="n">${pct(f[1][1], f[0][1])}%</td>${f.slice(2).map((x, i) => `<td class="n">${i === f.length - 3 ? `<b>${x[1]}</b>` : x[1]}</td>`).join('')}<td class="n">${pct(f[f.length - 1][1], f[1][1])}%</td><td class="n">${fmtMin(m)}</td><td class="n">${lj}</td><td class="n">${money(rev)}</td></tr>`; };
  const lostWhere = countBy(lost, (l) => { const O = ORDER(); for (let i = O.length - 2; i >= 0; i--) if (reached(l, O[i])) return stName(O[i]); return stName(O[0]); });
  const st = agents().filter((a) => a.in_pool || L.some((l) => l.agent_id === a.id)).map((a) => {
    const M = L.filter((l) => l.agent_id === a.id), f2 = M.filter((l) => l.first_response_min != null).map((l) => l.first_response_min);
    return { a, n: M.length, med: median(f2), inS: f2.length ? pct(f2.filter((x) => x <= S.sla).length, f2.length) + '%' : '—', att: M.length ? (M.reduce((s, l) => s + (l.attempts || 0), 0) / M.length).toFixed(1) : '—',
      untouched: M.filter((l) => l.stage === 'new').length, tOver: TK.filter((t) => !t.done && t.assignee === a.id && tState(false, t.due_at) === 'over').length, late: M.filter(isLate).length, esc: M.filter((l) => l.escalated && !isClosed(l)).length, won: M.filter((l) => kind(l.stage) === 'won').length };
  });
  const red = (v, bad) => `<td class="n" style="${bad ? 'color:var(--bad);font-weight:700' : ''}">${v}</td>`;
  const conds = snap ? (snap.meta.conds || []) : rpConds().map(condLabel);
  const head = snap
    ? `<div class="ph"><div><h2 dir="auto">${esc(snap.name)}</h2><p>تقرير محفوظ · ${esc(snap.meta.period)} · حُفظ ${dt(snap.created_at)} بواسطة ${esc(uName(snap.created_by))}${snap.note ? ' · ' + esc(snap.note) : ''}</p></div><div class="act">${rpTabs()}<button class="btn" id="rpBack">${ico('right', 's')}كل التقارير المحفوظة</button><button class="btn pri" id="rpPdf">${ico('dl', 's')}تنزيل PDF</button><button class="btn" id="rpCsv">${ico('dl', 's')}الجدول Excel</button><button class="btn" id="rpLeadsCsv">${ico('dl', 's')}العملاء Excel</button></div></div>
${conds.length ? `<div class="tb2" style="margin:-6px 0 12px">${conds.map((c) => `<span class="chip">${esc(c)}</span>`).join('')}${conds.length > 1 ? `<span class="tag o">${snap.meta.logic === 'or' ? 'أي شرط' : 'كل الشروط'}</span>` : ''}</div>` : ''}`
    : `<div class="ph"><div><h2>التقارير</h2><p>القمع، والسرعة، وأسباب الخسارة، وأداء كل بُعد</p></div><div class="act">${rpTabs()}</div></div>
<div class="tb rptb"><div class="seg">${[[7, '7 أيام'], [30, '30 يوم'], [90, '90 يوم'], [0, 'الكل'], ['c', 'فترة مخصصة']].map(([v, n]) => `<button data-rg="${v}" aria-pressed="${RP.range === v}">${n}</button>`).join('')}</div>
${RP.range === 'c' ? `<label class="sm">من <input type="date" id="rpFrom" value="${esc(RP.from)}"></label><label class="sm">إلى <input type="date" id="rpTo" value="${esc(RP.to)}"></label>` : ''}
<button class="btn${conds.length ? ' on' : ''}" id="rpF">${ico('filter', 's')}تصفية متقدمة${conds.length ? ` <span class="k">${conds.length}</span>` : ''}</button>
${allViews().length ? `<select id="rpView" aria-label="من عرض محفوظ"><option value="">من عرض محفوظ…</option>${allViews().map((v) => `<option value="${esc(v.id)}">${esc(v.name)}</option>`).join('')}</select>` : ''}
<span class="end"><button class="btn" id="rpPdf">${ico('dl', 's')}PDF</button><button class="btn" id="rpCsv">${ico('dl', 's')}Excel</button><button class="btn pri" id="rpSaveB">${ico('save', 's')}حفظ التقرير</button></span></div>
${conds.length ? `<div class="tb2" style="margin:0 0 12px">${conds.map((c, i) => `<span class="chip">${esc(c)}<button data-rpc="${i}" aria-label="إزالة الشرط">${ico('x', 's')}</button></span>`).join('')}${conds.length > 1 ? `<span class="tag o">${RP.filter.logic === 'or' ? 'أي شرط' : 'كل الشروط'}</span>` : ''}<button class="btn xs ghost" id="rpClr">مسح التصفية</button></div>` : ''}`;
  const printHead = `<div class="prhead"><img src="/brand/logo" alt="" onerror="this.remove()"><div><b dir="auto">${esc(snap ? snap.name : 'تقرير المبيعات')}</b><span>${esc(snap ? snap.meta.period : rpPeriodLabel())}${conds.length ? ' · ' + conds.map(esc).join(' · ') : ''} · ${L.length} عميل · ${new Date(snap ? snap.created_at : Date.now()).toLocaleString(LOC)}</span></div></div>`;
  return `<div class="page rpage">${printHead}${head}
<div class="kpis">${K}</div>
<div class="gd"><div class="card"><div class="hd"><h3>القمع مرحلةً بمرحلة</h3><p>العدد · من السابقة · من الإجمالي</p></div><div class="bd"><div class="fun">${fn.map(([n, v], i) => `<div class="r"><span>${esc(n)}</span><div class="bar"><div style="width:${Math.max(4, (v / Math.max(1, fn[0][1])) * 100)}%">${v}</div></div><span class="p">${i ? pct(v, fn[i - 1][1]) + '% · ' : ''}${pct(v, fn[0][1])}%</span></div>`).join('')}</div></div></div>
<div class="card"><div class="hd"><h3>سرعة الرد الأول</h3><p>المهلة ${S.sla} دقيقة</p></div><div class="bd">${hbars(speed)}</div></div></div>
<div class="g3" style="margin-top:14px"><div class="card"><div class="hd"><h3>أسباب الخسارة</h3></div><div class="bd">${hbars(countBy(lost, (l) => l.close_reason || 'بدون سبب'), '#c63535')}</div></div>
<div class="card"><div class="hd"><h3>أسباب عدم الصلاحية</h3></div><div class="bd">${hbars(countBy(junk, (l) => l.close_reason || 'بدون سبب'), '#8b91a8')}</div></div>
<div class="card"><div class="hd"><h3>أين تحدث الخسارة</h3><p>آخر مرحلة وصل إليها العميل</p></div><div class="bd">${hbars(lostWhere, '#c63535')}</div></div></div>
<div class="card" style="margin-top:14px"><div class="hd"><h3>انضباط المندوبين</h3><p>الأحمر يحتاج إلى متابعة</p></div><div class="bd" style="padding:8px 0 0"><div class="tw" style="border:0;box-shadow:none"><table><thead><tr><th>المندوب</th><th class="n">عملاء</th><th class="n">وسيط الرد الأول</th><th class="n">الرد خلال ${S.sla}د</th><th class="n">متوسط المحاولات</th><th class="n">جديد لم يُتابَع</th><th class="n">مهام متأخرة</th><th class="n">بانتظار الرد</th><th class="n">3 محاولات</th><th class="n">تعاقدات</th></tr></thead><tbody>
${st.map((s) => `<tr><td><span style="display:inline-flex;gap:8px;align-items:center">${avatar(s.a.name, s.a.id, 'sm')}${esc(s.a.name)}</span></td><td class="n">${s.n}</td>${red(fmtMin(s.med), s.med > S.sla)}<td class="n">${s.inS}</td><td class="n">${s.att}</td>${red(s.untouched, s.untouched)}${red(s.tOver, s.tOver)}${red(s.late, s.late)}${red(s.esc, s.esc)}<td class="n"><b>${s.won}</b></td></tr>`).join('') || '<tr><td colspan="10" class="empty">لا يوجد مندوبون في التوزيع</td></tr>'}</tbody></table></div></div></div>
<div class="card" style="margin-top:14px"><div class="hd"><h3>التفصيل حسب</h3></div><div class="bd"><div class="tabs" role="tablist" style="margin-top:-6px">${Object.entries(dims).map(([k, [n]]) => `<button role="tab" data-bd="${esc(k)}" aria-selected="${k === RP.bd}">${esc(n)}</button>`).join('')}</div>
<div class="tw"><table id="rpT"><thead><tr><th>${esc(dn)}</th><th class="n">عملاء</th><th class="n">صالحة</th>${heads.map((h) => `<th class="n">${esc(h)}</th>`).join('')}<th class="n">التحويل</th><th class="n">وسيط الرد الأول</th><th class="n">خسارة / غير صالح</th><th class="n">قيمة العقود</th></tr></thead><tbody>${groups.map(([g, M]) => brow(g, M)).join('') || `<tr><td colspan="${heads.length + 7}" class="empty">لا توجد بيانات بعد</td></tr>`}${groups.length ? brow('الإجمالي', L, 'tot') : ''}</tbody></table></div>
<details style="margin-top:10px"><summary class="sm muted">طريقة الحساب</summary><ul class="steps"><li><b>عميل صالح:</b> جميع العملاء باستثناء غير الصالحين.</li><li><b>التواصل:</b> عملاء تم الرد عليهم أو سُجّلت لهم محاولة ÷ الصالحة.</li><li><b>المراحل:</b> وصل إلى المرحلة في أي وقت، حتى لو أُغلق كخسارة لاحقاً.</li><li><b>التحويل:</b> تعاقدات ÷ عملاء صالحون.</li><li><b>وقت الرد الأول:</b> الدقائق بين دخول العميل وأول رد أو مكالمة.</li></ul></details></div></div></div>`;
};
B.reports = (v) => {
  const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
  if (!SAVED) loadSaved();
  v.querySelectorAll('[data-rtab]').forEach((b) => (b.onclick = () => { RP.tab = b.dataset.rtab; RP.open = null; render(); }));
  v.querySelectorAll('[data-rlv]').forEach((b) => (b.onclick = () => { RP.roiLv = b.dataset.rlv; rpSave(); render(); }));
  on('roiRef', () => { ROI = {}; render(); });
  on('roiCsv', () => { const [since, until] = roiDates(), r = ROI[`${RP.roiLv || 'campaign'}|${since}|${until}`]; if (!r?.rows) return;
    download(`ad-return-${since}-${until}.csv`, csv([['Name', 'Spend', 'Clicks', 'Leads', 'CPL', 'Qualified', 'Cost per qualified', 'Junk', 'Won', 'Cost per won', 'Value', 'ROAS'], ...r.rows.map((x) => [x.name, x.spend.toFixed(2), x.clicks, x.leads, x.cpl?.toFixed(2) ?? '', x.qualified, x.cpq?.toFixed(2) ?? '', x.junk, x.won, x.cpw?.toFixed(2) ?? '', x.value, x.roas?.toFixed(2) ?? ''])])); });
  v.querySelectorAll('[data-ro]').forEach((b) => (b.onclick = () => { RP.open = +b.dataset.ro; RP.tab = 'live'; render(); }));
  v.querySelectorAll('[data-rdel]').forEach((b) => (b.onclick = async () => { if (!b.dataset.c) { b.dataset.c = 1; b.style.color = 'var(--bad)'; toast('اضغط مرة أخرى لحذف التقرير'); return; } if (await tryApi(() => api('/api/reports/' + b.dataset.rdel, { method: 'DELETE' }), 'تم حذف التقرير')) { SAVED = SAVED.filter((r) => r.id !== +b.dataset.rdel); render(); } }));
  on('rpBack', () => { RP.open = null; RP.tab = 'saved'; render(); });
  v.querySelectorAll('[data-rg]').forEach((b) => (b.onclick = () => { RP.range = b.dataset.rg === 'c' ? 'c' : +b.dataset.rg; rpSave(); render(); }));
  const fr = $('rpFrom'), to = $('rpTo');
  if (fr) fr.onchange = () => { RP.from = fr.value; rpSave(); render(); };
  if (to) to.onchange = () => { RP.to = to.value; rpSave(); render(); };
  on('rpF', () => openFilter({ get: () => RP.filter || { logic: 'and', conds: [] }, set: (f) => { RP.filter = f; rpSave(); }, count: (f) => rpLeads(f).length }));
  on('rpClr', () => { RP.filter = { logic: 'and', conds: [] }; rpSave(); render(); });
  v.querySelectorAll('[data-rpc]').forEach((b) => (b.onclick = () => { RP.filter = { ...RP.filter, conds: rpConds() }; RP.filter.conds.splice(+b.dataset.rpc, 1); rpSave(); render(); }));
  const vw = $('rpView'); if (vw) vw.onchange = () => { const x = allViews().find((y) => y.id === vw.value); if (x) { RP.filter = structuredClone(x.filter || { logic: 'and', conds: [] }); rpSave(); toast('طُبّقت تصفية «' + x.name + '»'); render(); } };
  on('rpSaveB', saveReportDialog);
  on('rpPdf', () => {
    const sn = RP.open && SNAP[RP.open];
    const t0 = document.title;
    document.title = (sn ? sn.name : 'تقرير ' + new Date().toISOString().slice(0, 10)).replace(/[\\/:*?"<>|]/g, '-');
    document.body.classList.add('printing');
    const done = () => { document.title = t0; document.body.classList.remove('printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 150);
  });
  on('rpLeadsCsv', () => { const sn = SNAP[RP.open]; if (!sn) return; const rows = [['الاسم', 'الرقم', 'المرحلة', 'المندوب', 'المصدر', 'الحملة', 'القيمة', 'دخل في']].concat(sn.data.leads.map((l) => [l.name, l.phone ? '+' + l.phone : '', stName(l.stage), uName(l.agent_id), SRC[l.src] || l.src, l.campaign || '', l.value || 0, new Date(l.created_at).toISOString().slice(0, 16).replace('T', ' ')])); download(`${sn.name} - العملاء.csv`, csv(rows)); });
  v.querySelectorAll('[data-bd]').forEach((b) => (b.onclick = () => { RP.bd = b.dataset.bd; rpSave(); render(); }));
  const c = $('rpCsv'); if (c) c.onclick = () => { const rows = [...$('rpT').querySelectorAll('tr')].map((r) => [...r.children].map((x) => x.textContent.trim())); download(`report-${RP.bd}-${new Date().toISOString().slice(0, 10)}.csv`, csv(rows)); };
};
// freeze the report as it is now: the leads that match, their open tasks, and how they were picked
function saveReportDialog() {
  const L = rpLeads(), conds = rpConds();
  const def = `تقرير ${new Date().toLocaleDateString(LOC, { day: 'numeric', month: 'short', year: 'numeric' })}${conds.length ? ' · ' + condLabel(conds[0]) : ''}`;
  dialog(`${dHead('حفظ التقرير', `${L.length} عميل · ${esc(rpPeriodLabel())}${conds.length ? ' · ' + conds.length + ' شرط تصفية' : ''}`)}<form id="rsF" class="db"><label class="fld"><span>اسم التقرير</span><input id="rsN" value="${esc(def)}" required maxlength="120" dir="auto"></label><label class="fld"><span>ملاحظة (اختياري)</span><textarea id="rsNote" rows="2" maxlength="500" dir="auto"></textarea></label><p class="sm muted">يُحفظ التقرير بأرقامه الحالية ولا يتغير لاحقاً، حتى لو تغيّرت بيانات العملاء.</p><div class="row" style="justify-content:flex-end;margin-top:10px"><button type="button" class="btn" id="rsX">إلغاء</button><button class="btn pri">حفظ</button></div></form>`);
  $('rsX').onclick = closeDialog;
  $('rsF').onsubmit = async (e) => {
    e.preventDefault();
    const ids = new Set(L.map((l) => l.agent_id));
    const leads = L.map(({ answers, notes, last_msg_text, ...l }) => l);
    const tasks = TASKS.filter((t) => !t.done && ids.has(t.assignee)).map((t) => ({ assignee: t.assignee, due_at: t.due_at, done: false }));
    const body = { name: $('rsN').value.trim(), note: $('rsNote').value.trim(), meta: { period: rpPeriodLabel(), conds: conds.map(condLabel), logic: RP.filter.logic, filter: RP.filter, range: RP.range, from: RP.from, to: RP.to, n: L.length }, data: { leads, tasks } };
    const r = await tryApi(() => api('/api/reports', { method: 'POST', body }), 'تم حفظ التقرير');
    if (r) { closeDialog(); SAVED = null; loadSaved(); }
  };
}
