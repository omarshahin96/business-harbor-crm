// Outgoing webhooks: tell other apps (Zapier, Make, a website, a sheet) when something happens in the CRM.
// Every POST is signed: X-BH-Signature = hex HMAC-SHA256 of the raw body with the hook's secret.
import crypto from 'node:crypto';
import { all, q, one } from './db.js';

export const EVENTS = {
  'lead.created': 'عميل جديد',
  'lead.updated': 'تعديل بيانات عميل',
  'lead.stage_changed': 'تغيير المرحلة',
  'lead.won': 'تم التعاقد',
  'lead.lost': 'خسارة / غير صالح',
  'lead.assigned': 'تحويل إلى مندوب',
  'note.created': 'ملاحظة جديدة',
  'task.created': 'مهمة جديدة',
  'task.done': 'تم إنشاء مهمة',
};

export async function leadPayload(id) {
  const l = await one(`SELECT l.*, u.name AS agent_name, u.email AS agent_email FROM leads l LEFT JOIN users u ON u.id=l.agent_id WHERE l.id=$1`, [id]);
  if (!l) return null;
  return {
    id: l.id, name: l.name, phone: l.phone ? '+' + l.phone : null, email: l.email, source: l.src, stage: l.stage,
    campaign: l.campaign, adset: l.adset, ad: l.ad, form: l.form, value: Number(l.value) || 0, tags: l.tags,
    custom_fields: l.cf, form_answers: l.answers, close_reason: l.close_reason,
    agent: l.agent_id ? { id: l.agent_id, name: l.agent_name, email: l.agent_email } : null,
    created_at: l.created_at, won_at: l.won_at, lost_at: l.lost_at,
  };
}

async function deliver(h, body) {
  const sig = crypto.createHmac('sha256', h.secret).update(body).digest('hex');
  let status;
  try {
    const r = await fetch(h.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-BH-Signature': sig, 'User-Agent': 'BusinessHarbor-CRM' }, body, signal: AbortSignal.timeout(10000) });
    status = String(r.status);
  } catch (e) { status = 'خطأ: ' + (e.cause?.code || e.message).slice(0, 80); }
  await q('UPDATE webhooks SET last_status=$2, last_at=now() WHERE id=$1', [h.id, status]);
  return status;
}

export async function fire(event, data) {
  try {
    const hooks = await all('SELECT * FROM webhooks WHERE active AND $1 = ANY(events)', [event]);
    if (!hooks.length) return;
    if (data?.lead_id && !data.lead) data.lead = await leadPayload(data.lead_id);
    const body = JSON.stringify({ event, at: new Date().toISOString(), data });
    for (const h of hooks) deliver(h, body).catch(() => {});
  } catch (e) { console.error('webhook', e.message); }
}

export async function test(id) {
  const h = await one('SELECT * FROM webhooks WHERE id=$1', [id]);
  if (!h) return null;
  return deliver(h, JSON.stringify({ event: 'test', at: new Date().toISOString(), data: { message: 'تجربة من مرسى الأعمال CRM' } }));
}
