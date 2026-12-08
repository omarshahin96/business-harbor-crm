// Facebook Lead Ads.
// Connect: "Continue with Facebook" (OAuth) -> pick a page -> the page's never-expiring token is stored, the page is
// subscribed to the app's leadgen webhook (leads arrive in seconds) and polling every minute stays on as a safety net.
// A pasted Page token still works as a fallback.
// Every form has a question -> field map. A question nobody mapped yet marks the form "needs mapping"; its answers are
// still kept on the lead (answers), never dropped.
import crypto from 'node:crypto';
import { getSettings, setSetting, one } from './db.js';
import { createLead } from './leads.js';

const V = 'v22.0';
const G = `https://graph.facebook.com/${V}`;
export const APP_ID = () => process.env.FB_APP_ID || '';
const APP_SECRET = () => process.env.FB_APP_SECRET || '';
export const oauthReady = () => !!(APP_ID() && APP_SECRET());
export const verifyToken = () => process.env.FB_VERIFY_TOKEN || crypto.createHmac('sha256', process.env.SESSION_SECRET || 'dev-secret-change-me').update('fb-verify').digest('hex').slice(0, 32);
export const SCOPES = ['pages_show_list', 'pages_read_engagement', 'pages_manage_metadata', 'pages_manage_ads', 'leads_retrieval', 'ads_read', 'business_management'];

async function graph(method, path, token, params = {}) {
  const u = new URL(G + path);
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) (method === 'GET' ? u.searchParams : body).set(k, typeof v === 'string' ? v : JSON.stringify(v));
  if (token) (method === 'GET' ? u.searchParams : body).set('access_token', token);
  const r = await fetch(u, method === 'GET' ? {} : { method, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error?.error_user_msg || j.error?.message || `Graph ${r.status}`);
  return j;
}
const gget = (path, token, params) => graph('GET', path, token, params);

// ---------- OAuth ----------
export function loginUrl(redirect, state) {
  const u = new URL(`https://www.facebook.com/${V}/dialog/oauth`);
  u.searchParams.set('client_id', APP_ID());
  u.searchParams.set('redirect_uri', redirect);
  u.searchParams.set('state', state);
  u.searchParams.set('scope', SCOPES.join(','));
  u.searchParams.set('response_type', 'code');
  return u.toString();
}
export async function exchangeCode(code, redirect) {
  const short = await gget('/oauth/access_token', null, { client_id: APP_ID(), client_secret: APP_SECRET(), redirect_uri: redirect, code });
  const long = await gget('/oauth/access_token', null, { grant_type: 'fb_exchange_token', client_id: APP_ID(), client_secret: APP_SECRET(), fb_exchange_token: short.access_token });
  const me = await gget('/me', long.access_token, { fields: 'id,name' });
  const pages = [];
  let page = await gget('/me/accounts', long.access_token, { fields: 'id,name,access_token,tasks,picture{url}', limit: '100' });
  for (;;) {
    pages.push(...(page.data || []));
    if (!page.paging?.next) break;
    page = await (await fetch(page.paging.next)).json();
  }
  return { user: me, pages: pages.map((p) => ({ id: p.id, name: p.name, token: p.access_token, pic: p.picture?.data?.url || null, tasks: p.tasks || [] })) };
}

// Make sure Meta pushes new leads to us: app-level webhook (needs the app secret) + page subscription.
export async function subscribe(pageId, pageToken, callbackUrl) {
  const out = { page: false, app: false, errors: [] };
  if (oauthReady() && callbackUrl) {
    try {
      await graph('POST', `/${APP_ID()}/subscriptions`, `${APP_ID()}|${APP_SECRET()}`, { object: 'page', callback_url: callbackUrl, fields: 'leadgen', verify_token: verifyToken(), include_values: 'true' });
      out.app = true;
    } catch (e) { out.errors.push('webhook التطبيق: ' + e.message); }
  }
  try {
    await graph('POST', `/${pageId}/subscribed_apps`, pageToken, { subscribed_fields: 'leadgen' });
    out.page = true;
  } catch (e) { out.errors.push('اشتراك الصفحة: ' + e.message); }
  return out;
}

export function checkSignature(raw, header) {
  if (!APP_SECRET()) return true; // can't check without the secret; the lead is fetched from Graph with our token anyway
  if (!raw || !header?.startsWith('sha256=')) return false;
  const good = crypto.createHmac('sha256', APP_SECRET()).update(raw).digest('hex');
  const got = header.slice(7);
  return got.length === good.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(good));
}

// ---------- forms & mapping ----------
const STD = { full_name: 'name', first_name: 'name', last_name: 'name', phone_number: 'phone', phone: 'phone', email: 'email', work_email: 'email', work_phone_number: 'phone' };
export const needsMapping = (f) => (f.questions || []).some((x) => !STD[x.key] && !f.map?.[x.key]);

export async function listForms(withQuestions = true) {
  const s = await getSettings();
  const fb = s.fb || {};
  if (!fb.token || !fb.pageId) return { page: null, forms: [] };
  const page = await gget(`/${fb.pageId}`, fb.token, { fields: 'id,name' });
  const r = await gget(`/${fb.pageId}/leadgen_forms`, fb.token, { fields: `id,name,status,leads_count,created_time${withQuestions ? ',questions' : ''}`, limit: '100' });
  const store = { ...(s.fbForms || {}) };
  const legacy = Object.fromEntries((s.fields || []).filter((f) => f.q).map((f) => [f.q, 'cf:' + f.id]));
  for (const f of r.data || []) {
    const prev = store[f.id] || {};
    const questions = (f.questions || prev.questions || []).map((x) => ({ key: x.key, label: x.label || x.key, type: x.type || 'CUSTOM', options: (x.options || []).map((o) => o.value || o.key) }));
    const map = { ...(prev.map || {}) };
    for (const x of questions) if (!map[x.key] && legacy[x.key]) map[x.key] = legacy[x.key];
    store[f.id] = { name: f.name, status: f.status, leads: f.leads_count ?? prev.leads ?? null, questions, map, created: f.created_time };
  }
  await setSetting('fbForms', store);
  return { page, forms: Object.entries(store).filter(([id]) => (r.data || []).some((f) => f.id === id)).map(([id, f]) => ({ id, ...f, needs: needsMapping(f) })) };
}

