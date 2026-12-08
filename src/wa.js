// WhatsApp Web sessions (one per salesperson), via Baileys. Read + one-to-one replies only.
import fs from 'node:fs';
import path from 'node:path';
import pino from 'pino';
import QRCode from 'qrcode';
import makeWASocket, {
  useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers,
  isJidGroup, isJidBroadcast, isJidNewsletter, isJidStatusBroadcast, jidNormalizedUser,
} from '@whiskeysockets/baileys';
import { q, one, getSettings, findLeadByPhone, log } from './db.js';
import { createLead, notify, resolveNotifs } from './leads.js';
import { emit, emitLead } from './bus.js';

const DATA_DIR = process.env.DATA_DIR || './data';
const logger = pino({ level: 'warn' });
const sessions = new Map(); // uid -> {sock,status,qr,me,qrCount,sent:[]}

const dirFor = (uid) => path.join(DATA_DIR, 'wa', String(uid));
const publicState = (uid) => {
  const s = sessions.get(uid);
  return { uid, status: s?.status || 'disconnected', qr: s?.status === 'qr' ? s.qr : null, me: s?.me || null, error: s?.error || null };
};
const pushState = (uid) => emit('wa', publicState(uid), (u) => u.role === 'admin' || u.id === uid);

export const status = (uid) => publicState(uid);
export const allStatus = (uids) => uids.map(publicState);

function textOf(m) {
  const msg = m.message || {};
  const inner = msg.ephemeralMessage?.message || msg.viewOnceMessage?.message || msg.viewOnceMessageV2?.message || msg.documentWithCaptionMessage?.message || msg;
  if (inner.conversation) return inner.conversation;
  if (inner.extendedTextMessage?.text) return inner.extendedTextMessage.text;
  if (inner.imageMessage) return '[صورة] ' + (inner.imageMessage.caption || '');
  if (inner.videoMessage) return '[فيديو] ' + (inner.videoMessage.caption || '');
  if (inner.audioMessage) return '[رسالة صوتية]';
  if (inner.documentMessage) return '[ملف] ' + (inner.documentMessage.fileName || inner.documentMessage.caption || '');
  if (inner.stickerMessage) return '[ملصق]';
  if (inner.locationMessage) return '[موقع]';
  if (inner.contactMessage || inner.contactsArrayMessage) return '[جهة اتصال]';
  if (inner.buttonsResponseMessage) return inner.buttonsResponseMessage.selectedDisplayText || '[ردّ]';
  if (inner.listResponseMessage) return inner.listResponseMessage.title || '[ردّ]';
  return null; // reactions, protocol messages, etc.
}

async function phoneOf(sock, key) {
  const jid = key.remoteJid || '';
  if (jid.endsWith('@s.whatsapp.net')) return jid.split('@')[0].split(':')[0];
  const alt = key.remoteJidAlt || key.senderPn;
  if (alt && alt.endsWith('@s.whatsapp.net')) return alt.split('@')[0].split(':')[0];
  if (jid.endsWith('@lid')) {
    try {
      const pn = await sock.signalRepository?.lidMapping?.getPNForLID(jid);
      if (pn) return pn.split('@')[0].split(':')[0];
    } catch { /* ignore */ }
  }
  return null;
}

async function handleMessage(uid, sock, m) {
  const jid = m.key?.remoteJid;
  if (!jid || isJidGroup(jid) || isJidBroadcast(jid) || isJidNewsletter(jid) || isJidStatusBroadcast(jid)) return;
  const body = textOf(m);
  if (body == null) return;
  const fromMe = !!m.key.fromMe;
  const phone = await phoneOf(sock, m.key);
  const skip = (why) => console.log('wa skip', uid, why, jid.split('@')[1] || '');
  const ts = new Date((Number(m.messageTimestamp) || Date.now() / 1000) * 1000);

  // already stored (e.g. we sent it from the CRM)?
  if (m.key.id && (await one('SELECT 1 FROM messages WHERE wa_user=$1 AND wa_id=$2', [uid, m.key.id]))) return;

  // WhatsApp now often hides the number behind a private id (@lid): fall back to the chat id
  let lead = (phone && (await findLeadByPhone(phone))) || (await one('SELECT * FROM leads WHERE wa_jid=$1 ORDER BY created_at DESC LIMIT 1', [jid]));
  let isNew = false;
  if (!lead) {
    if (fromMe) return skip('own message to a non-lead');
    const s = await getSettings();
    if (!s.waAutoCreate) return skip('auto-create off');
    const owner = await one('SELECT id, in_pool, active FROM users WHERE id=$1', [uid]);
    lead = await createLead(
      { name: m.pushName || (phone ? '+' + phone : 'عميل واتساب'), phone: phone || '', src: 'wa', agentId: owner?.active && owner?.in_pool ? uid : null },
      { distribute: true }
    );
    if (!lead) return skip('create failed');
    isNew = true;
    console.log('wa new lead', lead.id, phone ? 'pn' : 'lid');
  }
  await q('INSERT INTO messages(lead_id,dir,body,wa_id,wa_user,created_at) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',
    [lead.id, fromMe ? 'out' : 'in', body, m.key.id, uid, ts]);
  if (fromMe) {
    await q(`UPDATE leads SET last_msg_at=$2,last_msg_text=$3,last_msg_dir='out',last_out_at=$2,unread=0,sla_notified=false,
      wa_jid=$4,wa_user=$5,
      first_response_min=COALESCE(first_response_min, GREATEST(1, round(extract(epoch from ($2 - created_at))/60)::int)),
      reached = jsonb_build_object('contacted', $2::timestamptz) || reached WHERE id=$1`, [lead.id, ts, body.slice(0, 300), jid, uid]);
    const closed = await q(`UPDATE tasks SET done=true WHERE lead_id=$1 AND auto AND NOT done RETURNING id`, [lead.id]);
    if (closed.rows?.length) await resolveNotifs(lead.id, ['task'], closed.rows.map((t) => t.id));
    await resolveNotifs(lead.id, ['sla', 'lead']);
  } else {
    await q(`UPDATE leads SET last_msg_at=$2,last_msg_text=$3,last_msg_dir='in',last_in_at=$2,unread=unread+1,sla_notified=false,
      wa_jid=$4,wa_user=$5 WHERE id=$1`, [lead.id, ts, body.slice(0, 300), jid, uid]);
    const cur = await one('SELECT id, name, agent_id FROM leads WHERE id=$1', [lead.id]);
    // live alert (sound + toast): to the owner, or to admins when nobody owns it yet
    emit('msg', { lead: cur.id, name: cur.name, text: body.slice(0, 120), isNew },
      (u) => (cur.agent_id ? u.id === cur.agent_id : u.role === 'admin') || (isNew && u.role === 'admin'));
  }
  emitLead(await one('SELECT id, agent_id FROM leads WHERE id=$1', [lead.id]));
}

