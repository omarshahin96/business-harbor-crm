// Lead card: header + pipeline bar, details column, tabs (all / WhatsApp / notes / tasks / log), and the lead dialogs
let openId = null, LD = null, lpTab = 'all', comp = 'wa', draft = '', navList = [], lpMenu = false, editNote = null;

async function openLead(id, list) {
  if (typeof DLEAD !== 'undefined' && DLEAD && !DEALS.some((d) => d.id === DLEAD && d.lead_id === id)) DLEAD = null;
  if (list && list.length) navList = list;
  if (openId !== id) { comp = 'wa'; draft = ''; editNote = null; if (lpTab === 'log') lpTab = 'all'; }
  openId = id; lpMenu = false;
  const d = await tryApi(() => api('/api/leads/' + id));
  if (!d || openId !== id) { if (!d) closeLead(); return; }
  LD = normL(d); drawLead();
  $('lp').classList.add('open'); $('scrim').classList.add('open');
  if (location.hash.indexOf('lead=') < 0) history.replaceState(null, '', location.hash.split('?')[0] + '?lead=' + id);
}
function closeLead() {
  openId = null; LD = null; lpMenu = false; $('lp').classList.remove('open');
  if (!$('fpanel').classList.contains('open')) $('scrim').classList.remove('open');
  if (location.hash.includes('lead=')) history.replaceState(null, '', location.hash.split('?')[0]);
  if (ME) refreshSoon();
  if (typeof afterDealPanel === 'function') afterDealPanel();
}
async function reloadOpen() {
  if (openId) { const d = await tryApi(() => api('/api/leads/' + openId)); if (d && openId === d.id) { LD = normL(d); keepFocus(drawLead); } }
  if (view === 'inbox' && IB.cur) { const d = await tryApi(() => api('/api/leads/' + IB.cur)); if (d && IB.cur === d.id) { IB.CD = normL(d); keepFocus(render); } }
  refreshSoon();
}
function nextStage(l) {
  if (isClosed(l)) return null;
  const os = openStages(), i = os.findIndex((s) => s.id === l.stage);
  const nx = os.slice(i + 1).find((s) => !skipStage(s)) || (firstOf('won') ? stO(firstOf('won')) : null);
  return nx && nx.id !== l.stage ? nx : null;
}

// ---------- composer extras: emoji, attachments, voice notes ----------
const SVG = {
  smile: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c.9 1.2 2.1 1.8 3.5 1.8s2.6-.6 3.5-1.8"/><circle cx="9" cy="10" r=".6" fill="currentColor"/><circle cx="15" cy="10" r=".6" fill="currentColor"/></svg>',
  clip: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"/></svg>',
  mic: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>',
};
let ATT = [];               // files waiting to be sent
const REC = { on: false };  // voice recording in progress
const fmtSize = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const EMOJI = '😀 😂 🙂 😊 😍 🤩 😉 😎 🤔 😅 🙏 👍 👌 👏 🙌 💪 🤝 ✌️ 👋 ❤️ 💙 💜 🔥 ✨ ⭐ 🎉 ✅ ☑️ ❌ ⚠️ 📌 📍 📞 📱 💬 📩 📄 📑 📊 📈 💼 🏢 🏠 🏗️ 🔑 💰 💵 💳 🧾 🗓️ ⏰ ⏳ 🚀 🎯 🇹🇷 🇸🇦 🇦🇪 🇪🇬 🇶🇦 🇰🇼 🌙 ☕ 🌹 😔 😢 😮 😴 🤷 🙋 👀 💯'.split(' ');
function emojiPop(anchor, pick) {
  document.querySelectorAll('.emop').forEach((x) => x.remove());
  const pop = document.createElement('div'); pop.className = 'pop emop';
  pop.innerHTML = EMOJI.map((e) => `<button type="button">${e}</button>`).join('');
  pop.onclick = (e) => { const b = e.target.closest('button'); if (b) pick(b.textContent); };
  anchor.parentElement.appendChild(pop);
  setTimeout(() => document.addEventListener('click', function off(e) { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('click', off); } }), 0);
}
async function sendFiles(l, files, caption) {
  const left = [];
  for (const [i, f] of files.entries()) {
    toast(`جارٍ إرسال ${files.length > 1 ? `${i + 1} من ${files.length}` : 'الملف'}…`);
    const qs = new URLSearchParams({ name: f.name, ...(i === 0 && caption ? { caption } : {}) });
    const r = await fetch(`/api/leads/${l.id}/media?${qs}`, { method: 'POST', headers: { 'Content-Type': f.type || 'application/octet-stream' }, body: f, credentials: 'same-origin' });
    if (!r.ok) { left.push(f); toast((await r.json().catch(() => ({}))).error || 'تعذّر الإرسال', 'bad'); }
  }
  if (!left.length) toast(files.length > 1 ? 'تم إرسال الملفات' : 'تم الإرسال');
  return left; // failed files stay attached for another try
}
async function startRec(redraw) {
  if (!navigator.mediaDevices?.getUserMedia) return toast('المتصفح لا يدعم التسجيل الصوتي', 'bad');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/mp4'].find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || '';
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : {});
    Object.assign(REC, { on: true, rec, stream, chunks: [], t0: Date.now() });
    rec.ondataavailable = (e) => e.data.size && REC.chunks.push(e.data);
    rec.start(250); redraw();
  } catch { toast('اسمح للمتصفح باستخدام الميكروفون', 'bad'); }
}
function stopRec(send, redraw, l) {
  const { rec, stream } = REC; clearInterval(REC.tick);
  if (!rec) return;
  rec.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    const blob = new Blob(REC.chunks, { type: rec.mimeType || 'audio/webm' });
    Object.assign(REC, { on: false, rec: null, chunks: [] }); redraw();
    if (!send || blob.size < 1500) return;
    toast('جارٍ إرسال الرسالة الصوتية…');
    const r = await fetch(`/api/leads/${l.id}/media?voice=1`, { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob, credentials: 'same-origin' });
    if (r.ok) { toast('تم إرسال الرسالة الصوتية'); reloadOpen(); } else toast((await r.json().catch(() => ({}))).error || 'تعذّر الإرسال', 'bad');
  };
  rec.stop();
}

// ---------- WhatsApp media inside the chat ----------
// a file WhatsApp could not give back: say so instead of an empty player
function mediaGone(el) {
  const w = document.createElement('div'); w.className = 'mgone';
  w.innerHTML = `${ico('x', 's')}<span>${tr('تعذّر تحميل الملف من واتساب. يتطلب أن يكون هاتف المندوب متصلاً ولا يزال الملف عليه.')}</span> <a href="#">${tr('إعادة المحاولة')}</a>`;
  const src = el.getAttribute('src');
  const tag = el.tagName.toLowerCase(), cls = el.className;
  w.querySelector('a').onclick = (e) => { e.preventDefault(); const a = document.createElement(tag); a.className = cls; if (tag !== 'img') { a.controls = true; a.preload = 'metadata'; } a.onerror = () => mediaGone(a); a.src = src + (src.includes('?') ? '&' : '?') + 'r=' + Date.now(); w.replaceWith(a); };
  el.replaceWith(w);
}
function mediaHTML(m) {
  const u = `/api/media/${m.id}`, cap = String(m.body || '').replace(/^\[[^\]]+\]\s*/, '').trim();
  const c = cap ? `<div class="mcap" dir="auto">${esc(cap)}</div>` : '';
  if (m.mtype === 'image') return `<a href="${u}" target="_blank" rel="noopener"><img class="mimg" src="${u}" alt="صورة" loading="lazy" onerror="mediaGone(this)"></a>${c}`;
  if (m.mtype === 'sticker') return `<img class="mstk" src="${u}" alt="ملصق" loading="lazy" onerror="mediaGone(this)">`;
  if (m.mtype === 'video') return `<video class="mimg" src="${u}" controls preload="metadata" onerror="mediaGone(this)"></video>${c}`;
  if (m.mtype === 'audio') return `<audio class="maud" src="${u}" controls preload="metadata" onerror="mediaGone(this)"></audio>`;
  const [fn, ...cp] = (cap || 'ملف').split('\n'), ext = (/\.([a-z0-9]{1,5})$/i.exec(fn)?.[1] || '').toUpperCase();
  return `<a class="mdoc" href="${u}?dl=1" target="_blank" rel="noopener">${ico('dl', 's')}<span><span dir="auto" class="mdn">${esc(fn)}</span>${ext ? `<span class="xs muted">${esc(ext)} · ${tr('اضغط للتنزيل')}</span>` : `<span class="xs muted">${tr('اضغط للتنزيل')}</span>`}</span></a>${cp.length ? `<div class="mcap" dir="auto">${esc(cp.join('\n'))}</div>` : ''}`;
}

