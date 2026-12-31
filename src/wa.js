// WhatsApp Web sessions (one per salesperson), via Baileys. Read + one-to-one replies only.
import fs from 'node:fs';
import path from 'node:path';
import pino from 'pino';
import QRCode from 'qrcode';
import { execFile } from 'node:child_process';
import ffmpegPath from 'ffmpeg-static';
import makeWASocket, {
  useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, fetchLatestWaWebVersion, Browsers,
  isJidGroup, isJidBroadcast, isJidNewsletter, isJidStatusBroadcast, jidNormalizedUser,
  downloadMediaMessage, USyncQuery, USyncUser, BufferJSON,
} from '@whiskeysockets/baileys';
import { q, one, all, getSettings, findLeadByPhone, log, normPhone } from './db.js';
import { createLead, notify, resolveNotifs } from './leads.js';
import { emit, emitLead } from './bus.js';
import { pushTo } from './push.js';

const DATA_DIR = process.env.DATA_DIR || './data';
const logger = pino({ level: 'warn' });
const sessions = new Map();
const fails = new Map(); // uid -> consecutive failed connects // uid -> {sock,status,qr,me,qrCount,sent:[]}

const dirFor = (uid) => path.join(DATA_DIR, 'wa', String(uid));
const publicState = (uid) => {
  const s = sessions.get(uid);
  return { uid, status: s?.status || 'disconnected', qr: s?.status === 'qr' ? s.qr : null, me: s?.me || null, error: s?.error || null };
};
const pushState = (uid) => emit('wa', publicState(uid), (u) => u.role === 'admin' || u.id === uid);

export const status = (uid) => publicState(uid);
export const allStatus = (uids) => uids.map(publicState);

const unwrap = (msg = {}) => {
  let x = msg;
  for (let i = 0; i < 4; i++) {
    const n = x.ephemeralMessage?.message || x.viewOnceMessage?.message || x.viewOnceMessageV2?.message || x.viewOnceMessageV2Extension?.message
      || x.documentWithCaptionMessage?.message || x.editedMessage?.message;
    if (!n) break; x = n;
  }
  return x;
};
const mapUrl = (l) => `https://maps.google.com/?q=${Number(l.degreesLatitude).toFixed(6)},${Number(l.degreesLongitude).toFixed(6)}`;
const vcardOf = (c) => {
  const v = String(c?.vcard || '');
  const tels = [...v.matchAll(/TEL[^:\n]*?(?:waid=(\d+))?[^:\n]*:([+\d\s()-]+)/gi)].map((t) => (t[1] ? '+' + t[1] : t[2].trim())).filter(Boolean);
  return `${c?.displayName || (/FN:(.+)/.exec(v)?.[1] || '').trim() || 'جهة اتصال'}${tels.length ? ' ' + [...new Set(tels)].join(' / ') : ''}`;
};
// every kind of message WhatsApp Web shows, as text the CRM can store, search and show
function textOf(m) {
  const inner = unwrap(m.message || {});
  if (inner.conversation) return inner.conversation;
  if (inner.extendedTextMessage?.text) return inner.extendedTextMessage.text;
  if (inner.imageMessage) return '[صورة] ' + (inner.imageMessage.caption || '');
  if (inner.videoMessage || inner.ptvMessage) return '[فيديو] ' + ((inner.videoMessage || inner.ptvMessage).caption || '');
  if (inner.audioMessage) return '[رسالة صوتية]';
  if (inner.documentMessage) return '[ملف] ' + (inner.documentMessage.fileName || inner.documentMessage.title || '') + (inner.documentMessage.caption ? '\n' + inner.documentMessage.caption : '');
  if (inner.stickerMessage) return '[ملصق]';
  if (inner.locationMessage) { const l = inner.locationMessage; return `[موقع] ${[l.name, l.address].filter(Boolean).join(' — ')}\n${mapUrl(l)}`; }
  if (inner.liveLocationMessage) return `[موقع مباشر] ${inner.liveLocationMessage.caption || ''}\n${mapUrl(inner.liveLocationMessage)}`;
  if (inner.contactMessage) return '[جهة اتصال] ' + vcardOf(inner.contactMessage);
  if (inner.contactsArrayMessage) return '[جهة اتصال] ' + (inner.contactsArrayMessage.contacts || []).map(vcardOf).join('\n');
  const poll = inner.pollCreationMessage || inner.pollCreationMessageV2 || inner.pollCreationMessageV3 || inner.pollCreationMessageV4;
  if (poll) return `[تصويت] ${poll.name || ''}\n${(poll.options || []).map((o) => '• ' + o.optionName).join('\n')}`;
  if (inner.eventMessage) return `[مناسبة] ${inner.eventMessage.name || ''}${inner.eventMessage.description ? '\n' + inner.eventMessage.description : ''}`;
  if (inner.buttonsResponseMessage) return inner.buttonsResponseMessage.selectedDisplayText || '[ردّ]';
  if (inner.listResponseMessage) return inner.listResponseMessage.title || '[ردّ]';
  if (inner.templateButtonReplyMessage) return inner.templateButtonReplyMessage.selectedDisplayText || '[ردّ]';
  if (inner.interactiveResponseMessage) return inner.interactiveResponseMessage.body?.text || '[ردّ]';
  const tpl = inner.templateMessage?.hydratedTemplate || inner.templateMessage?.hydratedFourRowTemplate;
  if (tpl) return [tpl.hydratedTitleText, tpl.hydratedContentText, tpl.hydratedFooterText].filter(Boolean).join('\n') || '[رسالة]';
  if (inner.buttonsMessage) return inner.buttonsMessage.contentText || '[رسالة]';
  if (inner.listMessage) return [inner.listMessage.title, inner.listMessage.description].filter(Boolean).join('\n') || '[رسالة]';
  if (inner.interactiveMessage) return inner.interactiveMessage.body?.text || '[رسالة]';
  if (inner.groupInviteMessage) return `[دعوة لمجموعة] ${inner.groupInviteMessage.groupName || ''}`;
  if (inner.productMessage) { const p = inner.productMessage.product || {}; return `[منتج] ${p.title || ''}${p.url ? '\n' + p.url : ''}`; }
  if (inner.orderMessage) return `[طلب] ${inner.orderMessage.message || ''}`;
  if (inner.call || inner.bcallMessage) return '[مكالمة]';
  return null; // reactions, edits and deletions are handled separately
}
// the message this one replies to, as a short line
function quoteOf(m) {
  const inner = unwrap(m.message || {});
  const ci = Object.values(inner).find((v) => v && typeof v === 'object' && v.contextInfo)?.contextInfo;
  if (!ci?.quotedMessage) return null;
  const t = textOf({ message: ci.quotedMessage });
  return t ? t.slice(0, 300) : null;
}

