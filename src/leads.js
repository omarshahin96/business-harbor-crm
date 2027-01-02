// Lead creation, distribution and notifications shared by WhatsApp, Facebook and manual entry.
import { q, one, all, getSettings, setSetting, log, normPhone, closedIds } from './db.js';
import { emitLead, emitUser } from './bus.js';
import { fire } from './hooks.js';
import { pushTo } from './push.js';
import { sendStage } from './meta.js';

function fieldValue(lead, f) {
  if (f.startsWith('cf:')) return String((lead.cf || {})[f.slice(3)] ?? '');
  return String(lead[f] ?? '');
}

export async function pickAgent(lead, s) {
  s = s || (await getSettings());
  let pool = await all('SELECT * FROM users WHERE active AND in_pool ORDER BY id');
  if (!pool.length) return { agent: null, why: 'لا يوجد مندوب متاح للتوزيع' };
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
    why = why || 'بالتناوب';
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
  pushTo(toUser, { title: 'مرسى الأعمال', body: text, url: leadId ? `/#leads?lead=${leadId}` : '/#dash', tag: `n${n.id}` }).catch(() => {});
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

export async function findExisting(phone, email) {
  const d = normPhone(phone);
  if (d.length >= 7) {
    const l = await one(`SELECT * FROM leads WHERE phone=$1 OR (length(phone)>=10 AND length($1)>=10 AND right(phone,10)=right($1,10)) OR (length(phone)>=9 AND right(phone,9)=right($1,9) AND (length(phone)<=10 OR length($1)<=10)) ORDER BY created_at DESC LIMIT 1`, [d]);
    if (l) return { lead: l, on: 'الرقم' };
  }
  if (email && String(email).includes('@')) {
    const l = await one('SELECT * FROM leads WHERE lower(email)=lower($1) ORDER BY created_at DESC LIMIT 1', [String(email).trim()]);
    if (l) return { lead: l, on: 'البريد الإلكتروني' };
  }
  return null;
}

// Same person again (new form, API call): don't make a second card. Add the new request to the existing lead's history,
// fill what was empty, and tell whoever owns it.
async function mergeInto(l, data, on, by) {
  const srcName = { fb: 'نموذج فيسبوك', wa: 'واتساب', manual: 'إدخال يدوي', api: 'API' }[data.src] || data.src;
  const fill = {};
  for (const k of ['email', 'campaign', 'adset', 'ad', 'form']) if (!l[k] && data[k]) fill[k] = data[k];
  const cf = { ...(data.cf || {}), ...(l.cf || {}) };
  const answers = { ...(l.answers || {}), ...(data.answers || {}) };
  const sets = Object.keys(fill).map((k, i) => `${k}=$${i + 4}`);
  await q(`UPDATE leads SET cf=$2, answers=$3, updated_at=now() ${sets.length ? ',' + sets.join(',') : ''} WHERE id=$1`,
    [l.id, JSON.stringify(cf), JSON.stringify(answers), ...Object.values(fill)]);
  const what = [data.form && `النموذج: ${data.form}`, data.campaign && `الحملة: ${data.campaign}`].filter(Boolean).join(' · ');
  await log(l.id, `العميل نفسه دخل مرة أخرى من ${srcName}${what ? ' (' + what + ')' : ''}. أُضيف هنا بدلاً من بطاقة مكررة (تطابق ${on}).`, by);
  if (data.firstMessage) await q('INSERT INTO messages(lead_id,dir,body) VALUES($1,$2,$3)', [l.id, 'sys', data.firstMessage]);
  if (data.note) await q('INSERT INTO messages(lead_id,dir,body,by_user) VALUES($1,$2,$3,$4)', [l.id, 'nt', String(data.note), by]);
  if (l.agent_id) await notify(l.agent_id, 'lead', `${l.name} عاد مرة أخرى من ${srcName}${what ? ' · ' + what : ''}`, l.id);
  const row = await one('SELECT * FROM leads WHERE id=$1', [l.id]);
  emitLead(row);
  fire('lead.updated', { lead_id: l.id, reason: 'duplicate_merged' });
  return { ...row, merged: true };
}

// data: {name, phone, email, src, campaign, adset, ad, form, fb_lead_id, cf, firstMessage, agentId, note}
export async function createLead(data, { by = null, distribute = true, dedupe = true } = {}) {
  const s = await getSettings();
  if (dedupe && s.dedupe !== 'off') {
    const ex = await findExisting(data.phone, data.email);
    if (ex) return mergeInto(ex.lead, data, ex.on, by);
  }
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
  let why = data.agentId ? 'رقم الواتساب الخاص به' : '';
  if (!agentId && distribute) {
    const r = await pickAgent(lead, s);
    agentId = r.agent?.id || null;
    why = r.why;
    if (!agentId) {
      const admins = await all(`SELECT id FROM users WHERE role='admin' AND active`);
      for (const a of admins) await notify(a.id, 'lead', `عميل جديد لم يُوزَّع على أحد: ${lead.name} (${why}). وزّعه يدوياً.`);
    }
  }
  const row = await one(
    `INSERT INTO leads(name,phone,email,src,campaign,adset,ad,form,fb_lead_id,cf,agent_id,first_agent,created_at,answers,tags,value,stage)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,COALESCE($12,now()),$13,$14,$15,$16)
     ON CONFLICT (fb_lead_id) DO NOTHING RETURNING *`,
    [lead.name, lead.phone, lead.email, lead.src, lead.campaign, lead.adset, lead.ad, lead.form,
      data.fb_lead_id || null, JSON.stringify(lead.cf), agentId, data.createdAt || null, JSON.stringify(lead.answers),
      (data.tags || []).map(String), Number(data.value) || 0, s.stages.some((x) => x.id === data.stage && (x.k || 'open') === 'open') ? data.stage : 'new']
  );
  if (!row) return null; // duplicate fb lead
  const srcName = { fb: 'نموذج فيسبوك', wa: 'واتساب', manual: 'إدخال يدوي', api: 'API' }[row.src] || row.src;
  await log(row.id, `تم إنشاء العميل من ${srcName}`, by);
  if (agentId) {
    const a = await one('SELECT name FROM users WHERE id=$1', [agentId]);
    await log(row.id, `تم التوزيع تلقائياً على ${a?.name} (${why})`);
    await notify(agentId, 'lead', `عميل جديد أُسند إليك: ${row.name}`, row.id);
  }
  if (data.firstMessage) {
    await q('INSERT INTO messages(lead_id,dir,body) VALUES($1,$2,$3)', [row.id, 'sys', data.firstMessage]);
  }
  if (row.src !== 'wa' && agentId) {
    await q(
      `INSERT INTO tasks(lead_id,text,due_at,assignee,auto) VALUES($1,'أول تواصل مع العميل', now() + ($2 || ' minutes')::interval, $3, true)`,
      [row.id, String(s.sla || 15), agentId]
    );
  }
  if (data.note) await q('INSERT INTO messages(lead_id,dir,body,by_user) VALUES($1,$2,$3,$4)', [row.id, 'nt', String(data.note), by]);
  emitLead(row);
  fire('lead.created', { lead_id: row.id });
  return row;
}

export const leadSummarySQL = `
  SELECT l.id,l.name,l.phone,l.email,l.src,l.campaign,l.adset,l.ad,l.form,l.stage,l.agent_id,l.value::float AS value,l.tags,l.cf,
    l.unread,l.first_response_min,l.attempts,l.close_reason,l.reached,l.closed_at,l.first_agent,l.last_attempt_at,l.escalated,l.last_call_at,l.answers,l.won_at,l.lost_at,l.notes,l.created_at,l.last_msg_at,l.last_msg_text,l.last_msg_dir,l.last_in_at,l.last_out_at,l.wa_pic,l.wa_username,l.postponed_until,
    (l.wa_jid LIKE '%@lid' AND coalesce(l.phone,'')='') AS pn_hidden,
    (SELECT json_build_object('id',t.id,'text',t.text,'due',t.due_at,'assignee',t.assignee) FROM tasks t
      WHERE t.lead_id=l.id AND NOT t.done ORDER BY t.due_at LIMIT 1) AS next_task
  FROM leads l`;

const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

// One place for stage moves (UI, API, bulk): reason rules, first-time won/lost dates, alerts cleanup, webhooks.
// deals opened from the lead board; the server sets onDeal to push the new deal to open screens
export const dealHooks = { onDeal: null };
const TTYPES = ['call', 'whatsapp', 'meeting', 'followup', 'docs', 'other'];
const tomorrow10 = () => { const d = new Date(Date.now() + 864e5); d.setUTCHours(7, 0, 0, 0); return d; };
export async function addDealTask(deal, task, by) {
  const due = new Date(task?.due || tomorrow10());
  const text = String(task?.text || '').trim() || 'متابعة الصفقة';
  if (isNaN(due)) throw bad('موعد المهمة غير صالح');
  const assignee = +task?.assignee || deal.agent_id || by || null;
  const t = await one('INSERT INTO tasks(lead_id,text,due_at,assignee,created_by,type,priority,descr,deal_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',
    [deal.lead_id, text, due, assignee, by, TTYPES.includes(task?.type) ? task.type : 'meeting', 'normal', String(task?.descr || ''), deal.id]);
  await log(deal.lead_id, `مهمة للصفقة «${deal.title}»: ${text}`, by);
  if (assignee && assignee !== by) await notify(assignee, 'task', `مهمة جديدة للصفقة «${deal.title}»: ${text}`, deal.lead_id, by, t.id);
  return t.id;
}
// Important on the lead board: open a deal on the deal board (once while one is open), with its first task
export async function openDealFor(l, by, info = {}) {
  const s = await getSettings();
  const ds = s.dealStages || [];
  const openIds = ds.filter((x) => (x.k || 'open') === 'open').map((x) => x.id);
  const ex = await one('SELECT id FROM deals WHERE lead_id=$1 AND stage = ANY($2) LIMIT 1', [l.id, openIds]);
  if (ex) return null;
  const st = ds.find((x) => x.id === info.stage) || ds[0];
  if (!st) return null;
  const title = String(info.title || '').trim() || 'صفقة ' + l.name;
  const d = await one(`INSERT INTO deals(lead_id,title,value,stage,agent_id,created_by,expected_at,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [l.id, title, Number(info.value) || Number(l.value) || 0, st.id, l.agent_id || by || null, by, info.expected_at || null, String(info.notes || '')]);
  await log(l.id, `صفقة جديدة: ${title}`, by);
  if (info.skip_task) await log(l.id, `الصفقة «${title}»: بدون مهمة (تم التخطي)`, by); else await addDealTask(d, info.task, by);
  if (dealHooks.onDeal) await dealHooks.onDeal(d.id);
  return d;
}

export async function changeStage(l, stageId, reason = null, by = null, opts = {}) {
  if (!stageId || stageId === l.stage) return false;
  const s = await getSettings();
  const st = s.stages.find((x) => x.id === stageId);
  if (!st) throw bad('مرحلة غير موجودة');
  const k = st.k || 'open';
  const reasons = k === 'lost' ? s.lostReasons : k === 'junk' ? s.junkReasons : null;
  if (reasons && !reason) throw bad('اختر سبب الإغلاق');
  let until = null;
  if (st.date) { until = new Date(opts.until || ''); if (isNaN(until)) throw bad('حدد تاريخ التأجيل'); }
  const now = new Date();
  await q(`UPDATE leads SET stage=$2, reached=$3, close_reason=$4, closed_at=$5,
      won_at = CASE WHEN $6 THEN COALESCE(won_at, now()) ELSE won_at END,
      lost_at = CASE WHEN $7 THEN COALESCE(lost_at, now()) ELSE lost_at END, postponed_until=$8, updated_at=now() WHERE id=$1`,
  [l.id, stageId, JSON.stringify({ [stageId]: now.toISOString(), ...(l.reached || {}) }), reasons ? String(reason) : null, k !== 'open' ? now : null, k === 'won', k === 'lost', until]);
  await log(l.id, `المرحلة: ${st.n}${reasons ? ' · السبب: ' + reason : ''}${until ? ' · حتى ' + until.toISOString().slice(0, 10) : ''}`, by);
  if (until) {
    const t = await one('INSERT INTO tasks(lead_id,text,due_at,assignee,created_by,type,priority,descr) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
      [l.id, String(opts.note || '').trim() || 'متابعة عميل مؤجل', until, l.agent_id || by, by, 'followup', 'normal', '']);
    if (l.agent_id && l.agent_id !== by) await notify(l.agent_id, 'task', `عميل مؤجل حتى ${until.toISOString().slice(0, 10)}: ${l.name}`, l.id, by, t.id);
  }
  if (st.deal) await openDealFor({ ...l, stage: stageId }, by, opts.deal || {});
  if (k !== 'open') await resolveNotifs(l.id, ['sla', 'lead', 'task', 'escalate']);
  fire('lead.stage_changed', { lead_id: l.id, from: l.stage, to: stageId });
  sendStage(l.id, stageId).catch((e) => console.log('meta capi', e.message));
  if (k === 'won') fire('lead.won', { lead_id: l.id });
  if (k === 'lost' || k === 'junk') fire('lead.lost', { lead_id: l.id });
  return true;
}

export async function assignLead(l, agentId, byUser = null) {
  if (+agentId === l.agent_id) return false;
  const a = await one('SELECT * FROM users WHERE id=$1 AND active', [agentId]);
  if (!a) throw bad('مندوب غير موجود');
  await q(`UPDATE leads SET agent_id=$2, escalated=false, first_agent=COALESCE(first_agent, $3), updated_at=now() WHERE id=$1`, [l.id, a.id, l.agent_id]);
  await resolveNotifs(l.id, ['escalate']);
  await log(l.id, `تم النقل إلى ${a.name}${byUser ? ` (بواسطة ${byUser.name})` : ''}`, byUser?.id || null);
  await notify(a.id, 'lead', `${byUser ? byUser.name + ' حوّل إليك' : 'حُوِّل إليك'} العميل ${l.name}`, l.id, byUser?.id || null);
  fire('lead.assigned', { lead_id: l.id, agent_id: a.id });
  return true;
}
