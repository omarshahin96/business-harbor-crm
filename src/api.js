// Public REST API (v1) for the website, landing pages, Zapier/Make, other systems.
// Auth: "Authorization: Bearer bh_live_..." (or X-API-Key). Keys are created in Settings -> API and stored hashed.
import crypto from 'node:crypto';
import express from 'express';
import { q, one, all, getSettings, normPhone } from './db.js';
import { createLead, changeStage, assignLead, notify } from './leads.js';
import { leadPayload, fire } from './hooks.js';
import { emitLead } from './bus.js';
import { log } from './db.js';

export const hashKey = (k) => crypto.createHash('sha256').update(k).digest('hex');
export function newKey() { const k = 'bh_live_' + crypto.randomBytes(24).toString('base64url'); return { key: k, prefix: k.slice(0, 12), hash: hashKey(k) }; }

const r = express.Router();
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => res.status(e.status || 500).json({ error: e.message || 'error' }));
const err = (status, msg) => Object.assign(new Error(msg), { status });

// simple per-key rate limit: 120 requests a minute
const hits = new Map();
r.use((req, res, next) => (async () => {
  const h = req.headers.authorization || '';
  const key = h.startsWith('Bearer ') ? h.slice(7).trim() : String(req.headers['x-api-key'] || '').trim();
  if (!key) throw err(401, 'Missing API key. Send "Authorization: Bearer <key>".');
  const k = await one('SELECT * FROM api_keys WHERE hash=$1 AND NOT revoked', [hashKey(key)]);
  if (!k) throw err(401, 'Invalid or revoked API key.');
  const now = Date.now(), w = hits.get(k.id) || { t: now, n: 0 };
  if (now - w.t > 60000) { w.t = now; w.n = 0; }
  if (++w.n > 120) throw err(429, 'Rate limit: 120 requests per minute.');
  hits.set(k.id, w);
  q('UPDATE api_keys SET last_used_at=now() WHERE id=$1', [k.id]).catch(() => {});
  req.key = k;
  next();
})().catch((e) => res.status(e.status || 500).json({ error: e.message })));

// fields can be sent by field id or by its Arabic/English name
async function mapFields(input) {
  const s = await getSettings();
  const cf = {};
  for (const [k, v] of Object.entries(input || {})) {
    const f = s.fields.find((x) => x.id === k || x.n === k || x.q === k);
    if (f) cf[f.id] = f.t === 'multi' && Array.isArray(v) ? v.join('، ') : v;
  }
  return cf;
}
const userByEmail = (e) => (e ? one('SELECT * FROM users WHERE lower(email)=lower($1) AND active', [String(e)]) : null);
async function getLead(id) { const l = await one('SELECT * FROM leads WHERE id=$1', [+id || 0]); if (!l) throw err(404, 'Lead not found'); return l; }

r.get('/me', (req, res) => res.json({ ok: true, key: req.key.name }));
r.get('/stages', wrap(async (req, res) => { const s = await getSettings(); res.json(s.stages.map((x) => ({ id: x.id, name: x.n, name_en: x.en, type: x.k || 'open' }))); }));
r.get('/fields', wrap(async (req, res) => { const s = await getSettings(); res.json(s.fields.map((f) => ({ id: f.id, name: f.n, type: f.t, options: f.o || [] }))); }));
r.get('/users', wrap(async (req, res) => res.json(await all('SELECT id,name,email,role FROM users WHERE active ORDER BY id'))));

r.post('/leads', wrap(async (req, res) => {
  const b = req.body || {};
  if (!b.phone && !b.email && !b.name) throw err(400, 'Send at least one of: name, phone, email');
  const agent = await userByEmail(b.agent_email);
  const l = await createLead({
    name: b.name, phone: b.phone, email: b.email, src: 'api', campaign: b.campaign || b.utm_campaign, adset: b.adset || b.utm_content, ad: b.ad || b.utm_term,
    form: b.form || b.source || null, cf: await mapFields(b.fields), answers: b.answers || {}, tags: b.tags, value: b.value, stage: b.stage,
    agentId: agent?.id || null, note: b.note || null,
  }, { dedupe: b.dedupe !== false });
  res.status(l.merged ? 200 : 201).json({ id: l.id, merged: !!l.merged, lead: await leadPayload(l.id) });
}));