// ---------- the panel ----------
function drawLead() { keepMedia(drawLead0); }
function drawLead0() {
  const l = LD, k = kind(l.stage), el = $('lp');
  const i = navList.indexOf(l.id), nx = nextStage(l);
  const os = openStages(), ci = os.findIndex((s) => s.id === l.stage);
  const notes = (l.messages || []).filter((m) => m.dir === 'nt'), openT = (l.tasks || []).filter((t) => !t.done);
  el.innerHTML = `<div class="lph"><div class="r1">
${l.wa_pic ? `<a href="/api/leads/${l.id}/photo?v=${l.wa_pic}" target="_blank" rel="noopener" title="صورة العميل في واتساب">${lav(l, 'lg')}</a>` : lav(l, 'lg')}
<div class="nm"><h2><span dir="auto">${esc(l.name)}</span>${stTag(l.stage)}${l.close_reason ? `<span class="tag ${k === 'lost' ? 'bad' : 'o'}">${esc(l.close_reason)}</span>` : ''}${(l.tags || []).map((t) => `<span class="tag sec">${esc(t)}</span>`).join('')}</h2>
${l.wa_username || l.wa_about ? `<div class="wainfo">${l.wa_username ? `<bdi class="wau" dir="ltr" title="اسم المستخدم في واتساب">@${esc(l.wa_username)}</bdi>` : ''}${l.wa_about ? `<span class="waab" dir="auto" title="النبذة في واتساب">${esc(l.wa_about)}</span>` : ''}</div>` : ''}
<div class="meta">${l.phone ? `<a data-copy="+${esc(l.phone)}" title="نسخ الرقم">${ico('phone', 's')}${phoneH(l.phone)}</a><a href="${waLink(l.phone)}" target="_blank" rel="noopener">${ico('wa', 's')}واتساب</a>` : l.pn_hidden ? '<span class="tag warn" title="العميل أخفى رقمه في واتساب. يظهر تلقائياً إذا أرسله واتساب لاحقاً، أو اطلبه منه واكتبه في خانة الرقم.">الرقم مخفي من واتساب</span>' : '<span>بدون رقم</span>'}${l.email ? `<a href="mailto:${esc(l.email)}">${ico('mail', 's')}<bdi dir="ltr">${esc(l.email)}</bdi></a>` : ''}<span>${esc(SRC[l.src] || l.src)}${l.campaign ? ' · ' + esc(l.campaign) : ''}</span><span>${avatar(uName(l.agent_id), l.agent_id, 'sm')} ${esc(uName(l.agent_id))}</span><span>دخل ${dt(l.created_at)}</span></div></div>
<div class="acts">
${k === 'open' ? `<button class="btn" id="lpCall">${ico('phone', 's')}اتصلت${l.attempts ? ` <span class="k">${l.attempts}/3</span>` : ''}</button>` : ''}
<button class="btn" id="lpTask">${ico('clock', 's')}متابعة</button>
${nx ? `<button class="btn ${kind(nx.id) === 'won' ? 'good' : 'pri'}" id="lpNext">${kind(nx.id) === 'won' ? 'تم التعاقد' : 'نقل إلى ' + esc(nx.n)}</button>` : ''}
<div class="popw"><button class="ib" id="lpMenuB" aria-label="إجراءات أخرى">${ico('dots')}</button>${lpMenu ? `<div class="pop end">
${k !== 'open' ? `<button class="mi" data-go="${esc(os[1]?.id || 'new')}">إعادة فتح البطاقة</button><hr>` : ''}
<button class="mi" id="lpCopyLink">${ico('link', 's')}نسخ رابط البطاقة</button>
${l.wa_jid || l.phone ? `<button class="mi" id="lpWaRef">${ico('wa', 's')}تحديث بيانات واتساب (الصورة والنبذة)</button>` : ''}
${isAdmin() ? `<hr><button class="mi danger" id="lpDel">${ico('trash', 's')}حذف العميل نهائياً</button>` : ''}</div>` : ''}</div>
<button class="ib" id="lpPrev" aria-label="العميل السابق" ${i <= 0 ? 'disabled' : ''}>${ico('right')}</button><button class="ib" id="lpNextL" aria-label="العميل التالي" ${i < 0 || i >= navList.length - 1 ? 'disabled' : ''}>${ico('left')}</button>
<button class="x" id="lpX" aria-label="إغلاق">×</button></div></div>
<div class="pipe">${os.map((s, j) => `<button data-go="${esc(s.id)}" class="${s.id === l.stage ? 'cur' : k === 'open' && j < ci ? 'done' : ''}" title="${esc(s.sla || s.n)}">${esc(s.n)}</button>`).join('')}<span class="sepx"></span>
${closedStages().map((s) => `<button data-go="${esc(s.id)}" class="end ${s.k}${s.id === l.stage ? ' cur' : ''}">${esc(s.n)}</button>`).join('')}</div></div>
${l.pn_suggest && !l.phone ? `<div class="pnsug">${ico('phone', 's')}<span>كتب العميل رقماً في المحادثة: <bdi dir="ltr"><b>${phoneH(l.pn_suggest)}</b></bdi>. هل هو رقمه؟</span><button class="btn sm pri" id="pnYes">نعم، اعتمده كرقم العميل</button><button class="btn sm" id="pnNo">ليس رقمه</button></div>` : ''}
${l.escalated && !isClosed(l) ? `<div class="escbar">${ico('flag', 's')}<b>3 محاولات دون رد منذ 48 ساعة.</b> ${isAdmin() ? `حوّله إلى <select id="escA" style="height:30px">${opt(agents().filter((a) => a.id !== l.agent_id && a.in_pool).map((a) => [a.id, a.name]), '')}</select><button class="btn sm" id="escGo">تحويل (Round 2)</button>` : 'تم إرسال تنبيه إلى الإدارة.'}</div>` : ''}
<div class="lpb"><div class="lpd">${detailsHTML(l)}</div>
<div class="lpm"><div class="tabs" role="tablist">${[['all', 'كل النشاط'], ['wa', 'واتساب'], ['notes', `الملاحظات${notes.length ? ` <span class="tag">${notes.length}</span>` : ''}`], ['tasks', `المهام${openT.length ? ` <span class="tag ${openT.some((t) => tState(false, t.due_at) === 'over') ? 'bad' : 'pri'}">${openT.length}</span>` : ''}`], ['log', 'السجل']].map(([kk, n]) => `<button role="tab" data-lt="${kk}" aria-selected="${lpTab === kk}">${n}</button>`).join('')}</div>
${tabBody(l, 'l')}</div></div>`;
  bindLead(el, l); bindLeadDeals(el, l);
}
const MSYNC = new Set();
function mediaSync(l) {
  if (MSYNC.has(l.id) || !(l.messages || []).some((m) => (m.dir === 'in' || m.dir === 'out') && !m.media && !m.lazy && /^\[(رسالة صوتية|صورة|فيديو|ملف|ملصق)\]/.test(m.body || ''))) return;
  MSYNC.add(l.id);
  api(`/api/leads/${l.id}/wa-media-sync`, { method: 'POST' }).then((r) => { if (r?.requested) setTimeout(() => { reloadOpen(); }, 12000); }).catch(() => {});
}

