import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { q, one, all, migrate, getSettings, setSetting, log, normPhone, closedIds } from './db.js';
import { addClient, emitLead, emit } from './bus.js';
import { createLead, notify, resolveNotifs, leadSummarySQL, changeStage, assignLead, findExisting, addDealTask, dealHooks } from './leads.js';
import apiV1, { newKey } from './api.js';
import * as hooks from './hooks.js';
import * as wa from './wa.js';
import * as fb from './fb.js';
import * as demo from './demo.js';
import * as push from './push.js';
import * as meta from './meta.js';

const app = express();
const SECRET = process.env.SESSION_SECRET || 'dev-secret-change-me';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.set('trust proxy', 1);
app.use(express.json({ limit: '25mb', verify: (req, res, buf) => { if (req.url.startsWith('/webhooks/')) req.rawBody = buf; } }));
app.use('/api/v1', apiV1);

// ---------- auth ----------
const sign = (v) => crypto.createHmac('sha256', SECRET).update(v).digest('base64url');
const makeToken = (uid) => { const p = Buffer.from(JSON.stringify({ uid, exp: Date.now() + 30 * 864e5 })).toString('base64url'); return p + '.' + sign(p); };
function readToken(t) {
  if (!t || !t.includes('.')) return null;
  const [p, s] = t.split('.');
  const good = sign(p);
  if (s.length !== good.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(good))) return null;
  const d = JSON.parse(Buffer.from(p, 'base64url').toString());
  return d.exp > Date.now() ? d.uid : null;
}
const cookie = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((x) => x[0]));
const pubUser = (u) => u && { id: u.id, name: u.name, email: u.email, role: u.role, active: u.active, in_pool: u.in_pool, weight: u.weight, lang: u.lang, must_change: !!u.must_change };
const baseUrl = (req) => process.env.PUBLIC_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;

async function auth(req, res, next) {
  const uid = readToken(cookie(req).sid);
  const u = uid && (await one('SELECT * FROM users WHERE id=$1 AND active', [uid]));
  if (!u) return res.status(401).json({ error: 'سجّل الدخول أولاً' });
  req.user = u;
  next();
}
const admin = (req, res, next) => (req.user.role === 'admin' ? next() : res.status(403).json({ error: 'للمدير فقط' }));
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error(e); res.status(e.status || 500).json({ error: e.message || 'حدث خطأ' }); });

app.post('/api/login', wrap(async (req, res) => {
  const u = await one('SELECT * FROM users WHERE lower(email)=lower($1) AND active', [String(req.body.email || '').trim()]);
  if (!u || !(await bcrypt.compare(String(req.body.password || ''), u.pass))) return res.status(401).json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' });
  res.setHeader('Set-Cookie', `sid=${makeToken(u.id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 86400}${req.secure ? '; Secure' : ''}`);
  res.json({ user: pubUser(u) });
}));
// ---------- invite links: a manager creates a link for one person or several, each signs up with it ----------
const INV_OPEN = '(i.max_uses = 0 OR i.uses < i.max_uses) AND i.expires_at > now()';
const inviteOk = (t) => one(`SELECT * FROM invites i WHERE token=$1 AND ${INV_OPEN}`, [String(t || '')]);
app.get('/api/join/:token', wrap(async (req, res) => {
  const inv = await inviteOk(req.params.token);
  if (!inv) return res.status(410).json({ error: 'رابط الدعوة غير صالح، أو انتهت صلاحيته، أو اكتمل عدد المسجّلين به. اطلب رابطاً جديداً من المدير.' });
  res.json({ role: inv.role, lang: inv.lang, note: inv.note, expires_at: inv.expires_at });
}));
app.post('/api/join', wrap(async (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim().slice(0, 80), email = String(b.email || '').trim().toLowerCase(), pw = String(b.password || '');
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'اكتب الاسم والبريد الإلكتروني بشكل صحيح' });
  if (pw.length < 8) return res.status(400).json({ error: 'كلمة المرور 8 أحرف على الأقل' });
  const inv = await inviteOk(b.token);
  if (!inv) return res.status(410).json({ error: 'رابط الدعوة غير صالح، أو انتهت صلاحيته، أو اكتمل عدد المسجّلين به. اطلب رابطاً جديداً من المدير.' });
  if (await one('SELECT 1 FROM users WHERE lower(email)=$1', [email])) return res.status(400).json({ error: 'هذا البريد الإلكتروني مسجّل بالفعل. سجّل الدخول به، أو اطلب من المدير إعادة تعيين كلمة المرور.' });
  const u = await one('INSERT INTO users(name,email,pass,role,in_pool,lang,must_change,invite_token) VALUES($1,$2,$3,$4,$5,$6,false,$7) RETURNING *',
    [name, email, await bcrypt.hash(pw, 10), inv.role === 'admin' ? 'admin' : 'agent', inv.role !== 'admin', b.lang || inv.lang || 'ar', inv.token]);
  // take one use atomically; undo the account if the last place was taken a moment earlier
  const claimed = await one(`UPDATE invites i SET uses=uses+1, used_by=$2, used_at=now() WHERE token=$1 AND ${INV_OPEN} RETURNING token`, [inv.token, u.id]);
  if (!claimed) { await q('DELETE FROM users WHERE id=$1', [u.id]); return res.status(410).json({ error: 'اكتمل عدد المسجّلين بهذا الرابط للتو. اطلب رابطاً جديداً من المدير.' }); }
  for (const a of await all("SELECT id FROM users WHERE role='admin' AND active AND id<>$1", [u.id])) await notify(a.id, 'team', `انضم ${name} إلى الفريق (${u.role === 'admin' ? 'مدير' : 'مندوب مبيعات'}) عبر رابط دعوة`);
  emit('settings', {}, () => true);
  res.setHeader('Set-Cookie', `sid=${makeToken(u.id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 86400}${req.secure ? '; Secure' : ''}`);
  res.json({ user: pubUser(u) });
}));
app.post('/api/logout', (req, res) => { res.setHeader('Set-Cookie', 'sid=; Path=/; Max-Age=0'); res.json({ ok: true }); });

app.use('/api', auth);

// ---------- helpers ----------
const canSee = (u, lead) => u.role === 'admin' || lead.agent_id === u.id;
async function getLead(req) {
  const l = await one('SELECT * FROM leads WHERE id=$1', [req.params.id]);
  if (!l || !canSee(req.user, l)) throw Object.assign(new Error('العميل غير موجود'), { status: 404 });
  return l;
}
const publicSettings = (s) => { const { brandLogo, brandMark, brandIcon, vapid, meta: _m, prAccess: _pa, prConf: _pc, prSheet: _ps, prSetup1: _p1, ...r } = s; return { ...r, brand: brandLogo ? { v: s.brandV || 1 } : null, fb: { ...s.fb, token: s.fb?.token ? '••••' : '', oauth: fb.oauthReady() } }; };

// ---------- brand logo (public: the login screen needs it) ----------
const sendImg = (key) => wrap(async (req, res) => {
  const s = await getSettings();
  const m = /^data:(image\/(?:png|jpeg|webp|svg\+xml));base64,(.+)$/.exec(s[key] || '');
  if (!m) return res.status(404).end();
  res.set('Content-Type', m[1]).set('Cache-Control', 'no-cache').set('X-Content-Type-Options', 'nosniff');
  if (m[1] === 'image/svg+xml') res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
  res.send(Buffer.from(m[2], 'base64'));
});
app.get('/brand/logo', sendImg('brandLogo'));
app.get('/brand/mark', sendImg('brandMark'));
// app icon for the home screen: the uploaded brand icon, or the default one
app.get('/app-icon.png', wrap(async (req, res) => {
  const m = /^data:image\/png;base64,(.+)$/.exec((await getSettings()).brandIcon || '');
  if (!m) return res.sendFile(path.join(__dirname, '..', 'public', 'icons', 'icon-512.png'));
  res.set('Content-Type', 'image/png').set('Cache-Control', 'no-cache').send(Buffer.from(m[1], 'base64'));
}));

// ---------- bootstrap / live ----------
app.get('/api/bootstrap', wrap(async (req, res) => {
  const s = await getSettings();
  const users = await all('SELECT * FROM users ORDER BY id');
  const where = req.user.role === 'admin' ? '' : 'WHERE l.agent_id=$1';
  const leads = await all(`${leadSummarySQL} ${where} ORDER BY COALESCE(l.last_msg_at,l.created_at) DESC LIMIT 5000`, req.user.role === 'admin' ? [] : [req.user.id]);
  const notifs = await all('SELECT * FROM notifs WHERE to_user=$1 ORDER BY id DESC LIMIT 50', [req.user.id]);
  const deals = await dealsFor(req.user);
  res.json({ deals, me: { ...pubUser(req.user), prefs: req.user.prefs || {}, pr: await canPR(req.user) }, users: users.map(pubUser), settings: publicSettings(s), leads, notifs, base: baseUrl(req) });
}));
app.get('/api/events', (req, res) => addClient(res, { id: req.user.id, role: req.user.role }));