// ---------- media (images, voice notes, videos, files, stickers) saved so the CRM shows them like WhatsApp Web
export const MEDIA_DIR = path.join(DATA_DIR, 'media');
export const PIC_DIR = path.join(DATA_DIR, 'pics');
const MEDIA_MAX = 16 * 1024 * 1024;
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'application/pdf': 'pdf' };
function mediaOf(m) {
  const inner = unwrap(m.message || {});
  for (const [k, t] of [['imageMessage', 'image'], ['videoMessage', 'video'], ['ptvMessage', 'video'], ['audioMessage', 'audio'], ['documentMessage', 'doc'], ['stickerMessage', 'sticker']]) {
    const x = inner[k];
    if (x) {
      const mime = String(x.mimetype || '').split(';')[0];
      const ext = EXT[mime] || (x.fileName && /\.([a-z0-9]{1,5})$/i.exec(x.fileName)?.[1]?.toLowerCase()) || mime.split('/')[1]?.replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
      return { type: t, ext, size: Number(x.fileLength) || 0, inner: { ...m, message: inner } };
    }
  }
  return null;
}
async function saveMedia(uid, sock, m) {
  const md = mediaOf(m);
  if (!md || md.size > MEDIA_MAX || !m.key?.id) return null;
  const dl = (msg) => Promise.race([
    downloadMediaMessage(msg, 'buffer', {}),
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 45000)),
  ]);
  try {
    let buf;
    try { buf = await dl(md.inner); } catch (e) {
      // an old file's link has expired on WhatsApp's servers (403/404/410): ask the phone to upload it again, then retry.
      // (the library's own retry never fires: it reads error.status, but its errors carry output.statusCode)
      const st = e?.output?.statusCode || e?.status;
      if (!(st >= 400) || !sock.updateMediaMessage) throw e;
      const fresh = await Promise.race([sock.updateMediaMessage(md.inner), new Promise((_, rej) => setTimeout(() => rej(new Error('phone did not re-upload')), 60000))]);
      buf = await dl(fresh);
      console.log('wa media reuploaded', md.type);
    }
    if (!buf?.length) return null;
    fs.mkdirSync(MEDIA_DIR, { recursive: true });
    const name = `${uid}_${String(m.key.id).replace(/[^A-Za-z0-9_-]/g, '')}.${md.ext}`;
    fs.writeFileSync(path.join(MEDIA_DIR, name), buf);
    return { media: name, mtype: md.type };
  } catch (e) { console.log('wa media failed', md.type, e?.output?.statusCode || '', String(e.message).replace(/https?:\/\/\S+/, '[url]')); return null; }
}

// old chats: keep a small reference to each voice note / image instead of downloading thousands up front;
// the file is fetched from WhatsApp the first time someone opens it in the CRM
const rawOf = (m) => { const md = mediaOf(m); if (!md) return null; const r = JSON.stringify({ key: m.key, message: md.inner.message }, BufferJSON.replacer); return r.length < 60000 ? r : null; };
// old files are fetched in the background one at a time, so opening a chat finds them ready
const mediaQ = new Set(); let mediaBusy = false;
function queueMedia(id) {
  mediaQ.add(id);
  if (mediaBusy) return;
  mediaBusy = true;
  (async () => {
    while (mediaQ.size) {
      const ids = [...mediaQ].sort((a, b) => b - a); const id = ids[0]; mediaQ.delete(id);
      const row = await one('SELECT id, lead_id, media, mtype, wa_raw, wa_user FROM messages WHERE id=$1', [id]).catch(() => null);
      if (!row || row.media || !row.wa_raw) continue;
      const r = await fetchMedia(row).catch(() => null);
      if (r) { const l = await one('SELECT id, agent_id FROM leads WHERE id=$1', [row.lead_id]); if (l) emitLead(l); }
      await new Promise((res) => setTimeout(res, 400));
    }
  })().finally(() => { mediaBusy = false; });
}
const mediaFailed = new Map(); // message id -> time of the last failed download
export async function fetchMedia(row) {
  const s = sessions.get(row.wa_user);
  if (!row.wa_raw || s?.status !== 'open') return null;
  if (Date.now() - (mediaFailed.get(row.id) || 0) < 10 * 60000) return null;
  if (fetchMedia.busy?.has(row.id)) return fetchMedia.busy.get(row.id);
  let m; try { m = JSON.parse(row.wa_raw, BufferJSON.reviver); } catch { return null; }
  fetchMedia.busy ||= new Map();
  const job = (async () => {
    const r = await saveMedia(row.wa_user, s.sock, m);
    if (r) await q('UPDATE messages SET media=$2, mtype=$3 WHERE id=$1', [row.id, r.media, r.mtype]);
    else mediaFailed.set(row.id, Date.now());
    return r;
  })().finally(() => fetchMedia.busy.delete(row.id));
  fetchMedia.busy.set(row.id, job);
  return job;
}
// chats imported before media references were kept: ask the phone to send that chat's history again
const mediaAsked = new Map();
const MEDIA_PH = "body ~ '^\\[(رسالة صوتية|صورة|فيديو|ملف|ملصق)\\]'";
const mediaRounds = new Map(); // lead -> { n, anchor } while it keeps paging back through the phone
export async function syncChatMedia(lead, more = false) {
  const s = sessions.get(lead.wa_user);
  if (s?.status !== 'open' || !s.sock.fetchMessageHistory) return { ok: false, reason: 'offline' };
  if (!more && Date.now() - (mediaAsked.get(lead.id) || 0) < 120000) return { ok: true, waiting: true };
  if (!more) mediaRounds.set(lead.id, { n: 0, tried: [] });
  const rd = mediaRounds.get(lead.id) || { n: 0, tried: [] };
  // files the phone has already been asked about and could not give are skipped, so paging moves on to older ones
  const ph = await one(`SELECT wa_id, created_at FROM messages WHERE lead_id=$1 AND wa_user=$2 AND media IS NULL AND wa_raw IS NULL AND wa_id IS NOT NULL AND ${MEDIA_PH} AND NOT (wa_id = ANY($3::text[])) ORDER BY created_at DESC LIMIT 1`, [lead.id, lead.wa_user, rd.tried]);
  if (!ph || rd.n >= 25) { mediaRounds.delete(lead.id); return { ok: true, none: !ph, done: !!ph }; }
  // the request returns messages older than the one named, so name the message just after the newest missing one
  const anchor = (await one(`SELECT wa_id, dir, created_at FROM messages WHERE lead_id=$1 AND wa_user=$2 AND wa_id IS NOT NULL AND dir IN ('in','out') AND created_at > $3 ORDER BY created_at LIMIT 1`, [lead.id, lead.wa_user, ph.created_at]))
    || { wa_id: ph.wa_id, dir: 'in', created_at: ph.created_at };
  const h = await one('SELECT jid, from_me FROM wa_hist WHERE uid=$1 AND wa_id=$2', [lead.wa_user, anchor.wa_id]);
  const jid = h?.jid || lead.wa_jid;
  if (!jid) return { ok: false, reason: 'nojid' };
  mediaRounds.set(lead.id, { n: rd.n + 1, tried: [...rd.tried, ph.wa_id] });
  mediaAsked.set(lead.id, Date.now());
  try {
    await s.sock.fetchMessageHistory(50, { remoteJid: jid, id: anchor.wa_id, fromMe: h ? h.from_me : anchor.dir === 'out' }, new Date(anchor.created_at).getTime());
    console.log('wa media history requested', lead.id, 'round', rd.n + 1);
    return { ok: true, requested: true };
  } catch (e) { console.log('wa media history failed', e.message); return { ok: false, reason: 'failed' }; }
}

