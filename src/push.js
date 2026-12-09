// Phone / desktop push notifications (Web Push). They reach the device even when the app is closed.
// VAPID keys are created once and kept in settings, so no extra configuration is needed.
import webpush from 'web-push';
import { q, all, getSettings, setSetting } from './db.js';

let ready = null;
async function init() {
  const s = await getSettings();
  let v = s.vapid;
  if (!v?.publicKey) { v = webpush.generateVAPIDKeys(); await setSetting('vapid', v); }
  webpush.setVapidDetails(process.env.PUBLIC_URL || 'https://crm-production-84c15dcb.up.railway.app', v.publicKey, v.privateKey);
  return v.publicKey;
}
export const publicKey = () => (ready ||= init().catch((e) => { ready = null; throw e; }));

export async function saveSub(userId, sub, ua) {
  if (!sub?.endpoint || !/^https:\/\//.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) throw new Error('اشتراك غير صالح');
  await q(`INSERT INTO push_subs(endpoint, user_id, keys, ua) VALUES($1,$2,$3,$4)
    ON CONFLICT(endpoint) DO UPDATE SET user_id=$2, keys=$3, ua=$4, created_at=now()`, [sub.endpoint, userId, sub.keys, String(ua || '').slice(0, 200)]);
}
export const dropSub = (endpoint) => q('DELETE FROM push_subs WHERE endpoint=$1', [endpoint]);

// payload: { title, body, url, tag }
export async function pushTo(userIds, payload) {
  const ids = [...new Set([].concat(userIds).filter(Boolean).map(Number))];
  if (!ids.length) return;
  try { await publicKey(); } catch (e) { console.error('push init', e.message); return; }
  const subs = await all('SELECT s.endpoint, s.keys FROM push_subs s JOIN users u ON u.id=s.user_id WHERE s.user_id = ANY($1) AND u.active', [ids]);
  const body = JSON.stringify(payload);
  await Promise.all(subs.map((s) => webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, body, { TTL: 3600, urgency: 'high' })
    .catch((e) => { if ([404, 410].includes(e.statusCode)) return dropSub(s.endpoint); console.error('push failed', e.statusCode || e.message); })));
}