export async function start(uid) {
  const prev = sessions.get(uid);
  if (prev?.sock && ['open', 'connecting', 'qr'].includes(prev.status)) return publicState(uid);
  const dir = dirFor(uid);
  fs.mkdirSync(dir, { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(dir);
  let version;
  try { ({ version } = await fetchLatestBaileysVersion()); } catch { /* use default */ }
  const sock = makeWASocket({
    auth: state, logger, version, browser: Browsers.macOS('Chrome'),
    markOnlineOnConnect: false, syncFullHistory: false, generateHighQualityLinkPreview: false,
  });
  const sess = { sock, status: 'connecting', qr: null, me: prev?.me || null, qrCount: 0, sent: prev?.sent || [] };
  sessions.set(uid, sess);
  pushState(uid);

  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', async (u) => {
    if (sessions.get(uid) !== sess) return;
    if (u.qr) {
      sess.qrCount++;
      if (sess.qrCount > 6) { sess.status = 'disconnected'; sess.error = 'انتهى وقت مسح الرمز، اضغط ربط مرة أخرى'; try { sock.end(); } catch {} pushState(uid); return; }
      sess.qr = await QRCode.toDataURL(u.qr, { margin: 1, width: 300 });
      sess.status = 'qr'; sess.error = null;
      pushState(uid);
    }
    if (u.connection) console.log('wa', uid, u.connection, u.lastDisconnect?.error?.output?.statusCode || '');
    if (u.connection === 'open') {
      sess.status = 'open'; sess.qr = null; sess.error = null;
      sess.me = jidNormalizedUser(sock.user?.id || '').split('@')[0];
      pushState(uid);
    }
    if (u.connection === 'close') {
      const code = u.lastDisconnect?.error?.output?.statusCode;
      if (sess.status === 'disconnected') return; // stopped on purpose
      if (code === DisconnectReason.loggedOut) {
        fs.rmSync(dir, { recursive: true, force: true });
        sess.status = 'disconnected'; sess.me = null; sess.error = 'فُصل الرقم من الهاتف';
        pushState(uid);
        notify(uid, 'wa', 'انفصل واتساب عن النظام، اربطه مرة أخرى من صفحة التكاملات');
        return;
      }
      sess.status = 'connecting';
      pushState(uid);
      setTimeout(() => { if (sessions.get(uid) === sess) { sess.status = 'reconnecting'; sessions.delete(uid); start(uid).catch(console.error); } }, 3000);
    }
  });
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify' && type !== 'append') return;
    console.log('wa upsert', uid, type, messages.length);
    for (const m of messages) {
      try { await handleMessage(uid, sock, m); } catch (e) { console.error('wa message error', e); }
    }
  });
  return publicState(uid);
}

export async function logout(uid) {
  const s = sessions.get(uid);
  if (s) { s.status = 'disconnected'; try { await s.sock.logout(); } catch { try { s.sock.end(); } catch {} } }
  fs.rmSync(dirFor(uid), { recursive: true, force: true });
  sessions.set(uid, { status: 'disconnected', me: null, sent: [] });
  pushState(uid);
}

// Send one message to one lead from a salesperson's number. Max 20 per minute per number.
export async function send(uid, lead, text) {
  const s = sessions.get(uid);
  if (!s || s.status !== 'open') throw Object.assign(new Error('رقم واتساب المندوب غير متصل. اربطه من صفحة التكاملات.'), { status: 409 });
  const now = Date.now();
  s.sent = s.sent.filter((t) => now - t < 60000);
  if (s.sent.length >= 20) throw Object.assign(new Error('وصلت إلى الحد الأقصى (20 رسالة في الدقيقة). انتظر دقيقة.'), { status: 429 });
  let jid = lead.wa_jid;
  if (!jid) {
    if (!lead.phone) throw Object.assign(new Error('هذا العميل ليس له رقم'), { status: 400 });
    const [r] = await s.sock.onWhatsApp(lead.phone);
    if (!r?.exists) throw Object.assign(new Error('هذا الرقم ليس عليه واتساب'), { status: 400 });
    jid = r.jid;
  }
  const res = await s.sock.sendMessage(jid, { text });
  s.sent.push(now);
  return { waId: res?.key?.id, jid };
}

export function bootAll() {
  const base = path.join(DATA_DIR, 'wa');
  if (!fs.existsSync(base)) return;
  for (const d of fs.readdirSync(base)) {
    if (fs.existsSync(path.join(base, d, 'creds.json'))) start(Number(d)).catch((e) => console.error('wa boot', d, e));
  }
}

export const isOpen = (uid) => sessions.get(uid)?.status === 'open';