const UNAMES = new Map(); // message id -> sender's WhatsApp username (from the raw envelope)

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

// a number the client typed or shared as a contact card (the usual way to recover a hidden number)
function phoneFromMsg(m) {
  const msg = m.message || {};
  const inner = msg.ephemeralMessage?.message || msg.viewOnceMessage?.message || msg;
  const cards = [inner.contactMessage, ...(inner.contactsArrayMessage?.contacts || [])].filter(Boolean);
  for (const c of cards) { const w = /waid=(\d{7,15})/.exec(c.vcard || ''); if (w) return w[1]; }
  let t = inner.conversation || inner.extendedTextMessage?.text || '';
  t = t.replace(/[\u0660-\u0669]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[\u06F0-\u06F9]/g, (d) => d.charCodeAt(0) - 0x6F0);
  for (const x of t.match(/\+?\d[\d\s().-]{7,20}\d/g) || []) {
    let d = x.replace(/\D/g, '');
    if (d.startsWith('00')) d = d.slice(2);
    if (d.length < 9 || d.length > 15) continue;
    if (d.length <= 11 && d.startsWith('05')) d = (d.length === 11 ? '90' + d.slice(1) : '966' + d.slice(1)); // local TR (0532…) / SA (05…)
    return d;
  }
  return null;
}

async function handleMessage(uid, sock, m, type = 'notify') {
  const jid = m.key?.remoteJid;
  if (!jid || isJidGroup(jid) || isJidBroadcast(jid) || isJidNewsletter(jid) || isJidStatusBroadcast(jid)) return;
  // a reaction, an edit or a deletion changes a message we already have
  const raw0 = unwrap(m.message || {});
  if (raw0.reactionMessage?.key?.id) {
    const r = raw0.reactionMessage;
    const row = await one('UPDATE messages SET react=$3 WHERE wa_user=$1 AND wa_id=$2 RETURNING lead_id', [uid, r.key.id, r.text || null]);
    if (row) emitLead(await one('SELECT id, agent_id FROM leads WHERE id=$1', [row.lead_id]));
    return;
  }
  const pm = raw0.protocolMessage || m.message?.editedMessage?.message?.protocolMessage;
  if (pm?.key?.id) {
    let row = null;
    if (pm.editedMessage) { const t = textOf({ message: pm.editedMessage }); if (t) row = await one('UPDATE messages SET body=$3, edited_at=now() WHERE wa_user=$1 AND wa_id=$2 RETURNING lead_id', [uid, pm.key.id, t]); }
    else if (pm.type === 0 || pm.type === 'REVOKE') row = await one(`UPDATE messages SET body='[حذف المرسل هذه الرسالة]', media=NULL, wa_raw=NULL, mtype=NULL WHERE wa_user=$1 AND wa_id=$2 RETURNING lead_id`, [uid, pm.key.id]);
    if (row) emitLead(await one('SELECT id, agent_id FROM leads WHERE id=$1', [row.lead_id]));
    return;
  }
  const body = textOf(m);
  if (body == null) return;
  const quote = quoteOf(m);
  const fromMe = !!m.key.fromMe;
  const phone = await phoneOf(sock, m.key);
  if (jid.endsWith('@lid') && !fromMe) {
    const ci = Object.values(m.message || {}).find((v) => v && v.contextInfo)?.contextInfo;
    console.log('wa lid msg', uid, 'number sent:', !!(m.key.remoteJidAlt || m.key.senderPn), 'resolved:', !!phone,
      'key:', Object.keys(m.key).join(','), 'ad:', !!(ci?.externalAdReply || ci?.conversionSource), 'biz:', !!m.verifiedBizName);
  }
  const skip = (why) => console.log('wa skip', uid, why, jid.split('@')[1] || '');
  const ts = new Date((Number(m.messageTimestamp) || Date.now() / 1000) * 1000);

  // already stored (e.g. we sent it from the CRM)?
  if (m.key.id && (await one('SELECT 1 FROM messages WHERE wa_user=$1 AND wa_id=$2', [uid, m.key.id]))) return;

  // WhatsApp now often hides the number behind a private id (@lid): fall back to the chat id
  let lead = (phone && (await findLeadByPhone(phone))) || (await one('SELECT * FROM leads WHERE wa_jid=$1 ORDER BY created_at DESC LIMIT 1', [jid]));
  let isNew = false;
  if (!lead) {
    if (fromMe) return skip('own message to a non-lead');
    // catch-up batches right after linking are old chats: list them for import instead of creating leads
    if (type !== 'notify') { await ingestHistory(uid, { messages: [m] }, sock); return skip('old chat, kept for import'); }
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
  const med = type === 'notify' ? await saveMedia(uid, sock, m) : null;
  const lazyRaw = !med && type === 'notify' ? rawOf(m) : null; // download failed now: keep the reference, retried on open
  await q('INSERT INTO messages(lead_id,dir,body,wa_id,wa_user,created_at,media,mtype,quote,wa_raw) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING',
    [lead.id, fromMe ? 'out' : 'in', body, m.key.id, uid, ts, med?.media || null, med?.mtype || (lazyRaw ? mediaOf(m)?.type : null), quote, lazyRaw]);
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
    if (jid.endsWith('@lid') && !phone && !lead.phone) {
      const typed = phoneFromMsg(m);
      // a number typed in the chat may be someone else's: suggest it, a person confirms
      if (typed && typed !== lead.pn_suggest) {
        await q('UPDATE leads SET pn_suggest=$2 WHERE id=$1', [lead.id, typed]);
        await log(lead.id, `كتب العميل رقماً في المحادثة: +${typed} (بانتظار التأكيد)`);
        console.log('wa phone suggested', lead.id);
      }
    }
    const cur = await one('SELECT id, name, agent_id FROM leads WHERE id=$1', [lead.id]);
    // live alert (sound + toast): to the owner, or to admins when nobody owns it yet
    emit('msg', { lead: cur.id, name: cur.name, text: body.slice(0, 120), isNew },
      (u) => (cur.agent_id ? u.id === cur.agent_id : u.role === 'admin') || (isNew && u.role === 'admin'));
    // the same alert on the phone, even with the app closed (a brand-new lead already gets a 'lead' notification)
    if (!isNew) {
      const to = cur.agent_id ? [cur.agent_id] : (await all("SELECT id FROM users WHERE role='admin' AND active")).map((r) => r.id);
      pushTo(to, { title: cur.name, body: body.slice(0, 160) || 'رسالة جديدة', url: `/#leads?lead=${cur.id}`, tag: `m${cur.id}` }).catch(() => {});
    }
  }
  const uname = !fromMe && (UNAMES.get(m.key.id) || m.key.remoteJidUsername || m.key.senderUsername);
  if (uname) {
    const r = await q('UPDATE leads SET wa_username=$2 WHERE id=$1 AND wa_username IS DISTINCT FROM $2', [lead.id, String(uname).replace(/^@/, '').slice(0, 100)]);
    if (r.rowCount) { console.log('wa username saved', lead.id); await log(lead.id, `اسم المستخدم في واتساب: @${String(uname).replace(/^@/, '')}`); }
  }
  // refresh open screens only after everything about this message is saved
  emitLead(await one('SELECT id, agent_id FROM leads WHERE id=$1', [lead.id]));
  enrich(sock, lead.id, { phone, pushName: fromMe ? null : m.pushName, jid }).catch((e) => console.error('wa enrich', e.message));
}