// ---------- PR workspace: private to the people in settings.prAccess (not every manager) ----------
async function prIds() {
  const r = await one("SELECT value FROM settings WHERE key='prAccess'");
  if (r && Array.isArray(r.value)) return r.value.map(Number);
  const first = await one("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1");
  const ids = first ? [first.id] : [];
  await setSetting('prAccess', ids);
  return ids;
}
const canPR = async (u) => (await prIds()).includes(u.id);
const prOnly = (req, res, next) => canPR(req.user).then((ok) => (ok ? next() : res.status(404).json({ error: 'غير موجود' })), next);
const PR_KINDS = ['contact', 'event', 'assoc'];
const prEmit = async (type, data) => { const ids = await prIds(); emit(type, data, (u) => ids.includes(u.id)); };
const prClean = (d) => { const o = {}; for (const [k, v] of Object.entries(d || {})) if (/^[a-z_]{1,30}$/.test(k)) o[k] = v == null ? '' : String(v).slice(0, 5000); return o; };
app.get('/api/pr', prOnly, wrap(async (req, res) => {
  const ids = await prIds();
  const st = await getSettings(); res.json({ items: await all('SELECT * FROM pr_items ORDER BY id'), access: ids, conf: { ...(st.prConf || {}), sheet: st.prSheet || '' } });
}));
app.post('/api/pr/items', prOnly, wrap(async (req, res) => {
  const { kind, data } = req.body || {};
  if (!PR_KINDS.includes(kind)) return res.status(400).json({ error: 'نوع غير معروف' });
  const r = await one('INSERT INTO pr_items(kind,data,created_by) VALUES($1,$2,$3) RETURNING *', [kind, JSON.stringify(prClean(data)), req.user.id]);
  prEmit('pr', r); res.json(r);
}));
app.post('/api/pr/import', prOnly, wrap(async (req, res) => {
  const { kind, rows } = req.body || {};
  if (!PR_KINDS.includes(kind) || !Array.isArray(rows)) return res.status(400).json({ error: 'بيانات غير صالحة' });
  let n = 0;
  for (const d of rows.slice(0, 3000)) { await q('INSERT INTO pr_items(kind,data,created_by) VALUES($1,$2,$3)', [kind, JSON.stringify(prClean(d)), req.user.id]); n++; }
  prEmit('pr', { reload: true }); res.json({ added: n });
}));
app.patch('/api/pr/items/:id', prOnly, wrap(async (req, res) => {
  const r = await one(`UPDATE pr_items SET data = data || $2::jsonb, updated_at=now() WHERE id=$1 RETURNING *`, [req.params.id, JSON.stringify(prClean(req.body?.data))]);
  if (!r) return res.status(404).json({ error: 'غير موجود' });
  prEmit('pr', r); res.json(r);
}));
app.delete('/api/pr/items/:id', prOnly, wrap(async (req, res) => {
  await q('DELETE FROM pr_items WHERE id=$1', [req.params.id]);
  prEmit('pr', { id: +req.params.id, deleted: true }); res.json({ ok: true });
}));
// who can open it: only a manager who already has access changes the list, and cannot remove themselves
app.put('/api/pr/access', prOnly, wrap(async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'للمدير فقط' });
  const ids = [...new Set((req.body?.ids || []).map(Number).filter(Number.isInteger))];
  if (!ids.includes(req.user.id)) ids.push(req.user.id);
  await setSetting('prAccess', ids);
  emit('settings', {}, () => true);
  res.json({ access: ids });
}));
// pull a Google Sheet shared by link: its Leads, Events and Associations tabs, matched by column name
const PR_COLS = {
  contact: { name: 'Name', company: 'Company', role: 'Role / Title', persona: 'Persona', track: 'Track', priority: 'Priority', source: 'Source Event / Association', data_source: 'Data Source', channel: 'Channel',
    phone: 'Phone / WhatsApp', email: 'Email', linkedin: 'LinkedIn URL', website: 'Website', instagram: 'Instagram', city: 'City / District', address: 'Address', service: 'Service Interest', referred_by: 'Referred By', status: 'Status',
    first_contact: 'First Contact Date', last_contact: 'Last Contact Date', next_step: 'Next Step', followup: 'Follow-up Date', meeting: 'Meeting Date', notes: 'Notes' },
  event: { date: 'Date', name: 'Event Name', organizer: 'Organizer / Association', location: 'Location', type: 'Type', status: 'Status', cost: 'Cost (TRY)', contacts: 'Contacts Made', followups: 'Follow-ups Done (Y/N)', notes: 'Notes' },
  assoc: { name: 'Association', type: 'Type', relevance: 'Saudi Relevance', membership: 'Membership Status', fee: 'Membership Fee (TRY / year)', renewal: 'Renewal Date', contact: 'Key Contact', contact_info: 'Contact Phone / Email', website: 'Website', next_event: 'Next Event', notes: 'Notes' },
};
const PR_TABS = { contact: 'Leads', event: 'Events', assoc: 'Associations' };
const PR_DATES = new Set(['first_contact', 'last_contact', 'followup', 'meeting', 'date', 'renewal']);
function parseCSV(t) {
  const rows = []; let row = [], cell = '', qt = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (qt) { if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') qt = false; else cell += ch; continue; }
    if (ch === '"') qt = true; else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
function sheetDate(v) {
  v = String(v || '').trim(); if (!v) return '';
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v); if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v); if (m) return m[0];
  const t = Date.parse(v + ' 12:00 UTC'); return Number.isNaN(t) ? '' : new Date(t).toISOString().slice(0, 10);
}
const prKey = (d) => `${(d.company || '').trim().toLowerCase()}|${(d.name || '').trim().toLowerCase()}|${d.date || ''}`;
async function prImportSheet(sheetId, by) {
  const out = {};
  for (const [kind, tab] of Object.entries(PR_TABS)) {
    const r = await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw Object.assign(new Error(`تعذّرت قراءة الشيت (${r.status}). تأكد إنه مفتوح لأي حد معاه الرابط`), { status: 400 });
    const rows = parseCSV(await r.text()); if (!rows.length) { out[kind] = 0; continue; }
    const H = rows[0].map((h) => h.trim().toLowerCase()), map = {};
    for (const [k, h] of Object.entries(PR_COLS[kind])) { const i = H.indexOf(h.toLowerCase()); if (i >= 0) map[k] = i; }
    if (!('name' in map) && !('company' in map)) { out[kind] = 0; continue; }
    const have = new Set((await all('SELECT data FROM pr_items WHERE kind=$1', [kind])).map((x) => prKey(x.data)));
    let n = 0;
    for (const row of rows.slice(1)) {
      if (/^EX$/i.test((row[0] || '').trim())) continue;
      const d = {}; for (const [k, i] of Object.entries(map)) { let v = (row[i] || '').trim(); if (PR_DATES.has(k)) v = sheetDate(v); if (v) d[k] = v; }
      if (!d.name && !d.company) continue;
      const key = prKey(d); if (have.has(key)) continue; have.add(key);
      await q('INSERT INTO pr_items(kind,data,created_by) VALUES($1,$2,$3)', [kind, JSON.stringify(prClean(d)), by || null]); n++;
    }
    out[kind] = n;
  }
  await setSetting('prSheet', sheetId);
  prEmit('pr', { reload: true });
  return out;
}
app.post('/api/pr/import-sheet', prOnly, wrap(async (req, res) => {
  const id = (/\/d\/([\w-]{20,})/.exec(req.body?.url || '') || [])[1] || (/^[\w-]{20,}$/.test(req.body?.url || '') ? req.body.url : '');
  if (!id) return res.status(400).json({ error: 'رابط الشيت غير صالح' });
  res.json(await prImportSheet(id, req.user.id));
}));
// one time: give Meryem (PR) access next to the manager and bring her tracker in
async function prSetup() {
  const done = await one("SELECT value FROM settings WHERE key='prSetup1'");
  if (done?.value) return;
  const ids = await prIds();
  const m = await all("SELECT id FROM users WHERE active AND (name ILIKE '%meryem%' OR name ILIKE '%مريم%' OR email ILIKE '%meryem%')");
  if (m.length !== 1) return console.log('pr setup: waiting for one Meryem account, found', m.length);
  if (!ids.includes(m[0].id)) await setSetting('prAccess', [...ids, m[0].id]);
  const n = await one("SELECT count(*)::int c FROM pr_items");
  if (!n.c) console.log('pr setup: imported', await prImportSheet('1HvSyeEWLPVp8CgsxJQdHS8WLvBrCckiQDs86Gj7uPmc', m[0].id));
  await setSetting('prSetup1', true);
  emit('settings', {}, () => true);
  console.log('pr setup: access', await prIds());
}

app.put('/api/pr/conf', prOnly, wrap(async (req, res) => {
  const c = req.body || {};
  const conf = { start: /^\d{4}-\d{2}-\d{2}$/.test(c.start || '') ? c.start : '', contactsTarget: Math.max(0, +c.contactsTarget || 0), meetingTargets: String(c.meetingTargets || '').slice(0, 300), results: Array.isArray(c.results) ? c.results.slice(0, 20) : undefined };
  await setSetting('prConf', conf); prEmit('pr', { reload: true }); res.json(conf);
}));

// ---------- deals: a separate board, each deal tied to one lead ----------
const DEAL_SQL = `SELECT d.*, to_char(d.expected_at, 'YYYY-MM-DD') AS expected_at, (SELECT row_to_json(t) FROM (SELECT id, text, due_at, type FROM tasks WHERE deal_id=d.id AND NOT done ORDER BY due_at LIMIT 1) t) AS next_task, l.name AS lead_name, l.phone AS lead_phone, l.agent_id AS lead_agent, l.wa_pic, l.stage AS lead_stage FROM deals d JOIN leads l ON l.id=d.lead_id`;
const dealsFor = (u) => u.role === 'admin' ? all(`${DEAL_SQL} ORDER BY d.updated_at DESC LIMIT 5000`)
  : all(`${DEAL_SQL} WHERE d.agent_id=$1 OR l.agent_id=$1 ORDER BY d.updated_at DESC LIMIT 5000`, [u.id]);
