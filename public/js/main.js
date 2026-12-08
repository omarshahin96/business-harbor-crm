// App shell: data loading, live updates, routing, top bar (search, bell), render loop
const TT = { dash: 'لوحة التحكم', leads: 'العملاء', inbox: 'المحادثات', tasks: 'المهام', reports: 'التقارير', settings: 'الإعدادات', integrations: 'التكاملات' };
const ADMIN_ONLY = ['reports', 'settings'];
const normL = (l) => ({ ...l, value: Number(l.value) || 0, attempts: l.attempts || 0, reached: l.reached || {}, tags: l.tags || [], cf: l.cf || {} });
let es = null, rT = null;

function renderTop() {
  $('meName').textContent = ME.name; $('meAv').innerHTML = ini(ME.name); $('meAv').style.setProperty('--c', uColor(ME.id)); $('meRole').textContent = isAdmin() ? 'مدير' : 'مندوب مبيعات';
  document.querySelectorAll('[data-admin]').forEach((a) => (a.style.display = isAdmin() ? '' : 'none'));
  const u = NOTIFS.filter((n) => !n.read).length;
  $('bellN').textContent = u > 99 ? '99+' : u || ''; $('bellN').style.display = u ? '' : 'none';
  $('bellP').innerHTML = `<div class="hd"><b>التنبيهات</b><span class="grow"></span>${u ? '<button class="btn xs ghost" id="readAll">تعليم الكل كمقروء</button>' : ''}</div>` + (NOTIFS.length ? NOTIFS.map((n) => `<div class="ntf${n.read ? '' : ' unr'}" data-nl="${n.lead_id || ''}" data-ni="${n.id}"><div>${fmtNote(n.text)}<small>${ago(T(n.created_at))}</small></div></div>`).join('') : '<p class="empty">لا توجد تنبيهات</p>');
  $('bellP').querySelectorAll('.ntf').forEach((e) => (e.onclick = () => { const n = NOTIFS.find((x) => x.id == e.dataset.ni); if (n && !n.read) { n.read = true; api('/api/notifs/read', { method: 'POST', body: { id: n.id } }).catch(() => {}); } $('bellP').classList.remove('open'); renderTop(); if (e.dataset.nl) openLead(+e.dataset.nl, []); }));
  const ra = $('readAll'); if (ra) ra.onclick = (e) => { e.stopPropagation(); NOTIFS.forEach((n) => (n.read = true)); api('/api/notifs/read', { method: 'POST', body: {} }).catch(() => {}); renderTop(); };
  const unr = LEADS.filter((l) => l.unread).length; $('unreadPill').textContent = unr || ''; $('unreadPill').style.display = unr ? '' : 'none';
  const tp = TASKS.filter((t) => !t.done && t.assignee === ME.id && ['over', 'today'].includes(tState(false, t.due_at))).length; $('taskPill').textContent = tp || ''; $('taskPill').style.display = tp ? '' : 'none';
  document.title = (unr ? `(${unr}) ` : '') + (LANG === 'en' ? 'Business Harbor CRM' : 'مرسى الأعمال CRM');
}
function render() {
  if (!ME) return;
  if (ADMIN_ONLY.includes(view) && !isAdmin()) view = 'dash';
  if (!V[view]) view = 'dash';
  $('title').textContent = TT[view];
  document.querySelectorAll('#nav a[data-v]').forEach((a) => a.classList.toggle('on', a.dataset.v === view));
  renderTop();
  keepFocus(() => {
    const v = $('view'), pg = v.querySelector('.page');
    const sc = v.scrollTop, ps = pg?.scrollTop, bs = v.querySelector('.board')?.scrollLeft, cs = v.querySelector('.convs')?.scrollTop, tw = v.querySelector('.tw')?.scrollTop;
    const html = V[view]();
    v.innerHTML = html; v.dataset.v = view;
    v.scrollTop = sc; const p2 = v.querySelector('.page'); if (p2 && ps) p2.scrollTop = ps;
    const b = v.querySelector('.board'); if (b && bs != null) b.scrollLeft = bs;
    const c = v.querySelector('.convs'); if (c && cs != null) c.scrollTop = cs;
    const t = v.querySelector('.tw'); if (t && tw) t.scrollTop = tw;
    if (B[view]) B[view](v);
  });
}