// ---------- filling in the lead from WhatsApp: number, name, business-account details ----------
const PLACEHOLDER = (l) => !l.name || ['عميل واتساب', 'بدون اسم'].includes(l.name) || /^\+?\d[\d\s-]{5,}$/.test(l.name);
const probed = new Set(); // leads whose WhatsApp profile we already looked up this run

// a hidden-number lead (chat id only) whose number is now known: fill it in, or fold it into the lead that already has that number
async function attachPhone(jid, phone) {
  phone = normPhone(phone);
  if (phone.length < 7) return;
  const rows = await all("SELECT * FROM leads WHERE wa_jid=$1 AND coalesce(phone,'')=''", [jid]);
  for (const l of rows) {
    const other = await findLeadByPhone(phone);
    if (other && other.id !== l.id) {
      // same client already exists (e.g. from a Facebook form): move the chat history there, keep one card
      await q('UPDATE messages SET lead_id=$2 WHERE lead_id=$1', [l.id, other.id]);
      await q('UPDATE tasks SET lead_id=$2 WHERE lead_id=$1', [l.id, other.id]);
      await q('UPDATE activity SET lead_id=$2 WHERE lead_id=$1', [l.id, other.id]);
      await q('UPDATE notifs SET lead_id=$2 WHERE lead_id=$1', [l.id, other.id]);
      await q('UPDATE wa_chats SET lead_id=$2 WHERE lead_id=$1', [l.id, other.id]);
      await q(`UPDATE leads SET wa_jid=COALESCE(wa_jid,$2), wa_user=COALESCE(wa_user,$3), unread=unread+$4,
        last_msg_at=GREATEST(last_msg_at,$5), last_in_at=GREATEST(last_in_at,$6), last_out_at=GREATEST(last_out_at,$7),
        last_msg_text=CASE WHEN $5 >= coalesce(last_msg_at,'epoch') THEN $8 ELSE last_msg_text END,
        last_msg_dir=CASE WHEN $5 >= coalesce(last_msg_at,'epoch') THEN $9 ELSE last_msg_dir END WHERE id=$1`,
      [other.id, jid, l.wa_user, l.unread || 0, l.last_msg_at, l.last_in_at, l.last_out_at, l.last_msg_text, l.last_msg_dir]);
      await q('DELETE FROM leads WHERE id=$1', [l.id]);
      await log(other.id, `دُمجت محادثة واتساب مع هذا العميل بعد ظهور رقمه (+${phone})`);
      emitLead(l); emitLead(await one('SELECT id, agent_id FROM leads WHERE id=$1', [other.id]));
      console.log('wa merged lid lead', l.id, 'into', other.id);
    } else {
      await q(`UPDATE leads SET phone=$2, name=CASE WHEN $3 THEN '+'||$2 ELSE name END WHERE id=$1`, [l.id, phone, l.name === 'عميل واتساب']);
      await log(l.id, `أُضيف رقم الهاتف من واتساب: +${phone}`);
      emitLead(l);
      console.log('wa phone filled', l.id);
    }
  }
}

const timeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);
// what WhatsApp Web shows on a contact: photo, About line, username
async function profileOf(sock, l, jid) {
  const sets = {};
  const url = await timeout(sock.profilePictureUrl(jid, 'image').catch(() => null), 10000);
  if (url) {
    const r = await fetch(url).catch(() => null);
    if (r?.ok) {
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 500 && buf.length < 5e6) {
        fs.mkdirSync(PIC_DIR, { recursive: true });
        fs.writeFileSync(path.join(PIC_DIR, `${l.id}.jpg`), buf);
        sets.wa_pic = Date.now();
      }
    }
  } else if (l.wa_pic) sets.wa_pic = null; // photo removed or hidden: fall back to initials
  try {
    const qy = new USyncQuery().withStatusProtocol().withUsernameProtocol();
    qy.withUser(new USyncUser().withId(jid));
    const res = await timeout(sock.executeUSyncQuery(qy), 10000);
    const u = res?.list?.[0];
    if (u) {
      const about = typeof u.status === 'object' ? u.status?.status : u.status;
      if (about && about !== l.wa_about) sets.wa_about = String(about).slice(0, 500);
      if (u.username && u.username !== l.wa_username) sets.wa_username = String(u.username).replace(/^@/, '').slice(0, 100);
      console.log('wa profile', l.id, 'fields:', Object.keys(u).join(','), 'pic:', !!url);
    }
  } catch (e) { console.log('wa usync', e.message); }
  const keys = Object.keys(sets);
  if (keys.length) {
    await q(`UPDATE leads SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(',')} WHERE id=$1`, [l.id, ...keys.map((k) => sets[k])]);
    emitLead(l);
  }
}

async function enrich(sock, leadId, { phone, pushName, jid }) {
  let l = await one('SELECT * FROM leads WHERE id=$1', [leadId]);
  if (!l) return;
  if (phone && !l.phone && jid) { await attachPhone(jid, phone); l = await one('SELECT * FROM leads WHERE id=$1', [leadId]); if (!l) return; }
  const sets = {};
  if (pushName && PLACEHOLDER(l) && pushName.trim()) sets.name = pushName.trim().slice(0, 120);
  if (sock && jid && (!l.wa_info_at || Date.now() - new Date(l.wa_info_at) > 24 * 3600e3)) {
    await q('UPDATE leads SET wa_info_at=now() WHERE id=$1', [leadId]);
    await profileOf(sock, l, jid).catch((e) => console.log('wa profile', e.message));
  }
  // business accounts publish an email, website, address and description: copy what the lead is missing (once per run)
  if (!probed.has(leadId) && sock && jid) {
    probed.add(leadId);
    try {
      const b = await Promise.race([sock.getBusinessProfile(jid), new Promise((r) => setTimeout(r, 8000))]);
      if (b && (b.description || b.email || b.website?.length || b.address)) {
        if (b.email && !l.email) sets.email = String(b.email).slice(0, 200);
        // website / address go into their custom fields when those fields exist and are empty
        const fids = new Set(((await getSettings()).fields || []).map((f) => f.id));
        const cf = { ...(l.cf || {}) };
        if (fids.has('website') && b.website?.length && !cf.website) cf.website = b.website.join(' ');
        if (fids.has('address') && b.address && !cf.address) cf.address = b.address;
        if (JSON.stringify(cf) !== JSON.stringify(l.cf || {})) sets.cf = JSON.stringify(cf);
        if (!(l.cf || {})._wa_biz) {
          await q("UPDATE leads SET cf = cf || '{\"_wa_biz\": true}'::jsonb WHERE id=$1", [leadId]);
          await log(leadId, ['حساب واتساب للأعمال', b.category, b.description, b.email, (b.website || []).join(' '), b.address].filter(Boolean).join(' · ').slice(0, 900));
        }
      }
    } catch { /* not a business account, or WhatsApp refused */ }
  }
  const keys = Object.keys(sets);
  if (keys.length) {
    await q(`UPDATE leads SET ${keys.map((k, i) => `${k}=$${i + 2}${k === 'cf' ? '::jsonb' : ''}`).join(',')} WHERE id=$1`, [leadId, ...keys.map((k) => sets[k])]);
    if (sets.name) await log(leadId, `الاسم من واتساب: ${sets.name}`);
    emitLead(await one('SELECT id, agent_id FROM leads WHERE id=$1', [leadId]));
  }
}