async function getDeal(req) {
  const d = await one(`${DEAL_SQL} WHERE d.id=$1`, [req.params.id]);
  if (!d || (req.user.role !== 'admin' && d.agent_id !== req.user.id && d.lead_agent !== req.user.id)) throw Object.assign(new Error('الصفقة غير موجودة'), { status: 404 });
  return d;
}
const emitDeal = (d, del = false) => emit('deal', del ? { id: d.id, deleted: true } : d, (u) => u.role === 'admin' || u.id === d.agent_id || u.id === d.lead_agent);
dealHooks.onDeal = async (id) => { const d = await one(`${DEAL_SQL} WHERE d.id=$1`, [id]); if (d) emitDeal(d); };
const NEED_TASK = 'كل صفقة لازم يكون عليها مهمة: اكتب الخطوة الجاية وموعدها';
const validTask = (t) => t && String(t.text || '').trim() && !isNaN(new Date(t.due));
// a deal won on the deal board marks its lead won (reports, Meta "Converted"); un-winning clears it when no other deal is won
async function syncLeadWon(leadId, by) {
  const ds = (await getSettings()).dealStages || [], wonIds = ds.filter((x) => x.k === 'won').map((x) => x.id);
  const w = await one('SELECT max(won_at) AS at, sum(value)::float AS v FROM deals WHERE lead_id=$1 AND stage = ANY($2)', [leadId, wonIds]);
  const l = await one('SELECT * FROM leads WHERE id=$1', [leadId]);
  if (w?.at && !l.won_at) {
    await q('UPDATE leads SET won_at=$2, value=CASE WHEN value=0 THEN $3 ELSE value END, updated_at=now() WHERE id=$1', [leadId, w.at, w.v || 0]);
    meta.sendStage(leadId, 'won').catch((e) => console.log('meta capi', e.message));
    hooks.fire('lead.won', { lead_id: leadId });
  } else if (!w?.at && l.won_at) await q('UPDATE leads SET won_at=NULL, updated_at=now() WHERE id=$1', [leadId]);
  emitLead(await one('SELECT * FROM leads WHERE id=$1', [leadId]));
}
async function dealStage(stage) {
  const st = (await getSettings()).dealStages || [];
  const x = st.find((s) => s.id === stage) || st[0];
  if (!x) throw Object.assign(new Error('لا توجد مراحل للصفقات'), { status: 400 });
  return x;
}
app.get('/api/deals', wrap(async (req, res) => res.json(await dealsFor(req.user))));
app.post('/api/deals', wrap(async (req, res) => {
  const b = req.body || {};
  req.params.id = b.lead_id; const l = await getLead(req);
  const title = String(b.title || '').trim() || l.name || 'صفقة';
  const st = await dealStage(b.stage);
  if (st.k === 'open' && !validTask(b.task) && !b.skip_task) return res.status(400).json({ error: NEED_TASK, need_task: true });
  const agent = req.user.role === 'admin' && b.agent_id ? +b.agent_id : (l.agent_id || req.user.id);
  const r = await one(`INSERT INTO deals(lead_id,title,value,stage,agent_id,expected_at,notes,created_by,closed_at,won_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, [l.id, title, Number(b.value) || 0, st.id, agent, b.expected_at || null, String(b.notes || ''), req.user.id,
    st.k !== 'open' ? new Date() : null, st.k === 'won' ? new Date() : null]);
  await log(l.id, `صفقة جديدة: ${title}${Number(b.value) ? ' · ' + Number(b.value).toLocaleString('en-US') : ''}`, req.user.id);
  if (st.k === 'open' && validTask(b.task)) await addDealTask({ id: r.id, lead_id: l.id, title, agent_id: agent }, b.task, req.user.id);
  else if (st.k === 'open') await log(l.id, `الصفقة «${title}»: بدون مهمة (تم التخطي)`, req.user.id);
  if (st.k === 'won') await syncLeadWon(l.id, req.user.id);
  const d = await one(`${DEAL_SQL} WHERE d.id=$1`, [r.id]); emitDeal(d); emitLead({ id: l.id, agent_id: l.agent_id });
  res.json(d);
}));
app.patch('/api/deals/:id', wrap(async (req, res) => {
  const d = await getDeal(req), b = req.body || {};
  const set = [], vals = [d.id];
  const put = (col, v) => { vals.push(v); set.push(`${col}=$${vals.length}`); };
  if (b.title !== undefined) put('title', String(b.title).trim() || d.title);
  if (b.value !== undefined) put('value', Number(b.value) || 0);
  if (b.expected_at !== undefined) put('expected_at', b.expected_at || null);
  if (b.notes !== undefined) put('notes', String(b.notes));
  if (b.agent_id !== undefined && req.user.role === 'admin') put('agent_id', b.agent_id ? +b.agent_id : null);
  let stNew = null;
  if (b.stage !== undefined && b.stage !== d.stage) {
    const st = await dealStage(b.stage); stNew = st;
    if (st.k === 'open' && !d.next_task && !validTask(b.task) && !b.skip_task) return res.status(400).json({ error: NEED_TASK, need_task: true });
    if (st.k === 'open' && !d.next_task && !validTask(b.task)) await log(d.lead_id, `الصفقة «${d.title}»: نُقلت بدون مهمة (تم التخطي)`, req.user.id);
    put('stage', st.id); put('closed_at', st.k !== 'open' ? new Date() : null); put('won_at', st.k === 'won' ? (d.won_at || new Date()) : null);
    await log(d.lead_id, `الصفقة «${d.title}»: ${st.n}`, req.user.id);
  }
  if (set.length) await q(`UPDATE deals SET ${set.join(',')}, updated_at=now() WHERE id=$1`, vals);
  if (validTask(b.task)) await addDealTask(d, b.task, req.user.id);
  if (stNew && stNew.k !== 'open') await q('UPDATE tasks SET done=true, done_at=now() WHERE deal_id=$1 AND NOT done', [d.id]);
  if (stNew) await syncLeadWon(d.lead_id, req.user.id);
  const n = await one(`${DEAL_SQL} WHERE d.id=$1`, [d.id]); emitDeal(n);
  res.json(n);
}));
app.delete('/api/deals/:id', wrap(async (req, res) => {
  const d = await getDeal(req);
  await q('DELETE FROM deals WHERE id=$1', [d.id]);
  await log(d.lead_id, `حُذفت الصفقة «${d.title}»`, req.user.id);
  emitDeal(d, true); res.json({ ok: true });
}));

// ---------- leads ----------
app.get('/api/leads', wrap(async (req, res) => {
  const where = req.user.role === 'admin' ? '' : 'WHERE l.agent_id=$1';
  res.json(await all(`${leadSummarySQL} ${where} ORDER BY COALESCE(l.last_msg_at,l.created_at) DESC LIMIT 5000`, req.user.role === 'admin' ? [] : [req.user.id]));
}));
app.get('/api/leads/:id', wrap(async (req, res) => {
  const l = await getLead(req);
  if (l.unread && l.agent_id === req.user.id) { await q('UPDATE leads SET unread=0 WHERE id=$1', [l.id]); l.unread = 0; emitLead(l); }
  const [messages, tasks, activity] = await Promise.all([
    all('SELECT id,dir,body,by_user,created_at,pinned,edited_at,media,mtype,quote,react,(wa_raw IS NOT NULL) AS lazy FROM messages WHERE lead_id=$1 ORDER BY created_at, id', [l.id]),
    all('SELECT * FROM tasks WHERE lead_id=$1 ORDER BY done, due_at', [l.id]),
    all('SELECT * FROM activity WHERE lead_id=$1 ORDER BY id DESC LIMIT 200', [l.id]),
  ]);
  res.json({ ...l, pn_hidden: !!(l.wa_jid && l.wa_jid.endsWith('@lid') && !l.phone), value: Number(l.value), messages, tasks, activity, wa_open: wa.isOpen(l.agent_id) || wa.isOpen(l.wa_user) });
}));
// WhatsApp profile photo and chat media (images, voice notes, files)
const sendFile = (res, file, type) => res.set('Cache-Control', 'private, max-age=86400').type(type).sendFile(path.resolve(file), (e) => { if (e && !res.headersSent) res.status(404).end(); });
app.get('/api/leads/:id/photo', wrap(async (req, res) => {
  const l = await getLead(req);
  if (!l.wa_pic) return res.status(404).end();
  sendFile(res, path.join(wa.PIC_DIR, `${l.id}.jpg`), 'jpg');
}));
app.get('/api/media/:mid', wrap(async (req, res) => {
  const m = await one('SELECT id, lead_id, media, mtype, wa_raw, wa_user FROM messages WHERE id=$1', [req.params.mid]);
  if (!m) return res.status(404).end();
  req.params.id = m.lead_id; await getLead(req);
  if (!m.media) { const r = await wa.fetchMedia(m).catch(() => null); if (!r) return res.status(404).end(); m.media = r.media; } // an old chat's file: fetched now
  const ext = path.extname(m.media).slice(1);
  if (req.query.dl) res.attachment(m.media);
  sendFile(res, path.join(wa.MEDIA_DIR, path.basename(m.media)), ext);
}));
// old chat imported without its voice notes / images: ask WhatsApp for that chat again, with the files
app.post('/api/leads/:id/wa-media-sync', wrap(async (req, res) => { const l = await getLead(req); res.json(await wa.syncChatMedia(l)); }));
// a number the client typed in the chat: confirm it as their number (fills it, or merges into the lead that has it), or dismiss it
app.post('/api/leads/:id/pn-suggest', wrap(async (req, res) => {
  const l = await getLead(req);
  if (!l.pn_suggest) return res.json({ ok: true });
  const pn = l.pn_suggest;
  await q('UPDATE leads SET pn_suggest=NULL WHERE id=$1', [l.id]);
  if (req.body.accept) {
    if (l.phone) return res.status(400).json({ error: 'لهذا العميل رقم بالفعل' });
    if (l.wa_jid) await wa.acceptPhone(l.wa_jid, pn);
    else await q('UPDATE leads SET phone=$2 WHERE id=$1', [l.id, pn]);
    const still = await one('SELECT id FROM leads WHERE id=$1', [l.id]);
    const merged = still ? null : await one("SELECT id FROM leads WHERE phone=$1 ORDER BY id LIMIT 1", [pn]);
    await log(still ? l.id : merged?.id || l.id, `اعتمد ${req.user.name} الرقم +${pn} كرقم للعميل`);
    emitLead(l);
    return res.json({ ok: true, merged: merged?.id || null });
  }
  await log(l.id, `تجاهل ${req.user.name} الرقم المقترح +${pn}`);
  emitLead(l);
  res.json({ ok: true });
}));
app.post('/api/leads/:id/wa-refresh', wrap(async (req, res) => {
  const l = await getLead(req);
  const ok = await wa.refreshProfile(l);
  res.json({ ok, lead: await one('SELECT wa_pic, wa_about, wa_username FROM leads WHERE id=$1', [l.id]) });
}));
app.post('/api/leads', wrap(async (req, res) => {
  const b = req.body;
  if (!b.phone && !b.name) return res.status(400).json({ error: 'اكتب الاسم أو الرقم' });
  const agentId = req.user.role === 'admin' ? (b.agent_id ? +b.agent_id : null) : req.user.id;
  if (!b.force) {
    const ex = await findExisting(b.phone, b.email);
    if (ex) return res.status(409).json({ error: `هذا العميل موجود بالفعل (${ex.lead.name})`, existing: { id: ex.lead.id, name: ex.lead.name, agent_id: ex.lead.agent_id, on: ex.on } });
  }
  const l = await createLead({ name: b.name, phone: b.phone, email: b.email, src: 'manual', cf: b.cf || {}, agentId, tags: b.tags, value: b.value, stage: b.stage, note: b.note }, { by: req.user.id, distribute: !agentId, dedupe: false });
  res.json(l);
}));
app.patch('/api/leads/:id', wrap(async (req, res) => {
  const l = await getLead(req);
  const s = await getSettings();
  const b = req.body, sets = [], vals = [l.id], logs = [];
  const set = (col, v) => { vals.push(v); sets.push(`${col}=$${vals.length}`); };
  if (b.stage && b.stage !== l.stage) await changeStage(l, b.stage, b.close_reason, req.user.id, { until: b.until, note: b.until_note, deal: b.deal });
  if (b.attempt) {
    set('attempts', (l.attempts || 0) + 1);
    set('last_attempt_at', new Date());
    set('escalated', false);
    logs.push(`محاولة تواصل رقم ${(l.attempts || 0) + 1}`);
  }
  if (b.agent_id !== undefined && b.agent_id !== null && +b.agent_id !== l.agent_id) await assignLead(l, +b.agent_id, req.user);
  if (b.value !== undefined) set('value', Number(b.value) || 0);
  if (b.tags) set('tags', b.tags.map(String));
  if (b.notes !== undefined) set('notes', String(b.notes));
  if (b.name) set('name', String(b.name));
  if (b.phone !== undefined) set('phone', normPhone(b.phone));
  if (b.email !== undefined) set('email', String(b.email || '').trim() || null);
  if (b.cf) {
    const cf = { ...l.cf, ...b.cf };
    set('cf', JSON.stringify(cf));
    for (const [k, v] of Object.entries(b.cf)) { const f = s.fields.find((x) => x.id === k); if (f && String(l.cf[k] ?? '') !== String(v)) logs.push(`${f.n}: ${v || '—'}`); }
  }
  if (sets.length) { await q(`UPDATE leads SET ${sets.join(',')}, updated_at=now() WHERE id=$1`, vals); hooks.fire('lead.updated', { lead_id: l.id }); }
  for (const t of logs) await log(l.id, t, req.user.id);
  const nl = await one('SELECT * FROM leads WHERE id=$1', [l.id]);
  emitLead(l); emitLead(nl);
  res.json({ ok: true });
}));
app.post('/api/leads/bulk', wrap(async (req, res) => {
  const ids = (req.body.ids || []).map(Number).slice(0, 2000);
  const { action, value, reason } = req.body;
  const leads = (await all('SELECT * FROM leads WHERE id = ANY($1)', [ids])).filter((l) => canSee(req.user, l));
  if (action === 'delete' && req.user.role !== 'admin') return res.status(403).json({ error: 'للمدير فقط' });
  if (action === 'assign' && req.user.role !== 'admin') return res.status(403).json({ error: 'للمدير فقط' });
  let n = 0;
  for (const l of leads) {
    if (action === 'stage') { if (await changeStage(l, value, reason, req.user.id, { until: req.body.until })) n++; }
    else if (action === 'assign') { if (await assignLead(l, +value, req.user)) n++; }
    else if (action === 'tag' || action === 'untag') {
      const t = action === 'tag' ? [...new Set([...(l.tags || []), value])] : (l.tags || []).filter((x) => x !== value);
      await q('UPDATE leads SET tags=$2, updated_at=now() WHERE id=$1', [l.id, t]); n++;
    } else if (action === 'delete') { await q('DELETE FROM leads WHERE id=$1', [l.id]); n++; }
    else return res.status(400).json({ error: 'إجراء غير معروف' });
  }
  emit('lead', { id: 0 }, () => true);
  res.json({ ok: true, n });
}));
app.post('/api/leads/bulk-assign', admin, wrap(async (req, res) => {
  const a = await one('SELECT * FROM users WHERE id=$1', [req.body.agent_id]);
  if (!a) return res.status(400).json({ error: 'اختر مندوباً' });
  const ids = (req.body.ids || []).map(Number);
  await q('UPDATE leads SET agent_id=$1 WHERE id = ANY($2)', [a.id, ids]);
  for (const id of ids) await log(id, `توزيع يدوي إلى ${a.name}`, req.user.id);
  await notify(a.id, 'lead', `${req.user.name} وزّع عليك ${ids.length} عميل محتمل`, null, req.user.id);
  emit('lead', { id: 0 }, () => true);
  res.json({ ok: true });
}));
app.delete('/api/leads/:id', admin, wrap(async (req, res) => {
  const l = await getLead(req);
  await q('DELETE FROM leads WHERE id=$1', [l.id]);
  emitLead(l);
  res.json({ ok: true });
}));

// ---------- notes ----------
app.patch('/api/messages/:id', wrap(async (req, res) => {
  const m = await one('SELECT m.*, l.agent_id FROM messages m JOIN leads l ON l.id=m.lead_id WHERE m.id=$1', [req.params.id]);
  if (!m || m.dir !== 'nt' || !canSee(req.user, m)) return res.status(404).json({ error: 'غير موجودة' });
  if (req.body.body !== undefined) {
    if (m.by_user !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'يمكنك تعديل ملاحظاتك فقط' });
    const body = String(req.body.body).trim(); if (!body) return res.status(400).json({ error: 'الملاحظة فارغة' });
    await q('UPDATE messages SET body=$2, edited_at=now() WHERE id=$1', [m.id, body]);
  }
  if (req.body.pinned !== undefined) await q('UPDATE messages SET pinned=$2 WHERE id=$1', [m.id, !!req.body.pinned]);
  emitLead({ id: m.lead_id, agent_id: m.agent_id });
  res.json({ ok: true });
}));
app.delete('/api/messages/:id', wrap(async (req, res) => {
  const m = await one('SELECT m.*, l.agent_id FROM messages m JOIN leads l ON l.id=m.lead_id WHERE m.id=$1', [req.params.id]);
  if (!m || m.dir !== 'nt' || !canSee(req.user, m)) return res.status(404).json({ error: 'غير موجودة' });
  if (m.by_user !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'يمكنك حذف ملاحظاتك فقط' });
  await q('DELETE FROM messages WHERE id=$1', [m.id]);
  emitLead({ id: m.lead_id, agent_id: m.agent_id });
  res.json({ ok: true });
}));

// ---------- messages ----------
app.post('/api/leads/:id/messages', wrap(async (req, res) => {
  const l = await getLead(req);
  const body = String(req.body.body || '').trim();
  if (!body) return res.status(400).json({ error: 'الرسالة فارغة' });
  if (req.body.note) {
    await q('INSERT INTO messages(lead_id,dir,body,by_user) VALUES($1,$2,$3,$4)', [l.id, 'nt', body, req.user.id]);
    const users = await all('SELECT id,name FROM users WHERE active AND id<>$1', [req.user.id]);
    const mentioned = users.filter((u) => body.includes('@' + u.name));
    for (const u of mentioned) await notify(u.id, 'mention', `${req.user.name} أشار إليك في ${l.name}: ${body.slice(0, 140)}`, l.id, req.user.id);
    hooks.fire('note.created', { lead_id: l.id, text: body, by: req.user.name });
    emitLead(l);
    return res.json({ ok: true, mentioned: mentioned.map((u) => u.name) });
  }
  const sender = wa.isOpen(l.agent_id) ? l.agent_id : wa.isOpen(l.wa_user) ? l.wa_user : req.user.id;
  const r = await wa.send(sender, l, body);
  await q('INSERT INTO messages(lead_id,dir,body,by_user,wa_id,wa_user) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING', [l.id, 'out', body, req.user.id, r.waId, sender]);
  await q(`UPDATE leads SET last_msg_at=now(),last_msg_text=$2,last_msg_dir='out',last_out_at=now(),unread=0,sla_notified=false,wa_jid=$3,wa_user=$4,
    first_response_min=COALESCE(first_response_min, GREATEST(1, round(extract(epoch from (now()-created_at))/60)::int)),
    reached = jsonb_build_object('contacted', now()) || reached WHERE id=$1`, [l.id, body.slice(0, 300), r.jid, sender]);
  await afterContact(l, 'بعد الرد');
  emitLead(l);
  res.json({ ok: true });
}));

// image / video / file / voice note from the CRM (raw body, details in the query string)
app.post('/api/leads/:id/media', express.raw({ type: () => true, limit: '16mb' }), wrap(async (req, res) => {
  const l = await getLead(req);
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'الملف فارغ' });
  const mime = String(req.headers['content-type'] || 'application/octet-stream').split(';')[0].trim().toLowerCase();
  const sender = wa.isOpen(l.agent_id) ? l.agent_id : wa.isOpen(l.wa_user) ? l.wa_user : req.user.id;
  const r = await wa.sendMedia(sender, l, { buf, mime: req.query.voice ? 'audio/webm' : mime, name: String(req.query.name || ''), caption: String(req.query.caption || '').trim(), voice: !!req.query.voice });
  await q('INSERT INTO messages(lead_id,dir,body,by_user,wa_id,wa_user,media,mtype) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING', [l.id, 'out', r.body, req.user.id, r.waId, sender, r.media, r.mtype]);
  await q(`UPDATE leads SET last_msg_at=now(),last_msg_text=$2,last_msg_dir='out',last_out_at=now(),unread=0,sla_notified=false,wa_jid=$3,wa_user=$4,
    first_response_min=COALESCE(first_response_min, GREATEST(1, round(extract(epoch from (now()-created_at))/60)::int)),
    reached = jsonb_build_object('contacted', now()) || reached WHERE id=$1`, [l.id, r.body.slice(0, 300), r.jid, sender]);
  await afterContact(l, 'بعد الرد');
  emitLead(l);
  res.json({ ok: true });
}));

// Reaching the customer (message out or answered call) closes the auto first-contact task and the reply alerts.
async function afterContact(l, why) {
  const closed = await all('UPDATE tasks SET done=true WHERE lead_id=$1 AND auto AND NOT done RETURNING id', [l.id]);
  if (closed.length) { await log(l.id, `أُغلقت متابعة "أول تواصل" تلقائياً ${why}`); await resolveNotifs(l.id, ['task'], closed.map((t) => t.id)); }
  await resolveNotifs(l.id, ['sla', 'lead']);
}

// One "I called" button: answered -> counts as contact (clears the wait, sets first response);
// no answer -> an attempt (3 attempts + 48h without reply alerts the admins).
app.post('/api/leads/:id/call', wrap(async (req, res) => {
  const l = await getLead(req);
  const note = String(req.body.note || '').trim();
  if (req.body.answered) {
    await q(`UPDATE leads SET last_call_at=now(), sla_notified=false, escalated=false,
      first_response_min=COALESCE(first_response_min, GREATEST(1, round(extract(epoch from (now()-created_at))/60)::int)),
      reached = jsonb_build_object('contacted', now()) || reached WHERE id=$1`, [l.id]);
    await log(l.id, 'اتصال: العميل ردّ', req.user.id);
    await afterContact(l, 'بعد المكالمة');
    await resolveNotifs(l.id, ['escalate']);
  } else {
    const n = (l.attempts || 0) + 1;
    // new -> No Response 1 -> 2 -> 3, while the customer has never written back
    const S0 = await getSettings(), nrs = S0.stages.filter((x) => x.nr).sort((a, b) => a.nr - b.nr);
    const cur = l.stage === 'new' ? 0 : (S0.stages.find((x) => x.id === l.stage)?.nr || -1);
    const nx = cur >= 0 && !l.last_in_at ? nrs.find((x) => x.nr === cur + 1) : null;
    await q(`UPDATE leads SET attempts=$2, last_attempt_at=now(), escalated=false
      ${nx ? `, stage=$3, reached = reached || jsonb_build_object($3::text, now())` : ''} WHERE id=$1`, nx ? [l.id, n, nx.id] : [l.id, n]);
    if (nx) await log(l.id, `المرحلة: ${nx.n}`, req.user.id);
    await log(l.id, `اتصال: لم يردّ (محاولة ${n} من 3)`, req.user.id);
  }
  if (note) await q('INSERT INTO messages(lead_id,dir,body,by_user) VALUES($1,$2,$3,$4)', [l.id, 'nt', 'ملخص المكالمة: ' + note, req.user.id]);
  emitLead(l);
  res.json({ ok: true, attempts: req.body.answered ? l.attempts : (l.attempts || 0) + 1 });
}));

// ---------- tasks ----------
const TT = ['call', 'whatsapp', 'meeting', 'followup', 'docs', 'other'], TP = ['high', 'normal', 'low'];
app.get('/api/tasks', wrap(async (req, res) => {
  const where = req.user.role === 'admin' ? '' : 'AND (l.agent_id=$1 OR t.assignee=$1)';
  res.json(await all(`SELECT t.*, l.name AS lead_name, l.stage AS lead_stage FROM tasks t JOIN leads l ON l.id=t.lead_id
    WHERE (NOT t.done OR t.created_at > now() - interval '30 days') ${where} ORDER BY t.due_at LIMIT 2000`, req.user.role === 'admin' ? [] : [req.user.id]));
}));
app.post('/api/leads/:id/tasks', wrap(async (req, res) => {
  const l = await getLead(req);
  const text = String(req.body.text || '').trim();
  const due = new Date(req.body.due);
  if (!text || isNaN(due)) return res.status(400).json({ error: 'اكتب المتابعة وموعدها' });
  const assignee = +req.body.assignee || l.agent_id || req.user.id;
  const dl = req.body.deal_id ? await one('SELECT id FROM deals WHERE id=$1 AND lead_id=$2', [+req.body.deal_id, l.id]) : null;
  const t = await one('INSERT INTO tasks(lead_id,text,due_at,assignee,created_by,type,priority,descr,deal_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',
    [l.id, text, due, assignee, req.user.id, TT.includes(req.body.type) ? req.body.type : 'followup', TP.includes(req.body.priority) ? req.body.priority : 'normal', String(req.body.descr || ''), dl?.id || null]);
  if (dl) dealHooks.onDeal(dl.id).catch(() => {});
  hooks.fire('task.created', { lead_id: l.id, task: { id: t.id, text, due } });
  const a = await one('SELECT name FROM users WHERE id=$1', [assignee]);
  await log(l.id, `متابعة جديدة لـ ${a?.name}: ${text}`, req.user.id);
  if (assignee !== req.user.id) await notify(assignee, 'task', `${req.user.name} أنشأ لك متابعة: ${text} (${l.name})`, l.id, req.user.id, t.id);
  emitLead(l);
  res.json({ ok: true });
}));
app.patch('/api/tasks/:id', wrap(async (req, res) => {
  const t = await one('SELECT t.*, l.agent_id FROM tasks t JOIN leads l ON l.id=t.lead_id WHERE t.id=$1', [req.params.id]);
  if (!t || !(req.user.role === 'admin' || t.agent_id === req.user.id || t.assignee === req.user.id)) return res.status(404).json({ error: 'غير موجودة' });
  if (req.body.done !== undefined) {
    await q('UPDATE tasks SET done=$2, done_at=$3 WHERE id=$1', [t.id, !!req.body.done, req.body.done ? new Date() : null]);
    if (req.body.done) hooks.fire('task.done', { lead_id: t.lead_id, task: { id: t.id, text: t.text } });
    await log(t.lead_id, (req.body.done ? 'تم إنجاز المتابعة: ' : 'إعادة فتح المتابعة: ') + t.text, req.user.id);
    if (req.body.done) await resolveNotifs(t.lead_id, ['task'], [t.id]);
  }
  if (req.body.due) await q('UPDATE tasks SET due_at=$2, reminded=false WHERE id=$1', [t.id, new Date(req.body.due)]);
  if (req.body.text) await q('UPDATE tasks SET text=$2 WHERE id=$1', [t.id, String(req.body.text).trim()]);
  if (req.body.descr !== undefined) await q('UPDATE tasks SET descr=$2 WHERE id=$1', [t.id, String(req.body.descr)]);
  if (TT.includes(req.body.type)) await q('UPDATE tasks SET type=$2 WHERE id=$1', [t.id, req.body.type]);
  if (TP.includes(req.body.priority)) await q('UPDATE tasks SET priority=$2 WHERE id=$1', [t.id, req.body.priority]);
  if (req.body.assignee && +req.body.assignee !== t.assignee) {
    await q('UPDATE tasks SET assignee=$2 WHERE id=$1', [t.id, +req.body.assignee]);
    await notify(+req.body.assignee, 'task', `${req.user.name} حوّل إليك مهمة: ${t.text}`, t.lead_id, req.user.id, t.id);
  }
  emitLead({ id: t.lead_id, agent_id: t.agent_id });
  if (t.deal_id) dealHooks.onDeal(t.deal_id).catch(() => {});
  res.json({ ok: true });
}));
app.delete('/api/tasks/:id', wrap(async (req, res) => {
  const t = await one('SELECT t.*, l.agent_id FROM tasks t JOIN leads l ON l.id=t.lead_id WHERE t.id=$1', [req.params.id]);
  if (!t || !(req.user.role === 'admin' || t.agent_id === req.user.id)) return res.status(404).json({ error: 'غير موجودة' });
  await q('DELETE FROM tasks WHERE id=$1', [t.id]);
  await resolveNotifs(t.lead_id, ['task'], [t.id]);
  emitLead({ id: t.lead_id, agent_id: t.agent_id });
  if (t.deal_id) dealHooks.onDeal(t.deal_id).catch(() => {});
  res.json({ ok: true });
}));

// ---------- notifications ----------
app.post('/api/notifs/read', wrap(async (req, res) => {
  if (req.body.id) await q('UPDATE notifs SET read=true WHERE id=$1 AND to_user=$2', [req.body.id, req.user.id]);
  else await q('UPDATE notifs SET read=true WHERE to_user=$1', [req.user.id]);
  res.json({ ok: true });
}));

app.put('/api/me/prefs', wrap(async (req, res) => {
  const prefs = { ...(req.user.prefs || {}), ...(req.body || {}) };
  if (JSON.stringify(prefs).length > 50000) return res.status(400).json({ error: 'كبير جداً' });
  await q('UPDATE users SET prefs=$2 WHERE id=$1', [req.user.id, JSON.stringify(prefs)]);
  res.json(prefs);
}));

// ---------- API keys & webhooks (admin) ----------
app.get('/api/demo', admin, wrap(async (req, res) => res.json({ on: await demo.hasDemo() })));
app.post('/api/demo', admin, wrap(async (req, res) => { const n = await demo.seedDemo(); emit('settings', {}, () => true); res.json({ added: n }); }));
// cleanup: the manager sees every lead and leftover with what came from where, then picks what to delete
app.get('/api/cleanup', admin, wrap(async (req, res) => {
  const leads = await all(`SELECT l.id, l.name, l.phone, l.src, l.wa_user, l.agent_id, l.stage, l.created_at,
    (SELECT count(*) FROM tasks t WHERE t.lead_id=l.id)::int AS tasks, (SELECT count(*) FROM messages m WHERE m.lead_id=l.id AND m.dir IN ('in','out'))::int AS msgs
    FROM leads l ORDER BY l.created_at DESC`);
  const n = async (sql) => (await one(sql)).n;
  res.json({ leads,
    loose_tasks: await n('SELECT count(*)::int n FROM tasks WHERE lead_id IS NULL'),
    notifs: await n('SELECT count(*)::int n FROM notifs'),
    reports: await n('SELECT count(*)::int n FROM saved_reports') });
}));
app.post('/api/cleanup', admin, wrap(async (req, res) => {
  const ids = (Array.isArray(req.body.lead_ids) ? req.body.lead_ids : []).map(Number).filter(Number.isInteger);
  const out = { leads: 0, tasks: 0, notifs: 0, reports: 0 };
  if (ids.length) {
    await q('UPDATE wa_chats SET lead_id=NULL WHERE lead_id = ANY($1::int[])', [ids]);
    out.leads = (await q('DELETE FROM leads WHERE id = ANY($1::int[])', [ids])).rowCount;
  }
  if (req.body.loose_tasks) out.tasks = (await q('DELETE FROM tasks WHERE lead_id IS NULL')).rowCount;
  if (req.body.notifs) out.notifs = (await q('DELETE FROM notifs')).rowCount;
  if (req.body.reports) out.reports = (await q('DELETE FROM saved_reports')).rowCount;
  console.log('cleanup by', req.user.id, JSON.stringify(out));
  emit('settings', {}, () => true);
  res.json(out);
}));
app.delete('/api/demo', admin, wrap(async (req, res) => { const n = await demo.clearDemo(); emit('settings', {}, () => true); res.json({ removed: n }); }));
app.get('/api/keys', admin, wrap(async (req, res) => res.json(await all('SELECT id,name,prefix,created_at,last_used_at,revoked FROM api_keys ORDER BY id DESC'))));
app.post('/api/keys', admin, wrap(async (req, res) => {
  const name = String(req.body.name || '').trim() || 'مفتاح';
  const k = newKey();
  await q('INSERT INTO api_keys(name,prefix,hash,created_by) VALUES($1,$2,$3,$4)', [name, k.prefix, k.hash, req.user.id]);
  res.json({ key: k.key, prefix: k.prefix, name });
}));
app.delete('/api/keys/:id', admin, wrap(async (req, res) => { await q('UPDATE api_keys SET revoked=true WHERE id=$1', [req.params.id]); res.json({ ok: true }); }));
app.get('/api/hooks', admin, wrap(async (req, res) => res.json({ hooks: await all('SELECT * FROM webhooks ORDER BY id'), events: hooks.EVENTS })));
app.post('/api/hooks', admin, wrap(async (req, res) => {
  const url = String(req.body.url || '').trim();
  if (!/^https:\/\//.test(url)) return res.status(400).json({ error: 'يجب أن يبدأ الرابط بـ https://' });
  const ev = (req.body.events || []).filter((e) => hooks.EVENTS[e]);
  if (!ev.length) return res.status(400).json({ error: 'اختر حدثاً واحداً على الأقل' });
  res.json(await one('INSERT INTO webhooks(url,events,secret) VALUES($1,$2,$3) RETURNING *', [url, ev, crypto.randomBytes(18).toString('hex')]));
}));
app.patch('/api/hooks/:id', admin, wrap(async (req, res) => {
  if (req.body.active !== undefined) await q('UPDATE webhooks SET active=$2 WHERE id=$1', [req.params.id, !!req.body.active]);
  if (req.body.events) await q('UPDATE webhooks SET events=$2 WHERE id=$1', [req.params.id, req.body.events.filter((e) => hooks.EVENTS[e])]);
  res.json({ ok: true });
}));
app.delete('/api/hooks/:id', admin, wrap(async (req, res) => { await q('DELETE FROM webhooks WHERE id=$1', [req.params.id]); res.json({ ok: true }); }));
app.post('/api/hooks/:id/test', admin, wrap(async (req, res) => res.json({ status: await hooks.test(req.params.id) })));

// ---------- settings & users (admin) ----------
app.put('/api/brand', admin, wrap(async (req, res) => {
  const ok = (d) => typeof d === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(d) && d.length < 700000;
  if (!ok(req.body.logo) || !ok(req.body.mark)) return res.status(400).json({ error: 'صورة غير صالحة أو كبيرة جداً (الحد 500 كيلوبايت)' });
  await setSetting('brandLogo', req.body.logo); await setSetting('brandMark', req.body.mark); await setSetting('brandV', Date.now());
  if (typeof req.body.icon === 'string' && /^data:image\/png;base64,/.test(req.body.icon) && req.body.icon.length < 900000) await setSetting('brandIcon', req.body.icon);
  emit('settings', {}, () => true); res.json({ ok: true });
}));
app.delete('/api/brand', admin, wrap(async (req, res) => {
  await q("DELETE FROM settings WHERE key IN ('brandLogo','brandMark','brandV','brandIcon')");
  emit('settings', {}, () => true); res.json({ ok: true });
}));
app.put('/api/settings', admin, wrap(async (req, res) => {
  const allowed = ['stages', 'dealStages', 'tags', 'method', 'sla', 'routes', 'fields', 'waAutoCreate', 'lostReasons', 'junkReasons', 'dedupe', 'views', 'card'];
  for (const k of allowed) if (req.body[k] !== undefined) await setSetting(k, req.body[k]);
  emit('settings', {}, () => true);
  res.json(publicSettings(await getSettings()));
}));
app.post('/api/users', admin, wrap(async (req, res) => {
  const b = req.body;
  if (!b.name || !b.email || !b.password || String(b.password).length < 8) return res.status(400).json({ error: 'الاسم والبريد الإلكتروني وكلمة مرور من 8 أحرف على الأقل' });
  const u = await one('INSERT INTO users(name,email,pass,role,in_pool,lang,must_change) VALUES($1,lower($2),$3,$4,$5,$6,true) RETURNING *',
    [b.name, b.email.trim(), await bcrypt.hash(b.password, 10), b.role === 'admin' ? 'admin' : 'agent', b.role !== 'admin', b.lang || 'ar']).catch((e) => {
    if (e.code === '23505') throw Object.assign(new Error('هذا البريد الإلكتروني مستخدم'), { status: 400 }); throw e; });
  emit('settings', {}, () => true);
  res.json(pubUser(u));
}));
// hand everything one person owns to another: leads, open tasks, deals, routing rules, chats and the linked WhatsApp number
async function transferCounts(from) {
  return one(`SELECT (SELECT count(*)::int FROM leads WHERE agent_id=$1) leads, (SELECT count(*)::int FROM tasks WHERE assignee=$1 AND NOT done) tasks,
    (SELECT count(*)::int FROM deals WHERE agent_id=$1) deals, (SELECT count(*)::int FROM wa_chats WHERE uid=$1) chats`, [from]);
}
app.get('/api/users/:id/transfer', admin, wrap(async (req, res) => {
  const from = +req.params.id;
  res.json({ ...(await transferCounts(from)), wa: wa.hasLink(from), wa_open: wa.isOpen(from) });
}));
app.post('/api/users/:id/transfer', admin, wrap(async (req, res) => {
  const from = +req.params.id, to = +req.body?.to, withWa = req.body?.wa !== false, stopFrom = !!req.body?.stop;
  const A = await one('SELECT * FROM users WHERE id=$1', [from]), Bu = await one('SELECT * FROM users WHERE id=$1 AND active', [to]);
  if (!A || !Bu || from === to) return res.status(400).json({ error: 'اختار شخصين مختلفين' });
  const n = await transferCounts(from);
  let moved = false;
  if (withWa && wa.hasLink(from)) moved = await wa.moveNumber(from, to);
  await q('UPDATE leads SET agent_id=$2 WHERE agent_id=$1', [from, to]);
  await q('UPDATE tasks SET assignee=$2 WHERE assignee=$1 AND NOT done', [from, to]);
  await q('UPDATE deals SET agent_id=$2, updated_at=now() WHERE agent_id=$1', [from, to]);
  if (moved) {
    await q('UPDATE leads SET wa_user=$2 WHERE wa_user=$1', [from, to]);
    await q('UPDATE messages SET wa_user=$2 WHERE wa_user=$1', [from, to]);
    await q('DELETE FROM wa_chats WHERE uid=$1', [to]); await q('UPDATE wa_chats SET uid=$2 WHERE uid=$1', [from, to]);
    await q('DELETE FROM wa_hist WHERE uid=$1', [to]); await q('UPDATE wa_hist SET uid=$2 WHERE uid=$1', [from, to]);
  }
  const st = await getSettings();
  if ((st.routes || []).some((r) => (r.a || []).includes(from))) await setSetting('routes', st.routes.map((r) => ({ ...r, a: [...new Set((r.a || []).map((x) => (x === from ? to : x)))] })));
  if (A.in_pool) await q('UPDATE users SET in_pool=true, weight=GREATEST(weight,$2) WHERE id=$1', [to, A.weight || 1]);
  if (stopFrom) await q('UPDATE users SET in_pool=false WHERE id=$1', [from]);
  await log(null, `نقل من ${A.name} إلى ${Bu.name}: ${n.leads} عميل، ${n.tasks} مهمة، ${n.deals} صفقة${moved ? '، ورقم واتساب' : ''}`, req.user.id).catch(() => {});
  await notify(to, 'assign', `${A.name} → ${Bu.name}: اتنقل لك ${n.leads} عميل و${n.tasks} مهمة${moved ? ' ورقم واتساب' : ''}`).catch(() => {});
  emit('settings', {}, () => true);
  res.json({ ...n, wa: moved });
}));

app.patch('/api/users/:id', wrap(async (req, res) => {
  const id = +req.params.id;
  if (req.user.role !== 'admin' && id !== req.user.id) return res.status(403).json({ error: 'للمدير فقط' });
  const b = req.body;
  if (req.user.role === 'admin') {
    for (const k of ['name', 'lang']) if (b[k] !== undefined) await q(`UPDATE users SET ${k}=$2 WHERE id=$1`, [id, String(b[k])]);
    for (const k of ['active', 'in_pool']) if (b[k] !== undefined) await q(`UPDATE users SET ${k}=$2 WHERE id=$1`, [id, !!b[k]]);
    if (b.weight !== undefined) await q('UPDATE users SET weight=$2 WHERE id=$1', [id, Math.max(1, +b.weight || 1)]);
    if (b.role) await q('UPDATE users SET role=$2 WHERE id=$1', [id, b.role === 'admin' ? 'admin' : 'agent']);
  }
  if (b.password) {
    if (String(b.password).length < 8) return res.status(400).json({ error: 'كلمة المرور 8 أحرف على الأقل' });
    const self = id === req.user.id;
    if (self) {
      const me = await one('SELECT pass FROM users WHERE id=$1', [id]);
      if (!(await bcrypt.compare(String(b.current || ''), me.pass))) return res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة' });
      if (await bcrypt.compare(String(b.password), me.pass)) return res.status(400).json({ error: 'اختر كلمة مرور مختلفة عن الحالية' });
    }
    await q('UPDATE users SET pass=$2, must_change=$3 WHERE id=$1', [id, await bcrypt.hash(b.password, 10), !self]);
    console.log('password', self ? 'changed by user' : 'reset by admin', id);
  }
  emit('settings', {}, () => true);
  res.json({ ok: true });
}));

// push notifications: the browser asks for the server key, then stores its subscription
app.get('/api/push/key', wrap(async (req, res) => res.json({ key: await push.publicKey() })));
app.post('/api/push/sub', wrap(async (req, res) => { await push.saveSub(req.user.id, req.body.sub, req.get('user-agent')); res.json({ ok: true }); }));
app.post('/api/push/unsub', wrap(async (req, res) => { if (req.body.endpoint) await q('DELETE FROM push_subs WHERE endpoint=$1 AND user_id=$2', [req.body.endpoint, req.user.id]); res.json({ ok: true }); }));
app.post('/api/push/test', wrap(async (req, res) => { const n = (await all('SELECT 1 FROM push_subs WHERE user_id=$1', [req.user.id])).length; await push.pushTo(req.user.id, { title: 'مرسى الأعمال', body: 'الإشعارات تعمل على هذا الجهاز ✅', url: '/#dash', tag: 'test' }); res.json({ devices: n }); }));
app.get('/api/invites', wrap(async (req, res) => {
  adminOnly(req);
  res.json(await all(`SELECT i.*, ${INV_OPEN} AS open, COALESCE((SELECT json_agg(json_build_object('name', u.name, 'at', u.created_at) ORDER BY u.created_at) FROM users u WHERE u.invite_token=i.token), '[]') AS joined
    FROM invites i WHERE ${INV_OPEN} OR i.used_at > now() - interval '14 days' ORDER BY i.created_at DESC LIMIT 100`));
}));
app.post('/api/invites', wrap(async (req, res) => {
  adminOnly(req);
  const b = req.body || {};
  const days = Math.min(30, Math.max(1, +b.days || 7));
  // a manager link is always for one person: a shared admin link would make anyone who gets it a manager
  const role = b.role === 'admin' ? 'admin' : 'agent', uses = role === 'admin' ? 1 : Math.min(100, Math.max(0, Math.floor(+b.uses))) || (+b.uses === 0 ? 0 : 1);
  const r = await one(`INSERT INTO invites(token,role,lang,note,created_by,expires_at,max_uses) VALUES($1,$2,$3,$4,$5, now() + ($6 || ' days')::interval, $7) RETURNING *`,
    [crypto.randomBytes(18).toString('base64url'), role, ['ar', 'tr', 'en'].includes(b.lang) ? b.lang : 'ar', String(b.note || '').slice(0, 80), req.user.id, String(days), uses]);
  res.json({ ...r, url: `${baseUrl(req)}/#join?t=${r.token}` });
}));
app.delete('/api/invites/:token', wrap(async (req, res) => { adminOnly(req); await q('UPDATE invites SET expires_at=now() WHERE token=$1', [req.params.token]); res.json({ ok: true }); }));

// ---------- saved reports (managers): a frozen copy of the report at the moment it was saved ----------
const adminOnly = (req) => { if (req.user.role !== 'admin') throw Object.assign(new Error('للمدير فقط'), { status: 403 }); };
app.get('/api/reports', wrap(async (req, res) => { adminOnly(req); res.json(await all('SELECT id,name,note,meta,created_by,created_at FROM saved_reports ORDER BY id DESC LIMIT 500')); }));
app.get('/api/reports/:id', wrap(async (req, res) => {
  adminOnly(req);
  const r = await one('SELECT * FROM saved_reports WHERE id=$1', [req.params.id]);
  if (!r) return res.status(404).json({ error: 'التقرير غير موجود' });
  res.json(r);
}));
app.post('/api/reports', wrap(async (req, res) => {
  adminOnly(req);
  const b = req.body || {};
  const name = String(b.name || '').trim().slice(0, 120);
  if (!name) return res.status(400).json({ error: 'اكتب اسم التقرير' });
  const data = { leads: Array.isArray(b.data?.leads) ? b.data.leads : [], tasks: Array.isArray(b.data?.tasks) ? b.data.tasks : [] };
  const r = await one('INSERT INTO saved_reports(name,note,meta,data,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id,name,created_at',
    [name, String(b.note || '').slice(0, 500), JSON.stringify(b.meta || {}), JSON.stringify(data), req.user.id]);
  res.json(r);
}));
app.delete('/api/reports/:id', wrap(async (req, res) => { adminOnly(req); await q('DELETE FROM saved_reports WHERE id=$1', [req.params.id]); res.json({ ok: true }); }));

// ---------- WhatsApp ----------
app.get('/api/wa', wrap(async (req, res) => {
  const ids = req.user.role === 'admin' ? (await all('SELECT id FROM users WHERE active')).map((u) => u.id) : [req.user.id];
  res.json(wa.allStatus(ids));
}));
const waTarget = (req) => (req.user.role === 'admin' && req.body.uid ? +req.body.uid : req.user.id);
app.post('/api/wa/connect', wrap(async (req, res) => res.json(await wa.connect(waTarget(req)))));
const waOwner = (req, v) => (req.user.role === 'admin' && v ? +v : req.user.id);
app.get('/api/wa/history', wrap(async (req, res) => res.json(await wa.historyList(waOwner(req, req.query.uid)))));
app.post('/api/wa/history/import', wrap(async (req, res) => {
  const jids = (req.body.jids || []).map(String).slice(0, 500);
  res.json({ leads: await wa.historyImport(waOwner(req, req.body.uid), jids, req.user.id) });
}));
app.post('/api/wa/history/hide', wrap(async (req, res) => {
  await wa.historyHide(waOwner(req, req.body.uid), (req.body.jids || []).map(String), req.body.hidden !== false);
  res.json({ ok: true });
}));
// disconnecting a number is for managers only; reps can link their own number but not unlink it
app.post('/api/wa/logout', wrap(async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'فصل الرقم من صلاحية المدير فقط' });
  const uid = waTarget(req);
  await wa.logout(uid);
  const u = await one('SELECT name FROM users WHERE id=$1', [uid]);
  console.log('wa logout', uid, 'by', req.user.id);
  for (const a of await all("SELECT id FROM users WHERE role='admin' AND active AND id<>$1", [req.user.id])) await notify(a.id, 'wa', `فصل ${req.user.name} رقم واتساب ${u?.name || ''}`);
  res.json({ ok: true });
}));

