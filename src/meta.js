// Meta (Facebook) ads: lead quality back to Meta, and ad spend into the CRM.
// 1) Conversions API for CRM: when a lead reaches a stage the manager mapped (e.g. Interested -> "Qualified Lead",
//    Won -> "Converted"), the event goes to the Meta dataset (pixel) so campaigns can optimise for leads that convert.
//    Matched by the Lead Ads lead id when there is one, plus the hashed phone and email.
// 2) Spend: the ad account's spend per campaign / ad set / ad, joined with the CRM's leads, stages and contract value.
import crypto from 'node:crypto';
import { q, one, all, getSettings, setSetting } from './db.js';

const G = process.env.META_GRAPH || 'https://graph.facebook.com/v22.0';
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// lead stages, plus 'won' which fires when the lead's deal is won on the deal board
export const DEFAULT_EVENTS = { important: 'Qualified Lead', won: 'Converted', junk: 'Disqualified Lead' };

export async function graph(method, path, token, params = {}) {
  const u = new URL(G + path);
  let init = {};
  if (method === 'GET') { for (const [k, v] of Object.entries(params)) u.searchParams.set(k, typeof v === 'string' ? v : JSON.stringify(v)); u.searchParams.set('access_token', token); }
  else { const body = new URLSearchParams(); for (const [k, v] of Object.entries(params)) body.set(k, typeof v === 'string' ? v : JSON.stringify(v)); body.set('access_token', token); init = { method, body }; }
  const r = await fetch(u, init);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error?.error_user_msg || j.error?.message || `Graph ${r.status}`);
  return j;
}

export const conf = async () => (await getSettings()).meta || {};
export const publicConf = (m = {}) => ({ ...m, token: m.token ? '••••' : '', events: { ...DEFAULT_EVENTS, ...(m.events || {}) } });

// ---------- Conversions API for CRM ----------
function eventFor(lead, stageId, m) {
  const ph = String(lead.phone || '').replace(/\D/g, '');
  const em = String(lead.email || '').trim().toLowerCase();
  const user_data = {};
  if (lead.fb_lead_id && /^\d+$/.test(lead.fb_lead_id)) user_data.lead_id = Number(lead.fb_lead_id);
  if (ph.length >= 8) user_data.ph = [sha(ph)];
  if (em.includes('@')) user_data.em = [sha(em)];
  if (!Object.keys(user_data).length) return null;
  const ev = {
    event_name: m.events[stageId], event_time: Math.floor(Date.now() / 1000), action_source: 'system_generated',
    event_id: `bh-${lead.id}-${stageId}`, user_data,
    custom_data: { event_source: 'crm', lead_event_source: 'Business Harbor CRM' },
  };
  const val = Number(lead.value) || 0;
  if (val > 0 && m.currency) { ev.custom_data.value = val; ev.custom_data.currency = m.currency; }
  return ev;
}

export async function sendStage(leadId, stageId) {
  const m0 = await conf();
  if (!m0.enabled || !m0.token || !m0.datasetId) return;
  const m = publicConf(m0); m.token = m0.token;
  if (!m.events[stageId]) return;
  const lead = await one('SELECT id, phone, email, fb_lead_id, value, src FROM leads WHERE id=$1', [leadId]);
  if (!lead) return;
  // once per lead and event
  const seen = await one('INSERT INTO meta_events(lead_id, event) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id', [lead.id, m.events[stageId]]);
  if (!seen) return;
  const ev = eventFor(lead, stageId, m);
  if (!ev) { await q('UPDATE meta_events SET ok=false, error=$2 WHERE id=$1', [seen.id, 'لا يوجد رقم أو بريد أو معرّف ليد للمطابقة']); return; }
  try {
    const params = { data: [ev] };
    if (m.testCode) params.test_event_code = m.testCode;
    const r = await graph('POST', `/${m.datasetId}/events`, m.token, params);
    await q('UPDATE meta_events SET ok=true, error=NULL, matched=$2 WHERE id=$1', [seen.id, !!r.events_received]);
  } catch (e) {
    await q('UPDATE meta_events SET ok=false, error=$2 WHERE id=$1', [seen.id, e.message.slice(0, 300)]);
    console.log('meta capi failed', e.message);
  }
}

export async function recentEvents() {
  return all(`SELECT e.id, e.lead_id, l.name, e.event, e.ok, e.error, e.created_at FROM meta_events e LEFT JOIN leads l ON l.id=e.lead_id ORDER BY e.id DESC LIMIT 15`);
}
export async function stats() {
  return one(`SELECT count(*) FILTER (WHERE ok)::int AS ok, count(*) FILTER (WHERE ok=false)::int AS failed, count(*)::int AS total FROM meta_events WHERE created_at > now() - interval '30 days'`);
}

export async function test(m) {
  // checks the dataset and the token with a test event Meta shows under "Test events" and does not count
  const r = await graph('POST', `/${m.datasetId}/events`, m.token, {
    data: [{ event_name: 'CRM Connection Test', event_time: Math.floor(Date.now() / 1000), action_source: 'system_generated', user_data: { ph: [sha('905000000000')] }, custom_data: { event_source: 'crm', lead_event_source: 'Business Harbor CRM' } }],
    test_event_code: m.testCode || 'TEST0000',
  });
  let account = null;
  if (m.adAccountId) { const a = await graph('GET', `/act_${m.adAccountId}`, m.token, { fields: 'name,currency,account_status' }); account = { name: a.name, currency: a.currency }; }
  return { ok: true, received: r.events_received, account };
}