async function waRefresh(l) {
  toast('جارٍ تحديث بيانات واتساب…');
  try { const r = await api(`/api/leads/${l.id}/wa-refresh`, { method: 'POST' }); if (!r.ok) return toast('رقم واتساب غير متصل', 'bad'); Object.assign(LD, r.lead); drawLead(); toast(r.lead.wa_pic || r.lead.wa_about ? 'تم التحديث' : 'لا توجد صورة أو نبذة ظاهرة لهذا العميل'); } catch (e) { toast(e.message, 'bad'); }
}

function detailsHTML(l) {
  const cf = l.cf || {};
  const fIn = (f) => {
    const v = cf[f.id] ?? '';
    if (f.t === 'select') return `<select data-cf="${esc(f.id)}">${opt((f.o || []).map((x) => [x, x]), v, '—')}</select>`;
    if (f.t === 'multi') { const sel = cfList(v); return `<div class="ms">${(f.o || []).map((x) => `<label><input type="checkbox" data-cfm="${esc(f.id)}" value="${esc(x)}"${sel.includes(x) ? ' checked' : ''}>${esc(x)}</label>`).join('')}</div>`; }
    if (f.t === 'bool') return `<select data-cf="${esc(f.id)}">${opt([['true', 'نعم'], ['false', 'لا']], v === true ? 'true' : v === false ? 'false' : v, '—')}</select>`;
    if (f.t === 'longtext') return `<textarea data-cf="${esc(f.id)}" dir="auto" placeholder="—">${esc(v)}</textarea>`;
    const ty = { number: 'number', money: 'number', date: 'date', url: 'url', phone: 'tel' }[f.t] || 'text';
    return `<input data-cf="${esc(f.id)}" type="${ty}" value="${esc(v)}" placeholder="—" dir="${ty === 'url' || ty === 'tel' ? 'ltr' : 'auto'}">`;
  };
  const ans = Object.entries(l.answers || {});
  const journey = [['دخل', l.created_at], ['أول تواصل', l.reached?.contacted], ...S.stages.filter((s) => s.id !== 'new').map((s) => [s.n, l.reached?.[s.id]])].filter((x) => x[1]);
  return `${leadDealsHTML(l)}<div class="sec"><h4>البيانات</h4><div class="fl">
<span>الاسم</span><input data-lf="name" value="${esc(l.name)}" dir="auto">
<span>الرقم</span><input data-lf="phone" dir="ltr" value="${esc(l.phone || '')}" placeholder="${l.pn_hidden ? 'مخفي من واتساب، اكتبه يدوياً' : '—'}">
<span>البريد الإلكتروني</span><input data-lf="email" dir="ltr" type="email" value="${esc(l.email || '')}" placeholder="—">
<span>المندوب</span>${isAdmin() ? `<select data-lf="agent_id">${opt(agents().map((a) => [a.id, a.name]), l.agent_id, l.agent_id ? null : 'غير موزّع')}</select>` : `<span class="ro">${esc(uName(l.agent_id))}</span>`}
<span>القيمة</span><input data-lf="value" type="number" value="${l.value || ''}" placeholder="—">
</div></div>
${S.fields.length ? `<div class="sec"><h4>الحقول${isAdmin() ? `<a class="act xs" href="#settings?tab=fields">تعديل الحقول</a>` : ''}</h4><div class="fl">${S.fields.map((f) => `<span>${esc(f.n)}</span>${fIn(f)}`).join('')}</div></div>` : ''}
<div class="sec"><h4>الوسوم</h4><div class="tagp">${S.tags.map((t) => `<label><input type="checkbox" data-tg="${esc(t)}"${(l.tags || []).includes(t) ? ' checked' : ''}>${esc(t)}</label>`).join('') || '<span class="sm faint">لا توجد وسوم. أضفها من الإعدادات.</span>'}</div></div>
${ans.length ? `<div class="sec"><h4>${ico('fb', 's')}إجابات النموذج</h4><div class="kv">${ans.map(([k, v]) => `<span>${esc(k.replace(/_/g, ' '))}</span><b dir="auto">${esc(v)}</b>`).join('')}</div></div>` : ''}
<div class="sec"><h4>المصدر</h4><div class="kv"><span>المصدر</span><b>${esc(SRC[l.src] || l.src)}</b>${[['campaign', 'الحملة'], ['adset', 'المجموعة'], ['ad', 'الإعلان'], ['form', 'النموذج']].filter(([kk]) => l[kk]).map(([kk, n]) => `<span>${n}</span><b dir="auto">${esc(l[kk])}</b>`).join('')}<span>المندوب الأول</span><b>${esc(uName(l.first_agent || l.agent_id))}${l.first_agent && l.first_agent !== l.agent_id ? ' <span class="tag sec">Round 2</span>' : ''}</b></div></div>
<div class="sec"><h4>رحلة العميل</h4><div class="kv"><span>محاولات الاتصال</span><b><span class="num">${l.attempts || 0}</span> من 3</b><span>وقت الرد الأول</span><b>${l.first_response_min != null ? l.first_response_min + ' دقيقة' : '—'}</b>${journey.map(([n, t]) => `<span>${esc(n)}</span><b>${dt(t)}</b>`).join('')}${l.won_at ? `<span>تاريخ التعاقد</span><b>${dt(l.won_at)}</b>` : ''}</div></div>`;
}