// ---------- Facebook ----------
app.post('/api/fb/connect', admin, wrap(async (req, res) => {
  const s = await getSettings();
  const pageId = String(req.body.pageId || s.fb.pageId || '').trim();
  const token = String(req.body.token || '').trim() || s.fb.token;
  if (!pageId || !token) return res.status(400).json({ error: 'اكتب Page ID والرمز المميز (Token)' });
  const r = await fb.testConnection(pageId, token);
  const since = req.body.backfillDays ? Math.floor(Date.now() / 1000) - (+req.body.backfillDays) * 86400 : (s.fb.since || Math.floor(Date.now() / 1000) - 3600);
  await setSetting('fb', { ...s.fb, pageId, token, enabled: true, pageName: r.page.name, since, lastError: null });
  fb.poll().catch(console.error);
  res.json({ page: r.page, forms: r.forms });
}));
app.post('/api/fb/disable', admin, wrap(async (req, res) => {
  const s = await getSettings();
  await setSetting('fb', { ...s.fb, enabled: false });
  res.json({ ok: true });
}));
app.post('/api/fb/poll', admin, wrap(async (req, res) => { await fb.poll(); res.json(publicSettings(await getSettings()).fb); }));
// ---------- Meta ads: Conversions API (lead quality back to Meta) and ad spend ----------
app.get('/api/meta', admin, wrap(async (req, res) => res.json({ conf: meta.publicConf(await meta.conf()), events: await meta.recentEvents(), stats: await meta.stats() })));
app.put('/api/meta', admin, wrap(async (req, res) => res.json({ conf: await meta.save(req.body || {}) })));
app.post('/api/meta/test', admin, wrap(async (req, res) => {
  const m = await meta.conf();
  if (!m.token || !m.datasetId) return res.status(400).json({ error: 'أدخل رمز الوصول ورقم مجموعة البيانات (Dataset) أولاً' });
  try { res.json(await meta.test(m)); } catch (e) { res.status(400).json({ error: e.message }); }
}));
app.get('/api/meta/spend', admin, wrap(async (req, res) => {
  const d = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x || '') ? x : null;
  const until = d(req.query.until) || new Date().toISOString().slice(0, 10);
  const since = d(req.query.since) || new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10);
  try { res.json(await meta.spendReport({ since, until, level: req.query.level })); } catch (e) { res.status(400).json({ error: e.message }); }
}));
app.get('/api/fb/forms', admin, wrap(async (req, res) => {
  const s = await getSettings();
  if (!s.fb.token) return res.json({ forms: [] });
  res.json(await fb.testConnection(s.fb.pageId, s.fb.token));
}));

