import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) console.warn('DATABASE_URL is not set');
export const pool = new pg.Pool({
  connectionString: url,
  ssl: process.env.PGSSL === '1' ? { rejectUnauthorized: false } : undefined,
  max: 10,
});

export const q = (text, params) => pool.query(text, params);
export const one = async (text, params) => (await pool.query(text, params)).rows[0] || null;
export const all = async (text, params) => (await pool.query(text, params)).rows;

export const DEFAULT_SETTINGS = {
  // lead board (v3, Jan 2027): three no-response rounds, postponed needs a date, Important opens a deal on the deal board
  stages: [
    { id: 'new', en: 'New', n: 'جديد', sla: 'الرد خلال 15 دقيقة', k: 'open' },
    { id: 'nr1', en: 'No Response 1', n: 'لم يرد 1', sla: 'المحاولة الأولى', k: 'open', nr: 1 },
    { id: 'nr2', en: 'No Response 2', n: 'لم يرد 2', sla: 'المحاولة الثانية', k: 'open', nr: 2 },
    { id: 'nr3', en: 'No Response 3', n: 'لم يرد 3', sla: 'المحاولة الثالثة', k: 'open', nr: 3 },
    { id: 'contacted', en: 'Contacted', n: 'تم التواصل', sla: 'تحديد الخطوة التالية', k: 'open' },
    { id: 'postponed', en: 'Postponed', n: 'مؤجل', sla: 'تاريخ المتابعة إلزامي', k: 'open', date: true },
    { id: 'important', en: 'Important', n: 'مهم', sla: 'يفتح صفقة في لوحة الصفقات', k: 'open', deal: true },
    { id: 'lost', en: 'Lost', n: 'عميل لم يكمل', sla: 'سبب إلزامي', k: 'lost' },
    { id: 'junk', en: 'Junk', n: 'عميل غير صالح', sla: 'سبب إلزامي', k: 'junk' },
  ],
  // the deal board: its own stages, separate from the lead stages. The last two (won / lost) close a deal.
  dealStages: [
    { id: 'important', en: 'Important', n: 'مهم', k: 'open' },
    { id: 'docs', en: 'Waiting Documents', n: 'بانتظار المستندات', k: 'open' },
    { id: 'nego', en: 'Negotiation', n: 'تفاوض', k: 'open' },
    { id: 'payment', en: 'Waiting Payment', n: 'بانتظار الدفع', k: 'open' },
    { id: 'won', en: 'Won', n: 'تم التعاقد', k: 'won' },
    { id: 'lost', en: 'Closed Lost', n: 'خسارة', k: 'lost' },
  ],
  lostReasons: ['لم يرد بعد المتابعة', 'غير مهتم', 'السعر', 'ليس الآن', 'غير مؤهل للترخيص', 'اختار جهة أخرى'],
  junkReasons: ['رقم خاطئ', 'مكرر', 'رسائل مزعجة', 'يبحث عن عمل', 'خدمة لا نقدمها'],
  tags: ['Round 2', 'لاحقاً', 'No-show', 'BD/PR', 'VIP'],
  method: 'rr',
  rr: 0,
  sla: 15,
  routes: [],
  fields: [
    { id: 'city', n: 'المدينة', en: 'City', t: 'text', card: true, q: 'city' },
    { id: 'website', n: 'الموقع الإلكتروني', en: 'Website', t: 'url', card: false },
    { id: 'address', n: 'العنوان', en: 'Address', t: 'text', card: false },
  ],
  waAutoCreate: true,
  dedupe: 'merge',
  fbForms: {},
  fb: { pageId: '', token: '', enabled: false, since: 0, lastPoll: null, lastError: null, pageName: '' },
};