// ---------- feed / tabs ----------
function noteHTML(m) {
  const mine = m.by_user === ME.id || isAdmin();
  if (editNote === m.id) return `<div class="note"><form data-nedit="${m.id}"><textarea id="ne${m.id}" dir="auto">${esc(m.body)}</textarea><div class="row" style="margin-top:6px"><button class="btn sm pri">حفظ</button><button type="button" class="btn sm" data-ncancel>إلغاء</button></div></form></div>`;
  return `<div class="note${m.pinned ? ' pin' : ''}"><div class="nh">${avatar(m.by_user ? uName(m.by_user) : 'النظام', m.by_user || 0, 'sm')}<b>${m.by_user ? esc(uName(m.by_user)) : 'النظام'}</b><span>${dt(m.created_at)}${m.edited_at ? ' · تم التعديل' : ''}</span>${m.pinned ? `<span class="tag warn">${ico('pin', 's')}مثبّتة</span>` : ''}
<span class="acts"><button data-npin="${m.id}" title="${m.pinned ? 'إلغاء التثبيت' : 'تثبيت في الأعلى'}">${ico('pin', 's')}</button>${mine ? `<button data-nedit2="${m.id}" title="تعديل">${ico('edit', 's')}</button><button data-ndel="${m.id}" title="حذف">${ico('trash', 's')}</button>` : ''}</span></div><div class="bx" dir="auto">${fmtNote(m.body)}</div></div>`;
}
// locations and contacts as cards, everything else as text with clickable links
function richBody(body) {
  const t = String(body || '');
  let x = /^\[(موقع|موقع مباشر)\] ?(.*)\n(https:\/\/maps\.google\.com\/\?q=[-\d.,]+)$/s.exec(t);
  if (x) return `<a class="mcard" href="${x[3]}" target="_blank" rel="noopener noreferrer"><span class="mci">📍</span><span><b>${tr(x[1] === 'موقع' ? 'موقع' : 'موقع مباشر')}</b>${x[2] ? `<span class="sm" dir="auto">${esc(x[2])}</span>` : ''}<span class="sm mlink">${tr('فتح في الخرائط')}</span></span></a>`;
  x = /^\[جهة اتصال\] (.*)$/s.exec(t);
  if (x) return x[1].split('\n').map((c) => { const ph = /(\+?\d[\d\s()-]{6,})/.exec(c)?.[1]; const d = ph ? ph.replace(/\D/g, '') : ''; const nm = ph ? c.replace(ph, '').replace(/\s*\/\s*$/, '').trim() : c;
    return `<div class="mcard"><span class="mci">👤</span><span><b dir="auto">${esc(nm || tr('جهة اتصال'))}</b>${d ? `<bdi class="sm" dir="ltr">+${esc(d)}</bdi><span class="sm"><a class="mlink" href="https://wa.me/${d}" target="_blank" rel="noopener noreferrer">${tr('مراسلة على واتساب')}</a> · <a class="mlink" data-copy="+${d}">${tr('نسخ الرقم')}</a></span>` : ''}</span></div>`; }).join('');
  if (/^\[(تصويت|مناسبة)\] /.test(t)) { const [h, ...rest] = t.split('\n'); return `<div class="mcard col"><b dir="auto">📊 ${esc(h.replace(/^\[[^\]]+\] /, ''))}</b>${rest.map((o) => `<span class="sm" dir="auto">${esc(o)}</span>`).join('')}</div>`; }
  if (t === '[حذف المرسل هذه الرسالة]') return `<span class="mdel">🚫 ${tr('حذف المرسل هذه الرسالة')}</span>`;
  return linkify(t);
}
function msgHTML(m) {
  if (m.dir === 'nt') return noteHTML(m);
  if (m.dir === 'sys') return `<div class="msg sys" dir="auto">${linkify(m.body)}<time>${dt(m.created_at)}</time></div>`;
  const q = m.quote ? `<div class="mq" dir="auto">${esc(String(m.quote).replace(/\n/g, ' ').slice(0, 160))}</div>` : '';
  const rc = m.react ? `<span class="mrc">${esc(m.react)}</span>` : '';
  return `<div class="msg ${m.dir}${m.media || m.lazy ? ' hasm' : ''}${m.react ? ' hasr' : ''}" dir="auto">${q}${m.media || m.lazy ? mediaHTML(m) : richBody(m.body)}${rc}<time>${hm(T(m.created_at))}${m.dir === 'out' && m.by_user ? ' · ' + esc(uName(m.by_user)) : ''}</time></div>`;
}
function evtHTML(a) {
  if (a.text.startsWith('اتصال:')) { const no = a.text.includes('لم يردّ') || a.text.includes('مردش'); return `<div class="callc${no ? ' no' : ''}"><span class="ic">${ico('phone', 's')}</span><div><b>${esc(a.text.replace('اتصال: ', ''))}</b><div class="xs muted">${a.user_id ? esc(uName(a.user_id)) + ' · ' : ''}${dt(a.created_at)}</div></div></div>`; }
  return `<div class="evt">${esc(a.text)}${a.user_id ? ' · ' + esc(uName(a.user_id)) : ''} · ${hm(T(a.created_at))}</div>`;
}
function feedItems(l, what) {
  let items = [];
  const M = l.messages || [];
  if (what === 'all') items = M.filter((m) => !(m.dir === 'nt' && m.pinned)).map((m) => [T(m.created_at), msgHTML(m)]).concat((l.activity || []).filter((a) => !a.text.startsWith('ملاحظة داخلية')).map((a) => [T(a.created_at), evtHTML(a)]));
  if (what === 'wa') items = M.filter((m) => m.dir !== 'nt').map((m) => [T(m.created_at), msgHTML(m)]);
  items.sort((a, b) => a[0] - b[0]);
  let day = 0;
  const pinned = what === 'all' ? M.filter((m) => m.dir === 'nt' && m.pinned).map(noteHTML).join('') : '';
  return pinned + (items.map(([t, h]) => { const d = dayS(t); const sep = d !== day ? `<div class="daysep">${new Date(t).toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long' })}</div>` : ''; day = d; return sep + h; }).join('') || `<div class="empty"><b>${what === 'wa' ? 'لا توجد رسائل واتساب بعد' : 'لا يوجد نشاط بعد'}</b></div>`);
}
function composer(l, p, modes) {
  const m = modes.includes(comp) ? comp : modes[0];
  const waOff = m === 'wa' && !l.wa_open;
  return `${waOff ? `<div class="warnbar">${ico('wa', 's')}واتساب المندوب غير متصل، لذا لن تُرسل الرسالة من هنا. <a href="#integrations">اربطه</a> أو <a href="${waLink(l.phone) || '#'}" target="_blank" rel="noopener">افتح واتساب</a>، أو اكتب ملاحظة.</div>` : ''}
<div class="comp${m === 'nt' ? ' nt' : ''}">${modes.length > 1 || m === 'nt' ? `<div class="hint">${modes.length > 1 ? `<div class="seg">${modes.map((x) => `<button type="button" data-cm="${x}" aria-pressed="${m === x}">${x === 'wa' ? ico('wa', 's') + 'رسالة واتساب' : ico('note', 's') + 'ملاحظة داخلية'}</button>`).join('')}</div>` : ''}${m === 'nt' ? `<span>إشارة:</span>${USERS.filter((u) => u.active && u.id !== ME.id).map((u) => `<button type="button" data-mn="${esc(u.name)}">@${esc(u.name)}</button>`).join('')}` : ''}</div>` : ''}
${m === 'wa' && ATT.length ? `<div class="atts">${ATT.map((f, i) => `<span class="att">${f.type.startsWith('image/') ? `<img src="${URL.createObjectURL(f)}" alt="">` : SVG.clip}<span dir="auto">${esc(f.name)}</span><small>${fmtSize(f.size)}</small><button type="button" data-attx="${i}" aria-label="إزالة">×</button></span>`).join('')}</div>` : ''}
${m === 'wa' && REC.on ? `<div class="recbar"><span class="dot"></span><b id="${p}RecT">0:00</b><span class="grow faint">جارٍ التسجيل…</span><button type="button" class="btn sm" id="${p}RecX">إلغاء</button><button type="button" class="btn sm pri" id="${p}RecS">إرسال التسجيل</button></div>` : ''}
<form id="${p}SF">${m === 'wa' ? `<div class="ctools"><div class="popw"><button type="button" class="ib" id="${p}Emo" title="إيموجي" aria-label="إيموجي">${SVG.smile}</button></div><button type="button" class="ib" id="${p}Att" title="إرفاق صور أو ملفات" aria-label="إرفاق">${SVG.clip}</button><input type="file" id="${p}File" multiple hidden></div>` : ''}<textarea id="${p}SI" rows="1" placeholder="${m === 'nt' ? 'ملاحظة للفريق، لن يراها العميل. استخدم @ للإشارة' : (matchMedia('(pointer:coarse)').matches ? 'اكتب رسالة واتساب…' : 'اكتب رسالة واتساب… (Enter للإرسال، Shift+Enter لسطر جديد)')}" dir="auto">${esc(draft)}</textarea>${m === 'wa' ? `<button type="button" class="ib mic" id="${p}Mic" title="تسجيل رسالة صوتية" aria-label="تسجيل صوت">${SVG.mic}</button>` : ''}<button class="btn pri" id="${p}SB" data-mode="${m}">${m === 'nt' ? 'حفظ' : 'إرسال'}</button></form></div>`;
}
function tasksTab(l, p) {
  const ts = [...(l.tasks || [])].sort((a, b) => a.done - b.done || T(a.due_at) - T(b.due_at));
  return `<div class="tlist">${ts.map((t) => taskRow({ ...t, lead_name: l.name }, false)).join('') || '<div class="empty"><b>لا توجد مهام</b>يجب أن تكون لكل عميل مفتوح خطوة تالية بموعد محدد</div>'}
<button class="btn" id="${p}AddT" style="align-self:flex-start">${ico('plus', 's')}مهمة جديدة</button></div>`;
}
function tabBody(l, p) {
  setTimeout(() => mediaSync(l), 0);
  if (lpTab === 'tasks') return tasksTab(l, p);
  if (lpTab === 'log') return `<div class="feed plain">${(l.activity || []).slice().reverse().map(evtHTML).join('') || '<div class="empty">لا يوجد سجل</div>'}</div>`;
  if (lpTab === 'notes') { const ns = (l.messages || []).filter((m) => m.dir === 'nt').sort((a, b) => b.pinned - a.pinned || T(b.created_at) - T(a.created_at)); return `<div class="feed plain" id="${p}Feed">${ns.map(noteHTML).join('') || '<div class="empty"><b>لا توجد ملاحظات</b>اكتب ملاحظة للفريق في الأسفل، واستخدم @ لتنبيه أحد الزملاء</div>'}</div>${composer(l, p, ['nt'])}`; }
  return `<div class="feed" id="${p}Feed">${feedItems(l, lpTab === 'wa' ? 'wa' : 'all')}</div>${composer(l, p, lpTab === 'wa' ? ['wa'] : ['wa', 'nt'])}`;
}
function taskRow(t, showLead) {
  const s = tState(t.done, t.due_at), ty = TTYPE[t.type] || TTYPE.followup;
  return `<div class="trow${t.done ? ' done' : ''}"><span class="pr ${t.priority || ''}"></span><input type="checkbox" data-td="${t.id}"${t.done ? ' checked' : ''} aria-label="تم"><span class="ty" title="${ty[0]}">${ico(ty[1], 's')}</span>
<div class="tx" data-tedit="${t.id}"><b dir="auto">${esc(t.text)}</b><small>${showLead ? `<a data-ol="${t.lead_id}">${esc(t.lead_name)}</a>` : ''}<span class="due ${s}">${ico('clock', 's')}${fmtDue(T(t.due_at))}</span><span>${avatar(uName(t.assignee), t.assignee, 'sm')} ${esc(uName(t.assignee))}</span>${t.priority === 'high' ? '<span class="tag bad">أولوية عالية</span>' : ''}${t.auto ? '<span class="tag o">تلقائي</span>' : ''}${t.descr ? `<span class="faint">${esc(t.descr.slice(0, 60))}</span>` : ''}</small></div></div>`;
}