// ---------- spend and return per campaign / ad set / ad ----------
const LEVEL = { campaign: 'campaign_name', adset: 'adset_name', ad: 'ad_name' };
export async function spendReport({ since, until, level = 'campaign' }) {
  const m = await conf();
  if (!m.token || !m.adAccountId) throw new Error('أدخل رمز الوصول ورقم الحساب الإعلاني أولاً');
  const lv = LEVEL[level] ? level : 'campaign';
  const rows = [];
  let next = null;
  let page = await graph('GET', `/act_${m.adAccountId}/insights`, m.token, {
    level: lv, fields: 'campaign_name,adset_name,ad_name,spend,impressions,clicks', time_range: { since, until }, limit: '500',
  });
  for (;;) {
    rows.push(...(page.data || []));
    next = page.paging?.next; if (!next || rows.length > 5000) break;
    page = await (await fetch(next)).json();
    if (page.error) throw new Error(page.error.message);
  }
  const s = await getSettings();
  const kind = Object.fromEntries(s.stages.map((x) => [x.id, x.k || 'open']));
  const order = s.stages.map((x) => x.id);
  const qIdx = order.indexOf(m.qualifiedStage || 'important');
  const col = lv === 'campaign' ? 'campaign' : lv;
  const leads = await all(`SELECT ${col} AS k, stage, reached, won_at, value::float AS value FROM leads WHERE ${col} IS NOT NULL AND created_at >= $1::date AND created_at < ($2::date + 1)`, [since, until]);
  const by = new Map();
  const get = (k) => { if (!by.has(k)) by.set(k, { name: k, spend: 0, impressions: 0, clicks: 0, leads: 0, qualified: 0, won: 0, junk: 0, value: 0 }); return by.get(k); };
  for (const r of rows) { const g = get(r[LEVEL[lv]] || '—'); g.spend += Number(r.spend) || 0; g.impressions += Number(r.impressions) || 0; g.clicks += Number(r.clicks) || 0; }
  for (const l of leads) {
    const g = get(l.k); g.leads++;
    const reached = Object.keys(l.reached || {}).concat(l.stage);
    if (qIdx >= 0 && reached.some((id) => { const i = order.indexOf(id); return i >= qIdx && kind[id] !== 'lost' && kind[id] !== 'junk'; })) g.qualified++;
    if (kind[l.stage] === 'won' || l.won_at) { g.won++; g.value += Number(l.value) || 0; }
    if (kind[l.stage] === 'junk') g.junk++;
  }
  const list = [...by.values()].map((g) => ({ ...g, cpl: g.leads && g.spend ? g.spend / g.leads : null, cpq: g.qualified && g.spend ? g.spend / g.qualified : null, cpw: g.won && g.spend ? g.spend / g.won : null, roas: g.spend ? g.value / g.spend : null }))
    .sort((a, b) => b.spend - a.spend || b.leads - a.leads);
  const tot = list.reduce((t, g) => { for (const k of ['spend', 'impressions', 'clicks', 'leads', 'qualified', 'won', 'junk', 'value']) t[k] += g[k]; return t; }, { spend: 0, impressions: 0, clicks: 0, leads: 0, qualified: 0, won: 0, junk: 0, value: 0 });
  // ratios only over rows that have spend, so leads that matched no ad do not make the account look cheaper
  const paid = list.filter((g) => g.spend > 0), sum = (k) => paid.reduce((t, g) => t + g[k], 0);
  const P = { leads: sum('leads'), qualified: sum('qualified'), won: sum('won'), value: sum('value') };
  Object.assign(tot, { paid: P, cpl: P.leads ? tot.spend / P.leads : null, cpq: P.qualified ? tot.spend / P.qualified : null, cpw: P.won ? tot.spend / P.won : null, roas: tot.spend ? P.value / tot.spend : null });
  return { level: lv, since, until, qualified_stage: m.qualifiedStage || 'important', currency: m.accountCurrency || m.currency || '', rows: list, total: tot };
}

export async function save(body) {
  const cur = await conf();
  const next = { ...cur };
  for (const k of ['datasetId', 'adAccountId', 'currency', 'testCode', 'qualifiedStage']) if (k in body) next[k] = String(body[k] || '').trim().replace(/^act_/, '');
  if (body.token && body.token !== '••••') next.token = String(body.token).trim();
  if ('enabled' in body) next.enabled = !!body.enabled;
  if (body.events && typeof body.events === 'object') next.events = Object.fromEntries(Object.entries(body.events).map(([k, v]) => [k, String(v || '').trim()]));
  if (next.token && next.adAccountId) try { const a = await graph('GET', `/act_${next.adAccountId}`, next.token, { fields: 'currency' }); next.accountCurrency = a.currency; if (!next.currency) next.currency = a.currency; } catch { /* checked by the test button */ }
  await setSetting('meta', next);
  return publicConf(next);
}