r.get('/leads', wrap(async (req, res) => {
  const w = [], v = [];
  const add = (sql, val) => { v.push(val); w.push(sql.replace('?', '$' + v.length)); };
  const qy = req.query;
  if (qy.stage) add('stage = ?', String(qy.stage));
  if (qy.phone) add(`right(phone,9) = right(?,9)`, normPhone(qy.phone));
  if (qy.email) add('lower(email) = lower(?)', String(qy.email));
  if (qy.created_since) add('created_at >= ?', new Date(qy.created_since));
  if (qy.updated_since) add('updated_at >= ?', new Date(qy.updated_since));
  const limit = Math.min(200, +qy.limit || 50), offset = +qy.offset || 0;
  const rows = await all(`SELECT id FROM leads ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY id DESC LIMIT ${limit} OFFSET ${offset}`, v);
  res.json({ data: await Promise.all(rows.map((x) => leadPayload(x.id))), limit, offset });
}));
r.get('/leads/:id', wrap(async (req, res) => { await getLead(req.params.id); res.json(await leadPayload(req.params.id)); }));

r.patch('/leads/:id', wrap(async (req, res) => {
  const l = await getLead(req.params.id);
  const b = req.body || {};
  if (b.stage) await changeStage(l, b.stage, b.close_reason, null, { until: b.postponed_until });
  if (b.agent_email) { const a = await userByEmail(b.agent_email); if (!a) throw err(400, 'agent_email not found'); await assignLead(l, a.id); }
  const sets = [], v = [l.id];
  const set = (c, x) => { v.push(x); sets.push(`${c}=$${v.length}`); };
  if (b.name) set('name', String(b.name));
  if (b.email !== undefined) set('email', b.email || null);
  if (b.value !== undefined) set('value', Number(b.value) || 0);
  if (b.tags || b.add_tags) set('tags', [...new Set([...(b.tags || l.tags || []), ...(b.add_tags || [])].map(String))]);
  if (b.fields) set('cf', JSON.stringify({ ...l.cf, ...(await mapFields(b.fields)) }));
  if (sets.length) { await q(`UPDATE leads SET ${sets.join(',')}, updated_at=now() WHERE id=$1`, v); await log(l.id, 'تم تعديل البيانات عن طريق API'); fire('lead.updated', { lead_id: l.id }); }
  emitLead(await one('SELECT * FROM leads WHERE id=$1', [l.id]));
  res.json(await leadPayload(l.id));
}));

r.post('/leads/:id/notes', wrap(async (req, res) => {
  const l = await getLead(req.params.id);
  const text = String(req.body?.text || '').trim();
  if (!text) throw err(400, 'text is required');
  const m = await one('INSERT INTO messages(lead_id,dir,body) VALUES($1,$2,$3) RETURNING id', [l.id, 'nt', text]);
  emitLead(l);
  res.status(201).json({ id: m.id });
}));

r.post('/leads/:id/tasks', wrap(async (req, res) => {
  const l = await getLead(req.params.id);
  const b = req.body || {};
  const due = new Date(b.due || Date.now() + 3600e3);
  if (!b.text || isNaN(due)) throw err(400, 'text and a valid due date are required');
  const a = (await userByEmail(b.assignee_email)) || (l.agent_id ? { id: l.agent_id } : null);
  const t = await one('INSERT INTO tasks(lead_id,text,due_at,assignee,type,priority,descr) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',
    [l.id, String(b.text), due, a?.id || null, b.type || 'followup', b.priority || 'normal', String(b.description || '')]);
  if (a?.id) await notify(a.id, 'task', `مهمة جديدة (API): ${b.text} (${l.name})`, l.id, null, t.id);
  emitLead(l);
  res.status(201).json({ id: t.id });
}));

export default r;