// ---------- old chats (WhatsApp sends them once, right after linking) ----------
const skipJid = (j) => !j || isJidGroup(j) || isJidBroadcast(j) || isJidNewsletter(j) || isJidStatusBroadcast(j) || j.endsWith('@newsletter');
const pnOf = (j) => (j && j.endsWith('@s.whatsapp.net') ? j.split('@')[0].split(':')[0] : null);

export async function ingestHistory(uid, { chats = [], contacts = [], messages = [], lidPnMappings = [] }, sock = null) {
  const lid2pn = new Map(lidPnMappings.map((x) => [x.lid, x.pn]));
  for (const { lid, pn } of lidPnMappings) if (lid && pn) await attachPhone(lid, pn.split('@')[0].split(':')[0]).catch(() => {});
  const names = new Map();
  for (const c of contacts) {
    const nm = c.name || c.notify || c.verifiedName;
    for (const id of [c.id, c.lid, c.phoneNumber]) if (id && nm) names.set(id, nm);
    if (c.lid && c.phoneNumber) { lid2pn.set(c.lid, c.phoneNumber); await attachPhone(c.lid, c.phoneNumber.split('@')[0].split(':')[0]).catch(() => {}); }
  }
  const phoneFor = async (jid, key) => {
    let p = pnOf(jid) || pnOf(key?.remoteJidAlt) || pnOf(lid2pn.get(jid));
    if (!p && sock && jid.endsWith('@lid')) { try { p = pnOf(await sock.signalRepository?.lidMapping?.getPNForLID(jid)); } catch { /* ignore */ } }
    return p;
  };
  const touched = new Map(); // jid -> {phone,name}
  const note = async (jid, key, name) => {
    if (!touched.has(jid)) touched.set(jid, { phone: await phoneFor(jid, key), name: null });
    const t = touched.get(jid);
    if (!t.name) t.name = names.get(jid) || name || null;
    return t;
  };
  for (const c of chats) if (!skipJid(c.id)) await note(c.id, null, c.name);
  let saved = 0; const mediaLeads = new Set();
  for (const m of messages) {
    const jid = m.key?.remoteJid;
    if (skipJid(jid) || !m.key.id) continue;
    const body = textOf(m);
    if (body == null) continue;
    await note(jid, m.key, m.key.fromMe ? null : m.pushName);
    const ts = new Date((Number(m.messageTimestamp) || 0) * 1000);
    if (!+ts) continue;
    const raw = rawOf(m), mt = raw ? mediaOf(m).type : null;
    const r = await one(`INSERT INTO wa_hist(uid,jid,wa_id,from_me,body,ts,mtype,raw,quote) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT (uid, wa_id) DO UPDATE SET raw=COALESCE(wa_hist.raw, EXCLUDED.raw), mtype=COALESCE(wa_hist.mtype, EXCLUDED.mtype), quote=COALESCE(wa_hist.quote, EXCLUDED.quote) RETURNING (xmax = 0) AS ins`,
    [uid, jid, m.key.id, !!m.key.fromMe, body, ts, mt, raw, quoteOf(m)]);
    if (r?.ins) saved++;
    // the same message already sits in a lead's chat without its file: give it the reference
    if (raw) for (const x of await all('UPDATE messages SET wa_raw=$3, mtype=COALESCE(mtype,$4) WHERE wa_id=$1 AND wa_user=$2 AND media IS NULL AND wa_raw IS NULL RETURNING id, lead_id', [m.key.id, uid, raw, mt])) { mediaLeads.add(x.lead_id); queueMedia(x.id); }
  }
  for (const [jid, t] of touched) {
    const last = await one('SELECT body, from_me, ts, (SELECT count(*) FROM wa_hist WHERE uid=$1 AND jid=$2)::int n FROM wa_hist WHERE uid=$1 AND jid=$2 ORDER BY ts DESC LIMIT 1', [uid, jid]);
    if (!last) continue; // a chat with no text messages is not worth importing
    await q(`INSERT INTO wa_chats(uid,jid,name,phone,last_at,last_text,last_dir,n) VALUES($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT (uid,jid) DO UPDATE SET name=COALESCE(EXCLUDED.name,wa_chats.name), phone=COALESCE(EXCLUDED.phone,wa_chats.phone),
      last_at=EXCLUDED.last_at, last_text=EXCLUDED.last_text, last_dir=EXCLUDED.last_dir, n=EXCLUDED.n`,
    [uid, jid, t.name, t.phone, last.ts, last.body.slice(0, 200), last.from_me ? 'out' : 'in', last.n]);
  }
  // chats that belong to leads already in the CRM: add the old messages to them straight away
  const linked = await autoLinkHistory(uid);
  for (const id of mediaLeads) {
    const l = await one('SELECT id, agent_id, wa_user, wa_jid FROM leads WHERE id=$1', [id]);
    if (!l) continue;
    emitLead(l);
    // older files still missing in this chat: ask the phone for the next, older batch
    if (mediaRounds.has(id)) setTimeout(() => syncChatMedia(l, true).catch(() => {}), 2500);
  }
  // a batch with no files in it still moves the paging point back: carry on for chats being paged on this number
  for (const id of mediaRounds.keys()) {
    if (mediaLeads.has(id)) continue;
    const l = await one('SELECT id, agent_id, wa_user, wa_jid FROM leads WHERE id=$1 AND wa_user=$2', [id, uid]);
    if (l) setTimeout(() => syncChatMedia(l, true).catch(() => {}), 2500);
  }
  if (mediaLeads.size) console.log('wa media refs', uid, 'leads', mediaLeads.size);
  if (saved || touched.size) console.log('wa history', uid, 'messages', saved, 'chats', touched.size, 'linked', linked);
  if (saved) emit('wahist', { uid }, (u) => u.role === 'admin' || u.id === uid);
  return { saved, chats: touched.size, linked };
}

async function autoLinkHistory(uid) {
  const rows = await all('SELECT jid, phone FROM wa_chats WHERE uid=$1 AND lead_id IS NULL AND NOT hidden', [uid]);
  let n = 0;
  for (const c of rows) {
    const lead = (c.phone && (await findLeadByPhone(c.phone))) || (await one('SELECT * FROM leads WHERE wa_jid=$1 LIMIT 1', [c.jid]));
    if (lead) { await moveHistory(uid, c.jid, lead.id); n++; }
  }
  return n;
}