// ---------- binding (lead panel and inbox share the convo part) ----------
function bindConvo(r, l, p, redraw) {
  const q = (id) => r.querySelector('#' + p + id);
  const fd = q('Feed'); if (fd && lpTab !== 'notes') fd.scrollTop = fd.scrollHeight;
  r.querySelectorAll('[data-cm]').forEach((b) => (b.onclick = () => { comp = b.dataset.cm; redraw(); q('SI')?.focus(); }));
  const inp = q('SI');
  if (inp) {
    const grow = () => { inp.style.height = 'auto'; inp.style.height = Math.min(180, inp.scrollHeight + 2) + 'px'; };
    grow(); inp.oninput = () => { draft = inp.value; grow(); };
    inp.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !matchMedia('(pointer:coarse)').matches) { e.preventDefault(); q('SF').requestSubmit(); } };
    r.querySelectorAll('[data-mn]').forEach((b) => (b.onclick = () => { draft = (inp.value.trim() + ' @' + b.dataset.mn + ' ').trimStart(); inp.value = draft; inp.focus(); }));
    q('SF').onsubmit = async (e) => {
      e.preventDefault(); const v = inp.value.trim();
      const btn = q('SB'), note = btn.dataset.mode === 'nt';
      if (!note && ATT.length) { btn.disabled = true; const left = await sendFiles(l, ATT.splice(0), v); ATT.push(...left); btn.disabled = false; if (!left.length) { draft = ''; inp.value = ''; } await reloadOpen(); return; }
      if (!v) return;
      btn.disabled = true;
      const res = await tryApi(() => api(`/api/leads/${l.id}/messages`, { method: 'POST', body: { body: v, note } }));
      btn.disabled = false;
      if (res) { draft = ''; inp.value = ''; if (res.mentioned?.length) toast('تم إرسال تنبيه إلى ' + res.mentioned.join(' و ')); else if (note) toast('تم حفظ الملاحظة'); await reloadOpen(); }
    };
  }
  // WhatsApp extras: emoji, attachments (button, paste, drop), voice notes
  const emo = q('Emo');
  if (emo) emo.onclick = (e) => { e.stopPropagation(); emojiPop(emo, (ch) => { const el = q('SI'); const a = el.selectionStart ?? el.value.length; el.value = el.value.slice(0, a) + ch + el.value.slice(el.selectionEnd ?? a); draft = el.value; el.focus(); el.selectionStart = el.selectionEnd = a + ch.length; }); };
  const fi = q('File'), att = q('Att');
  const addFiles = (fl) => { const big = [...fl].filter((f) => f.size > 16 * 1024 * 1024); if (big.length) toast('الحد الأقصى للملف 16 ميجا', 'bad'); ATT.push(...[...fl].filter((f) => f.size <= 16 * 1024 * 1024)); redraw(); q('SI')?.focus(); };
  if (att && fi) { att.onclick = () => fi.click(); fi.onchange = () => addFiles(fi.files); }
  if (fi && inp) {
    inp.onpaste = (e) => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); addFiles(fs); } };
    const box = inp.closest('.comp'); box.ondragover = (e) => { e.preventDefault(); box.classList.add('drop'); }; box.ondragleave = () => box.classList.remove('drop');
    box.ondrop = (e) => { e.preventDefault(); box.classList.remove('drop'); if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files); };
  }
  r.querySelectorAll('[data-attx]').forEach((b) => (b.onclick = () => { ATT.splice(+b.dataset.attx, 1); redraw(); }));
  const mic = q('Mic');
  if (mic) mic.onclick = () => startRec(redraw);
  if (REC.on) { const t = q('RecT'); clearInterval(REC.tick); const up = () => { const s2 = Math.floor((Date.now() - REC.t0) / 1000); if (t) t.textContent = Math.floor(s2 / 60) + ':' + String(s2 % 60).padStart(2, '0'); }; up(); REC.tick = setInterval(up, 500);
    q('RecX').onclick = () => stopRec(false, redraw); q('RecS').onclick = () => stopRec(true, redraw, l); }
  // notes
  r.querySelectorAll('[data-npin]').forEach((b) => (b.onclick = async () => { const m = l.messages.find((x) => x.id === +b.dataset.npin); await tryApi(() => api('/api/messages/' + m.id, { method: 'PATCH', body: { pinned: !m.pinned } }), m.pinned ? 'تمت إزالة التثبيت' : 'تم التثبيت في الأعلى'); reloadOpen(); }));
  r.querySelectorAll('[data-nedit2]').forEach((b) => (b.onclick = () => { editNote = +b.dataset.nedit2; redraw(); }));
  r.querySelectorAll('[data-ncancel]').forEach((b) => (b.onclick = () => { editNote = null; redraw(); }));
  r.querySelectorAll('[data-nedit]').forEach((f) => (f.onsubmit = async (e) => { e.preventDefault(); const id = +f.dataset.nedit; const ok = await tryApi(() => api('/api/messages/' + id, { method: 'PATCH', body: { body: $('ne' + id).value } }), 'تم التعديل'); if (ok) { editNote = null; reloadOpen(); } }));
  r.querySelectorAll('[data-ndel]').forEach((b) => (b.onclick = async () => { if (!b.dataset.c) { b.dataset.c = 1; b.style.color = 'var(--bad)'; b.title = 'اضغط مرة أخرى للحذف'; toast('اضغط مرة أخرى لحذف الملاحظة'); return; } await tryApi(() => api('/api/messages/' + b.dataset.ndel, { method: 'DELETE' }), 'تم حذف الملاحظة'); reloadOpen(); }));
  bindTaskRows(r, () => reloadOpen());
  const at = q('AddT'); if (at) at.onclick = () => taskDialog(null, l);
}
function bindTaskRows(r, after) {
  r.querySelectorAll('[data-td]').forEach((c) => (c.onchange = async () => { await tryApi(() => api('/api/tasks/' + c.dataset.td, { method: 'PATCH', body: { done: c.checked } }), c.checked ? 'تم ✓' : 'أُعيد فتحها'); after(); }));
  r.querySelectorAll('[data-tedit]').forEach((x) => (x.onclick = (e) => { if (e.target.closest('a')) return; const id = +x.dataset.tedit; const t = (LD?.tasks || []).find((y) => y.id === id) || (IB.CD?.tasks || []).find((y) => y.id === id) || TASKS.find((y) => y.id === id); if (t) taskDialog(t); }));
  r.querySelectorAll('[data-ol]').forEach((a) => (a.onclick = (e) => { e.stopPropagation(); openLead(+a.dataset.ol, []); }));
}
const patchLead = async (l, body, msg) => { const r = await tryApi(() => api('/api/leads/' + l.id, { method: 'PATCH', body }), msg); await reloadOpen(); return r; };
function bindDetails(r, l) {
  r.querySelectorAll('[data-lf]').forEach((e) => (e.onchange = () => { const k = e.dataset.lf; const v = k === 'value' ? +e.value || 0 : k === 'agent_id' ? +e.value : e.value; patchLead(l, { [k]: v }, k === 'agent_id' ? 'تم نقل العميل إلى ' + uName(v) : 'تم الحفظ'); }));
  r.querySelectorAll('[data-cf]').forEach((e) => (e.onchange = () => patchLead(l, { cf: { [e.dataset.cf]: e.value } }, 'تم الحفظ')));
  r.querySelectorAll('[data-cfm]').forEach((e) => (e.onchange = () => { const id = e.dataset.cfm; const vals = [...r.querySelectorAll(`[data-cfm="${CSS.escape(id)}"]:checked`)].map((x) => x.value); patchLead(l, { cf: { [id]: vals.join('، ') } }, 'تم الحفظ'); }));
  r.querySelectorAll('[data-tg]').forEach((c) => (c.onchange = () => { const t = c.dataset.tg; patchLead(l, { tags: c.checked ? [...(l.tags || []), t] : (l.tags || []).filter((x) => x !== t) }); }));
  r.querySelectorAll('[data-copy]').forEach((a) => (a.onclick = () => copy(a.dataset.copy)));
}
function bindLead(el, l) {
  const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
  on('lpX', closeLead);
  on('lpCall', () => callDialog(l));
  on('lpTask', () => taskDialog(null, l));
  on('lpNext', () => moveStage(l, nextStage(l).id));
  on('lpMenuB', (e) => { e.stopPropagation(); lpMenu = !lpMenu; drawLead(); });
  on('lpPrev', () => openLead(navList[navList.indexOf(l.id) - 1]));
  on('lpNextL', () => openLead(navList[navList.indexOf(l.id) + 1]));
  on('lpCopyLink', () => { lpMenu = false; copy(`${location.origin}/#leads?lead=${l.id}`); drawLead(); });
  on('lpWaRef', () => { lpMenu = false; waRefresh(l); });
  on('pnYes', async () => { const r = await tryApi(() => api(`/api/leads/${l.id}/pn-suggest`, { method: 'POST', body: { accept: true } })); if (!r) return; if (r.merged) { toast('الرقم موجود عند عميل آخر، فدُمجت المحادثة في بطاقته'); openLead(r.merged); } else { toast('تم حفظ الرقم'); reloadOpen(); } });
  on('pnNo', async () => { if (await tryApi(() => api(`/api/leads/${l.id}/pn-suggest`, { method: 'POST', body: { accept: false } }))) reloadOpen(); });
  on('escGo', () => { const a = +$('escA').value; if (!a) return; patchLead(l, { agent_id: a, tags: uniq([...(l.tags || []), 'Round 2']) }, 'تم النقل إلى ' + uName(a)); });
  el.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { lpMenu = false; moveStage(l, b.dataset.go); }));
  el.querySelectorAll('[data-lt]').forEach((b) => (b.onclick = () => { lpTab = b.dataset.lt; if (lpTab === 'notes') comp = 'nt'; else if (lpTab === 'wa') comp = 'wa'; editNote = null; drawLead(); }));
  const del = $('lpDel'); if (del) del.onclick = async (e) => { e.stopPropagation(); if (!del.dataset.c) { del.dataset.c = 1; del.textContent = 'هل أنت متأكد؟ اضغط مرة أخرى للحذف'; return; } await tryApi(() => api('/api/leads/' + l.id, { method: 'DELETE' }), 'تم حذف العميل'); closeLead(); };
  bindDetails(el, l);
  bindConvo(el, l, 'l', () => keepFocus(drawLead));
}