export async function testConnection(pageId, token) {
  const page = await gget(`/${pageId}`, token, { fields: 'id,name' });
  const forms = await gget(`/${pageId}/leadgen_forms`, token, { fields: 'id,name,status,leads_count', limit: '100' });
  return { page, forms: forms.data || [] };
}

function mapLead(raw, formName, s) {
  const conf = (s.fbForms || {})[raw.form_id] || {};
  const map = conf.map || {};
  const legacy = Object.fromEntries((s.fields || []).filter((f) => f.q).map((f) => [f.q, 'cf:' + f.id]));
  const data = {};
  for (const f of raw.field_data || []) data[f.name] = (f.values || []).join(', ');
  const target = (k) => map[k] || STD[k] || legacy[k] || '';
  const out = { cf: {}, notes: [] };
  const nameParts = [];
  for (const [k, v] of Object.entries(data)) {
    const t = target(k);
    if (t === 'name') nameParts.push(v);
    else if (t === 'phone') out.phone = out.phone || v;
    else if (t === 'email') out.email = out.email || v;
    else if (t.startsWith('cf:')) out.cf[t.slice(3)] = v;
    else if (t === 'note') out.notes.push(`${labelOf(conf, k)}: ${v}`);
  }
  const answers = Object.fromEntries(Object.entries(data).filter(([k]) => !['name', 'phone', 'email'].includes(target(k))).map(([k, v]) => [labelOf(conf, k), v]));
  const lines = Object.entries(data).map(([k, v]) => `${labelOf(conf, k)}: ${v}`);
  return {
    name: nameParts.join(' ').trim() || data['الاسم'] || '', phone: out.phone || data['رقم_الهاتف'] || '', email: out.email || '',
    cf: out.cf, src: 'fb', fb_lead_id: raw.id,
    campaign: raw.campaign_name || null, adset: raw.adset_name || null, ad: raw.ad_name || null, form: formName || conf.name || raw.form_id,
    createdAt: raw.created_time ? new Date(raw.created_time) : null,
    answers, note: out.notes.length ? out.notes.join('\n') : null,
    firstMessage: 'بيانات نموذج فيسبوك\n' + lines.join('\n'),
  };
}
const labelOf = (conf, k) => (conf.questions || []).find((x) => x.key === k)?.label || k.replace(/_/g, ' ');

const LEAD_FIELDS = 'id,created_time,field_data,ad_id,ad_name,adset_name,campaign_name,form_id';

export async function importLead(raw, formName) {
  const s = await getSettings();
  if (await one('SELECT 1 FROM leads WHERE fb_lead_id=$1', [raw.id])) return null;
  return createLead(mapLead(raw, formName, s));
}

let running = false;
export async function poll() {
  if (running) return;
  running = true;
  try {
    const s = await getSettings();
    const fb = s.fb || {};
    if (!fb.enabled || !fb.pageId || !fb.token) return;
    const since = fb.since || Math.floor(Date.now() / 1000) - 86400;
    const started = Math.floor(Date.now() / 1000);
    let created = 0;
    try {
      const forms = await gget(`/${fb.pageId}/leadgen_forms`, fb.token, { fields: 'id,name,status', limit: '100' });
      for (const form of forms.data || []) {
        let page = await gget(`/${form.id}/leads`, fb.token, {
          fields: LEAD_FIELDS, limit: '100',
          filtering: [{ field: 'time_created', operator: 'GREATER_THAN', value: since - 120 }],
        });
        for (;;) {
          for (const raw of page.data || []) if (await importLead(raw, form.name)) created++;
          if (!page.paging?.next) break;
          const r = await fetch(page.paging.next);
          page = await r.json();
          if (page.error) break;
        }
      }
      fb.since = started;
      fb.lastPoll = new Date().toISOString();
      fb.lastError = null;
      if (created) fb.lastImport = { at: fb.lastPoll, count: created };
    } catch (e) {
      fb.lastError = e.message;
      fb.lastPoll = new Date().toISOString();
    }
    const cur = (await getSettings()).fb || {};
    await setSetting('fb', { ...cur, since: fb.since, lastPoll: fb.lastPoll, lastError: fb.lastError, lastImport: fb.lastImport });
  } finally {
    running = false;
  }
}

// Webhook payload (object=page, field=leadgen): fetch each lead by id.
export async function handleWebhook(body) {
  const s = await getSettings();
  const fb = s.fb || {};
  if (!fb.token) return;
  for (const e of body.entry || []) {
    for (const c of e.changes || []) {
      if (c.field !== 'leadgen' || !c.value?.leadgen_id) continue;
      try {
        const raw = await gget(`/${c.value.leadgen_id}`, fb.token, { fields: LEAD_FIELDS });
        let formName = (s.fbForms || {})[raw.form_id]?.name || null;
        if (!formName) try { formName = (await gget(`/${raw.form_id}`, fb.token, { fields: 'name' })).name; } catch {}
        await importLead(raw, formName);
        const cur = (await getSettings()).fb || {};
        await setSetting('fb', { ...cur, lastWebhook: new Date().toISOString() });
      } catch (err) { console.error('fb webhook lead', err.message); }
    }
  }
}
