// Facebook Lead Ads: poll the page's lead forms with a page access token (plus optional webhook).
import { getSettings, setSetting, one } from './db.js';
import { createLead } from './leads.js';

const G = 'https://graph.facebook.com/v22.0';

async function gget(path, token, params = {}) {
  const u = new URL(G + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  u.searchParams.set('access_token', token);
  const r = await fetch(u);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error?.message || `Graph ${r.status}`);
  return j;
}

export async function testConnection(pageId, token) {
  const page = await gget(`/${pageId}`, token, { fields: 'id,name' });
  const forms = await gget(`/${pageId}/leadgen_forms`, token, { fields: 'id,name,status,leads_count', limit: '100' });
  return { page, forms: forms.data || [] };
}

function mapLead(raw, formName, fields) {
  const data = {};
  for (const f of raw.field_data || []) data[f.name] = (f.values || []).join(', ');
  const name = data.full_name || [data.first_name, data.last_name].filter(Boolean).join(' ') || data['الاسم'] || '';
  const phone = data.phone_number || data.phone || data['رقم_الهاتف'] || '';
  const email = data.email || '';
  const cf = {};
  const used = new Set(['full_name', 'first_name', 'last_name', 'phone_number', 'phone', 'email']);
  for (const f of fields) if (f.q && data[f.q] != null) { cf[f.id] = data[f.q]; used.add(f.q); }
  const lines = Object.entries(data).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`);
  return {
    name, phone, email, cf, src: 'fb', fb_lead_id: raw.id,
    campaign: raw.campaign_name || null, adset: raw.adset_name || null, ad: raw.ad_name || null, form: formName || raw.form_id,
    createdAt: raw.created_time ? new Date(raw.created_time) : null,
    answers: Object.fromEntries(Object.entries(data).filter(([k]) => !used.has(k) || !['full_name', 'first_name', 'last_name', 'phone_number', 'phone', 'email'].includes(k))),
    firstMessage: 'بيانات فورم فيسبوك\n' + lines.join('\n'),
  };
}

const LEAD_FIELDS = 'id,created_time,field_data,ad_id,ad_name,adset_name,campaign_name,form_id';

export async function importLead(raw, formName) {
  const s = await getSettings();
  if (await one('SELECT 1 FROM leads WHERE fb_lead_id=$1', [raw.id])) return null;
  return createLead(mapLead(raw, formName, s.fields || []));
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
    await setSetting('fb', fb);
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
        let formName = null;
        try { formName = (await gget(`/${raw.form_id}`, fb.token, { fields: 'name' })).name; } catch {}
        await importLead(raw, formName);
      } catch (err) { console.error('fb webhook lead', err.message); }
    }
  }
}
