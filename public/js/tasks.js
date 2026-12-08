// Tasks: grouped by due date (overdue / today / tomorrow / this week / later), filters by owner, type, priority and status
const TK = Object.assign({ who: 'me', st: 'open', ty: '', pr: '', q: '' }, LS.get('tk', {}));
const TGRP = [['over', 'متأخرة', true], ['today', 'النهارده'], ['tom', 'بكرة'], ['week', 'الأسبوع ده'], ['later', 'بعد كده'], ['done', 'اتعملت']];
function tGroup(t) {
  if (t.done) return 'done';
  const due = T(t.due_at), t0 = dayS(Date.now());
  if (due < Date.now()) return 'over';
  if (due < t0 + D) return 'today';
  if (due < t0 + 2 * D) return 'tom';
  if (due < t0 + 7 * D) return 'week';
  return 'later';
}
function tasksList() {
  const q = TK.q.trim().toLowerCase();
  return TASKS.filter((t) => (TK.who === 'all' ? true : TK.who === 'me' ? t.assignee === ME.id : String(t.assignee) === TK.who)
    && (TK.st === 'all' || (TK.st === 'done' ? t.done : !t.done)) && (!TK.ty || (t.type || 'followup') === TK.ty) && (!TK.pr || (t.priority || 'normal') === TK.pr)
    && (!q || (t.text || '').toLowerCase().includes(q) || (t.lead_name || '').toLowerCase().includes(q) || (t.descr || '').toLowerCase().includes(q)));
}
V.tasks = () => {
  if (!isAdmin() && !['me', 'all'].includes(TK.who)) TK.who = 'me';
  const L = tasksList(), open = TASKS.filter((t) => !t.done && (isAdmin() ? true : t.assignee === ME.id));
  const g = {}; L.forEach((t) => (g[tGroup(t)] = g[tGroup(t)] || []).push(t));
  if (g.done) g.done.sort((a, b) => T(b.done_at || b.due_at) - T(a.done_at || a.due_at));
  const mine = TASKS.filter((t) => !t.done && t.assignee === ME.id);
  const c = (k) => mine.filter((t) => tGroup(t) === k).length;
  return `<div class="page"><div class="ph"><div><h2>التاسكات</h2><p>${c('over') ? `<b style="color:var(--bad)">${c('over')} متأخرة</b> · ` : ''}${c('today')} النهارده · ${mine.length} مفتوحة عليك</p></div>
<div class="act"><div class="seg">${[['open', 'المفتوحة'], ['done', 'اتعملت'], ['all', 'الكل']].map(([k, n]) => `<button data-tks="${k}" aria-pressed="${TK.st === k}">${n}</button>`).join('')}</div></div></div>
<div class="tb"><div class="srch">${ico('search', 's')}<input id="tkQ" type="search" placeholder="ابحث في التاسكات أو اسم العميل" value="${esc(TK.q)}"></div>
<select id="tkWho" aria-label="مسؤول">${opt([['me', 'تاسكاتي'], ...(isAdmin() ? [['all', 'كل الفريق'], ...agents().filter((a) => a.id !== ME.id).map((a) => [String(a.id), a.name])] : [['all', 'كل تاسكات عملائي']])], TK.who)}</select>
<select id="tkTyF" aria-label="النوع">${opt(Object.entries(TTYPE).map(([k, [n]]) => [k, n]), TK.ty, 'كل الأنواع')}</select>
<select id="tkPrF" aria-label="الأولوية">${opt(Object.entries(TPRI), TK.pr, 'كل الأولويات')}</select>
${TK.ty || TK.pr || TK.q ? '<button class="btn ghost sm" id="tkClr">مسح</button>' : ''}<span class="end faint sm">${L.length} تاسك</span></div>
<div class="tlist" id="tkL" style="padding:0;overflow:visible">${TGRP.filter(([k]) => g[k]?.length).map(([k, n, hot]) => `<div class="tgrp${hot ? ' hot' : ''}">${n}<span class="c">${g[k].length}</span></div>${g[k].slice(0, 300).map((t) => taskRow(t, true)).join('')}`).join('')
  || `<div class="empty card" style="padding:40px"><b>${open.length ? 'مافيش تاسكات بالفلاتر دي' : 'مافيش تاسكات لسه'}</b>التاسك بيتعمل من كارت العميل: "متابعة" أو بعد تسجيل مكالمة.</div>`}</div></div>`;
};
B.tasks = (v) => {
  const sv = () => LS.set('tk', { who: TK.who, st: TK.st, ty: TK.ty, pr: TK.pr });
  v.querySelectorAll('[data-tks]').forEach((b) => (b.onclick = () => { TK.st = b.dataset.tks; sv(); render(); }));
  const ch = (id, k) => { const e = $(id); if (e) e.onchange = () => { TK[k] = e.value; sv(); render(); }; };
  ch('tkWho', 'who'); ch('tkTyF', 'ty'); ch('tkPrF', 'pr');
  const q = $('tkQ'); if (q) q.oninput = () => { TK.q = q.value; keepFocus(render); };
  const cl = $('tkClr'); if (cl) cl.onclick = () => { TK.ty = ''; TK.pr = ''; TK.q = ''; sv(); render(); };
  bindTaskRows(v, () => refreshSoon());
};