// "Continue with Facebook": OAuth -> list pages -> pick one. Pages + tokens wait in memory for 15 minutes.
const fbPending = new Map();
app.get('/api/fb/oauth/start', admin, (req, res) => {
  if (!fb.oauthReady()) return res.status(400).send('FB_APP_ID / FB_APP_SECRET غير مسجلين في Railway');
  const state = crypto.randomBytes(16).toString('hex');
  fbPending.set('state:' + state, { uid: req.user.id, at: Date.now() });
  res.redirect(fb.loginUrl(baseUrl(req) + '/api/fb/oauth/callback', state));
});
app.get('/api/fb/oauth/callback', admin, wrap(async (req, res) => {
  const st = fbPending.get('state:' + req.query.state);
  fbPending.delete('state:' + req.query.state);
  if (!st || st.uid !== req.user.id || Date.now() - st.at > 15 * 60000) return res.redirect('/#integrations?fb=expired');
  if (req.query.error || !req.query.code) return res.redirect('/#integrations?fb=cancel');
  try {
    const r = await fb.exchangeCode(String(req.query.code), baseUrl(req) + '/api/fb/oauth/callback');
    fbPending.set('pages:' + req.user.id, { ...r, at: Date.now() });
    res.redirect('/#integrations?fb=pick');
  } catch (e) { res.redirect('/#integrations?fb=error&m=' + encodeURIComponent(e.message.slice(0, 200))); }
}));
app.get('/api/fb/pages', admin, (req, res) => {
  const p = fbPending.get('pages:' + req.user.id);
  if (!p || Date.now() - p.at > 15 * 60000) return res.json({ pages: [] });
  res.json({ user: p.user, pages: p.pages.map(({ token, ...x }) => x) });
});
app.post('/api/fb/pick', admin, wrap(async (req, res) => {
  const p = fbPending.get('pages:' + req.user.id);
  const page = p?.pages.find((x) => x.id === String(req.body.pageId));
  if (!page) return res.status(400).json({ error: 'سجّل الدخول إلى فيسبوك مرة أخرى' });
  const s = await getSettings();
  const since = req.body.backfillDays ? Math.floor(Date.now() / 1000) - (+req.body.backfillDays) * 86400 : Math.floor(Date.now() / 1000) - 3600;
  await setSetting('fb', { ...s.fb, pageId: page.id, token: page.token, enabled: true, pageName: page.name, pagePic: page.pic, connectedBy: p.user?.name, connectedAt: new Date().toISOString(), since, lastError: null, via: 'oauth' });
  const sub = await fb.subscribe(page.id, page.token, baseUrl(req) + '/webhooks/fb');
  await setSetting('fb', { ...(await getSettings()).fb, subscribed: sub });
  fbPending.delete('pages:' + req.user.id);
  fb.poll().catch(console.error);
  const forms = await fb.listForms().catch(() => ({ forms: [] }));
  res.json({ ok: true, sub, forms: forms.forms });
}));
app.post('/api/fb/resubscribe', admin, wrap(async (req, res) => {
  const s = await getSettings();
  if (!s.fb.token) return res.status(400).json({ error: 'لا توجد صفحة مرتبطة' });
  const sub = await fb.subscribe(s.fb.pageId, s.fb.token, baseUrl(req) + '/webhooks/fb');
  await setSetting('fb', { ...s.fb, subscribed: sub });
  res.json(sub);
}));
app.get('/api/fb/forms2', admin, wrap(async (req, res) => res.json(await fb.listForms())));
app.put('/api/fb/forms/:id/map', admin, wrap(async (req, res) => {
  const s = await getSettings();
  const forms = { ...(s.fbForms || {}) };
  if (!forms[req.params.id]) return res.status(404).json({ error: 'النموذج غير موجود' });
  forms[req.params.id] = { ...forms[req.params.id], map: { ...(forms[req.params.id].map || {}), ...(req.body.map || {}) } };
  await setSetting('fbForms', forms);
  res.json({ ok: true });
}));

