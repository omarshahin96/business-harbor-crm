// core: state, api, helpers, field catalogue and the advanced filter engine (shared by every page)
const $ = (id) => document.getElementById(id);
const LANG = (() => { try { return JSON.parse(localStorage.getItem('bh5.lang')) || 'ar'; } catch { return 'ar'; } })();
const LOC = LANG === 'en' ? 'en-GB' : 'ar-EG';
const MIN = 60000, H = 60 * MIN, D = 24 * H;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// message text: escaped, with web links clickable (they open in a new tab)
const linkify = (s) => esc(s).replace(/\b((?:https?:\/\/|www\.)[^\s<]+[^\s<.,;:!?)\]'"»،؛])/gi, (u) => `<a class="mlink" href="${/^www\./i.test(u) ? 'https://' + u : u}" target="_blank" rel="noopener noreferrer" dir="ltr">${u}</a>`);
const T = (x) => (x ? new Date(x).getTime() : 0);
const SRC = { fb: 'نموذج فيسبوك', wa: 'واتساب', manual: 'يدوي', api: 'API / الموقع' };
const SRCT = { fb: 'pri', wa: 'good', manual: '', api: 'sec' };
const FT = { text: 'نص', longtext: 'نص طويل', number: 'رقم', money: 'مبلغ', date: 'تاريخ', select: 'قائمة', multi: 'اختيار متعدد', bool: 'نعم / لا', phone: 'رقم هاتف', url: 'رابط' };
const STC = { new: '#26488A', nr1: '#d9a21b', nr2: '#c77d12', nr3: '#b45309', contacted: '#0b7285', postponed: '#6E3287', important: '#16824b', noans: '#b7791f', interested: '#6E3287', meeting: '#0b7285', proposal: '#4338ca', won: '#16824b', lost: '#c63535', junk: '#8b91a8' };
const PAL = ['#26488A', '#6E3287', '#0b7285', '#b7791f', '#4338ca', '#c2410c', '#0f766e', '#9d174d', '#4d7c0f', '#7c3aed'];
const KC = { open: '#26488A', won: '#16824b', lost: '#c63535', junk: '#8b91a8' };
const KN = { open: 'مفتوحة', won: 'تعاقد', lost: 'خسارة', junk: 'غير صالح' };
const TTYPE = { call: ['مكالمة', 'phone'], whatsapp: ['واتساب', 'wa'], meeting: ['اجتماع', 'users'], followup: ['متابعة', 'clock'], docs: ['مستندات / ملفات', 'note'], other: ['أخرى', 'flag'] };
const TPRI = { high: 'عالية', normal: 'عادية', low: 'منخفضة' };
const ico = (n, c = '') => `<svg class="i ${c}"><use href="#i-${n}"/></svg>`;
const LS = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('bh5.' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('bh5.' + k, JSON.stringify(v)); } catch {} } };

let ME = null, USERS = [], S = null, LEADS = [], NOTIFS = [], TASKS = [], WA = [], BASE = '', PREFS = {};
let view = 'dash';
const V = {}, B = {}; // views and their binders

// ---------- api ----------
async function api(path, opts = {}) {
  const r = await fetch(path, { method: opts.method || 'GET', headers: opts.body ? { 'Content-Type': 'application/json' } : {}, body: opts.body ? JSON.stringify(opts.body) : undefined, credentials: 'same-origin' });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/api/login') { showLogin(); throw new Error(j.error || 'سجّل الدخول'); }
  if (!r.ok) throw Object.assign(new Error(j.error || 'حدث خطأ'), { data: j, status: r.status });
  return j;
}
const toast = (t, bad) => { const e = $('toast'); e.textContent = t; e.classList.toggle('bad', !!bad); e.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => e.classList.remove('show'), 3800); };
const tryApi = async (fn, okMsg) => { try { const r = await fn(); if (okMsg) toast(okMsg); return r; } catch (e) { toast(e.message, true); return null; } };
const savePrefs = (patch) => { PREFS = { ...PREFS, ...patch }; api('/api/me/prefs', { method: 'PUT', body: patch }).catch(() => {}); };