async function moveHistory(uid, jid, leadId) {
  const added = await all(`INSERT INTO messages(lead_id,dir,body,wa_id,wa_user,created_at,mtype,wa_raw,quote)
    SELECT $3, CASE WHEN from_me THEN 'out' ELSE 'in' END, body, wa_id, uid, ts, mtype, raw, quote FROM wa_hist WHERE uid=$1 AND jid=$2 ON CONFLICT DO NOTHING RETURNING id, (wa_raw IS NOT NULL) AS lazy`, [uid, jid, leadId]);
  for (const x of added) if (x.lazy) queueMedia(x.id);
  await q('UPDATE wa_chats SET lead_id=$3 WHERE uid=$1 AND jid=$2', [uid, jid, leadId]);
  // keep the lead's "last message" in step, without raising unread counts for old messages
  await q(`UPDATE leads l SET last_msg_at=m.created_at, last_msg_text=left(m.body,300), last_msg_dir=m.dir,
      last_in_at=GREATEST(l.last_in_at, (SELECT max(created_at) FROM messages WHERE lead_id=l.id AND dir='in')),
      last_out_at=GREATEST(l.last_out_at, (SELECT max(created_at) FROM messages WHERE lead_id=l.id AND dir='out')),
      wa_jid=COALESCE(l.wa_jid,$2), wa_user=COALESCE(l.wa_user,$3)
    FROM (SELECT created_at, body, dir FROM messages WHERE lead_id=$1 AND dir IN ('in','out') ORDER BY created_at DESC LIMIT 1) m
    WHERE l.id=$1 AND (l.last_msg_at IS NULL OR m.created_at >= l.last_msg_at)`, [leadId, jid, uid]);
}

export async function historyList(uid) {
  return all(`SELECT c.jid, c.name, c.phone, c.last_at, c.last_text, c.last_dir, c.n, c.lead_id, l.name lead_name
    FROM wa_chats c LEFT JOIN leads l ON l.id=c.lead_id WHERE c.uid=$1 AND NOT c.hidden ORDER BY c.last_at DESC NULLS LAST LIMIT 2000`, [uid]);
}

export async function historyImport(uid, jids, by) {
  const owner = await one('SELECT id, in_pool, active FROM users WHERE id=$1', [uid]);
  const out = [];
  for (const jid of jids) {
    const c = await one('SELECT * FROM wa_chats WHERE uid=$1 AND jid=$2', [uid, jid]);
    if (!c) continue;
    let leadId = c.lead_id;
    if (!leadId) {
      const lead = (c.phone && (await findLeadByPhone(c.phone))) || (await createLead(
        { name: c.name || (c.phone ? '+' + c.phone : 'عميل واتساب'), phone: c.phone || '', src: 'wa', agentId: owner?.active ? uid : null,
          createdAt: (await one('SELECT min(ts) t FROM wa_hist WHERE uid=$1 AND jid=$2', [uid, jid]))?.t },
        { by, distribute: false }));
      if (!lead) continue;
      leadId = lead.id;
      await log(leadId, 'استُورد من محادثات واتساب القديمة', by);
    }
    await moveHistory(uid, jid, leadId);
    out.push(leadId);
  }
  for (const id of out) emitLead(await one('SELECT id, agent_id FROM leads WHERE id=$1', [id]));
  return out;
}

export async function historyHide(uid, jids, hidden = true) {
  await q('UPDATE wa_chats SET hidden=$3 WHERE uid=$1 AND jid = ANY($2)', [uid, jids, hidden]);
}

// the person pressed "connect": never wait on a stuck reconnect loop. If the saved link keeps failing, start over with a new QR.
export async function connect(uid) {
  const prev = sessions.get(uid);
  if (prev?.sock && ['open', 'qr'].includes(prev.status)) return publicState(uid);
  const registered = (() => { try { return !!JSON.parse(fs.readFileSync(path.join(dirFor(uid), 'creds.json'), 'utf8')).registered; } catch { return false; } })();
  // a saved link is tried once more before it is thrown away; pressing connect again while it still fails starts a new QR
  const stuck = registered ? !!prev?.resumeTried && ((fails.get(uid) || 0) >= 2 || prev?.status === 'failed') : ((fails.get(uid) || 0) >= 2 || prev?.status === 'failed');
  if (prev?.sock) { prev.status = 'disconnected'; try { prev.sock.end(); } catch { /* ignore */ } }
  sessions.delete(uid); fails.delete(uid);
  if (stuck) fs.rmSync(dirFor(uid), { recursive: true, force: true });
  const r = await start(uid);
  const ns = sessions.get(uid); if (ns && registered && !stuck) ns.resumeTried = true;
  return r;
}

// WhatsApp closes the connection (428/405) when the web client version is stale: take the version WhatsApp Web
// itself serves, fall back to the Baileys repository, cache it for 30 minutes
let VER = null;
async function waVersion() {
  if (VER && Date.now() - VER.at < 30 * 60 * 1000) return VER.v;
  const lim = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 6000))]);
  let v, src = 'default';
  try { const r = await lim(fetchLatestWaWebVersion({})); if (r.isLatest) { v = r.version; src = 'web'; } } catch { /* try next */ }
  if (!v) try { const r = await lim(fetchLatestBaileysVersion()); if (r.isLatest) { v = r.version; src = 'repo'; } } catch { /* default */ }
  console.log('wa version', (v || []).join('.') || 'built-in', src);
  if (v) VER = { v, at: Date.now() };
  return v;
}