// ---------- global search ----------
function drawSearch() {
  const q = $('gq').value.trim(), box = $('gres');
  if (!q) { box.hidden = true; return; }
  const L = searchLeads(LEADS, q).slice(0, 8);
  box.innerHTML = L.map((l) => `<a class="it" data-gl="${l.id}">${avatar(l.name)}<span class="grow"><b dir="auto">${esc(l.name)}</b><small>${phoneH(l.phone)} · ${esc(uName(l.agent_id))}</small></span>${stTag(l.stage)}</a>`).join('')
    + (L.length ? `<a class="it" data-gall style="justify-content:center;color:var(--pri);font-weight:600">كل النتائج في صفحة العملاء ←</a>` : `<p class="empty">لم نعثر على "${esc(q)}"<br><button class="btn sm" id="gNew" style="margin-top:8px">${ico('plus', 's')}أضفه كعميل جديد</button></p>`);
  box.hidden = false;
  box.querySelectorAll('[data-gl]').forEach((a) => (a.onclick = () => { box.hidden = true; $('gq').value = ''; openLead(+a.dataset.gl, L.map((x) => x.id)); }));
  const all = box.querySelector('[data-gall]'); if (all) all.onclick = () => { LV.q = q; box.hidden = true; $('gq').value = ''; if (view === 'leads') render(); else location.hash = '#leads'; };
  const gn = $('gNew'); if (gn) gn.onclick = () => { box.hidden = true; const d = q.replace(/[^\d+]/g, ''); $('gq').value = ''; newLeadForm(d.length > 6 ? { phone: d } : { name: q }); };
}
$('gq').oninput = drawSearch;
$('gq').onfocus = drawSearch;
$('gq').onkeydown = (e) => { if (e.key === 'Enter') { const f = $('gres').querySelector('[data-gl]'); if (f) f.click(); } if (e.key === 'Escape') { $('gq').value = ''; $('gres').hidden = true; $('gq').blur(); } };
$('topNew').onclick = () => newLeadForm();

// ---------- data ----------
async function refresh() {
  const b = await api('/api/bootstrap');
  ME = b.me; PREFS = b.me.prefs || {}; BASE = b.base || location.origin; USERS = b.users; S = b.settings; LEADS = b.leads.map(normL); NOTIFS = b.notifs;
  S.lostReasons = S.lostReasons || []; S.junkReasons = S.junkReasons || []; S.fields = S.fields || []; S.tags = S.tags || []; S.routes = S.routes || [];
  FCACHE = null;
  if (LANG === 'en') S.stages.forEach((x) => { if (x.en) DICT[normKey(x.n)] = x.en; });
  if (LANG === 'en') (S.fields || []).forEach((x) => { if (x.en) DICT[normKey(x.n)] = x.en; });
  if (PREFS.lang && PREFS.lang !== LANG) { LS.set('lang', PREFS.lang); location.reload(); }
  [TASKS, WA] = await Promise.all([api('/api/tasks'), api('/api/wa').catch(() => [])]);
  render();
}
function refreshSoon() {
  clearTimeout(rT);
  rT = setTimeout(async () => { if (!ME) return; try { const [L, Tk] = await Promise.all([api('/api/leads'), api('/api/tasks')]); LEADS = L.map(normL); TASKS = Tk; FCACHE = null; render(); } catch {} }, 350);
}
function notifyBrowser(title, body, leadId) {
  try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted') { const n = new Notification(title, { body }); n.onclick = () => { window.focus(); if (leadId) openLead(leadId, []); }; } } catch {}
}
function live() {
  if (es) es.close();
  es = new EventSource('/api/events');
  es.addEventListener('lead', (e) => { const d = JSON.parse(e.data); refreshSoon(); if (openId === d.id || (view === 'inbox' && IB.cur === d.id)) reloadOpen(); });
  es.addEventListener('notifs-read', (e) => { const { ids } = JSON.parse(e.data); NOTIFS.forEach((n) => { if (ids.includes(n.id)) n.read = true; }); renderTop(); });
  es.addEventListener('notif', (e) => { const n = JSON.parse(e.data); NOTIFS.unshift(n); renderTop(); toast(n.text); notifyBrowser('مرسى الأعمال CRM', n.text, n.lead_id); });
  es.addEventListener('msg', (e) => { const d = JSON.parse(e.data); if (openId !== d.lead && !(view === 'inbox' && IB.cur === d.lead)) toast(`رسالة من ${d.name}: ${d.text}`); notifyBrowser(d.name, d.text, d.lead); });
  es.addEventListener('wa', (e) => setWA(JSON.parse(e.data)));
  es.addEventListener('wahist', (e) => { const d = JSON.parse(e.data); clearTimeout(live._wh); live._wh = setTimeout(() => { delete WAH[d.uid]; if (view === 'integrations') render(); }, 1500); });
  es.addEventListener('settings', () => refresh().catch(() => {}));
}