// ---------- stage moves & dialogs ----------
async function moveStage(l, id) {
  if (!id || id === l.stage) return;
  const k = kind(id);
  if (k === 'lost' || k === 'junk') return reasonDialog(l, id);
  if (stO(id).date) return postponeDialog(l, id);
  if (stO(id).deal) return importantDialog(l, id);
  const r = await tryApi(() => api('/api/leads/' + l.id, { method: 'PATCH', body: { stage: id } }), `${l.name} ← ${stName(id)}`);
  if (r) { const x = LEADS.find((y) => y.id === l.id); if (x) x.stage = id; if (view === 'leads') render(); }
  reloadOpen();
}
// Postponed: until when (required). The board sorts this column by that date and a follow-up task is set for it.
function postponeDialog(l, id, cb) {
  const d0 = new Date(Date.now() + 30 * 864e5); d0.setHours(10, 0, 0, 0);
  dialog(`${dHead(`${l ? esc(l.name) + ' ← ' : ''}${esc(stName(id))}`, 'مؤجل لحد إمتى؟ بيتعمل تذكير بمتابعة في التاريخ ده، والعمود بيترتب على حسب أقرب موعد.')}
<form id="ppF"><div class="db"><label class="form f"><span>مؤجل حتى</span><input type="datetime-local" id="ppD" value="${dtLocal(d0.getTime())}" required></label>
<div class="row wrap">${[[1, 'شهر'], [2, 'شهرين'], [3, '3 شهور'], [6, '6 شهور'], [7, '7 شهور'], [12, 'سنة']].map(([m, n]) => `<button type="button" class="btn xs" data-ppm="${m}">${n}</button>`).join('')}</div>
<input id="ppN" placeholder="سبب التأجيل أو المطلوب وقتها (اختياري)" dir="auto"></div>
<div class="df"><button class="btn pri">تأجيل</button><button type="button" class="btn" data-close>إلغاء</button></div></form>`);
  bindClose();
  $('dlg').querySelectorAll('[data-ppm]').forEach((b) => (b.onclick = () => { const d = new Date(), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + +b.dataset.ppm); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); d.setHours(10, 0, 0, 0); $('ppD').value = dtLocal(d.getTime()); }));
  $('ppF').onsubmit = async (e) => {
    e.preventDefault();
    const until = new Date($('ppD').value).toISOString(), note = $('ppN').value.trim();
    if (cb) { closeDialog(); return cb(until); }
    const r = await tryApi(() => api('/api/leads/' + l.id, { method: 'PATCH', body: { stage: id, until, until_note: note } }), `${l.name} ← ${stName(id)} · ${dShort(T(until))}`);
    if (r) { closeDialog(); const x = LEADS.find((y) => y.id === l.id); if (x) { x.stage = id; x.postponed_until = until; } if (view === 'leads') render(); reloadOpen(); }
  };
}
// Important: the lead stays on the lead board and a deal opens on the deal board. Every deal needs its next task.
function dealTaskFields(pre = {}) {
  const d0 = new Date(Date.now() + 864e5); d0.setHours(10, 0, 0, 0);
  return `<div class="sec" style="margin-top:6px"><b class="sm">المهمة الجاية للصفقة <span style="color:var(--bad)">*</span></b>
<input id="dtX" required placeholder="مثلاً: اجتماع لعرض الخدمة / تجميع المستندات" dir="auto" value="${esc(pre.text || '')}" style="margin-top:6px">
<div class="g2" style="margin-top:8px"><label class="form f"><span>النوع</span><select id="dtTy">${opt(Object.entries(TTYPE).map(([k, [n]]) => [k, n]), pre.type || 'meeting')}</select></label>
<label class="form f"><span>الموعد</span><input type="datetime-local" id="dtD" required value="${dtLocal(pre.due || d0.getTime())}"></label></div></div>`;
}
const dealTaskBody = () => ({ text: $('dtX').value.trim(), type: $('dtTy').value, due: new Date($('dtD').value).toISOString() });
function importantDialog(l, id) {
  dialog(`${dHead(`${esc(l.name)} ← ${esc(stName(id))}`, 'العميل بيفضل في لوحة العملاء، وبتتفتح له صفقة في لوحة الصفقات.')}
<form id="imF"><div class="db"><div class="g2"><label class="form f"><span>عنوان الصفقة</span><input id="imT" dir="auto" value="${esc('صفقة ' + l.name)}"></label>
<label class="form f"><span>القيمة المتوقعة</span><input id="imV" type="number" min="0" value="${l.value || ''}" placeholder="—"></label></div>${dealTaskFields()}</div>
<div class="df"><button class="btn pri">نقل وفتح صفقة</button><button type="button" class="btn" id="imSkip">تخطي المهمة</button><button type="button" class="btn ghost" data-close>إلغاء</button></div></form>`);
  bindClose();
  $('imSkip').onclick = () => go(true);
  $('imF').onsubmit = (e) => { e.preventDefault(); go(false); };
  async function go(skip) {
    const deal = { title: $('imT').value.trim(), value: +$('imV').value || 0, ...(skip ? { skip_task: true } : { task: dealTaskBody() }) };
    const r = await tryApi(() => api('/api/leads/' + l.id, { method: 'PATCH', body: { stage: id, deal } }), `${l.name} ← ${stName(id)} · اتفتحت صفقة`);
    if (r) { closeDialog(); const x = LEADS.find((y) => y.id === l.id); if (x) x.stage = id; if (view === 'leads') render(); reloadOpen(); }
  }
}
function reasonDialog(l, id, cb) {
  const k = kind(id), list = k === 'lost' ? S.lostReasons : S.junkReasons;
  dialog(`${dHead(`${l ? esc(l.name) + ' ← ' : ''}${esc(stName(id))}`, k === 'lost' ? 'عميل حقيقي لم يُكمل. يظهر السبب في تقرير أسباب الخسارة.' : 'عميل غير صالح. يُستبعد من العملاء الصالحين في التقارير.')}
<form id="rsF"><div class="db"><div class="opts">${list.map((r, i) => `<label class="opt"><input type="radio" name="rs" value="${esc(r)}"${i ? '' : ' required'}><span><b>${esc(r)}</b></span></label>`).join('')}</div></div>
<div class="df"><button class="btn pri">تأكيد</button><button type="button" class="btn" data-close>إلغاء</button></div></form>`);
  bindClose();
  $('rsF').onsubmit = async (e) => {
    e.preventDefault(); const rs = $('rsF').querySelector('input:checked')?.value;
    if (cb) { closeDialog(); return cb(rs); }
    const r = await tryApi(() => api('/api/leads/' + l.id, { method: 'PATCH', body: { stage: id, close_reason: rs } }), `${l.name} ← ${stName(id)} · ${rs}`);
    if (r) { closeDialog(); reloadOpen(); }
  };
}
function callDialog(l) {
  const n = (l.attempts || 0) + 1;
  dialog(`${dHead('اتصلت بـ ' + esc(l.name), phoneH(l.phone))}<div class="db"><b>هل ردّ العميل؟</b>
<div class="g2"><button class="btn good" id="cYes" style="height:56px;font-size:15px">${ico('phone')}ردّ</button><button class="btn" id="cNo" style="height:56px;font-size:15px;color:var(--bad)">لم يردّ</button></div>
<p class="sm muted">"لم يردّ" تُسجَّل محاولة رقم ${n} من 3${n >= 3 ? '، وإذا استمر في عدم الرد 48 ساعة ستتلقى الإدارة تنبيهاً' : ''}.</p></div>`);
  bindClose();
  $('cNo').onclick = async () => {
    const r = await tryApi(() => api(`/api/leads/${l.id}/call`, { method: 'POST', body: { answered: false } }), `تم تسجيل محاولة ${n} من 3`);
    if (!r) return;
    closeDialog(); await reloadOpen();
    taskDialog(null, l, { text: 'محاولة اتصال ثانية', type: 'call', due: Date.now() + 3 * H });
  };
  $('cYes').onclick = () => {
    const os = openStages(), cur = os.findIndex((s) => s.id === l.stage);
    const fwd = os.filter((s, i) => (i > cur || s.date) && !s.nr && s.id !== 'noans' && s.id !== l.stage);
    const keep = !['new', 'noans'].includes(l.stage) && !stO(l.stage).nr;
    $('dlg').querySelector('.db').outerHTML = `<form id="cF"><div class="db"><b>إلامَ توصلتم؟</b>
<div class="opts">${keep ? `<label class="opt"><input type="radio" name="cs" value="" checked><span><b>ما زال في ${esc(stName(l.stage))}</b></span></label>` : ''}${fwd.map((s, i) => `<label class="opt"><input type="radio" name="cs" value="${esc(s.id)}"${!keep && !i ? ' checked' : ''}><span><b>${esc(s.n)}</b>${s.sla ? `<small>${esc(s.sla)}</small>` : ''}</span></label>`).join('')}
${firstOf('won') ? `<label class="opt"><input type="radio" name="cs" value="${esc(firstOf('won'))}"><span><b style="color:var(--good)">تم التعاقد</b></span></label>` : ''}
<label class="opt"><input type="radio" name="cs" value="${esc(firstOf('lost'))}"><span><b style="color:var(--bad)">خسارة</b><small>ستختار السبب</small></span></label>
<label class="opt"><input type="radio" name="cs" value="${esc(firstOf('junk'))}"><span><b>غير صالح</b><small>ستختار السبب</small></span></label></div>
<textarea id="cN" placeholder="ملخص المكالمة: ما الذي تحدثتما عنه؟ (تُحفظ كملاحظة)" dir="auto"></textarea>
<label class="chk sm"><input type="checkbox" id="cT" checked> حدّد الخطوة التالية بعد الحفظ</label></div>
<div class="df"><button class="btn pri">حفظ</button><button type="button" class="btn" data-close>إلغاء</button></div></form>`;
    bindClose();
    $('cF').onsubmit = async (e) => {
      e.preventDefault();
      const st = $('cF').querySelector('input[name=cs]:checked')?.value || '';
      const nextT = $('cT').checked;
      const r = await tryApi(() => api(`/api/leads/${l.id}/call`, { method: 'POST', body: { answered: true, note: $('cN').value } }), st ? null : 'تم تسجيل المكالمة');
      if (!r) return;
      closeDialog();
      if (st) await moveStage(l, st); else await reloadOpen();
      if (nextT && (!st || kind(st) === 'open')) taskDialog(null, l, { text: '', type: 'followup' });
    };
  };
}
function taskDialog(t, l, pre = {}) {
  const ed = !!t;
  const lead = l || (t && LEADS.find((x) => x.id === t.lead_id)) || { id: t?.lead_id, name: t?.lead_name, agent_id: t?.assignee };
  const due = ed ? T(t.due_at) : pre.due || (() => { const d = new Date(Date.now() + H); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0); return d.getTime(); })();
  const ty = ed ? t.type : pre.type || 'followup';
  dialog(`${dHead(ed ? 'تعديل المهمة' : 'مهمة جديدة', `${esc(lead.name || '')}`)}<form id="tkF"><div class="db">
<input id="tkX" required placeholder="الخطوة القادمة، مثلاً: اتصل به بخصوص عرض السعر" value="${esc(ed ? t.text : pre.text || '')}" dir="auto">
<div><span class="sm b">النوع</span><div class="row wrap" style="margin-top:6px" id="tkTy">${Object.entries(TTYPE).map(([k, [n, ic]]) => `<button type="button" class="qf" data-ty="${k}" aria-pressed="${ty === k}">${ico(ic, 's')}${n}</button>`).join('')}</div></div>
<div class="g2"><label class="form f"><span>الموعد</span><input type="datetime-local" id="tkD" value="${dtLocal(due)}" required></label>
<label class="form f"><span>المسؤول</span><select id="tkA">${opt(agents().map((a) => [a.id, a.name]), ed ? t.assignee : lead.agent_id || ME.id)}</select></label></div>
<div class="row wrap">${[['h', 'بعد ساعة'], ['h3', 'بعد 3 ساعات'], ['tm', 'غداً 10 صباحاً'], ['d3', 'بعد 3 أيام'], ['w', 'الأسبوع القادم']].map(([v, n]) => `<button type="button" class="btn xs" data-qd="${v}">${n}</button>`).join('')}</div>
<label class="form f"><span>الأولوية</span><div class="seg" id="tkP">${Object.entries(TPRI).map(([k, n]) => `<button type="button" data-pr="${k}" aria-pressed="${(ed ? t.priority : 'normal') === k}">${n}</button>`).join('')}</div></label>
<textarea id="tkDs" placeholder="التفاصيل (اختياري)" dir="auto" style="min-height:64px">${esc(ed ? t.descr || '' : '')}</textarea></div>
<div class="df"><button class="btn pri">${ed ? 'حفظ' : 'إضافة المهمة'}</button><button type="button" class="btn" data-close>إلغاء</button>${ed ? `<span class="grow"></span><label class="chk sm"><input type="checkbox" id="tkDone"${t.done ? ' checked' : ''}> تم الإنشاء</label><button type="button" class="btn danger" id="tkDel">${ico('trash', 's')}</button>` : ''}</div></form>`);
  bindClose();
  let type = ty, pr = ed ? t.priority || 'normal' : 'normal';
  $('tkTy').querySelectorAll('[data-ty]').forEach((b) => (b.onclick = () => { type = b.dataset.ty; $('tkTy').querySelectorAll('[data-ty]').forEach((x) => x.setAttribute('aria-pressed', x === b)); }));
  $('tkP').querySelectorAll('[data-pr]').forEach((b) => (b.onclick = () => { pr = b.dataset.pr; $('tkP').querySelectorAll('[data-pr]').forEach((x) => x.setAttribute('aria-pressed', x === b)); }));
  $('dlg').querySelectorAll('[data-qd]').forEach((b) => (b.onclick = () => { const d = new Date(); const v = b.dataset.qd; if (v === 'h') d.setTime(Date.now() + H); else if (v === 'h3') d.setTime(Date.now() + 3 * H); else { d.setDate(d.getDate() + (v === 'tm' ? 1 : v === 'd3' ? 3 : 7)); d.setHours(v === 'tm' ? 10 : 11, 0, 0, 0); } $('tkD').value = dtLocal(d.getTime()); }));
  const del = $('tkDel'); if (del) del.onclick = async () => { if (!del.dataset.c) { del.dataset.c = 1; del.textContent = 'هل أنت متأكد؟'; return; } await tryApi(() => api('/api/tasks/' + t.id, { method: 'DELETE' }), 'تم حذف المهمة'); closeDialog(); reloadOpen(); };
  $('tkF').onsubmit = async (e) => {
    e.preventDefault();
    const body = { text: $('tkX').value.trim(), due: new Date($('tkD').value).toISOString(), assignee: +$('tkA').value, type, priority: pr, descr: $('tkDs').value };
    const r = ed ? await tryApi(() => api('/api/tasks/' + t.id, { method: 'PATCH', body: { ...body, done: $('tkDone').checked } }), 'تم الحفظ')
      : await tryApi(() => api(`/api/leads/${lead.id}/tasks`, { method: 'POST', body }), 'تمت إضافة المهمة، وسيصل التذكير في موعده');
    if (r) { closeDialog(); reloadOpen(); }
  };
}
function newLeadForm(pre = {}) {
  dialog(`${dHead('عميل جديد', 'إذا كان الرقم أو البريد الإلكتروني موجوداً مسبقاً فسننبّهك بدلاً من إنشاء بطاقة مكررة')}<form id="nlF"><div class="db">
<div class="g2"><label class="form f"><span>الاسم</span><input id="nlN" required dir="auto"></label><label class="form f"><span>رقم الواتساب</span><input id="nlP" dir="ltr" placeholder="+90 5xx xxx xx xx"></label></div>
<div class="g2"><label class="form f"><span>البريد الإلكتروني</span><input id="nlE" dir="ltr" type="email"></label><label class="form f"><span>القيمة المتوقعة</span><input id="nlV" type="number" placeholder="—"></label></div>
<div class="g2"><label class="form f"><span>المرحلة</span><select id="nlS">${opt(openStages().map((s) => [s.id, s.n]), pre.stage || 'new')}</select></label>
${isAdmin() ? `<label class="form f"><span>المندوب</span><select id="nlA">${opt(agents().filter((a) => a.in_pool || a.id === ME.id).map((a) => [a.id, a.name]), '', 'توزيع تلقائي حسب القواعد')}</select></label>` : '<span></span>'}</div>
${S.fields.filter((f) => ['select', 'text', 'number', 'money', 'date'].includes(f.t)).slice(0, 6).map((f) => `<label class="form f"><span>${esc(f.n)}</span>${f.t === 'select' ? `<select data-ncf="${esc(f.id)}">${opt((f.o || []).map((x) => [x, x]), '', '—')}</select>` : `<input data-ncf="${esc(f.id)}" type="${f.t === 'date' ? 'date' : ['number', 'money'].includes(f.t) ? 'number' : 'text'}" dir="auto">`}</label>`).join('')}
<textarea id="nlNote" placeholder="ملاحظة (اختياري)" dir="auto" style="min-height:60px"></textarea>
<div id="nlDup"></div></div>
<div class="df"><button class="btn pri" id="nlGo">إضافة وفتح البطاقة</button><button type="button" class="btn" data-close>إلغاء</button></div></form>`);
  bindClose();
  const send = async (force) => {
    const cf = {}; $('dlg').querySelectorAll('[data-ncf]').forEach((e) => { if (e.value) cf[e.dataset.ncf] = e.value; });
    try {
      const r = await api('/api/leads', { method: 'POST', body: { name: $('nlN').value, phone: $('nlP').value, email: $('nlE').value, agent_id: $('nlA')?.value || null, stage: $('nlS').value, value: $('nlV').value, note: $('nlNote').value, cf, force } });
      toast('تمت إضافة العميل'); closeDialog(); await refresh(); openLead(r.id, []);
    } catch (e) {
      if (e.status === 409 && e.data?.existing) {
        const x = e.data.existing;
        $('nlDup').innerHTML = `<div class="escbar" style="border-radius:10px;border:1px solid #f1dcb3">${ico('flag', 's')}<span>هذا العميل موجود بالفعل: <b>${esc(x.name)}</b> (تطابق ${esc(x.on)}) مع ${esc(uName(x.agent_id))}.</span><button type="button" class="btn sm" id="nlOpen">افتح الموجود</button><button type="button" class="btn sm ghost" id="nlForce">أضِفه على أي حال</button></div>`;
        $('nlOpen').onclick = () => { closeDialog(); openLead(x.id, []); };
        $('nlForce').onclick = () => send(true);
      } else toast(e.message, true);
    }
  };
  $('nlF').onsubmit = (e) => { e.preventDefault(); send(false); };
}
document.addEventListener('click', (e) => { const a = e.target.closest('.msg [data-copy]'); if (a) { e.preventDefault(); copy(a.dataset.copy); } });
