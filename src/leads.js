// Lead creation, distribution and notifications shared by WhatsApp, Facebook and manual entry.
import { q, one, all, getSettings, setSetting, log, normPhone, closedIds } from './db.js';
import { emitLead, emitUser } from './bus.js';

function fieldValue(lead, f) {
  if (f.startsWith('cf:')) return String((lead.cf || {})[f.slice(3)] ?? '');
  return String(lead[f] ?? '');
}

export async function pickAgent(lead, s) {
  s = s || (await getSettings());
  let pool = await all('SELECT * FROM users WHERE active AND in_pool ORDER BY id');
  if (!pool.length) return { agent: null, why: 'مافيش بياع متاح في التوزيع' };
  let why = '';
  for (const r of s.routes || []) {
    const val = fieldValue(lead, r.f).toLowerCase();
    const want = String(r.v || '').toLowerCase();
    const hit = r.op === 'contains' ? want && val.includes(want) : val === want;
    if (hit) {
      const p = pool.filter((a) => (r.a || []).includes(a.id));
      if (p.length) { pool = p; why = `قاعدة: ${r.label || r.v}`; break; }
    }
  }
  let agent;
  if (s.method === 'weighted') {
    const tw = pool.reduce((t, a) => t + (a.weight || 1), 0);
    let r = Math.random() * tw;
    agent = pool.find((a) => (r -= a.weight || 1) < 0) || pool[0];
    why = why || 'بالوزن';
  } else if (s.method === 'load') {
    const counts = await all(
      `SELECT agent_id, count(*)::int c FROM leads WHERE NOT (stage = ANY($2)) AND agent_id = ANY($1) GROUP BY agent_id`,
      [pool.map((a) => a.id), closedIds(s)]
    );
    const m = Object.fromEntries(counts.map((c) => [c.agent_id, c.c]));
    agent = pool.slice().sort((a, b) => (m[a.id] || 0) - (m[b.id] || 0))[0];
    why = why || 'الأقل ضغطاً';
  } else {
    agent = pool[(s.rr || 0) % pool.length];
    await setSetting('rr', (s.rr || 0) + 1);
    why = why || 'بالدور';
  }
  return { agent, why };
}

export async function notify(toUser, kind, text, leadId = null, fromUser = null, ref = null) {
  if (!toUser) return;
  const n = await one(
    'INSERT INTO notifs(to_user,from_user,lead_id,kind,text,ref) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',
    [toUser, fromUser, leadId, kind, text, ref]
  );
  emitUser(toUser, 'notif', n);
}

// A notification is a call to action: once the action is done (replied, task closed, lead closed)
// it marks itself read for everyone who got it, so the bell only counts what still needs someone.
export async function resolveNotifs(leadId, kinds, refs = null) {
  const rows = await all(
    `UPDATE notifs SET read=true WHERE NOT read AND lead_id=$1 AND kind = ANY($2) AND ($3::int[] IS NULL OR ref = ANY($3)) RETURNING id, to_user`,
    [leadId, kinds, refs]
  );
  const by = {};
  for (const r of rows) (by[r.to_user] ||= []).push(r.id);
  for (const [u, ids] of Object.entries(by)) emitUser(+u, 'notifs-read', { ids });
}

// data: {name, phone, email, src, campaign, adset, ad, form, fb_lead_id, cf, firstMessage, agentId}
export async function createLead(data, { by = null, distribute = true } = {}) {
  const s = await getSettings();
  const lead = {
    name: data.name || data.phone || 'بدون اسم',
    phone: normPhone(data.phone),
    email: data.email || null,
    src: data.src || 'manual',
    campaign: data.campaign || null,
    adset: data.adset || null,
    ad: data.ad || null,
    form: data.form || null,
    cf: data.cf || {},
    answers: data.answers || {},
  };
  let agentId = data.agentId || null;
  let why = data.agentId ? 'رقم الواتساب بتاعه' : '';
  if (!agentId && distribute) {
    const r = await pickAgent(lead, s);
    agentId = r.agent?.id || null;
    why = r.why;
    if (!agentId) {
      const admins = await all(`SELECT id FROM users WHERE role='admin' AND active`);
      for (const a of admins) await notify(a.id, 'lead', `ليد جديد ماتوزعش على حد: ${lead.name} (${why}). وزّعه يدوي.`);
    }
  }
  const row = await one(
    `INSERT INTO leads(name,phone,email,src,campaign,adset,ad,form,fb_lead_id,cf,agent_id,first_agent,created_at,answers)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,COALESCE($12,now()),$13)
     ON CONFLICT (fb_lead_id) DO NOTHING RETURNING *`,
    [lead.name, lead.phone, lead.email, lead.src, lead.campaign, lead.adset, lead.ad, lead.form,
      data.fb_lead_id || null, JSON.stringify(lead.cf), agentId, data.createdAt || null, JSON.stringify(lead.answers)]
  );
  if (!row) return null; // duplicate fb lead
  const srcName = { fb: 'فورم فيسبوك', wa: 'واتساب', manual: 'إدخال يدوي' }[row.src] || row.src;
  await log(row.id, `تم إنشاء الليد من ${srcName}`, by);
  if (agentId) {
    const a = await one('SELECT name FROM users WHERE id=$1', [agentId]);
    await log(row.id, `تم التوزيع تلقائياً على ${a?.name} (${why})`);
    await notify(agentId, 'lead', `ليد جديد اتوزع عليك: ${row.name}`, row.id);
  }
  if (data.firstMessage) {
    await q('INSERT INTO messages(lead_id,dir,body) VALUES($1,$2,$3)', [row.id, 'sys', data.firstMessage]);
  }
  if (row.src !== 'wa' && agentId) {
    await q(
      `INSERT INTO tasks(lead_id,text,due_at,assignee,auto) VALUES($1,'أول تواصل مع الليد', now() + ($2 || ' minutes')::interval, $3, true)`,
      [row.id, String(s.sla || 15), agentId]
    );
  }
  emitLead(row);
  return row;
}

export const leadSummarySQL = `
  SELECT l.id,l.name,l.phone,l.email,l.src,l.campaign,l.adset,l.ad,l.form,l.stage,l.agent_id,l.value::float AS value,l.tags,l.cf,
    l.unread,l.first_response_min,l.attempts,l.close_reason,l.reached,l.closed_at,l.first_agent,l.last_attempt_at,l.escalated,l.last_call_at,l.answers,l.created_at,l.last_msg_at,l.last_msg_text,l.last_msg_dir,l.last_in_at,l.last_out_at,
    (SELECT json_build_object('id',t.id,'text',t.text,'due',t.due_at,'assignee',t.assignee) FROM tasks t
      WHERE t.lead_id=l.id AND NOT t.done ORDER BY t.due_at LIMIT 1) AS next_task
  FROM leads l`;