export async function start(uid) {
  const prev = sessions.get(uid);
  if (prev?.sock && ['open', 'connecting', 'qr'].includes(prev.status)) return publicState(uid);
  const dir = dirFor(uid);
  fs.mkdirSync(dir, { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(dir);
  // a linked session must keep the device type it was linked with; new links use Desktop (fuller chat history)
  const bf = path.join(dir, 'browser.json');
  let kind = 'Desktop';
  try { kind = JSON.parse(fs.readFileSync(bf, 'utf8')).kind; } catch { if (state.creds?.registered || state.creds?.me) kind = 'Chrome'; }
  try { fs.writeFileSync(bf, JSON.stringify({ kind })); } catch { /* ignore */ }
  let version;
  version = await waVersion();
  const sock = makeWASocket({
    auth: state, logger, version, browser: Browsers.macOS(kind),
    markOnlineOnConnect: false, syncFullHistory: true, shouldSyncHistoryMessage: () => true, generateHighQualityLinkPreview: false,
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
      fails.delete(uid);
      sess.status = 'open'; sess.qr = null; sess.error = null; sess.resumeTried = false; fails.delete(uid);
      sess.me = jidNormalizedUser(sock.user?.id || '').split('@')[0];
      pushState(uid);
      setTimeout(retryLids, 20000).unref?.();
      setTimeout(() => backfillProfiles(uid, sock).catch((e) => console.log('wa backfill', e.message)), 40000).unref?.();
    }
    if (u.connection === 'close') {
      const code = u.lastDisconnect?.error?.output?.statusCode;
      if (['disconnected', 'failed'].includes(sess.status)) return; // stopped on purpose
      if (code === DisconnectReason.loggedOut) {
        fs.rmSync(dir, { recursive: true, force: true });
        sess.status = 'disconnected'; sess.me = null; sess.error = 'فُصل الرقم من الهاتف';
        pushState(uid);
        notify(uid, 'wa', 'انفصل واتساب عن النظام، اربطه مرة أخرى من صفحة التكاملات');
        all("SELECT id FROM users WHERE role='admin' AND active AND id<>$1", [uid]).then(async (admins) => {
          const u = await one('SELECT name FROM users WHERE id=$1', [uid]);
          for (const a of admins) await notify(a.id, 'wa', `انفصل رقم واتساب ${u?.name || ''} من الهاتف (الأجهزة المرتبطة). يحتاج إلى ربط من جديد`);
        }).catch(() => {});
        return;
      }
      sess.status = 'connecting';
      pushState(uid);
      const n = (fails.get(uid) || 0) + 1; fails.set(uid, n);
      if (code === 428 || code === 405) VER = null;
      // a brand-new link that keeps being refused: fall back to the device type that linked fine before
      if (!state.creds?.registered && n >= 2 && kind !== 'Chrome') { try { fs.writeFileSync(bf, JSON.stringify({ kind: 'Chrome' })); } catch { /* ignore */ } console.log('wa', uid, 'new link: switching device type to Chrome'); }
      // a link that already works (registered) and drops on WhatsApp's side (500/503/408/428...): never give up,
      // keep retrying with a growing wait (up to 5 minutes). Only a brand-new link that keeps failing stops.
      const linked = !!state.creds?.registered && ![401, 403, 440].includes(code);
      if (linked && n === 6) {
        sess.error = 'واتساب لا يستجيب حالياً، النظام يعيد المحاولة تلقائياً';
        pushState(uid);
        console.log('wa', uid, 'still retrying after', n, 'failures, code', code);
      }
      if (!linked && n >= 6 && code !== DisconnectReason.restartRequired) {
        sess.status = 'failed'; sess.qr = null;
        sess.error = 'تعذّر الاتصال بالربط الحالي. اضغط "ربط واتساب" وامسح الرمز من جديد.';
        try { sock.end(); } catch { /* ignore */ }
        pushState(uid);
        notify(uid, 'wa', 'انقطع اتصال واتساب ولم ينجح الاتصال التلقائي. افتح صفحة التكاملات واربط الرقم من جديد.');
        console.log('wa', uid, 'gave up after', n, 'failures');
        return;
      }
      const wait = code === DisconnectReason.restartRequired ? 1000 : Math.min(linked ? 300000 : 120000, 3000 * 2 ** Math.min(n - 1, 7));
      setTimeout(() => { if (sessions.get(uid) === sess) { sess.status = 'reconnecting'; sessions.delete(uid); start(uid).catch(console.error); } }, wait);
    }
  });
  sock.ev.on('lid-mapping.update', (x) => { const list = Array.isArray(x) ? x : [x]; for (const { lid, pn } of list) if (lid && pn) attachPhone(lid, pn.split('@')[0].split(':')[0]).catch(() => {}); });
  const onContacts = (cs) => { for (const c of cs || []) { if (c.username) { const j = c.lid || c.id; if (j) q('UPDATE leads SET wa_username=$2 WHERE wa_jid=$1 AND wa_username IS NULL', [j, String(c.username).replace(/^@/, '')]).catch(() => {}); } const lid = c.lid || (c.id?.endsWith('@lid') ? c.id : null); const pn = c.phoneNumber || (c.id?.endsWith('@s.whatsapp.net') ? c.id : null); if (lid && pn) attachPhone(lid, pn.split('@')[0].split(':')[0]).catch(() => {}); } };
  sock.ev.on('contacts.upsert', onContacts);
  sock.ev.on('contacts.update', onContacts);
  sock.ev.on('messaging-history.set', (h) => ingestHistory(uid, h, sock).catch((e) => console.error('wa history', e)));
  // diagnostics: which fields WhatsApp sends with a hidden-number message (field names only, never values)
  sock.ws.on('CB:message', (node) => {
    try {
      const a = node?.attrs || {};
      if (String(a.from || '').endsWith('@lid')) { const v = String(a.username ?? ''); console.log('wa uname attr len', v.length, 'shape', !v ? 'empty' : /^\d+$/.test(v) ? 'digits' : /^[a-z0-9._]+$/i.test(v) ? 'handle' : 'other'); }
      if (a.username && a.id) { UNAMES.set(a.id, a.username); if (UNAMES.size > 2000) UNAMES.delete(UNAMES.keys().next().value); }
      if (!String(a.from || '').endsWith('@lid')) return;
      const pnFields = Object.keys(a).filter((k) => String(a[k]).includes('@s.whatsapp.net'));
      const kids = (Array.isArray(node.content) ? node.content : []).map((c) => c.tag);
      console.log('wa lid stanza', uid, 'attrs:', Object.keys(a).join(','), 'pn in:', pnFields.join(',') || 'none', 'children:', kids.join(','));
    } catch { /* ignore */ }
  });
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify' && type !== 'append') return;
    console.log('wa upsert', uid, type, messages.length);
    for (const m of messages) {
      try { await handleMessage(uid, sock, m, type); } catch (e) { console.error('wa message error', e); }
    }
  });
  return publicState(uid);
}

export async function logout(uid) {
  const s = sessions.get(uid);
  if (s) { s.status = 'disconnected'; try { await Promise.race([s.sock?.logout(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 5000))]); } catch { try { s.sock?.end(); } catch {} } }
  fails.delete(uid);
  fs.rmSync(dirFor(uid), { recursive: true, force: true });
  sessions.set(uid, { status: 'disconnected', me: null, sent: [] });
  pushState(uid);
}

// hand a linked number to another user without a new QR: close it, move its saved link to the new owner, reconnect
export const hasLink = (uid) => { try { return !!JSON.parse(fs.readFileSync(path.join(dirFor(uid), 'creds.json'), 'utf8')).registered; } catch { return false; } };
export async function moveNumber(from, to) {
  if (!hasLink(from)) return false;
  if (hasLink(to)) throw Object.assign(new Error('الشخص الجديد عنده رقم واتساب مربوط بالفعل. افصله الأول أو انقل بدون الرقم'), { status: 400 });
  const s = sessions.get(from);
  sessions.delete(from); fails.delete(from); down.delete(from);
  if (s?.sock) { s.status = 'disconnected'; try { s.sock.end(); } catch { /* ignore */ } }
  await new Promise((r) => setTimeout(r, 1500));
  const t = sessions.get(to); if (t?.sock) { try { t.sock.end(); } catch { /* ignore */ } }
  sessions.delete(to); fails.delete(to);
  fs.rmSync(dirFor(to), { recursive: true, force: true });
  fs.renameSync(dirFor(from), dirFor(to));
  sessions.set(from, { status: 'disconnected', me: null, sent: [] }); pushState(from);
  await start(to);
  console.log('wa number moved', from, '->', to);
  return true;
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

// voice notes recorded in the browser (webm/ogg/mp4) become WhatsApp voice notes: ogg/opus mono
function toOpus(buf) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(MEDIA_DIR, { recursive: true });
    const base = path.join(MEDIA_DIR, 'tmp_' + Date.now() + '_' + Math.random().toString(36).slice(2));
    fs.writeFileSync(base + '.in', buf);
    execFile(ffmpegPath, ['-y', '-loglevel', 'error', '-i', base + '.in', '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '32k', '-application', 'voip', base + '.ogg'], { timeout: 60000 }, (err) => {
      try {
        if (err) return reject(new Error('تعذّر تحويل التسجيل الصوتي'));
        resolve(fs.readFileSync(base + '.ogg'));
      } finally { for (const f of [base + '.in', base + '.ogg']) fs.promises.unlink(f).catch(() => {}); }
    });
  });
}