// ---------- helpers ----------
const isAdmin = () => ME?.role === 'admin';
const uName = (id) => USERS.find((u) => u.id === +id)?.name || 'غير موزّع';
const uColor = (id) => (id ? PAL[(+id * 3) % PAL.length] : '#9ba1b8');
const ini = (n) => esc(String(n || '?').replace(/^\+/, '').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase());
// a lead's avatar: their WhatsApp photo when we have it, initials otherwise
const lav = (l, cls = '') => l.wa_pic ? `<span class="av ph ${cls}" style="--c:${colorOf(l.name)};background-image:url('/api/leads/${l.id}/photo?v=${l.wa_pic}')" title="${esc(l.name)}">${ini(l.name)}</span>` : avatar(l.name, undefined, cls);
const avatar = (name, id, cls = '') => `<span class="av ${cls}" style="--c:${id === undefined ? colorOf(name) : uColor(id)}" title="${esc(name)}">${ini(name)}</span>`;
const colorOf = (s) => { let h = 0; for (const c of String(s || '')) h = (h * 31 + c.charCodeAt(0)) | 0; return PAL[Math.abs(h) % PAL.length]; };
const ago = (t) => { if (!t) return '—'; const m = Math.max(0, Math.round((Date.now() - t) / MIN)); return m < 1 ? 'الآن' : m < 60 ? m + ' د' : m < 1440 ? Math.round(m / 60) + ' س' : m < 43200 ? Math.round(m / 1440) + ' يوم' : Math.round(m / 43200) + ' شهر'; };
const hm = (t) => new Date(t).toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' });
const dt = (t) => (t ? new Date(T(t)).toLocaleString(LOC, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const dShort = (t) => (t ? new Date(T(t)).toLocaleDateString(LOC, { day: 'numeric', month: 'short' }) : '—');
const dayS = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const fmtDue = (t) => { const diff = Math.round((dayS(t) - dayS(Date.now())) / D); const h = hm(t); return diff === 0 ? 'اليوم ' + h : diff === 1 ? 'غداً ' + h : diff === -1 ? 'أمس ' + h : dShort(t) + ' ' + h; };
const tState = (done, due) => (done ? 'done' : T(due) < Date.now() ? 'over' : dayS(T(due)) === dayS(Date.now()) ? 'today' : 'later');
const dtLocal = (t) => { const d = new Date(t); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const stO = (id) => S.stages.find((s) => s.id === id) || { id, n: id, k: 'open' };
const stName = (id) => stO(id).n;
const kind = (id) => stO(id).k || 'open';
const stC = (id) => STC[id] || (kind(id) === 'open' ? PAL[S.stages.findIndex((s) => s.id === id) % PAL.length] : KC[kind(id)]);
const stTag = (id) => `<span class="st" style="--c:${stC(id)}">${esc(stName(id))}</span>`;
const isClosed = (l) => kind(l.stage) !== 'open';
// won = a won lead stage (old pipeline) or a lead whose deal was won on the deal board
const isWon = (l) => kind(l.stage) === 'won' || !!l.won_at;
// stages the "next step" buttons skip: no-response rounds and postponed (they need their own action)
const skipStage = (s) => !!(s.nr || s.date || s.id === 'noans');
const openStages = () => S.stages.filter((s) => (s.k || 'open') === 'open');
const closedStages = () => S.stages.filter((s) => s.k && s.k !== 'open');
const firstOf = (k) => S.stages.find((s) => s.k === k)?.id;
const money = (v) => (v ? Number(v).toLocaleString('en-US') : '—');
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const phoneH = (p) => (p ? `<bdi dir="ltr">+${esc(p)}</bdi>` : '<span class="faint">بدون رقم</span>');
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
const countBy = (L, fn) => { const m = {}; L.forEach((l) => { const k = fn(l); if (k != null && k !== '') m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
const uniq = (a) => [...new Set(a.filter((x) => x != null && x !== ''))].sort();
const opt = (arr, val, all) => (all != null ? `<option value="">${esc(all)}</option>` : '') + arr.map(([v, n]) => `<option value="${esc(v)}"${String(v) === String(val ?? '') ? ' selected' : ''}>${esc(n)}</option>`).join('');
const agents = () => USERS.filter((u) => u.active);
const needsReply = (l) => l.last_msg_dir === 'in' && !isClosed(l) && !(T(l.last_call_at) > T(l.last_in_at));
const isLate = (l) => needsReply(l) && Date.now() - T(l.last_in_at) > (S.sla || 15) * MIN;
const taskSt = (l) => (l.next_task ? tState(false, l.next_task.due) : null);
const lastAct = (l) => Math.max(T(l.last_msg_at), T(l.created_at), T(l.last_call_at), T(l.last_attempt_at));
const fmtNote = (x) => { let h = esc(x); USERS.forEach((u) => { const n = esc(u.name); h = h.split('@' + n).join(`<span class="mn">@${n}</span>`); }); return h; };
const waLink = (p) => (p ? `https://wa.me/${String(p).replace(/\D/g, '')}` : null);
const cfList = (v) => (Array.isArray(v) ? v : String(v ?? '').split(/[،,]\s*/).filter(Boolean));
const copy = (t) => (navigator.clipboard ? navigator.clipboard.writeText(t).then(() => toast('تم النسخ')) : Promise.reject()).catch(() => toast('لم يتم النسخ تلقائياً، انسخ الرابط يدوياً', 'bad'));
const delta = (cur, prev, inverse) => {
  if (prev == null || (!cur && !prev)) return '<span class="delta eq">—</span>';
  if (!prev) return `<span class="delta up">${LANG === 'en' ? 'New' : 'جديد'}</span>`;
  const d = Math.round(((cur - prev) / prev) * 100);
  const good = inverse ? d < 0 : d > 0;
  return `<span class="delta ${d === 0 ? 'eq' : good ? 'up' : 'dn'}">${d > 0 ? '▲' : d < 0 ? '▼' : ''} ${Math.abs(d)}%</span>`;
};

// ---------- field catalogue (everything you can filter, sort or show as a column) ----------
function answerKeys() { const s = new Set(); for (const l of LEADS) for (const k of Object.keys(l.answers || {})) { s.add(k); if (s.size > 60) break; } return [...s].sort(); }
const uOpts = (k) => uniq(LEADS.map((l) => l[k])).map((x) => [x, x]);
let FCACHE = null, FCACHE_AT = 0;
function FIELDS() {
  if (FCACHE && Date.now() - FCACHE_AT < 2000) return FCACHE;
  const F = [
    { k: 'name', n: 'الاسم', t: 'text' },
    { k: 'phone', n: 'الرقم', t: 'text' },
    { k: 'email', n: 'البريد الإلكتروني', t: 'text' },
    { k: 'stage', n: 'المرحلة', t: 'select', o: () => S.stages.map((s) => [s.id, s.n]) },
    { k: 'status', n: 'حالة العميل', t: 'select', o: () => Object.entries(KN), g: (l) => kind(l.stage) },
    { k: 'agent', n: 'المندوب', t: 'select', o: () => [['none', 'غير موزّع'], ...USERS.map((u) => [String(u.id), u.name])], g: (l) => (l.agent_id ? String(l.agent_id) : 'none') },
    { k: 'src', n: 'المصدر', t: 'select', o: () => Object.entries(SRC) },
    { k: 'campaign', n: 'الحملة', t: 'select', o: () => uOpts('campaign') },
    { k: 'adset', n: 'المجموعة الإعلانية', t: 'select', o: () => uOpts('adset') },
    { k: 'ad', n: 'الإعلان', t: 'select', o: () => uOpts('ad') },
    { k: 'form', n: 'النموذج', t: 'select', o: () => uOpts('form') },
    { k: 'tags', n: 'الوسوم', t: 'multi', o: () => S.tags.map((t) => [t, t]), g: (l) => l.tags || [] },
    { k: 'value', n: 'القيمة', t: 'number' },
    { k: 'task', n: 'المتابعة القادمة', t: 'select', o: () => [['over', 'متأخرة'], ['today', 'اليوم'], ['later', 'قادمة'], ['none', 'لا توجد متابعة']], g: (l) => (l.next_task ? taskSt(l) : 'none') },
    { k: 'wait', n: 'بانتظار ردّنا', t: 'bool', g: needsReply },
    { k: 'late', n: 'تجاوز مهلة الرد', t: 'bool', g: isLate },
    { k: 'unread', n: 'توجد رسائل غير مقروءة', t: 'bool', g: (l) => l.unread > 0 },
    { k: 'esc', n: '3 محاولات بدون رد', t: 'bool', g: (l) => !!l.escalated && !isClosed(l) },
    { k: 'has_chat', n: 'توجد محادثة واتساب', t: 'bool', g: (l) => !!l.last_msg_at },
    { k: 'attempts', n: 'محاولات الاتصال', t: 'number' },
    { k: 'first_response_min', n: 'وقت الرد الأول (دقيقة)', t: 'number' },
    { k: 'created_at', n: 'تاريخ الدخول', t: 'date' },
    { k: 'last_act', n: 'آخر نشاط', t: 'date', g: (l) => lastAct(l) },
    { k: 'last_in_at', n: 'آخر رسالة من العميل', t: 'date' },
    { k: 'won_at', n: 'تاريخ التعاقد', t: 'date' },
    { k: 'lost_at', n: 'تاريخ الخسارة', t: 'date' },
    { k: 'close_reason', n: 'سبب الإغلاق', t: 'select', o: () => uniq([...(S.lostReasons || []), ...(S.junkReasons || []), ...LEADS.map((l) => l.close_reason)]).map((x) => [x, x]) },
    ...S.fields.map((f) => ({
      k: 'cf:' + f.id, n: f.n, cf: f,
      t: f.t === 'select' ? 'select' : f.t === 'multi' ? 'multi' : f.t === 'bool' ? 'bool' : ['number', 'money'].includes(f.t) ? 'number' : f.t === 'date' ? 'date' : 'text',
      o: () => (f.o || []).map((x) => [x, x]),
      g: (l) => { const v = (l.cf || {})[f.id]; return f.t === 'multi' ? cfList(v) : f.t === 'bool' ? v === true || v === 'true' || v === 'نعم' : f.t === 'number' || f.t === 'money' ? (v === '' || v == null ? null : +v) : v; },
    })),
    ...answerKeys().map((k) => ({ k: 'ans:' + k, n: 'إجابة النموذج: ' + k.replace(/_/g, ' '), t: 'text', g: (l) => (l.answers || {})[k], grp: 'ans' })),
  ];
  for (const f of F) if (!f.g) f.g = (l) => l[f.k];
  FCACHE = F; FCACHE_AT = Date.now();
  return F;
}
const FIELD = (k, F) => (F || FIELDS()).find((f) => f.k === k);
const OPS = {
  text: [['has', 'يوجد'], ['nhas', 'لا يحتوي على'], ['eq', 'بالضبط'], ['neq', 'لا يساوي'], ['set', 'غير فارغ'], ['unset', 'فارغ']],
  select: [['in', 'أحد'], ['nin', 'ليس من'], ['set', 'غير فارغ'], ['unset', 'فارغ']],
  multi: [['any', 'يحتوي على أي من'], ['all', 'يحتوي على كل'], ['none', 'لا يحتوي على'], ['unset', 'فارغ']],
  number: [['eq', '='], ['gt', 'أكبر من'], ['lt', 'أقل من'], ['btw', 'بين'], ['set', 'غير فارغ'], ['unset', 'فارغ']],
  date: [['today', 'اليوم'], ['yest', 'أمس'], ['last', 'آخر X يوم'], ['older', 'أقدم من X يوم'], ['week', 'هذا الأسبوع'], ['month', 'هذا الشهر'], ['btw', 'بين تاريخين'], ['set', 'غير فارغ'], ['unset', 'فارغ']],
  bool: [['yes', 'نعم'], ['no', 'لا']],
};
const NOVAL = ['set', 'unset', 'today', 'yest', 'week', 'month', 'yes', 'no'];
function matchCond(l, c, F) {
  const f = FIELD(c.k, F); if (!f) return true;
  const raw = f.g(l), v = c.v;
  const empty = raw == null || raw === '' || (Array.isArray(raw) && !raw.length);
  if (c.op === 'set') return !empty;
  if (c.op === 'unset') return empty;
  switch (f.t) {
    case 'text': { const a = String(raw ?? '').toLowerCase(), b = String(v ?? '').toLowerCase().trim(); if (!b) return true;
      return c.op === 'has' ? a.includes(b) : c.op === 'nhas' ? !a.includes(b) : c.op === 'eq' ? a === b : a !== b; }
    case 'select': { const arr = Array.isArray(v) ? v : [v].filter(Boolean); if (!arr.length) return true; const hit = arr.includes(String(raw ?? '')); return c.op === 'nin' ? !hit : hit; }
    case 'multi': { const arr = Array.isArray(v) ? v : []; if (!arr.length) return true; const have = raw || [];
      return c.op === 'all' ? arr.every((x) => have.includes(x)) : c.op === 'none' ? !arr.some((x) => have.includes(x)) : arr.some((x) => have.includes(x)); }
    case 'number': { if (empty) return false; const n = +raw; const [a, b] = Array.isArray(v) ? v.map(Number) : [Number(v), NaN];
      return c.op === 'eq' ? n === a : c.op === 'gt' ? n > a : c.op === 'lt' ? n < a : (isNaN(a) || n >= a) && (isNaN(b) || n <= b); }
    case 'date': { if (empty) return false; const t = typeof raw === 'number' ? raw : T(raw); const now = Date.now(), t0 = dayS(now);
      if (c.op === 'today') return t >= t0; if (c.op === 'yest') return t >= t0 - D && t < t0;
      if (c.op === 'last') return t >= now - (+v || 7) * D; if (c.op === 'older') return t < now - (+v || 30) * D;
      if (c.op === 'week') { const d = new Date(t0); const off = (d.getDay() + 6) % 7; return t >= t0 - off * D; }
      if (c.op === 'month') { const d = new Date(t0); d.setDate(1); return t >= d.getTime(); }
      if (c.op === 'btw') { const [a, b] = v || []; return (!a || t >= new Date(a + 'T00:00').getTime()) && (!b || t <= new Date(b + 'T23:59:59').getTime()); }
      return true; }
    case 'bool': return c.op === 'no' ? !raw : !!raw;
  }
  return true;
}
const condOk = (c, F) => { const f = FIELD(c.k, F); if (!f) return false; if (NOVAL.includes(c.op)) return true; const v = c.v; return Array.isArray(v) ? v.some((x) => x !== '' && x != null) : v !== '' && v != null; };
function applyFilter(L, flt, F) {
  const cs = (flt?.conds || []).filter((c) => condOk(c, F));
  if (!cs.length) return L;
  return L.filter((l) => (flt.logic === 'or' ? cs.some((c) => matchCond(l, c, F)) : cs.every((c) => matchCond(l, c, F))));
}
function condLabel(c, F) {
  const f = FIELD(c.k, F); if (!f) return '';
  const op = (OPS[f.t].find((o) => o[0] === c.op) || [])[1] || '';
  let v = c.v;
  if (f.t === 'select' || f.t === 'multi') { const o = Object.fromEntries(f.o()); v = (Array.isArray(v) ? v : [v]).map((x) => o[x] || x).join('، '); }
  else if (Array.isArray(v)) v = v.filter(Boolean).join(' ← ');
  if (['last', 'older'].includes(c.op)) return `${f.n}: ${op.replace('X', v || '')}`;
  return `${f.n} ${NOVAL.includes(c.op) ? op : op + ' ' + (v || '')}`.trim();
}
const searchLeads = (L, q) => { q = String(q || '').trim().toLowerCase(); if (!q) return L; const qd = q.replace(/\D/g, ''); return L.filter((l) => (l.name || '').toLowerCase().includes(q) || (l.email || '').toLowerCase().includes(q) || (qd.length > 2 && (l.phone || '').includes(qd)) || (l.campaign || '').toLowerCase().includes(q)); };

// ---------- shared small renderers ----------
function dialog(html, wide) { DLG_AFTER = null; $('dlg').className = 'dlg' + (wide ? ' w' : ''); $('dlg').innerHTML = html; $('modal').classList.add('open'); const f = $('dlg').querySelector('input:not([type=hidden]),textarea,select'); if (f) setTimeout(() => f.focus(), 30); }
// DLG_AFTER: something to show once this dialog is closed (set after dialog(); opening another dialog drops it)
let DLG_AFTER = null;
function closeDialog() { $('modal').classList.remove('open'); $('dlg').innerHTML = ''; const f = DLG_AFTER; DLG_AFTER = null; if (f) setTimeout(f, 0); }
const dHead = (title, sub) => `<div class="dh"><div><h3>${title}</h3>${sub ? `<p>${sub}</p>` : ''}</div><button class="x" data-close aria-label="إغلاق">×</button></div>`;
function bindClose(root = $('dlg')) { root.querySelectorAll('[data-close]').forEach((b) => (b.onclick = closeDialog)); }
// A voice note or video that is playing (or paused part-way) survives a repaint: live updates redraw the chat,
// and without this the new <audio> starts over from 0. The old element is put back in place of its copy within
// the same task, so the browser never pauses it.
function keepMedia(fn) {
  const live = [...document.querySelectorAll('audio[src],video[src]')].filter((m) => !m.paused || m.currentTime > 0);
  fn();
  for (const old of live) {
    if (old.isConnected) continue;
    const src = old.getAttribute('src');
    const neu = [...document.querySelectorAll(old.tagName.toLowerCase() + '[src]')].find((m) => m.getAttribute('src') === src);
    if (neu) neu.replaceWith(old);
  }
}
function keepFocus(fn0) {
  const fn = () => keepMedia(fn0);
  const ae = document.activeElement, id = ae && ae.id, val = ae && 'value' in ae ? ae.value : null;
  let s0 = null, s1 = null; try { s0 = ae.selectionStart; s1 = ae.selectionEnd; } catch {}
  fn();
  if (id) { const el = $(id); if (el && el !== ae && ['INPUT', 'TEXTAREA'].includes(el.tagName) && el.type !== 'checkbox') { el.focus(); if (val != null && !['date', 'datetime-local', 'number'].includes(el.type)) el.value = val; try { el.setSelectionRange(s0, s1); } catch {} } }
}
function csv(rows) { return '﻿' + rows.map((r) => r.map((x) => { const s = String(x ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n'); }
function download(name, text, type = 'text/csv;charset=utf-8') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
const fmtMin = (m) => (m == null ? '—' : m < 60 ? m + ' د' : m < 1440 ? (Math.round(m / 6) / 10) + ' س' : Math.round(m / 144) / 10 + ' يوم');