// ---------- shell ----------
function showLogin() { ME = null; $('login').hidden = false; $('app').hidden = true; if (openId) closeLead(); closeDialog(); if (es) { es.close(); es = null; } }
$('loginF').onsubmit = async (e) => {
  e.preventDefault(); $('loginErr').textContent = '';
  try { await api('/api/login', { method: 'POST', body: { email: $('lE').value.trim(), password: $('lP').value } }); await start(); }
  catch (err) { $('loginErr').textContent = err.message; }
};
$('logout').onclick = async () => { await api('/api/logout', { method: 'POST' }).catch(() => {}); showLogin(); };
$('bell').onclick = (e) => { e.stopPropagation(); $('bellP').classList.toggle('open'); };
$('scrim').onclick = () => { if ($('fpanel').classList.contains('open')) closeFilter(); else if (openId) closeLead(); };
$('modal').onclick = (e) => { if (e.target === $('modal')) closeDialog(); };
const app = $('app');
if (LS.get('mini', false)) app.classList.add('mini');
$('navTog').onclick = () => { app.classList.toggle('mini'); LS.set('mini', app.classList.contains('mini')); };
document.addEventListener('click', (e) => {
  if (!e.target.isConnected) return;
  if (!e.target.closest('#bellP,#bell')) $('bellP').classList.remove('open');
  if (!e.target.closest('.gsearch')) $('gres').hidden = true;
  const inPop = e.target.closest('.popw');
  if (typeof lvMenu !== 'undefined' && lvMenu && !inPop) { lvMenu = ''; render(); }
  if (IB.fopen && !inPop) { IB.fopen = false; render(); }
  if (lpMenu && !e.target.closest('#lp .popw')) { lpMenu = false; if (LD) drawLead(); }
});
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) { e.preventDefault(); $('gq').focus(); return; }
  if (e.key !== 'Escape') return;
  if ($('modal').classList.contains('open')) { closeDialog(); return; }
  if (lpMenu) { lpMenu = false; drawLead(); return; }
  if (lvMenu) { lvMenu = ''; render(); return; }
  if (IB.fopen) { IB.fopen = false; render(); return; }
  if ($('fpanel').classList.contains('open')) { closeFilter(); return; }
  if (openId) closeLead();
});
const OLD = { home: 'dash', dashboard: 'dash', board: 'leads', table: 'leads' };
function route() {
  const [h0, qs] = location.hash.slice(1).split('?');
  const h = OLD[h0] || h0;
  const p = new URLSearchParams(qs || '');
  if (h0 === 'board') LV.mode = 'board'; if (h0 === 'table') LV.mode = 'list';
  if (p.get('tab')) setTab = p.get('tab');
  view = TT[h] ? h : 'dash';
  render();
  if (p.get('lead')) { if (openId !== +p.get('lead')) openLead(+p.get('lead'), []); }
  else if (openId) closeLead();
  const fbr = p.get('fb');
  if (fbr) {
    history.replaceState(null, '', '#integrations');
    if (fbr === 'pick') fbPickDialog();
    else toast({ cancel: 'تم إلغاء تسجيل الدخول بفيسبوك', expired: 'انتهت المهلة، حاول مرة أخرى', error: 'أعاد فيسبوك خطأً: ' + (p.get('m') || '') }[fbr] || fbr, true);
  }
}
window.addEventListener('hashchange', route);
async function start() {
  await refresh();
  $('login').hidden = true; $('app').hidden = false;
  if (isAdmin() && TK.who === 'me' && !LS.get('tk', null)) TK.who = 'all';
  live();
  route();
}
setInterval(() => { if (ME && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) && !$('modal').classList.contains('open') && !lvMenu && !IB.fopen) render(); }, 60000);
initLang();
$('langB').textContent = LANG === 'en' ? 'ع' : 'EN';
$('langB').onclick = () => setLang(LANG === 'en' ? 'ar' : 'en');
$('langL').textContent = LANG === 'en' ? 'العربية' : 'English';
$('langL').onclick = () => setLang(LANG === 'en' ? 'ar' : 'en');
start().catch(() => showLogin());