// Meta webhook (optional; polling works without it)
app.get('/webhooks/fb', (req, res) => {
  if (req.query['hub.verify_token'] && req.query['hub.verify_token'] === fb.verifyToken()) return res.send(req.query['hub.challenge']);
  res.sendStatus(403);
});
app.post('/webhooks/fb', (req, res) => {
  if (!fb.checkSignature(req.rawBody, req.get('x-hub-signature-256'))) return res.sendStatus(401);
  res.sendStatus(200);
  fb.handleWebhook(req.body).catch(console.error);
});

app.get('/healthz', (req, res) => res.json({ ok: true }));
app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: 0 }));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

// ---------- background jobs ----------
async function reminders() {
  const due = await all(`UPDATE tasks t SET reminded=true FROM leads l WHERE l.id=t.lead_id AND NOT t.done AND NOT t.reminded AND t.due_at <= now()
    RETURNING t.id, t.text, t.assignee, t.lead_id, l.name AS lead_name, l.agent_id`);
  for (const t of due) await notify(t.assignee || t.agent_id, 'task', `تذكير: ${t.text} (${t.lead_name})`, t.lead_id, null, t.id);
}
async function slaCheck() {
  const s = await getSettings();
  const late = await all(`UPDATE leads SET sla_notified=true WHERE last_msg_dir='in' AND NOT sla_notified AND NOT (stage = ANY($2))
    AND last_in_at < now() - ($1 || ' minutes')::interval AND (last_call_at IS NULL OR last_call_at < last_in_at) RETURNING id, name, agent_id`, [String(s.sla || 15), closedIds(s)]);
  for (const l of late) {
    await notify(l.agent_id, 'sla', `${l.name} بانتظار الرد منذ أكثر من ${s.sla} دقيقة`, l.id);
    emitLead(l);
  }
}