const KIND = (mime, voice) => voice ? 'audio' : /^image\/(jpeg|png|webp|gif)$/.test(mime) && mime !== 'image/gif' ? 'image' : /^video\/mp4$/.test(mime) ? 'video' : /^audio\//.test(mime) ? 'audio' : 'doc';
// send an image / video / voice note / file from the CRM; returns what to store
export async function sendMedia(uid, lead, { buf, mime, name, caption, voice }) {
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
  const kind = KIND(mime, voice);
  let content, ext, body;
  if (kind === 'audio') {
    buf = voice || !/ogg/.test(mime) ? await toOpus(buf) : buf;
    content = { audio: buf, mimetype: 'audio/ogg; codecs=opus', ptt: true }; ext = 'ogg'; body = '[رسالة صوتية]';
  } else if (kind === 'image') {
    content = { image: buf, caption: caption || undefined, mimetype: mime }; ext = EXT[mime] || 'jpg'; body = '[صورة] ' + (caption || '');
  } else if (kind === 'video') {
    content = { video: buf, caption: caption || undefined, mimetype: mime }; ext = 'mp4'; body = '[فيديو] ' + (caption || '');
  } else {
    const fileName = String(name || 'file').slice(0, 120);
    content = { document: buf, mimetype: mime || 'application/octet-stream', fileName, caption: caption || undefined };
    ext = (/\.([a-z0-9]{1,5})$/i.exec(fileName)?.[1] || EXT[mime] || 'bin').toLowerCase(); body = '[ملف] ' + fileName + (caption ? '\n' + caption : '');
  }
  const res = await s.sock.sendMessage(jid, content);
  s.sent.push(now);
  const waId = res?.key?.id || 'crm' + now;
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  const file = `${uid}_${String(waId).replace(/[^A-Za-z0-9_-]/g, '')}.${ext}`;
  fs.writeFileSync(path.join(MEDIA_DIR, file), buf);
  return { waId: res?.key?.id, jid, media: file, mtype: kind === 'doc' ? 'doc' : kind, body: body.trim() };
}

// hidden-number leads whose number may have become known since (contact sync, later messages)
async function retryLids() {
  try {
    const rows = await all("SELECT DISTINCT wa_jid, wa_user FROM leads WHERE wa_jid LIKE '%@lid' AND coalesce(phone,'')='' LIMIT 200");
    for (const r of rows) {
      const s = sessions.get(r.wa_user);
      if (!s?.sock || s.status !== 'open') continue;
      const pn = await s.sock.signalRepository?.lidMapping?.getPNForLID(r.wa_jid).catch(() => null);
      if (pn) await attachPhone(r.wa_jid, pn.split('@')[0].split(':')[0]);
    }
    if (rows.length) console.log('wa lid retry', rows.length, 'hidden');
  } catch (e) { console.error('wa lid retry', e.message); }
}
setInterval(retryLids, 10 * 60 * 1000).unref();

// after connecting: photo / About / username for the leads that chatted on this number and were never looked up
async function backfillProfiles(uid, sock) {
  const rows = await all(`SELECT * FROM leads WHERE wa_user=$1 AND wa_jid IS NOT NULL AND wa_info_at IS NULL
    ORDER BY last_msg_at DESC NULLS LAST LIMIT 150`, [uid]);
  let pics = 0;
  for (const l of rows) {
    if (sessions.get(uid)?.sock !== sock || sessions.get(uid)?.status !== 'open') return;
    await q('UPDATE leads SET wa_info_at=now() WHERE id=$1', [l.id]);
    await profileOf(sock, l, l.wa_jid).catch(() => {});
    if ((await one('SELECT wa_pic FROM leads WHERE id=$1', [l.id]))?.wa_pic) pics++;
    await new Promise((r) => setTimeout(r, 1500)); // gentle pace
  }
  if (rows.length) console.log('wa backfill', uid, 'leads', rows.length, 'photos', pics);
}

// watchdog: a linked number that stays off for 10 minutes alerts every manager (and its owner) on their phones;
// another alert when it comes back. Numbers stopped on purpose (disconnected from the CRM) are not watched.
const down = new Map(); // uid -> { since, alerted }
const DOWN_MS = +process.env.WA_DOWN_MS || 10 * 60000;
async function alertDown(uid, back) {
  const u = await one('SELECT name FROM users WHERE id=$1', [uid]);
  const admins = await all("SELECT id FROM users WHERE role='admin' AND active");
  const to = new Set([...admins.map((a) => a.id), uid]);
  const txt = back ? `عاد رقم واتساب ${u?.name || ''} للاتصال، والرسائل التي وصلت خلال الانقطاع تُستلم الآن`
    : `رقم واتساب ${u?.name || ''} غير متصل منذ أكثر من 10 دقائق. الرسائل الجديدة لا تظهر في النظام حتى يعود. النظام يعيد المحاولة تلقائياً؛ تأكد أن هاتف المندوب يعمل ومتصل بالإنترنت`;
  for (const id of to) await notify(id, 'wa', txt).catch(() => {});
  console.log('wa watchdog', uid, back ? 'back' : 'down alert');
}
setInterval(() => {
  const base = path.join(DATA_DIR, 'wa');
  let dirs = []; try { dirs = fs.readdirSync(base).filter((d) => { try { return !!JSON.parse(fs.readFileSync(path.join(base, d, 'creds.json'), 'utf8')).registered; } catch { return false; } }).map(Number); } catch { /* none */ } // completed links only
  for (const uid of dirs) {
    const st = sessions.get(uid)?.status;
    if (st === 'disconnected') { down.delete(uid); continue; } // stopped on purpose
    if (st === 'open') { const d = down.get(uid); if (d?.alerted) alertDown(uid, true).catch(() => {}); down.delete(uid); continue; }
    const d = down.get(uid) || { since: Date.now(), alerted: false };
    down.set(uid, d);
    if (!d.alerted && Date.now() - d.since > DOWN_MS) { d.alerted = true; alertDown(uid, false).catch(() => {}); }
    // a session that is not even trying any more gets restarted
    if (!st || st === 'failed') start(uid).catch(() => {});
  }
}, Math.min(60000, DOWN_MS / 2)).unref?.();

export function bootAll() {
  const base = path.join(DATA_DIR, 'wa');
  if (!fs.existsSync(base)) return;
  for (const d of fs.readdirSync(base)) {
    if (fs.existsSync(path.join(base, d, 'creds.json'))) start(Number(d)).catch((e) => console.error('wa boot', d, e));
  }
}

export const isOpen = (uid) => sessions.get(uid)?.status === 'open';
export const acceptPhone = (jid, phone) => attachPhone(jid, phone);
export const __test = { attachPhone, enrich, phoneFromMsg, mediaOf, profileOf, textOf, quoteOf };

// refresh a lead's photo / About / username on demand
export async function refreshProfile(lead) {
  const s = sessions.get(lead.wa_user) || sessions.get(lead.agent_id);
  if (!s?.sock || s.status !== 'open') return false;
  const jid = lead.wa_jid || (lead.phone ? normPhone(lead.phone) + '@s.whatsapp.net' : null);
  if (!jid) return false;
  await q('UPDATE leads SET wa_info_at=now() WHERE id=$1', [lead.id]);
  await profileOf(s.sock, lead, jid);
  return true;
}