export async function migrate() {
  await q(`
  CREATE TABLE IF NOT EXISTS users(
    id serial PRIMARY KEY, name text NOT NULL, email text UNIQUE NOT NULL, pass text NOT NULL,
    role text NOT NULL DEFAULT 'agent', active boolean NOT NULL DEFAULT true, in_pool boolean NOT NULL DEFAULT true,
    weight int NOT NULL DEFAULT 1, lang text DEFAULT 'ar', created_at timestamptz DEFAULT now());
  CREATE TABLE IF NOT EXISTS settings(key text PRIMARY KEY, value jsonb);
  CREATE TABLE IF NOT EXISTS leads(
    id serial PRIMARY KEY, name text, phone text, email text, src text, campaign text, adset text, ad text, form text,
    fb_lead_id text UNIQUE, stage text NOT NULL DEFAULT 'new', agent_id int REFERENCES users(id) ON DELETE SET NULL,
    value numeric NOT NULL DEFAULT 0, tags text[] NOT NULL DEFAULT '{}', cf jsonb NOT NULL DEFAULT '{}', notes text NOT NULL DEFAULT '',
    unread int NOT NULL DEFAULT 0, first_response_min int, wa_jid text, wa_user int,
    last_msg_at timestamptz, last_msg_text text, last_msg_dir text, last_in_at timestamptz, last_out_at timestamptz,
    sla_notified boolean NOT NULL DEFAULT false, created_at timestamptz DEFAULT now());
  CREATE INDEX IF NOT EXISTS leads_phone ON leads(phone);
  CREATE INDEX IF NOT EXISTS leads_agent ON leads(agent_id);
  CREATE TABLE IF NOT EXISTS messages(
    id serial PRIMARY KEY, lead_id int REFERENCES leads(id) ON DELETE CASCADE, dir text NOT NULL, body text,
    by_user int, wa_id text, wa_user int, created_at timestamptz DEFAULT now());
  CREATE UNIQUE INDEX IF NOT EXISTS messages_wa ON messages(wa_user, wa_id) WHERE wa_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS messages_lead ON messages(lead_id, created_at);
  CREATE TABLE IF NOT EXISTS push_subs(endpoint text PRIMARY KEY, user_id int REFERENCES users(id) ON DELETE CASCADE, keys jsonb NOT NULL, ua text, created_at timestamptz DEFAULT now());
  CREATE TABLE IF NOT EXISTS invites(
    token text PRIMARY KEY, role text NOT NULL DEFAULT 'agent', lang text NOT NULL DEFAULT 'ar', note text,
    created_by int, created_at timestamptz DEFAULT now(), expires_at timestamptz NOT NULL,
    used_by int, used_at timestamptz);
  ALTER TABLE invites ADD COLUMN IF NOT EXISTS max_uses int NOT NULL DEFAULT 1;
  ALTER TABLE invites ADD COLUMN IF NOT EXISTS uses int NOT NULL DEFAULT 0;
  UPDATE invites SET uses=1 WHERE used_by IS NOT NULL AND uses=0;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS invite_token text;
  CREATE TABLE IF NOT EXISTS saved_reports(
    id serial PRIMARY KEY, name text NOT NULL, note text, meta jsonb NOT NULL DEFAULT '{}', data jsonb NOT NULL DEFAULT '{}',
    created_by int, created_at timestamptz DEFAULT now());
  CREATE TABLE IF NOT EXISTS tasks(
    id serial PRIMARY KEY, lead_id int REFERENCES leads(id) ON DELETE CASCADE, text text NOT NULL, due_at timestamptz NOT NULL,
    assignee int REFERENCES users(id) ON DELETE SET NULL, done boolean NOT NULL DEFAULT false, auto boolean NOT NULL DEFAULT false,
    reminded boolean NOT NULL DEFAULT false, created_by int, created_at timestamptz DEFAULT now());
  CREATE INDEX IF NOT EXISTS tasks_open ON tasks(done, due_at);
  CREATE TABLE IF NOT EXISTS activity(
    id serial PRIMARY KEY, lead_id int REFERENCES leads(id) ON DELETE CASCADE, text text, user_id int, created_at timestamptz DEFAULT now());
  CREATE TABLE IF NOT EXISTS notifs(
    id serial PRIMARY KEY, to_user int REFERENCES users(id) ON DELETE CASCADE, from_user int, lead_id int REFERENCES leads(id) ON DELETE CASCADE,
    kind text, text text, read boolean NOT NULL DEFAULT false, created_at timestamptz DEFAULT now());
  `);
  await q(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS attempts int NOT NULL DEFAULT 0;
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS close_reason text;
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS first_agent int;
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS reached jsonb NOT NULL DEFAULT '{}';
    CREATE TABLE IF NOT EXISTS deals(id serial PRIMARY KEY, lead_id int NOT NULL REFERENCES leads(id) ON DELETE CASCADE, title text NOT NULL,
      value numeric NOT NULL DEFAULT 0, stage text NOT NULL, agent_id int REFERENCES users(id) ON DELETE SET NULL, expected_at date, notes text NOT NULL DEFAULT '',
      created_by int, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), closed_at timestamptz, won_at timestamptz);
    CREATE INDEX IF NOT EXISTS deals_lead ON deals(lead_id);
    CREATE TABLE IF NOT EXISTS pr_items(id serial PRIMARY KEY, kind text NOT NULL, data jsonb NOT NULL DEFAULT '{}', created_by int,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
    CREATE INDEX IF NOT EXISTS pr_items_kind ON pr_items(kind);
    CREATE TABLE IF NOT EXISTS meta_events(id serial PRIMARY KEY, lead_id int REFERENCES leads(id) ON DELETE CASCADE, event text NOT NULL,
      ok boolean, matched boolean, error text, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(lead_id, event));
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS closed_at timestamptz;
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS last_attempt_at timestamptz;
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS escalated boolean NOT NULL DEFAULT false;
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS last_call_at timestamptz;
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS answers jsonb NOT NULL DEFAULT '{}';
    ALTER TABLE notifs ADD COLUMN IF NOT EXISTS ref int;
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS won_at timestamptz;
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS lost_at timestamptz;
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS wa_username text;
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS postponed_until timestamptz;
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS deal_id int;
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS pn_suggest text;
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS wa_about text;
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS wa_pic bigint;
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS wa_info_at timestamptz;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS media text;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS mtype text;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS prefs jsonb NOT NULL DEFAULT '{}';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change boolean NOT NULL DEFAULT false;
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS type text NOT NULL DEFAULT 'followup';
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal';
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS descr text NOT NULL DEFAULT '';
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS done_at timestamptz;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS edited_at timestamptz;
    CREATE INDEX IF NOT EXISTS leads_email ON leads(lower(email));
    CREATE TABLE IF NOT EXISTS api_keys(
      id serial PRIMARY KEY, name text NOT NULL, prefix text NOT NULL, hash text NOT NULL UNIQUE,
      created_by int, created_at timestamptz DEFAULT now(), last_used_at timestamptz, revoked boolean NOT NULL DEFAULT false);
    CREATE TABLE IF NOT EXISTS webhooks(
      id serial PRIMARY KEY, url text NOT NULL, events text[] NOT NULL DEFAULT '{}', secret text NOT NULL, active boolean NOT NULL DEFAULT true,
      last_status text, last_at timestamptz, created_at timestamptz DEFAULT now());
    CREATE TABLE IF NOT EXISTS wa_chats(
      uid int NOT NULL, jid text NOT NULL, name text, phone text, last_at timestamptz, last_text text, last_dir text,
      n int NOT NULL DEFAULT 0, lead_id int, hidden boolean NOT NULL DEFAULT false, PRIMARY KEY(uid, jid));
    CREATE TABLE IF NOT EXISTS wa_hist(
      uid int NOT NULL, jid text NOT NULL, wa_id text NOT NULL, from_me boolean NOT NULL, body text NOT NULL, ts timestamptz NOT NULL,
      PRIMARY KEY(uid, wa_id));
    CREATE INDEX IF NOT EXISTS wa_hist_chat ON wa_hist(uid, jid, ts);
    ALTER TABLE wa_hist ADD COLUMN IF NOT EXISTS mtype text;
    ALTER TABLE wa_hist ADD COLUMN IF NOT EXISTS raw text;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS wa_raw text;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS quote text;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS react text;
    ALTER TABLE wa_hist ADD COLUMN IF NOT EXISTS quote text;`);
  // website + address fields (filled automatically from WhatsApp Business profiles); added once, so deleting them sticks
  if (!(await one("SELECT 1 FROM settings WHERE key='mig_wafields'"))) {
    const fr = await one("SELECT value FROM settings WHERE key='fields'");
    if (fr) {
      const add = [{ id: 'website', n: 'الموقع الإلكتروني', en: 'Website', t: 'url', card: false }, { id: 'address', n: 'العنوان', en: 'Address', t: 'text', card: false }]
        .filter((f) => !fr.value.some((x) => x.id === f.id));
      if (add.length) await q("UPDATE settings SET value=$1 WHERE key='fields'", [JSON.stringify([...fr.value, ...add])]);
    }
    await q("INSERT INTO settings(key,value) VALUES('mig_wafields','true') ON CONFLICT (key) DO NOTHING");
  }
  { const fr = await one("SELECT value FROM settings WHERE key='fields'"); const EN = { website: 'Website', address: 'Address', city: 'City' };
    if (fr && fr.value.some((f) => EN[f.id] && !f.en)) await q("UPDATE settings SET value=$1 WHERE key='fields'", [JSON.stringify(fr.value.map((f) => (EN[f.id] && !f.en ? { ...f, en: EN[f.id] } : f)))]); }
  // wording v6: move the stored default texts from colloquial to standard Arabic (custom texts are left alone)
  const MSA = { 'دراسة الطلب والأوراق': 'دراسة الطلب والمستندات', 'محدد أو تم': 'محدد أو مكتمل', 'العقد موقع': 'العقد موقّع', 'سبب إجباري': 'سبب إلزامي', 'ليد غير صالح': 'عميل غير صالح',
    'مش دلوقتي': 'ليس الآن', 'اختار جهة تانية': 'اختار جهة أخرى', 'رقم غلط': 'رقم خاطئ', 'سبام': 'رسائل مزعجة', 'بيدور على شغل': 'يبحث عن عمل', 'خدمة مش بنقدمها': 'خدمة لا نقدمها' };
  const fix = (x) => MSA[x] ?? x;
  for (const r of await all("SELECT key,value FROM settings WHERE key IN ('stages','lostReasons','junkReasons')")) {
    const v = r.key === 'stages' ? r.value.map((st) => ({ ...st, n: fix(st.n), sla: fix(st.sla) })) : r.value.map(fix);
    if (JSON.stringify(v) !== JSON.stringify(r.value)) await q('UPDATE settings SET value=$2 WHERE key=$1', [r.key, JSON.stringify(v)]);
  }
  for (const [a, b] of Object.entries(MSA)) await q('UPDATE leads SET close_reason=$2 WHERE close_reason=$1', [a, b]);
  // won/lost dates: first time the lead reached a won/lost stage
  await q(`UPDATE leads SET won_at = closed_at WHERE won_at IS NULL AND closed_at IS NOT NULL AND stage IN ('won')`);
  await q(`UPDATE leads SET lost_at = closed_at WHERE lost_at IS NULL AND closed_at IS NOT NULL AND stage IN ('lost')`);
  // older Facebook leads: rebuild the form answers from the form-data message
  const old = await all(`SELECT l.id, m.body FROM leads l JOIN messages m ON m.lead_id=l.id AND m.dir='sys' AND m.body LIKE 'بيانات فورم فيسبوك%'
    WHERE l.answers = '{}'::jsonb`);
  for (const r of old) {
    const a = {};
    for (const line of r.body.split('\n').slice(1)) { const i = line.indexOf(': '); if (i > 0) a[line.slice(0, i).trim().replace(/ /g, '_')] = line.slice(i + 2).trim(); }
    for (const k of ['full_name', 'first_name', 'last_name', 'phone_number', 'phone', 'email']) delete a[k];
    if (Object.keys(a).length) await q('UPDATE leads SET answers=$2 WHERE id=$1', [r.id, JSON.stringify(a)]);
  }
  // notifications whose reason is already gone (replied, task done, lead closed) stop counting
  await q(`UPDATE notifs n SET read=true FROM leads l WHERE n.lead_id=l.id AND NOT n.read AND (
      (n.kind='sla' AND l.last_msg_dir IS DISTINCT FROM 'in')
      OR (n.kind='task' AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.lead_id=l.id AND NOT t.done))
      OR (n.kind='lead' AND l.first_response_min IS NOT NULL)
      OR (n.kind='escalate' AND NOT l.escalated)
      OR (n.kind IN ('sla','lead','task','escalate') AND l.closed_at IS NOT NULL))`);
  // English close reasons from v2 -> Arabic (only if untouched defaults)
  const EN = { lostReasons: ['No Answer', 'Not Interested', 'Price', 'Not Now', 'Not Eligible', 'Competitor'], junkReasons: ['Wrong Number', 'Duplicate', 'Spam', 'Job Seeker', 'Out of Scope'] };
  for (const k of Object.keys(EN)) {
    const r = await one('SELECT value FROM settings WHERE key=$1', [k]);
    if (r && JSON.stringify(r.value) === JSON.stringify(EN[k])) {
      const ar = DEFAULT_SETTINGS[k];
      for (let i = 0; i < EN[k].length; i++) await q('UPDATE leads SET close_reason=$2 WHERE close_reason=$1', [EN[k][i], ar[i]]);
      await q('DELETE FROM settings WHERE key=$1', [k]);
    }
  }
  // v1 -> v2 pipeline (SCALEN plan): swap the old default stages once
  const st = await one(`SELECT value FROM settings WHERE key='stages'`);
  if (st && Array.isArray(st.value) && st.value.some((x) => x.id === 'contacted') && !st.value.some((x) => x.id === 'junk')) {
    await q(`UPDATE leads SET stage = CASE stage WHEN 'contacted' THEN 'noans' WHEN 'qualified' THEN 'interested' ELSE stage END`);
    await q(`DELETE FROM settings WHERE key IN ('stages','tags')`);
  }
  // v2 -> v3 (lead + deal boards agreed with the team): move every lead and deal onto the new stages once
  const v3 = await one(`SELECT value FROM settings WHERE key='stagesV3'`);
  if (!v3) {
    const D = DEFAULT_SETTINGS;
    // leads that reached a meeting or beyond get a deal; a won lead keeps won_at and gets a won deal
    const dealFor = { meeting: 'important', proposal: 'nego', won: 'won' };
    const lv = await all(`SELECT id, name, stage, agent_id, value, won_at FROM leads WHERE stage = ANY($1)`, [Object.keys(dealFor)]);
    for (const l of lv) {
      if (await one('SELECT 1 FROM deals WHERE lead_id=$1', [l.id])) continue;
      const st = dealFor[l.stage];
      await q(`INSERT INTO deals(lead_id,title,value,stage,agent_id,closed_at,won_at) VALUES($1,$2,$3,$4,$5,$6,$7)`,
        [l.id, 'صفقة ' + l.name, Number(l.value) || 0, st, l.agent_id, st === 'won' ? (l.won_at || new Date()) : null, st === 'won' ? (l.won_at || new Date()) : null]);
    }
    await q(`UPDATE leads SET stage = CASE
        WHEN stage='noans' THEN CASE WHEN attempts>=3 THEN 'nr3' WHEN attempts=2 THEN 'nr2' ELSE 'nr1' END
        WHEN stage='interested' THEN 'contacted'
        WHEN stage IN ('meeting','proposal','won') THEN 'important'
        WHEN stage IN ('new','lost','junk') THEN stage
        ELSE 'contacted' END,
      closed_at = CASE WHEN stage IN ('meeting','proposal','won') THEN NULL ELSE closed_at END`);
    await q(`UPDATE deals SET stage = CASE stage WHEN 'dnew' THEN 'important' WHEN 'dwork' THEN 'docs' WHEN 'dwon' THEN 'won' WHEN 'dlost' THEN 'lost' ELSE stage END`);
    await q(`INSERT INTO settings(key,value) VALUES('stages',$1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [JSON.stringify(D.stages)]);
    await q(`INSERT INTO settings(key,value) VALUES('dealStages',$1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [JSON.stringify(D.dealStages)]);
    const mm = await one(`SELECT value FROM settings WHERE key='meta'`);
    if (mm?.value) { const m = mm.value; if (!m.qualifiedStage || ['interested', 'meeting', 'proposal'].includes(m.qualifiedStage)) m.qualifiedStage = 'important'; await q(`UPDATE settings SET value=$1 WHERE key='meta'`, [JSON.stringify(m)]); }
    await q(`INSERT INTO settings(key,value) VALUES('stagesV3', 'true')`);
    console.log('stages v3: moved', lv.length, 'leads to deals');
  }
  // documents first, then negotiation (the price offer once we have the passport): swap them once
  if (!(await one(`SELECT 1 FROM settings WHERE key='dealOrder2'`))) {
    const ds = await one(`SELECT value FROM settings WHERE key='dealStages'`);
    if (ds && Array.isArray(ds.value)) {
      const st = ds.value, n = st.findIndex((x) => x.id === 'nego'), d = st.findIndex((x) => x.id === 'docs');
      if (n >= 0 && d > n) { const [x] = st.splice(n, 1); st.splice(st.findIndex((y) => y.id === 'docs') + 1, 0, x); await q(`UPDATE settings SET value=$1 WHERE key='dealStages'`, [JSON.stringify(st)]); }
    }
    await q(`INSERT INTO settings(key,value) VALUES('dealOrder2','true')`);
  }
  // Waiting Payment after Waiting Documents (added once; an admin can still rename or remove it later)
  if (!(await one(`SELECT 1 FROM settings WHERE key='dealPaymentStage'`))) {
    const ds = await one(`SELECT value FROM settings WHERE key='dealStages'`);
    if (ds && Array.isArray(ds.value) && !ds.value.some((x) => x.id === 'payment')) {
      const st = ds.value, i = Math.max(st.findIndex((x) => x.id === 'docs'), st.findIndex((x) => x.id === 'nego')), at = i >= 0 ? i + 1 : Math.max(0, st.findIndex((x) => (x.k || 'open') !== 'open'));
      st.splice(at < 0 ? st.length : at, 0, { id: 'payment', en: 'Waiting Payment', n: 'بانتظار الدفع', k: 'open' });
      await q(`UPDATE settings SET value=$1 WHERE key='dealStages'`, [JSON.stringify(st)]);
    }
    await q(`INSERT INTO settings(key,value) VALUES('dealPaymentStage','true')`);
  }
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    await q('INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT (key) DO NOTHING', [k, JSON.stringify(v)]);
  }
}

export async function getSettings() {
  const rows = await all('SELECT key,value FROM settings');
  const s = structuredClone(DEFAULT_SETTINGS);
  for (const r of rows) s[r.key] = r.value;
  return s;
}
export async function setSetting(key, value) {
  await q('INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value', [key, JSON.stringify(value)]);
}

export const normPhone = (p) => {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  return d;
};

export async function findLeadByPhone(phone) {
  const d = normPhone(phone);
  if (d.length < 7) return null;
  return one(
    `SELECT * FROM leads WHERE phone=$1 OR (length(phone)>=10 AND length($1)>=10 AND right(phone,10)=right($1,10)) OR (length(phone)>=9 AND right(phone,9)=right($1,9) AND (length(phone)<=10 OR length($1)<=10)) ORDER BY created_at DESC LIMIT 1`,
    [d]
  );
}

export async function log(leadId, text, userId = null) {
  await q('INSERT INTO activity(lead_id,text,user_id) VALUES($1,$2,$3)', [leadId, text, userId]);
}

export const closedIds = (s) => s.stages.filter((x) => x.k && x.k !== 'open').map((x) => x.id);
