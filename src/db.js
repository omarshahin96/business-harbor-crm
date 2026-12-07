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
  stages: [
    { id: 'new', n: 'جديد' },
    { id: 'contacted', n: 'تم التواصل' },
    { id: 'qualified', n: 'مؤهل' },
    { id: 'proposal', n: 'عرض سعر' },
    { id: 'won', n: 'تم البيع' },
    { id: 'lost', n: 'مرفوض' },
  ],
  tags: ['VIP', 'متابعة', 'سعر مرتفع', 'مهتم جداً', 'رقم خطأ'],
  method: 'rr',
  rr: 0,
  sla: 15,
  routes: [],
  fields: [
    { id: 'city', n: 'المدينة', t: 'text', card: true, q: 'city' },
  ],
  waAutoCreate: true,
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
    `SELECT * FROM leads WHERE phone=$1 OR (length(phone)>=9 AND right(phone,9)=right($1,9)) ORDER BY created_at DESC LIMIT 1`,
    [d]
  );
}

export async function log(leadId, text, userId = null) {
  await q('INSERT INTO activity(lead_id,text,user_id) VALUES($1,$2,$3)', [leadId, text, userId]);
}
