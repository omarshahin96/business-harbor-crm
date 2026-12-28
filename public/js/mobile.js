// ---------- the phone app: install, push notifications, the "More" sheet ----------
const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const STANDALONE = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isPhone = () => matchMedia('(max-width:820px)').matches;
let SWREG = null, PUSH_ON = false, INSTALL_EVT = null;

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').then((r) => { SWREG = r; syncPush(); }).catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.url) location.hash = new URL(e.data.url, location.origin).hash; });
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); INSTALL_EVT = e; });
window.addEventListener('appinstalled', () => { INSTALL_EVT = null; toast('تم تثبيت التطبيق على جهازك'); });

const b64u = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };

// keep this device's subscription stored on the server (after sign-in, and whenever the app opens)
async function syncPush() {
  if (!SWREG || !ME || !('PushManager' in window) || Notification.permission !== 'granted') return;
  try {
    let sub = await SWREG.pushManager.getSubscription();
    if (!sub) { const { key } = await api('/api/push/key'); sub = await SWREG.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) }); }
    await api('/api/push/sub', { method: 'POST', body: { sub: sub.toJSON() } });
    PUSH_ON = true;
  } catch { PUSH_ON = false; }
}

async function enablePush() {
  if (IS_IOS && !STANDALONE) return iosInstallDialog(true);
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return toast('هذا المتصفح لا يدعم الإشعارات', true);
  const p = await Notification.requestPermission();
  if (p !== 'granted') return toast(p === 'denied' ? 'الإشعارات محظورة لهذا الموقع. فعّلها من إعدادات المتصفح ثم حاول مرة أخرى' : 'الإشعارات غير مفعّلة', true);
  if (!SWREG) SWREG = await navigator.serviceWorker.ready;
  await syncPush();
  if (!PUSH_ON) return toast('تعذّر تفعيل الإشعارات على هذا الجهاز', true);
  const r = await api('/api/push/test', { method: 'POST' }).catch(() => null);
  toast(r ? 'تم تفعيل الإشعارات على هذا الجهاز. أرسلنا إشعاراً تجريبياً' : 'تم تفعيل الإشعارات');
}

function iosInstallDialog(forPush) {
  dialog(`${dHead(forPush ? 'الإشعارات على الآيفون' : 'تثبيت التطبيق على الآيفون')}
<div class="db"><p class="muted" style="margin-top:0">${forPush ? 'الآيفون يرسل الإشعارات فقط للتطبيق المثبّت على الشاشة الرئيسية. ثبّته أولاً (دقيقة واحدة):' : 'من متصفح Safari:'}</p>
<ol class="steps"><li>اضغط زر <b>المشاركة</b> <svg class="i s"><use href="#i-share"/></svg> أسفل الشاشة</li><li>اختر <b>«إضافة إلى الشاشة الرئيسية»</b></li><li>اضغط <b>«إضافة»</b>، ثم افتح التطبيق من أيقونة <b>مرسى الأعمال</b></li>${forPush ? '<li>من داخل التطبيق: <b>المزيد ← تفعيل الإشعارات</b></li>' : ''}</ol></div>
<div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn pri" data-close>تمام</button></div></div>`);
  bindClose();
}

async function installApp() {
  if (STANDALONE) return toast('التطبيق مثبّت بالفعل');
  if (INSTALL_EVT) { INSTALL_EVT.prompt(); const r = await INSTALL_EVT.userChoice.catch(() => null); INSTALL_EVT = null; if (r?.outcome === 'accepted') closeSheet(); return; }
  if (IS_IOS) return iosInstallDialog(false);
  dialog(`${dHead('تثبيت التطبيق')}
<div class="db"><ol class="steps"><li>افتح قائمة المتصفح <b>⋮</b></li><li>اختر <b>«تثبيت التطبيق»</b> أو <b>«إضافة إلى الشاشة الرئيسية»</b></li><li>افتح التطبيق من أيقونة <b>مرسى الأعمال</b></li></ol>
<div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn pri" data-close>تمام</button></div></div>`);
  bindClose();
}

// the "More" sheet on the phone: the pages that don't fit the bottom bar, plus account actions
function openSheet() {
  const sh = $('sheet'), it = (id, icon, label, sub = '') => `<button class="si" data-si="${id}">${ico(icon)}<span>${label}${sub ? `<small>${sub}</small>` : ''}</span></button>`;
  sh.innerHTML = `<div class="sgrab"></div><div class="shd"><span class="av">${esc((ME.name || '?').slice(0, 1))}</span><div><b>${esc(ME.name)}</b><small>${isAdmin() ? 'مدير' : 'مندوب'}</small></div></div>
${it('deals', 'money', 'الصفقات')}${ME.pr ? it('pr', 'key', 'العلاقات العامة') : ''}${isAdmin() ? it('reports', 'chart', 'التقارير') : ''}${it('integrations', 'plug', 'التكاملات', 'ربط واتساب')}${isAdmin() ? it('settings', 'gear', 'الإعدادات') : ''}
<hr>${it('push', 'bell', 'تفعيل الإشعارات', PUSH_ON ? 'مفعّلة على هذا الجهاز' : 'تنبيه بكل عميل ورسالة جديدة')}
${STANDALONE ? '' : it('install', 'dl', 'تثبيت التطبيق', 'أيقونة على الشاشة الرئيسية')}
${it('lang', 'chat', LANG === 'en' ? 'العربية' : 'English')}${it('pw', 'user', 'كلمة المرور')}${it('out', 'out', 'تسجيل الخروج')}`;
  sh.classList.add('open'); $('scrim').classList.add('sheet-on');
  sh.querySelectorAll('[data-si]').forEach((b) => b.onclick = () => {
    const k = b.dataset.si; closeSheet();
    if (['deals', 'pr', 'reports', 'integrations', 'settings'].includes(k)) location.hash = k;
    else if (k === 'push') enablePush();
    else if (k === 'install') installApp();
    else if (k === 'lang') $('langB').click();
    else if (k === 'pw') pwDialog(false);
    else if (k === 'out') $('logout').click();
  });
}
function closeSheet() { $('sheet').classList.remove('open'); $('scrim').classList.remove('sheet-on'); }
$('navMore').onclick = (e) => { e.preventDefault(); $('sheet').classList.contains('open') ? closeSheet() : openSheet(); };
$('scrim').addEventListener('click', closeSheet);
window.addEventListener('hashchange', closeSheet);
if (STANDALONE) document.documentElement.classList.add('pwa');