// 3 attempts + 48h with no reply from the customer -> tell the admins; they decide whether to reassign
async function escalate() {
  const s = await getSettings();
  const rows = await all(`UPDATE leads SET escalated=true WHERE NOT escalated AND attempts>=3 AND NOT (stage = ANY($1))
    AND last_attempt_at < now() - interval '48 hours' AND (last_in_at IS NULL OR last_in_at < last_attempt_at) AND (last_call_at IS NULL OR last_call_at < last_attempt_at)
    RETURNING id, name, agent_id`, [closedIds(s)]);
  if (!rows.length) return;
  const admins = await all(`SELECT id FROM users WHERE role='admin' AND active`);
  for (const l of rows) {
    const ag = await one('SELECT name FROM users WHERE id=$1', [l.agent_id]);
    for (const a of admins) await notify(a.id, 'escalate', `${l.name}: 3 محاولات دون رد منذ 48 ساعة (${ag?.name || 'غير موزّع'}). هل تريد تحويله إلى مندوب آخر؟`, l.id);
    await log(l.id, 'تم إرسال تنبيه للمدير: 3 محاولات دون رد منذ 48 ساعة');
  }
}

async function main() {
  await migrate();
  if (process.env.SEED_DEMO === '1') demo.seedDemo().then((n) => n && console.log('demo leads added:', n)).catch(console.error);
  const count = await one('SELECT count(*)::int c FROM users');
  if (!count.c) {
    const email = process.env.ADMIN_EMAIL, pass = process.env.ADMIN_PASSWORD;
    if (email && pass) {
      await q('INSERT INTO users(name,email,pass,role,in_pool) VALUES($1,lower($2),$3,$4,false)', [process.env.ADMIN_NAME || 'Admin', email, await bcrypt.hash(pass, 10), 'admin']);
      console.log('Created admin user', email);
    } else console.warn('No users. Set ADMIN_EMAIL and ADMIN_PASSWORD to create the first admin.');
  }
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log('CRM listening on', port));
  wa.bootAll();
  prSetup().catch((e) => console.error('pr setup', e.message));
  setInterval(() => prSetup().catch((e) => console.error('pr setup', e.message)), 10 * 60000);
  setInterval(() => reminders().catch(console.error), 30000);
  setInterval(() => slaCheck().catch(console.error), 60000);
  setInterval(() => fb.poll().catch(console.error), 60000);
  setInterval(() => escalate().catch(console.error), 10 * 60000);
}
main().catch((e) => { console.error(e); process.exit(1); });
