// Settings (team, distribution, pipeline, fields, API keys, webhooks) and Integrations (WhatsApp, Facebook lead forms)
let WAH = {}, WHF = { q: '', t: 'new', sel: new Set() };
let META = null;
let setTab = 'team', KEYS = null, HOOKS = null, NEWKEY = null, FBF = null, FBP = null;
const STABS = [['team', 'الفريق', 'users'], ['dist', 'التوزيع والمهلة', 'bolt'], ['stages', 'المراحل والأسباب', 'kanban'], ['fields', 'الحقول والوسوم', 'list'], ['api', 'المفاتيح API', 'key'], ['hooks', 'Webhooks', 'link']];
const RF = () => [['src', 'المصدر'], ['campaign', 'اسم الحملة'], ['form', 'اسم النموذج'], ['adset', 'المجموعة الإعلانية'], ['ad', 'الإعلان'], ...S.fields.map((f) => ['cf:' + f.id, f.n])];
const scard = (title, sub, body, act = '') => `<div class="card"><div class="hd"><div><h3>${title}</h3>${sub ? `<p>${sub}</p>` : ''}</div>${act ? `<div class="act">${act}</div>` : ''}</div><div class="bd">${body}</div></div>`;
async function saveSettings(patch, msg = 'تم الحفظ') { const r = await tryApi(() => api('/api/settings', { method: 'PUT', body: patch }), msg); if (r) { S = r; S.lostReasons = S.lostReasons || []; S.junkReasons = S.junkReasons || []; FCACHE = null; render(); } return r; }

let INV = null, IVNEW = '';
const ivUrl = (t) => `${BASE}/#join?t=${t}`;
function inviteCard() {
  if (!INV) { INV = []; api('/api/invites').then((r) => { INV = r; if (view === 'settings') render(); }).catch(() => {}); }
  const live = INV.filter((i) => i.open), done = INV.filter((i) => !i.open && i.uses);
  const usesTxt = (i) => i.max_uses ? `${i.uses} من ${i.max_uses}` : `${i.uses} · بدون حد`;
  const who = (i) => (i.joined || []).map((j) => esc(j.name)).join('، ');
  return `<form id="ivNew" class="row wrap"><input id="ivN" placeholder="لمن؟ (اختياري، للتذكير)" style="width:180px"><select id="ivR">${opt([['agent', 'مندوب مبيعات'], ['admin', 'مدير']], 'agent')}</select><select id="ivU" title="كم شخصاً يمكنه التسجيل بهذا الرابط">${opt([['1', 'لشخص واحد'], ['5', 'حتى 5 أشخاص'], ['10', 'حتى 10 أشخاص'], ['0', 'عدد غير محدود']], '0')}</select><select id="ivL">${opt([['ar', 'العربية'], ['tr', 'التركية'], ['en', 'الإنجليزية']], 'ar')}</select><select id="ivD">${opt([['1', 'صالح يوماً'], ['3', 'صالح 3 أيام'], ['7', 'صالح 7 أيام'], ['30', 'صالح 30 يوماً']], '7')}</select><button class="btn pri">${ico('link', 's')}إنشاء رابط ونسخه</button></form>
<p class="sm muted" id="ivAdm" style="margin-top:6px" hidden>رابط المدير يكون دائماً لشخص واحد، حتى لا يصبح كل من يصله الرابط مديراً.</p>
${IVNEW ? `<div class="ivnew"><b>تم إنشاء الرابط ونسخه:</b> <bdi dir="ltr" class="sm">${esc(IVNEW)}</bdi> <button class="btn xs" data-ivc="${esc(IVNEW)}">نسخ</button></div>` : ''}
${live.length ? `<div class="tw" style="box-shadow:none;margin-top:12px"><table><thead><tr><th>لمن</th><th>الصلاحية</th><th>المسجّلون</th><th>انضم به</th><th>ينتهي</th><th></th></tr></thead><tbody>${live.map((i) => `<tr><td>${esc(i.note || '—')}</td><td>${i.role === 'admin' ? 'مدير' : 'مندوب مبيعات'}</td><td class="sm" style="white-space:nowrap">${usesTxt(i)}</td><td class="sm">${who(i) || '<span class="faint">—</span>'}</td><td class="sm">${dt(i.expires_at)}</td><td style="text-align:end;white-space:nowrap"><button class="btn xs" data-ivc="${esc(ivUrl(i.token))}">${ico('link', 's')}نسخ الرابط</button> <button class="btn xs ghost" data-ivx="${esc(i.token)}">إيقاف</button></td></tr>`).join('')}</tbody></table></div>` : ''}
${done.length ? `<p class="sm muted" style="margin-top:10px">روابط انتهت مؤخراً: ${done.map((i) => `${esc(i.note || 'رابط')} (${who(i) || i.uses})`).join('، ')}</p>` : ''}`;
}
const SP = {
  team: () => scard('أعضاء الفريق', 'يرى المدير جميع العملاء المحتملين، ويرى مندوب المبيعات عملاءه فقط.', `<div class="tw" style="box-shadow:none"><table><thead><tr><th>الاسم</th><th>البريد الإلكتروني</th><th>الصلاحية</th><th>في التوزيع</th><th class="n">الوزن</th><th>اللغة</th><th>واتساب</th><th>نشط</th><th></th></tr></thead><tbody>
${USERS.map((u) => { const w = WA.find((x) => x.uid === u.id); return `<tr><td><span class="row">${avatar(u.name, u.id, 'sm')}<input data-un="${u.id}" value="${esc(u.name)}" style="width:150px"></span></td><td dir="ltr" class="muted">${esc(u.email)}</td><td><select data-ur="${u.id}">${opt([['agent', 'مندوب مبيعات'], ['admin', 'مدير']], u.role)}</select></td>
<td><input type="checkbox" data-up="${u.id}"${u.in_pool ? ' checked' : ''} aria-label="في التوزيع"></td><td class="n"><input type="number" min="1" max="10" data-uw="${u.id}" value="${u.weight || 1}" style="width:64px"></td><td><select data-ul="${u.id}">${opt([['ar', 'العربية'], ['tr', 'التركية'], ['en', 'الإنجليزية']], u.lang)}</select></td>
<td>${w?.status === 'open' ? '<span class="tag good">متصل</span>' : '<span class="tag o">غير متصل</span>'}</td><td><input type="checkbox" data-ua="${u.id}"${u.active ? ' checked' : ''}${u.id === ME.id ? ' disabled' : ''} aria-label="نشط"></td><td style="white-space:nowrap"><button class="btn xs" data-upw="${u.id}">${ico('key', 's')}كلمة المرور</button> <button class="btn xs" data-utr="${u.id}">${ico('users', 's')}نقل لشخص آخر</button></td></tr>`; }).join('')}</tbody></table></div>`)
    + `<div style="height:14px"></div>` + scard('نقل كل حاجة من شخص لشخص', 'العملاء والمهام المفتوحة والصفقات وقواعد التوزيع، ورقم الواتساب المربوط من غير QR جديد. مفيد لما موظف يسيب الشغل أو يتسلّم مكانه حد تاني.', `<div class="row wrap" style="gap:8px"><select id="trFrom">${opt(USERS.map((u) => [u.id, u.name]), '', 'من…')}</select><button class="btn pri" id="trOpen" disabled>${ico('users', 's')}عرض ونقل</button></div>`)
    + `<div style="height:14px"></div>` + scard('رابط دعوة', 'أنشئ رابطاً وأرسله؛ كل من يفتحه ينشئ حسابه بنفسه باسمه وبريده وكلمة مروره. اختر هل الرابط لشخص واحد أو لعدة أشخاص (مثلاً تبعته في جروب الفريق).', inviteCard())
    + `<div style="height:14px"></div>` + scard('إضافة عضو يدوياً', 'بكلمة مرور مؤقتة يغيّرها العضو عند أول دخول', `<form id="uAdd" class="row wrap"><input id="nuN" placeholder="الاسم" required><input id="nuE" type="email" dir="ltr" placeholder="email@example.com" required><input id="nuP" type="text" dir="ltr" placeholder="كلمة المرور (8 أحرف أو أكثر)" required minlength="8"><select id="nuR">${opt([['agent', 'مندوب مبيعات'], ['admin', 'مدير']], 'agent')}</select><select id="nuL">${opt([['ar', 'العربية'], ['tr', 'التركية'], ['en', 'الإنجليزية']], 'ar')}</select><button class="btn pri">${ico('plus', 's')}إضافة</button></form>`)
    + `<div style="height:14px"></div>` + scard('بيانات تجريبية', 'عملاء ومحادثات وملاحظات ومهام وهمية لتجربة النظام. لا تؤثر على العملاء الحقيقيين ويمكن حذفها بضغطة.', `<div class="row wrap"><button class="btn" id="demoAdd">${ico('plus', 's')}إضافة بيانات تجريبية</button><button class="btn danger" id="demoDel">${ico('trash', 's')}حذف البيانات التجريبية</button><button class="btn" id="cleanB">${ico('trash', 's')}تنظيف بيانات التجارب…</button></div>`)
    + `<div style="height:14px"></div>` + scard('شعار الشركة', 'يظهر في القائمة الجانبية وشاشة الدخول وأيقونة المتصفح. ارفع الشعار الكامل (PNG أو SVG أو JPG، يُفضَّل بخلفية شفافة)، ويُقصّ الرمز تلقائياً للقائمة المصغّرة.', `<div class="brandup"><div class="pv">${S.brand ? `<span class="w"><img src="/brand/logo?v=${S.brand.v}" alt=""></span><span class="d"><img src="/brand/mark?v=${S.brand.v}" alt=""></span>` : '<span class="sm faint">لا يوجد شعار مرفوع</span>'}</div><span class="grow"></span><label class="sm">موضع الرمز في الشعار <select id="brPos">${opt([['right', 'يمين'], ['left', 'يسار'], ['all', 'الشعار كله رمز']], 'right')}</select></label><label class="btn pri">${ico('plus', 's')}${S.brand ? 'تغيير الشعار' : 'رفع الشعار'}<input type="file" id="brFile" accept="image/png,image/svg+xml,image/jpeg,image/webp" hidden></label>${S.brand ? `<button class="btn danger" id="brDel">${ico('trash', 's')}إزالة</button>` : ''}</div>`),
  dist: () => `<div class="g2">${scard('طريقة التوزيع', 'لمن يذهب العميل الجديد؟', `<div class="opts">${[['rr', 'بالتناوب', 'كل عميل لمندوب المبيعات صاحب الدور'], ['weighted', 'بالوزن', 'حسب الوزن الذي تحدده لكل مندوب في تبويب الفريق'], ['load', 'الأقل ضغطاً', 'لمندوب المبيعات صاحب أقل عدد من العملاء المفتوحين']].map(([k, n, d]) => `<label class="opt"><input type="radio" name="meth" value="${k}"${S.method === k ? ' checked' : ''}><span><b>${n}</b><small>${d}</small></span></label>`).join('')}</div>`)}
${scard('المهلة والتكرار', '', `<div class="form"><label class="f"><span>مهلة الرد الأول (دقيقة)</span><input type="number" id="sla" value="${S.sla}" min="1" style="width:110px"><small>بعدها تتحول البطاقة إلى اللون الأحمر ويصل تنبيه.</small></label>
<label class="chk"><input type="checkbox" id="waAuto"${S.waAutoCreate ? ' checked' : ''}> أي رقم جديد يراسل واتساب مندوب المبيعات يُنشأ له عميل محتمل تلقائياً</label>
<div class="f"><span>إذا دخل العميل نفسه مرة أخرى (نفس الرقم أو البريد الإلكتروني)</span><div class="opts">${[['merge', 'ادمجه في البطاقة القديمة', 'يُسجَّل في السجل أنه دخل مجدداً، وتُضاف البيانات الجديدة، ويتلقى المندوب تنبيهاً'], ['off', 'أنشئ عميلاً جديداً', 'كل دخول يُعدّ عميلاً محتملاً منفصلاً']].map(([k, n, d]) => `<label class="opt"><input type="radio" name="dd" value="${k}"${(S.dedupe || 'merge') === k ? ' checked' : ''}><span><b>${n}</b><small>${d}</small></span></label>`).join('')}</div></div>
<p class="sm muted">3 محاولات اتصال دون رد خلال 48 ساعة: يصل تنبيه إلى الإدارة.</p></div>`)}</div>
<div style="height:14px"></div>${scard('قواعد التوجيه', 'بالترتيب، قبل طريقة التوزيع. مثال: إذا كانت الحملة تحتوي على "TR" يذهب إلى مندوب المبيعات التركي.', `<div class="stack" style="gap:8px">${S.routes.map((r, i) => `<div class="row wrap" style="padding:8px 10px;border:1px solid var(--line);border-radius:10px"><b class="faint">${i + 1}</b> إذا <select data-rf="${i}">${opt(RF(), r.f)}</select><select data-ro="${i}">${opt([['contains', 'يوجد'], ['eq', 'بالضبط =']], r.op || 'contains')}</select><input data-rv="${i}" value="${esc(r.v || '')}" placeholder="القيمة" style="width:150px"> وزّع على ${agents().filter((a) => a.in_pool).map((a) => `<label class="chk sm"><input type="checkbox" data-ra="${i}" value="${a.id}"${(r.a || []).includes(a.id) ? ' checked' : ''}> ${esc(a.name)}</label>`).join('')}<span class="grow"></span><button class="btn xs danger" data-rd="${i}">${ico('trash', 's')}</button></div>`).join('') || '<p class="empty">لا توجد قواعد بعد.</p>'}</div>`, `<button class="btn sm" id="addRule">${ico('plus', 's')}قاعدة</button>`)}`,
  stages: () => scard('مراحل البيع', 'اسحب العميل بين هذه المراحل في اللوحة. المراحل المغلقة (تعاقد / خسارة / غير صالح) ثابتة.', `${S.stages.map((s, i) => `<div class="srow"><i class="dot" style="background:${stC(s.id)}"></i><input data-sn="${i}" value="${esc(s.n)}" aria-label="الاسم"><input data-ss="${i}" value="${esc(s.sla || '')}" placeholder="المهلة أو الشرط (يظهر تحت العمود)" aria-label="المهلة"><span>${(s.k || 'open') !== 'open' ? `<span class="tag ${s.k === 'won' ? 'good' : s.k === 'lost' ? 'bad' : 'o'}">${KN[s.k]}</span>` : `<span class="row" style="gap:2px">${i > 0 && (S.stages[i - 1].k || 'open') === 'open' ? `<button class="btn xs ghost" data-sm="${i}" data-dir="-1" title="للأعلى">▲</button>` : ''}${(S.stages[i + 1]?.k || 'open') === 'open' && S.stages[i + 1] ? `<button class="btn xs ghost" data-sm="${i}" data-dir="1" title="للأسفل">▼</button>` : ''}</span>`}</span><span>${['new', 'won', 'lost', 'junk'].includes(s.id) ? '' : `<button class="btn xs danger" data-sd="${i}">${ico('trash', 's')}</button>`}</span></div>`).join('')}
<form id="stAdd" class="row wrap" style="margin-top:10px"><input id="stN" placeholder="اسم المرحلة الجديدة" required><input id="stE" dir="ltr" placeholder="English name"><button class="btn">${ico('plus', 's')}إضافة مرحلة</button></form>`)
    + `<div class="g2" style="margin-top:14px">${scard('أسباب الخسارة', 'عميل حقيقي لم يُكمل · سبب في كل سطر', `<form data-rs="lostReasons" class="stack" style="gap:8px"><textarea rows="7">${esc(S.lostReasons.join('\n'))}</textarea><div><button class="btn sm">حفظ</button></div></form>`)}${scard('أسباب عدم الصلاحية', 'عميل غير صالح · سبب في كل سطر', `<form data-rs="junkReasons" class="stack" style="gap:8px"><textarea rows="7">${esc(S.junkReasons.join('\n'))}</textarea><div><button class="btn sm">حفظ</button></div></form>`)}</div>`,
  fields: () => scard('الحقول المخصصة', 'تظهر في بطاقة العميل، ويمكنك التصفية بها وعرضها كأعمدة. "على البطاقة" أي تظهر على بطاقة اللوحة.', `<div class="tw" style="box-shadow:none"><table><thead><tr><th>اسم الحقل</th><th>بالإنجليزية</th><th>النوع</th><th>الخيارات</th><th>على البطاقة</th><th></th></tr></thead><tbody>${S.fields.map((f, i) => `<tr><td><input data-fn="${i}" value="${esc(f.n)}"></td><td><input data-fe="${i}" dir="ltr" value="${esc(f.en || '')}" placeholder="English name" style="width:140px" translate="no"></td><td><span class="tag o">${FT[f.t] || f.t}</span></td><td>${['select', 'multi'].includes(f.t) ? `<input data-fo="${i}" value="${esc((f.o || []).join('، '))}" style="width:260px">` : '<span class="faint">—</span>'}</td><td><input type="checkbox" data-fc="${i}"${f.card ? ' checked' : ''} aria-label="على البطاقة"></td><td><button class="btn xs danger" data-fx="${i}">${ico('trash', 's')}</button></td></tr>`).join('') || '<tr><td colspan="6" class="empty">لا توجد حقول بعد</td></tr>'}</tbody></table></div>
<form id="fAdd" class="row wrap" style="margin-top:12px"><input id="nfN" placeholder="اسم الحقل، مثلاً: القطاع" required><select id="nfT">${Object.entries(FT).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><input id="nfO" placeholder="الخيارات مفصولة بفاصلة (للقائمة)" style="width:240px"><label class="chk sm"><input type="checkbox" id="nfC"> على البطاقة</label><button class="btn pri">${ico('plus', 's')}إضافة حقل</button></form>
<p class="sm muted" style="margin-top:8px">أصبح ربط أسئلة نموذج فيسبوك بالحقول من صفحة التكاملات ← النماذج.</p>`)
    + `<div style="height:14px"></div>` + scard('الوسوم', 'مفصولة بفاصلة. مثلاً: Round 2، لاحقاً، No-show، VIP', `<form id="tagF" class="row"><input id="tagsI" value="${esc(S.tags.join('، '))}" class="grow"><button class="btn">حفظ الوسوم</button></form>`),
  api: () => {
    const ex = `curl -X POST ${BASE}/api/v1/leads \\\n  -H "Authorization: Bearer YOUR_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"name":"أحمد","phone":"+905551234567","email":"a@b.com",\n       "utm_campaign":"TR-Residency","source":"website",\n       "fields":{"${esc(S.fields[0]?.n || 'المدينة')}":"إسطنبول"},"tags":["VIP"],"note":"وصل من صفحة الهبوط"}'`;
    return `${NEWKEY ? `<div class="card" style="margin-bottom:14px;border-color:#b5e2c7"><div class="bd"><b>تم إنشاء المفتاح. انسخه الآن، فلن يظهر مرة أخرى.</b><div class="kbox" style="margin-top:8px"><code>${esc(NEWKEY)}</code><button class="btn sm" id="kCopy">${ico('copy', 's')}نسخ</button></div></div></div>` : ''}
${scard('المفاتيح API', 'لربط الموقع أو صفحات الهبوط أو Zapier/Make أو أي نظام آخر يرسل العملاء المحتملين أو يقرؤهم.', KEYS == null ? '<p class="empty">جارٍ التحميل...</p>' : `<div class="list">${KEYS.map((k) => `<div class="li">${ico('key')}<div class="grow"><b>${esc(k.name)}</b> <code class="faint" dir="ltr">${esc(k.prefix)}…</code><div class="xs faint">تم الإنشاء ${dt(k.created_at)} · ${k.last_used_at ? 'آخر استخدام ' + ago(T(k.last_used_at)) : 'لم يُستخدم بعد'}</div></div>${k.revoked ? '<span class="tag o">ملغى</span>' : `<button class="btn xs danger" data-krev="${k.id}">إلغاء</button>`}</div>`).join('') || '<p class="empty">لا توجد مفاتيح بعد</p>'}</div>
<form id="kAdd" class="row" style="margin-top:12px"><input id="kN" placeholder="اسم المفتاح، مثلاً: الموقع" class="grow"><button class="btn pri">${ico('plus', 's')}مفتاح جديد</button></form>`)}
<div style="height:14px"></div>${scard('طريقة الاستخدام', `العنوان الأساسي: <code dir="ltr">${esc(BASE)}/api/v1</code>`, `<div class="code">${ex}</div>
<ul class="steps"><li><b>POST /leads</b>: يُنشئ عميلاً محتملاً (أو يدمجه إذا كان الرقم/البريد الإلكتروني موجوداً) ويوزّعه وفق قواعد التوزيع. الحقول المخصصة بالاسم أو الـ id.</li><li><b>GET /leads</b>: تصفية بـ <code>stage, phone, email, created_since, updated_since</code>.</li><li><b>PATCH /leads/:id</b>: تغيير المرحلة (مع <code>close_reason</code> للخسارة)، مندوب المبيعات بالبريد الإلكتروني، القيمة، الوسوم، الحقول.</li><li><b>POST /leads/:id/notes</b> و <b>/tasks</b>: ملاحظة أو مهمة.</li><li><b>GET /stages, /fields, /users</b>: القوائم المتاحة.</li><li>الحد: 120 طلباً في الدقيقة لكل مفتاح.</li></ul>`)}`;
  },
  hooks: () => scard('Webhooks', 'يرسل النظام حدثاً إلى أي رابط (Zapier، Make، نظام المحاسبة...) فور وقوع أي حدث. كل طلب موقّع بـ X-BH-Signature (HMAC-SHA256 بالسر).', HOOKS == null ? '<p class="empty">جارٍ التحميل...</p>' : `<div class="stack" style="gap:10px">${HOOKS.hooks.map((h) => `<div style="border:1px solid var(--line);border-radius:12px;padding:12px"><div class="row wrap"><code dir="ltr" class="grow" style="overflow:hidden;text-overflow:ellipsis">${esc(h.url)}</code>${h.last_status ? `<span class="tag ${h.last_status >= 200 && h.last_status < 300 ? 'good' : 'bad'}">${h.last_status} · ${ago(T(h.last_at))}</span>` : '<span class="tag o">لم يُرسل بعد</span>'}<label class="chk sm"><input type="checkbox" data-hact="${h.id}"${h.active ? ' checked' : ''}> يعمل</label><button class="btn xs" data-htest="${h.id}">تجربة</button><button class="btn xs" data-hsec="${esc(h.secret)}">${ico('copy', 's')}السر</button><button class="btn xs danger" data-hdel="${h.id}">${ico('trash', 's')}</button></div>
<div class="row wrap" style="margin-top:8px">${Object.entries(HOOKS.events).map(([k, n]) => `<label class="chk xs"><input type="checkbox" data-hev="${h.id}" value="${k}"${h.events.includes(k) ? ' checked' : ''}> ${esc(n)}</label>`).join('')}</div></div>`).join('') || '<p class="empty">لا يوجد webhooks ليس بعد</p>'}</div>
<form id="hAdd" class="stack" style="gap:8px;margin-top:14px;border-top:1px solid var(--line);padding-top:14px"><input id="hU" dir="ltr" placeholder="https://hooks.zapier.com/..." required><div class="row wrap">${Object.entries(HOOKS.events).map(([k, n]) => `<label class="chk xs"><input type="checkbox" name="hE" value="${k}"${['lead.created', 'lead.stage_changed'].includes(k) ? ' checked' : ''}> ${esc(n)}</label>`).join('')}</div><div><button class="btn pri">${ico('plus', 's')}إضافة webhook</button></div></form>`),
};
V.settings = () => {
  if (typeof SP[setTab] !== 'function') setTab = 'team';
  if (setTab === 'api' && KEYS == null) api('/api/keys').then((r) => { KEYS = r; if (view === 'settings') render(); }).catch(() => (KEYS = []));
  if (setTab === 'hooks' && HOOKS == null) api('/api/hooks').then((r) => { HOOKS = r; if (view === 'settings') render(); }).catch(() => (HOOKS = { hooks: [], events: {} }));
  return `<div class="page"><div class="ph"><div><h2>الإعدادات</h2></div></div><div class="set"><div class="snav" role="tablist">${STABS.map(([k, n, ic]) => `<button role="tab" data-st2="${k}" aria-selected="${setTab === k}">${ico(ic, 's')}${n}</button>`).join('')}</div><div>${SP[setTab]()}</div></div></div>`;
};
{ const _st = SP.stages; SP.stages = () => _st() + '<div style="height:14px"></div>' + dealStagesCard(); }
B.settings = (v) => {
  if (setTab === 'stages') bindDealStages(v);
  v.querySelectorAll('[data-st2]').forEach((b) => (b.onclick = () => { setTab = b.dataset.st2; NEWKEY = null; history.replaceState(null, '', '#settings?tab=' + setTab); render(); }));
  const on = (id, ev, fn) => { const e = $(id); if (e) e[ev] = fn; };
  // distribution
  v.querySelectorAll('[name=meth]').forEach((r) => (r.onchange = () => saveSettings({ method: r.value })));
  v.querySelectorAll('[name=dd]').forEach((r) => (r.onchange = () => saveSettings({ dedupe: r.value })));
  const R = () => structuredClone(S.routes);
  v.querySelectorAll('[data-rf]').forEach((c) => (c.onchange = () => { const r = R(); r[c.dataset.rf].f = c.value; saveSettings({ routes: r }); }));
  v.querySelectorAll('[data-ro]').forEach((c) => (c.onchange = () => { const r = R(); r[c.dataset.ro].op = c.value; saveSettings({ routes: r }); }));
  v.querySelectorAll('[data-rv]').forEach((c) => (c.onchange = () => { const r = R(); r[c.dataset.rv].v = c.value.trim(); saveSettings({ routes: r }); }));
  v.querySelectorAll('[data-ra]').forEach((c) => (c.onchange = () => { const r = R(); const x = r[c.dataset.ra]; x.a = c.checked ? [...(x.a || []), +c.value] : (x.a || []).filter((y) => y != c.value); saveSettings({ routes: r }); }));
  v.querySelectorAll('[data-rd]').forEach((c) => (c.onclick = () => { const r = R(); r.splice(+c.dataset.rd, 1); saveSettings({ routes: r }); }));
  on('addRule', 'onclick', () => saveSettings({ routes: [...S.routes, { f: 'campaign', op: 'contains', v: '', a: [] }] }));
  on('sla', 'onchange', (e) => saveSettings({ sla: Math.max(1, +e.target.value || 15) }));
  on('waAuto', 'onchange', (e) => saveSettings({ waAutoCreate: e.target.checked }));
  // stages
  const sup = (a, key) => v.querySelectorAll(`[data-${a}]`).forEach((c) => (c.onchange = () => { const st = structuredClone(S.stages); st[+c.dataset[a]][key] = c.value.trim() || (key === 'n' ? st[+c.dataset[a]].n : ''); saveSettings({ stages: st }); }));
  sup('sn', 'n'); sup('ss', 'sla');
  v.querySelectorAll('[data-sm]').forEach((b) => (b.onclick = () => { const st = structuredClone(S.stages); const i = +b.dataset.sm, j = i + +b.dataset.dir; [st[i], st[j]] = [st[j], st[i]]; saveSettings({ stages: st }); }));
  v.querySelectorAll('[data-sd]').forEach((c) => (c.onclick = () => { const st = structuredClone(S.stages); const [x] = st.splice(+c.dataset.sd, 1); if (LEADS.some((l) => l.stage === x.id)) return toast('يوجد عملاء محتملون في هذه المرحلة، انقلهم أولاً', true); saveSettings({ stages: st }); }));
  on('stAdd', 'onsubmit', (e) => { e.preventDefault(); const st = structuredClone(S.stages); const i = st.findIndex((s) => s.k && s.k !== 'open'); st.splice(i < 0 ? st.length : i, 0, { id: 's' + Date.now().toString(36), n: $('stN').value.trim(), en: $('stE').value.trim(), sla: '', k: 'open' }); saveSettings({ stages: st }); });
  v.querySelectorAll('[data-rs]').forEach((f) => (f.onsubmit = (e) => { e.preventDefault(); const list = f.querySelector('textarea').value.split('\n').map((x) => x.trim()).filter(Boolean); if (!list.length) return toast('يجب إدخال سبب واحد على الأقل', true); saveSettings({ [f.dataset.rs]: list }); }));
  // fields + tags
  on('tagF', 'onsubmit', (e) => { e.preventDefault(); saveSettings({ tags: $('tagsI').value.split(/[،,]/).map((x) => x.trim()).filter(Boolean) }); });
  const up = (a, fn) => v.querySelectorAll(`[data-${a}]`).forEach((e) => (e.onchange = () => { const f = structuredClone(S.fields); fn(f[+e.dataset[a]], e); saveSettings({ fields: f }); }));
  up('fn', (f, e) => (f.n = e.value.trim() || f.n)); up('fe', (f, e) => (f.en = e.value.trim())); up('fo', (f, e) => (f.o = e.value.split(/[،,]/).map((x) => x.trim()).filter(Boolean))); up('fc', (f, e) => (f.card = e.checked));
  v.querySelectorAll('[data-fx]').forEach((b) => (b.onclick = () => { if (!b.dataset.c) { b.dataset.c = 1; b.textContent = 'هل أنت متأكد؟'; return; } const f = structuredClone(S.fields); f.splice(+b.dataset.fx, 1); saveSettings({ fields: f }, 'تم حذف الحقل'); }));
  on('fAdd', 'onsubmit', (e) => { e.preventDefault(); const t = $('nfT').value; const o = $('nfO').value.split(/[،,]/).map((x) => x.trim()).filter(Boolean); if (['select', 'multi'].includes(t) && !o.length) return toast('اكتب الخيارات مفصولة بفاصلة', true); saveSettings({ fields: [...S.fields, { id: 'f' + Date.now().toString(36), n: $('nfN').value.trim(), t, o, card: $('nfC').checked }] }, 'تمت إضافة الحقل'); });
  // team
  const pu = async (id, body, msg = 'تم الحفظ') => { await tryApi(() => api('/api/users/' + id, { method: 'PATCH', body }), msg); await refresh(); };
  v.querySelectorAll('[data-un]').forEach((e) => (e.onchange = () => pu(e.dataset.un, { name: e.value })));
  v.querySelectorAll('[data-ur]').forEach((e) => (e.onchange = () => pu(e.dataset.ur, { role: e.value })));
  v.querySelectorAll('[data-up]').forEach((e) => (e.onchange = () => pu(e.dataset.up, { in_pool: e.checked })));
  v.querySelectorAll('[data-uw]').forEach((e) => (e.onchange = () => pu(e.dataset.uw, { weight: +e.value })));
  v.querySelectorAll('[data-ul]').forEach((e) => (e.onchange = () => pu(e.dataset.ul, { lang: e.value })));
  v.querySelectorAll('[data-ua]').forEach((e) => (e.onchange = () => pu(e.dataset.ua, { active: e.checked })));
  const trF = $('trFrom'); if (trF) { trF.onchange = () => { $('trOpen').disabled = !trF.value; }; $('trOpen').onclick = () => transferDialog(+trF.value); }
  v.querySelectorAll('[data-utr]').forEach((b) => (b.onclick = () => transferDialog(+b.dataset.utr)));
  async function transferDialog(uid) {
    const u = USERS.find((x) => x.id === uid);
    const c = await tryApi(() => api(`/api/users/${u.id}/transfer`)); if (!c) return;
    const others = USERS.filter((x) => x.active && x.id !== u.id);
    dialog(`${dHead('نقل كل حاجة من ' + esc(u.name), 'العملاء والمهام المفتوحة والصفقات وقواعد التوزيع، وكمان رقم الواتساب لو تحب')}<div class="db">
<label class="stack" style="gap:6px"><span class="sm muted">إلى</span><select id="trTo">${opt(others.map((x) => [x.id, x.name]), '', 'اختار الشخص')}</select></label>
<ul class="sm" style="margin:14px 0;line-height:1.9;padding-inline-start:18px"><li><b>${c.leads}</b> عميل</li><li><b>${c.tasks}</b> مهمة مفتوحة</li><li><b>${c.deals}</b> صفقة</li>${c.wa ? `<li>رقم الواتساب المربوط ومعاه <b>${c.chats}</b> محادثة</li>` : ''}</ul>
${c.wa ? `<label class="chk" style="display:flex;gap:8px;align-items:flex-start;margin-bottom:8px"><input type="checkbox" id="trWa" checked> <span>انقل رقم الواتساب كمان<br><small class="muted">نفس الرقم ونفس الموبايل، من غير مسح QR جديد. الرسايل الجديدة هتروح للشخص الجديد، والمحادثات القديمة بتنتقل معاه.</small></span></label>` : `<p class="sm muted">${esc(u.name)} مش رابط رقم واتساب على النظام.</p>`}
<label class="chk" style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="trStop" checked> <span>وقّف ${esc(u.name)} عن استلام عملاء جدد<br><small class="muted">الحساب نفسه بيفضل شغال. توقفه من خانة «نشط» لو حابب.</small></span></label></div>
<div class="df"><button class="btn pri" id="trGo" disabled>نقل</button><button class="btn" data-close>إلغاء</button></div>`);
    bindClose();
    $('trTo').onchange = () => { $('trGo').disabled = !$('trTo').value; $('trGo').textContent = $('trTo').value ? 'نقل إلى ' + (USERS.find((x) => x.id === +$('trTo').value)?.name || '') : 'نقل'; };
    $('trGo').onclick = async () => {
      const g = $('trGo'); if (!g.dataset.c) { g.dataset.c = 1; g.textContent = 'متأكد؟ اضغط مرة تانية'; return; }
      g.disabled = true; g.textContent = 'جارٍ النقل…';
      const r = await tryApi(() => api(`/api/users/${u.id}/transfer`, { method: 'POST', body: { to: +$('trTo').value, wa: $('trWa') ? $('trWa').checked : false, stop: $('trStop').checked } }));
      if (r) { toast(`اتنقل ${r.leads} عميل و${r.tasks} مهمة و${r.deals} صفقة${r.wa ? ' ورقم الواتساب' : ''}`); closeDialog(); await refresh(); } else { g.disabled = false; delete g.dataset.c; g.textContent = 'نقل'; }
    };
  }
  v.querySelectorAll('[data-upw]').forEach((b) => (b.onclick = () => {
    const u = USERS.find((x) => x.id === +b.dataset.upw);
    dialog(`${dHead('كلمة مرور جديدة', esc(u.name))}<form id="pwF"><div class="db"><input id="pwI" dir="ltr" minlength="8" required placeholder="8 أحرف أو أكثر"></div><div class="df"><button class="btn pri">حفظ</button><button type="button" class="btn" data-close>إلغاء</button></div></form>`);
    bindClose(); $('pwF').onsubmit = async (e) => { e.preventDefault(); await pu(u.id, { password: $('pwI').value }, 'تم تغيير كلمة المرور'); closeDialog(); };
  }));
  on('ivR', 'onchange', (e) => { const a = e.target.value === 'admin'; $('ivU').disabled = a; if (a) $('ivU').value = '1'; $('ivAdm').hidden = !a; });
  on('ivNew', 'onsubmit', async (e) => { e.preventDefault(); const r = await tryApi(() => api('/api/invites', { method: 'POST', body: { role: $('ivR').value, uses: +$('ivU').value, lang: $('ivL').value, note: $('ivN').value.trim(), days: +$('ivD').value } })); if (r) { INV = null; IVNEW = r.url; copy(r.url); render(); } });
  document.querySelectorAll('[data-ivc]').forEach((b) => (b.onclick = () => copy(b.dataset.ivc)));
  document.querySelectorAll('[data-ivx]').forEach((b) => (b.onclick = async () => { if (await tryApi(() => api('/api/invites/' + b.dataset.ivx, { method: 'DELETE' }), 'أُلغي الرابط')) { INV = null; IVNEW = ''; render(); } }));
  on('uAdd', 'onsubmit', async (e) => { e.preventDefault(); const r = await tryApi(() => api('/api/users', { method: 'POST', body: { name: $('nuN').value.trim(), email: $('nuE').value.trim(), password: $('nuP').value, role: $('nuR').value, lang: $('nuL').value } }), 'تمت إضافة العضو'); if (r) refresh(); });
  on('brFile', 'onchange', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const r = await brandFromFile(f, $('brPos').value);
      const ok = await tryApi(() => api('/api/brand', { method: 'PUT', body: r }));
      if (ok) { toast('تم رفع الشعار ✓'); setTimeout(() => location.reload(), 600); }
    } catch (err) { toast(err.message || 'تعذّر قراءة الصورة', true); }
  });
  on('brDel', 'onclick', async (e) => { const b = e.currentTarget; if (!b.dataset.c) { b.dataset.c = 1; b.textContent = 'اضغط مرة أخرى للتأكيد'; return; } if (await tryApi(() => api('/api/brand', { method: 'DELETE' }))) location.reload(); });
  on('demoAdd', 'onclick', async () => { const r = await tryApi(() => api('/api/demo', { method: 'POST' })); if (r) { toast(r.added ? `تمت إضافة ${r.added} عميل تجريبي` : 'البيانات التجريبية موجودة بالفعل'); refresh(); } });
  on('demoDel', 'onclick', async (e) => { const b = e.currentTarget; if (!b.dataset.c) { b.dataset.c = 1; b.textContent = 'متأكد؟ اضغط مرة أخرى'; return; } const r = await tryApi(() => api('/api/demo', { method: 'DELETE' })); if (r) { toast(`تم حذف ${r.removed} عميل تجريبي`); refresh(); } });
  on('cleanB', 'onclick', cleanupDialog);
  // api keys
  on('kAdd', 'onsubmit', async (e) => { e.preventDefault(); const r = await tryApi(() => api('/api/keys', { method: 'POST', body: { name: $('kN').value } })); if (r) { NEWKEY = r.key; KEYS = null; render(); } });
  on('kCopy', 'onclick', () => copy(NEWKEY));
  v.querySelectorAll('[data-krev]').forEach((b) => (b.onclick = async () => { if (!b.dataset.c) { b.dataset.c = 1; b.textContent = 'هل أنت متأكد؟ سيتوقف كل ما يستخدمه'; return; } await tryApi(() => api('/api/keys/' + b.dataset.krev, { method: 'DELETE' }), 'تم إلغاء المفتاح'); KEYS = null; render(); }));
  // webhooks
  const rh = () => { HOOKS = null; render(); };
  on('hAdd', 'onsubmit', async (e) => { e.preventDefault(); const ev = [...v.querySelectorAll('[name=hE]:checked')].map((x) => x.value); const r = await tryApi(() => api('/api/hooks', { method: 'POST', body: { url: $('hU').value.trim(), events: ev } }), 'تمت الإضافة'); if (r) rh(); });
  v.querySelectorAll('[data-hact]').forEach((c) => (c.onchange = async () => { await tryApi(() => api('/api/hooks/' + c.dataset.hact, { method: 'PATCH', body: { active: c.checked } }), c.checked ? 'تم التشغيل' : 'تم الإيقاف'); rh(); }));
  v.querySelectorAll('[data-hev]').forEach((c) => (c.onchange = async () => { const id = c.dataset.hev; const ev = [...v.querySelectorAll(`[data-hev="${id}"]:checked`)].map((x) => x.value); await tryApi(() => api('/api/hooks/' + id, { method: 'PATCH', body: { events: ev } }), 'تم الحفظ'); }));
  v.querySelectorAll('[data-htest]').forEach((b) => (b.onclick = async () => { b.disabled = true; const r = await tryApi(() => api(`/api/hooks/${b.dataset.htest}/test`, { method: 'POST' })); if (r) toast(r.status >= 200 && r.status < 300 ? `وصل ✓ (${r.status})` : `لم يرجع 2xx (${r.status || 'لا يوجد رد'})`, !(r.status >= 200 && r.status < 300)); rh(); }));
  v.querySelectorAll('[data-hsec]').forEach((b) => (b.onclick = () => copy(b.dataset.hsec)));
  v.querySelectorAll('[data-hdel]').forEach((b) => (b.onclick = async () => { if (!b.dataset.c) { b.dataset.c = 1; b.textContent = 'هل أنت متأكد؟'; return; } await tryApi(() => api('/api/hooks/' + b.dataset.hdel, { method: 'DELETE' }), 'تم الحذف'); rh(); }));
};

// ---------- integrations ----------
function waBlock(u) {
  const w = WA.find((x) => x.uid === u.id) || { status: 'disconnected' };
  const me = u.id === ME.id;
  const st = { open: `<span class="tag good">متصل${w.me ? ' · <bdi dir="ltr">+' + esc(w.me) + '</bdi>' : ''}</span>`, qr: '<span class="tag pri">امسح الرمز</span>', connecting: '<span class="tag">جارٍ الاتصال...</span>', reconnecting: '<span class="tag">جارٍ الاتصال...</span>', disconnected: '<span class="tag bad">غير متصل</span>', failed: '<span class="tag bad">انقطع الاتصال</span>' }[w.status] || esc(w.status);
  return `<div class="card"><div class="bd"><div class="ihead"><span class="lg" style="background:#16824b">${ico('wa')}</span><div class="grow"><h3>${me ? 'رقم الواتساب الخاص بي' : 'واتساب ' + esc(u.name)}</h3><p>${st}</p></div></div>${w.error ? `<p class="sm" style="color:var(--warn);margin-top:8px">${esc(w.error)}</p>` : ''}
${w.status === 'qr' && w.qr ? `<img class="qr" src="${esc(w.qr)}" alt="رمز QR لربط واتساب"><ol class="steps"><li>افتح واتساب على الهاتف</li><li>الإعدادات ← الأجهزة المرتبطة</li><li>اربط جهازاً، وامسح هذا الرمز</li></ol>` : ''}
${w.status === 'open' ? `<p class="sm muted" style="margin:10px 0">تظهر جميع رسائل العملاء على هذا الرقم في المحادثات وفي بطاقة كل عميل.</p>` : ''}
<div class="row wrap" style="margin-top:10px">${w.status === 'open' ? (isAdmin() ? `<button class="btn sm danger" data-wl="${u.id}">فصل الرقم</button>` : `<span class="sm faint">فصل الرقم من صلاحية المدير</span>`) : ['disconnected', 'failed'].includes(w.status) ? `<button class="btn pri" data-wc="${u.id}">ربط واتساب</button>` : ['connecting', 'reconnecting'].includes(w.status) ? `<button class="btn sm" data-wc="${u.id}">إعادة المحاولة</button>` : ''}${histBtn(u.id)}</div></div></div>`;
}
function histBtn(uid) {
  const h = WAH[uid];
  if (!h) return '';
  const pend = h.filter((c) => !c.lead_id).length;
  return h.length ? `<button class="btn sm" data-wh="${uid}">${ico('wa', 's')}المحادثات القديمة <span class="tag ${pend ? 'pri' : ''}">${pend ? pend + ' لم تُستورد' : 'كلها مستوردة'}</span></button>`
    : `<span class="sm faint">لم تصل محادثات قديمة بعد. تصل مرة واحدة عند ربط الرقم، فإذا ربطته قبل هذه الميزة افصله واربطه من جديد.</span>`;
}
function loadHist(uids) {
  uids.filter((id) => !WAH[id]).forEach((id) => { WAH[id] = null; api('/api/wa/history?uid=' + id).then((r) => { WAH[id] = r; if (view === 'integrations') render(); }).catch(() => { WAH[id] = []; }); });
}
function histDialog(uid) {
  const L = WAH[uid] || [];
  const nm = (c) => c.name || (c.phone ? '+' + c.phone : 'جهة اتصال بدون رقم ظاهر');
  const q = WHF.q.trim().toLowerCase();
  const rows = L.filter((c) => (WHF.t === 'all' || (WHF.t === 'new' ? !c.lead_id : !!c.lead_id)) && (!q || (nm(c) + ' ' + (c.phone || '') + ' ' + (c.last_text || '')).toLowerCase().includes(q)));
  const pend = L.filter((c) => !c.lead_id).length;
  const sel = [...WHF.sel].filter((j) => rows.some((c) => c.jid === j && !c.lead_id));
  dialog(`${dHead('المحادثات القديمة', `${L.length} محادثة من واتساب · ${pend} لم تُستورد. اختر محادثات العملاء فقط؛ المحادثات الشخصية لا تُستورد.`)}
<div class="db whd"><div class="row wrap"><div class="seg">${[['new', 'لم تُستورد'], ['done', 'مستوردة'], ['all', 'الكل']].map(([k, n]) => `<button data-wt="${k}" class="${WHF.t === k ? 'on' : ''}">${n}</button>`).join('')}</div><input id="whQ" class="grow" placeholder="ابحث بالاسم أو الرقم أو نص الرسالة" value="${esc(WHF.q)}"></div>
<div class="whl">${rows.length ? `${WHF.t !== 'done' ? `<label class="whr hd"><input type="checkbox" id="whAll" ${sel.length && sel.length === rows.filter((c) => !c.lead_id).length ? 'checked' : ''}><span>تحديد الكل (${rows.filter((c) => !c.lead_id).length})</span></label>` : ''}${rows.slice(0, 400).map((c) => `<label class="whr${c.lead_id ? ' done' : ''}">${c.lead_id ? `<span class="tag good">${ico('check', 's')}</span>` : `<input type="checkbox" data-wj="${esc(c.jid)}" ${WHF.sel.has(c.jid) ? 'checked' : ''}>`}<span class="av" style="--c:${colorOf(nm(c))}">${ini(nm(c))}</span><span class="grow whm"><b dir="auto">${esc(nm(c))}</b>${c.phone && c.name ? ` <bdi class="faint sm" dir="ltr">+${esc(c.phone)}</bdi>` : ''}<small dir="auto">${c.last_dir === 'out' ? 'أنت: ' : ''}${esc(c.last_text || '')}</small></span><span class="sm faint" style="text-align:end">${c.last_at ? dShort(c.last_at) : ''}<br>${c.n} رسالة${c.lead_id ? `<br><a data-wo="${c.lead_id}">فتح العميل</a>` : ''}</span></label>`).join('')}` : `<p class="empty">${L.length ? 'لا توجد نتائج' : 'لا توجد محادثات قديمة'}</p>`}</div></div>
<div class="df"><button class="btn pri" id="whImp" ${sel.length ? '' : 'disabled'}>استيراد ${sel.length || ''} كعملاء</button><button class="btn" id="whHide" ${sel.length ? '' : 'disabled'}>إخفاء من القائمة</button><span class="grow"></span><button class="btn" data-close>إغلاق</button></div>`, true);
  bindClose();
  const d = $('dlg');
  d.querySelectorAll('[data-wt]').forEach((b) => (b.onclick = () => { WHF.t = b.dataset.wt; histDialog(uid); }));
  const qi = $('whQ'); qi.oninput = () => { WHF.q = qi.value; clearTimeout(qi._t); qi._t = setTimeout(() => { histDialog(uid); const n = $('whQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
  d.querySelectorAll('[data-wj]').forEach((c) => (c.onchange = () => { c.checked ? WHF.sel.add(c.dataset.wj) : WHF.sel.delete(c.dataset.wj); histDialog(uid); }));
  if ($('whAll')) $('whAll').onchange = (e) => { rows.filter((c) => !c.lead_id).forEach((c) => (e.target.checked ? WHF.sel.add(c.jid) : WHF.sel.delete(c.jid))); histDialog(uid); };
  d.querySelectorAll('[data-wo]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); closeDialog(); openLead(+a.dataset.wo); }));
  $('whImp').onclick = async () => {
    $('whImp').disabled = true; $('whImp').textContent = 'جارٍ الاستيراد...';
    const r = await tryApi(() => api('/api/wa/history/import', { method: 'POST', body: { uid, jids: sel } }));
    if (r) { toast(`تم استيراد ${r.leads.length} عميل مع رسائلهم ✓`); WHF.sel.clear(); WAH[uid] = await api('/api/wa/history?uid=' + uid); await refresh(); histDialog(uid); }
  };
  $('whHide').onclick = async () => {
    await tryApi(() => api('/api/wa/history/hide', { method: 'POST', body: { uid, jids: sel } }));
    WHF.sel.clear(); WAH[uid] = await api('/api/wa/history?uid=' + uid); histDialog(uid); if (view === 'integrations') render();
  };

}
function fbStatus(fb) {
  const sub = fb.subscribed;
  const ok = sub && sub.page && !(sub.errors || []).length;
  return `<div class="kv" style="margin-top:12px">
<div><span>الصفحة</span><b>${fb.enabled ? `${fb.pagePic ? `<img src="${esc(fb.pagePic)}" alt="" style="width:20px;height:20px;border-radius:50%;vertical-align:middle"> ` : ''}${esc(fb.pageName || fb.pageId)}` : '—'}</b></div>
<div><span>الاستقبال اللحظي (Webhook)</span><b>${ok ? '<span class="tag good">يعمل</span>' : sub ? `<span class="tag warn">ناقص</span> <small class="faint">${esc((sub.errors || []).join(' · '))}</small>` : '<span class="tag o">غير مفعّل · السحب كل دقيقتين يعمل</span>'}</b></div>
<div><span>آخر عميل محتمل وصل لحظياً</span><b>${fb.lastWebhook ? ago(T(fb.lastWebhook)) : '—'}</b></div>
<div><span>آخر سحب</span><b>${fb.lastPoll ? ago(T(fb.lastPoll)) : '—'}${fb.lastImport ? ` · آخر دفعة ${fb.lastImport.count} عميل محتمل` : ''}</b></div>
${fb.connectedBy ? `<div><span>رُبطت بواسطة</span><b>${esc(fb.connectedBy)} · ${dShort(fb.connectedAt)}</b></div>` : ''}</div>${fb.lastError ? `<p class="sm" style="color:var(--bad);margin-top:8px">آخر خطأ: ${esc(fb.lastError)}</p>` : ''}`;
}
V.integrations = () => {
  loadHist([ME.id, ...(isAdmin() ? USERS.filter((u) => u.id !== ME.id && u.active).map((u) => u.id) : [])]);
  const fb = S.fb || {};
  if (isAdmin() && fb.enabled && FBF == null) { FBF = []; api('/api/fb/forms2').then((r) => { FBF = r.forms || []; if (view === 'integrations') render(); }).catch((e) => { FBF = []; FBF.err = e.message; if (view === 'integrations') render(); }); }
  const needs = (FBF || []).filter((f) => f.needs).length;
  return `<div class="page"><div class="ph"><div><h2>التكاملات</h2><p>واتساب المندوبين ونماذج فيسبوك وصفحات الهبوط. لا يوجد إرسال جماعي.</p></div><div class="act"><button class="btn" id="notifP">${ico('bell', 's')}تفعيل إشعارات المتصفح</button></div></div>
${isAdmin() ? `<div class="card" style="margin-bottom:14px"><div class="bd"><div class="ihead"><span class="lg" style="background:#1877f2">${ico('fb')}</span><div class="grow"><h3>نماذج فيسبوك وإنستجرام ${fb.enabled ? '<span class="tag good">متصل</span>' : '<span class="tag bad">غير متصل</span>'}</h3><p>كل عميل يملأ النموذج يدخل لحظياً، ويُوزَّع، ويصل تنبيه إلى مندوب المبيعات.</p></div>
<div class="row wrap">${S.fb?.oauth ? `<a class="btn ${fb.enabled ? '' : 'pri'}" href="/api/fb/oauth/start">${ico('fb', 's')}${fb.enabled ? 'تغيير الصفحة' : 'المتابعة عبر فيسبوك'}</a>` : ''}${fb.enabled ? `<button class="btn" id="fbPoll">اسحب الآن</button>${fb.token ? '<button class="btn" id="fbSub">أعد تفعيل الاستقبال اللحظي</button>' : ''}<button class="btn danger" id="fbOff">إيقاف</button>` : ''}</div></div>
${fb.enabled ? fbStatus(fb) : ''}
${!S.fb?.oauth ? `<div class="warnbar" style="margin-top:12px;display:block"><b>الربط بنقرة واحدة يتطلب تطبيقاً Meta مرة واحدة:</b><ol class="steps"><li>من developers.facebook.com أنشئ App نوع Business، وأضف Facebook Login for Business و Webhooks.</li><li>في Facebook Login ← Settings، أضف Redirect URI: <code dir="ltr">${esc(BASE)}/api/fb/oauth/callback</code></li><li>في Railway ← Variables أضف <code>FB_APP_ID</code> و <code>FB_APP_SECRET</code> من App Settings ← Basic.</li><li>بعد الـ deploy سيظهر هنا زر "المتابعة عبر فيسبوك": اختر الصفحة فقط، وسيشترك النظام في webhook بمفرده على <code dir="ltr">${esc(BASE)}/webhooks/fb</code>.</li></ol></div>` : ''}
${fb.enabled ? `<div style="margin-top:16px"><div class="row"><h3 style="font-size:14px">النماذج</h3>${needs ? `<span class="tag warn">${needs} يحتاج إلى ربط الأسئلة</span>` : ''}<span class="grow"></span><button class="btn xs ghost" id="fbRef">تحديث</button></div>
<div class="tw" style="box-shadow:none;margin-top:8px"><table><thead><tr><th>النموذج</th><th>الحالة</th><th class="n">عملاء محتملون على فيسبوك</th><th class="n">في الـ CRM</th><th>الأسئلة</th><th></th></tr></thead><tbody>${(FBF || []).map((f) => `<tr><td><b>${esc(f.name)}</b></td><td>${f.status === 'ACTIVE' ? '<span class="tag good">يعمل</span>' : `<span class="tag o">${esc(f.status || '')}</span>`}</td><td class="n">${f.leads ?? '—'}</td><td class="n">${LEADS.filter((l) => l.form === f.name).length}</td><td>${f.needs ? '<span class="tag warn">يحتاج إلى ربط</span>' : `<span class="tag good">${(f.questions || []).length} سؤال مربوط</span>`}</td><td><button class="btn xs" data-fmap="${esc(f.id)}">ربط الأسئلة</button></td></tr>`).join('') || `<tr><td colspan="6" class="empty">${FBF?.err ? esc(FBF.err) : FBF ? 'لا توجد نماذج على الصفحة' : 'جارٍ التحميل...'}</td></tr>`}</tbody></table></div></div>` : ''}
<details style="margin-top:14px"><summary class="sm muted">ربط يدوي بالرمز (إذا كنت لا تريد إنشاء تطبيق Meta)</summary><form id="fbF" class="row wrap" style="margin-top:10px"><input id="fbPage" dir="ltr" placeholder="Page ID" value="${esc(fb.pageId || '')}" required><input id="fbTok" type="password" dir="ltr" placeholder="${fb.token ? 'الرمز محفوظ، أدخل رمزاً جديداً لتغييره' : 'Page Access Token'}" style="flex:1;min-width:220px"><select id="fbBack">${opt([['0', 'من الآن فقط'], ['7', 'اسحب آخر 7 أيام'], ['30', 'اسحب آخر 30 يوماً'], ['90', 'اسحب آخر 90 يوماً']], '0')}</select><button class="btn">ربط</button></form>
<ol class="steps"><li>Business Manager ← System Users ← System User بصلاحية Admin.</li><li>أضف الصفحة له كأصل بصلاحية كاملة، وأضف له التطبيق.</li><li>Generate Token بصلاحيات: leads_retrieval, pages_show_list, pages_read_engagement, pages_manage_ads, pages_manage_metadata, ads_read.</li></ol></details></div></div>` : ''}
${isAdmin() ? metaCard() : ''}
<div class="card" style="margin-bottom:14px"><div class="bd"><div class="ihead"><span class="lg" style="background:#6E3287">${ico('link')}</span><div class="grow"><h3>الموقع وصفحات الهبوط و Zapier</h3><p>يمكن لأي نموذج خارج فيسبوك إرسال العملاء المحتملين مباشرة إلى API، ويرسل النظام الأحداث إلى أي نظام آخر عبر Webhooks.</p></div>${isAdmin() ? `<a class="btn" href="#settings?tab=api">${ico('key', 's')}المفاتيح API</a><a class="btn" href="#settings?tab=hooks">Webhooks</a>` : ''}</div></div></div>
<div class="integ">${waBlock(ME)}${isAdmin() ? USERS.filter((u) => u.id !== ME.id && u.active).map(waBlock).join('') : ''}</div></div>`;
};
// Meta Conversions API: send lead quality (stages) back to Meta, and read ad spend for the return report
function metaCard() {
  if (META == null) { META = { loading: true }; api('/api/meta').then((r) => { META = r; if (view === 'integrations') render(); }).catch((e) => { META = { err: e.message }; if (view === 'integrations') render(); }); }
  const c = META.conf || {}, st = META.stats || {};
  const ready = c.enabled && c.token && c.datasetId;
  const stages = S.stages.filter((x) => x.k !== 'lost');
  return `<div class="card" style="margin-bottom:14px"><div class="bd"><div class="ihead"><span class="lg" style="background:#0866ff">${ico('target')}</span><div class="grow"><h3>${LANG === 'en' ? 'Lead quality back to Meta' : 'إرجاع جودة العملاء إلى Meta'} ${ready ? '<span class="tag ok">مفعّل</span>' : '<span class="tag">غير مفعّل</span>'}</h3>
<p translate="no">${LANG === 'en' ? 'When a lead reaches a stage you choose (interested, meeting, won…), the system sends the event to Meta through the Conversions API, so campaigns optimise for leads that actually convert, not just any lead. The same connection pulls ad spend for the ad return report on the Reports page.' : 'عندما يصل العميل لمرحلة معيّنة (مهتم، اجتماع، تعاقد…) يُرسل النظام الحدث إلى Meta عبر Conversions API، لتُحسّن الحملات على العملاء الذين يتعاقدون فعلاً وليس على أي ليد. ونفس الربط يسحب الصرف الإعلاني لتقرير العائد في صفحة التقارير.'}</p></div></div>
${ready ? `<div class="row wrap" style="margin:10px 0;gap:14px"><span>${LANG === 'en' ? 'Events received by Meta in 30 days' : 'أحداث وصلت إلى Meta خلال 30 يوماً'}: <b>${st.ok || 0}</b></span>${st.failed ? `<span class="tag warn">${st.failed} فشل</span>` : ''}</div>` : ''}
<form id="metaF" class="mform">
<div class="g2"><label>رمز الوصول (System User Token)<input id="mTok" dir="ltr" type="password" autocomplete="off" placeholder="${c.token ? 'محفوظ: اتركه فارغاً للإبقاء عليه' : 'EAAG…'}"></label>
<label>رقم مجموعة البيانات (Dataset / Pixel ID)<input id="mDs" dir="ltr" value="${esc(c.datasetId || '')}" placeholder="1234567890"></label>
<label>رقم الحساب الإعلاني (Ad account ID)<input id="mAcc" dir="ltr" value="${esc(c.adAccountId || '')}" placeholder="act_1234567890"></label>
<label>العملة لقيمة التعاقد<input id="mCur" dir="ltr" value="${esc(c.currency || '')}" placeholder="USD"></label>
<label>رمز اختبار الأحداث (اختياري)<input id="mTest" dir="ltr" value="${esc(c.testCode || '')}" placeholder="TEST12345"></label>
<label>«عميل مؤهل» في تقرير العائد يبدأ من مرحلة<select id="mQual">${stages.filter((x) => (x.k || 'open') === 'open').map((x) => `<option value="${x.id}"${(c.qualifiedStage || 'interested') === x.id ? ' selected' : ''}>${esc(x.n)}</option>`).join('')}</select></label></div>
<h4 style="margin:14px 0 6px;font-size:13px">الحدث الذي يُرسل عند كل مرحلة (اتركه فارغاً لعدم الإرسال)</h4>
<div class="g3">${[...stages, ...(stages.some((x) => x.id === 'won') ? [] : [{ id: 'won', n: LANG === 'en' ? 'Won (deal board)' : 'تم التعاقد (لوحة الصفقات)' }])].map((x) => `<label>${esc(x.n)}<input data-mev="${x.id}" dir="ltr" value="${esc((c.events || {})[x.id] || '')}" placeholder="—"></label>`).join('')}</div>
<label class="chk" style="margin-top:12px"><input type="checkbox" id="mOn"${c.enabled ? ' checked' : ''}> تفعيل الإرسال</label>
<div class="row wrap" style="margin-top:12px"><button class="btn pri">حفظ</button><button type="button" class="btn" id="mTestB">اختبار الربط</button></div></form>
<details style="margin-top:12px"><summary class="sm muted">من أين أحصل على هذه البيانات؟</summary><ol class="steps">
<li>Business Manager ← Events Manager ← اختر مجموعة البيانات (Pixel) وانسخ رقمها. إن لم تكن موجودة أنشئ واحدة من «ربط مصدر بيانات» ← CRM.</li>
<li>Business Settings ← System Users ← أضف System User، وأعطه مجموعة البيانات والحساب الإعلاني كأصول.</li>
<li>Generate Token بصلاحيات <span dir="ltr">ads_management, ads_read, business_management</span> وألصقه هنا. لا ترسله في أي محادثة.</li>
<li>بعد الحفظ اضغط «اختبار الربط»، ثم من Events Manager ← Test events تأكد من وصول الحدث.</li>
<li>في الحملة: هدف Leads ← Conversion location: Instant forms ← Performance goal: «Maximize number of conversion leads».</li></ol></details>
${(META.events || []).length ? `<div class="tw" style="box-shadow:none;margin-top:12px"><table><thead><tr><th>العميل</th><th>الحدث</th><th>الحالة</th><th>الوقت</th></tr></thead><tbody>${META.events.map((e) => `<tr><td>${e.lead_id ? `<a href="#lead/${e.lead_id}">${esc(e.name || '#' + e.lead_id)}</a>` : '—'}</td><td dir="ltr">${esc(e.event)}</td><td>${e.ok ? '<span class="tag ok">وصل</span>' : e.ok === false ? `<span class="tag warn" title="${esc(e.error || '')}">فشل</span> <small class="muted">${esc((e.error || '').slice(0, 80))}</small>` : '<span class="tag">قيد الإرسال</span>'}</td><td class="sm muted">${ago(new Date(e.created_at))}</td></tr>`).join('')}</tbody></table></div>` : ''}
${META.err ? `<div class="warnbar" style="display:block;margin-top:10px">${esc(META.err)}</div>` : ''}</div></div>`;
}
function fbMapDialog(f) {
  const STDK = { full_name: 'name', first_name: 'name', last_name: 'name', phone_number: 'phone', phone: 'phone', email: 'email', work_email: 'email', work_phone_number: 'phone' };
  const T0 = [['name', 'الاسم'], ['phone', 'الرقم'], ['email', 'البريد الإلكتروني'], ...S.fields.map((x) => ['cf:' + x.id, 'حقل: ' + x.n]), ['note', 'ملاحظة على البطاقة'], ['keep', 'اتركها في إجابات النموذج فقط']];
  dialog(`${dHead('ربط أسئلة النموذج', esc(f.name))}<div class="db"><p class="sm muted">في أي خانة يُملأ كل سؤال. الأسئلة غير المربوطة تُحفظ أيضاً في "إجابات النموذج" داخل البطاقة.</p>
${(f.questions || []).map((q) => { const cur = f.map?.[q.key] || STDK[q.key] || ''; return `<div class="mapr${!cur ? ' need' : ''}"><div><b>${esc(q.label)}</b><small>${esc(q.key)}${q.options?.length ? ' · ' + esc(q.options.slice(0, 4).join(' / ')) : ''}</small></div><select data-mq="${esc(q.key)}">${opt(T0, cur, '— اختر —')}</select></div>`; }).join('') || '<p class="empty">لا توجد أسئلة في النموذج</p>'}
<button type="button" class="btn sm" id="mapNew" style="justify-self:start">${ico('plus', 's')}أنشئ حقلاً جديداً من سؤال</button></div>
<div class="df"><button class="btn pri" id="mapSave">حفظ الربط</button><button class="btn" data-close>إلغاء</button></div>`, true);
  bindClose();
  $('mapNew').onclick = () => { closeDialog(); setTab = 'fields'; location.hash = '#settings?tab=fields'; toast('أنشئ الحقل، ثم عد واربطه من صفحة التكاملات'); };
  $('mapSave').onclick = async () => {
    const map = {}; $('dlg').querySelectorAll('[data-mq]').forEach((s) => { if (s.value) map[s.dataset.mq] = s.value; });
    const r = await tryApi(() => api(`/api/fb/forms/${f.id}/map`, { method: 'PUT', body: { map } }), 'تم حفظ الربط، وستُملأ الحقول بشكل صحيح للعملاء القادمين');
    if (r) { closeDialog(); FBF = null; render(); }
  };
}
async function fbPickDialog() {
  const r = await tryApi(() => api('/api/fb/pages'));
  if (!r || !r.pages.length) return toast('لم نعثر على صفحات. سجّل الدخول إلى فيسبوك مرة أخرى وتأكد أنك مسؤول عن الصفحة', true);
  dialog(`${dHead('اختر الصفحة', r.user?.name ? 'مسجّل الدخول بحساب ' + esc(r.user.name) : '')}<div class="db"><div class="pgpick">${r.pages.map((p) => `<button data-pg="${esc(p.id)}">${p.pic ? `<img src="${esc(p.pic)}" alt="">` : `<span class="av" style="--c:#1877f2">${ini(p.name)}</span>`}<span><b>${esc(p.name)}</b><small class="faint" dir="ltr" style="display:block">${esc(p.id)}</small></span></button>`).join('')}</div>
<label class="form f"><span>العملاء المحتملون القدامى</span><select id="pgBack">${opt([['0', 'من الآن فقط'], ['7', 'اسحب آخر 7 أيام'], ['30', 'اسحب آخر 30 يوماً'], ['90', 'اسحب آخر 90 يوماً']], '7')}</select></label></div>`, true);
  bindClose();
  $('dlg').querySelectorAll('[data-pg]').forEach((b) => (b.onclick = async () => {
    $('dlg').querySelectorAll('[data-pg]').forEach((x) => (x.disabled = true)); b.querySelector('b').textContent += ' · جارٍ الربط...';
    const res = await tryApi(() => api('/api/fb/pick', { method: 'POST', body: { pageId: b.dataset.pg, backfillDays: +$('pgBack').value } }));
    closeDialog();
    if (res) { FBF = res.forms || null; toast((res.sub?.errors || []).length ? 'تم ربط الصفحة، لكن الاستقبال اللحظي يحتاج إلى مراجعة. السحب كل دقيقتين يعمل.' : 'تم ربط الصفحة والعملاء المحتملون يصلون لحظياً ✓', !!(res.sub?.errors || []).length); await refresh(); if ((FBF || []).some((f) => f.needs)) fbMapDialog(FBF.find((f) => f.needs)); }
  }));
}
B.integrations = (v) => {
  v.querySelectorAll('[data-wh]').forEach((b) => (b.onclick = () => { WHF.sel.clear(); WHF.q = ''; WHF.t = 'new'; histDialog(+b.dataset.wh); }));
  v.querySelectorAll('[data-wc]').forEach((b) => (b.onclick = async () => { b.disabled = true; b.textContent = 'جارٍ تجهيز الرمز...'; const r = await tryApi(() => api('/api/wa/connect', { method: 'POST', body: { uid: +b.dataset.wc } })); if (r) setWA(r); }));
  v.querySelectorAll('[data-wl]').forEach((b) => (b.onclick = async () => { if (!b.dataset.c) { b.dataset.c = 1; b.textContent = 'هل أنت متأكد؟ اضغط مرة أخرى'; return; } await tryApi(() => api('/api/wa/logout', { method: 'POST', body: { uid: +b.dataset.wl } }), 'تم فصل الرقم'); }));
  const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
  on('notifP', () => enablePush());
  on('fbPoll', async () => { await tryApi(() => api('/api/fb/poll', { method: 'POST' }), 'تم السحب'); refresh(); });
  on('fbSub', async () => { const r = await tryApi(() => api('/api/fb/resubscribe', { method: 'POST' })); if (r) toast((r.errors || []).length ? 'لا تزال هناك مشكلة: ' + r.errors.join(' · ') : 'تم تفعيل الاستقبال اللحظي ✓', !!(r.errors || []).length); refresh(); });
  on('fbOff', async () => { await tryApi(() => api('/api/fb/disable', { method: 'POST' }), 'تم الإيقاف'); FBF = null; refresh(); });
  on('fbRef', () => { FBF = null; render(); });
  v.querySelectorAll('[data-fmap]').forEach((b) => (b.onclick = () => fbMapDialog(FBF.find((f) => f.id === b.dataset.fmap))));
  const mf = $('metaF');
  if (mf) {
    mf.onsubmit = async (e) => {
      e.preventDefault();
      const events = {}; mf.querySelectorAll('[data-mev]').forEach((i) => { events[i.dataset.mev] = i.value.trim(); });
      const body = { datasetId: $('mDs').value, adAccountId: $('mAcc').value, currency: $('mCur').value.trim().toUpperCase(), testCode: $('mTest').value, qualifiedStage: $('mQual').value, enabled: $('mOn').checked, events };
      if ($('mTok').value.trim()) body.token = $('mTok').value.trim();
      const r = await tryApi(() => api('/api/meta', { method: 'PUT', body }), 'تم الحفظ');
      if (r) { META = null; render(); }
    };
    on('mTestB', async () => { const r = await tryApi(() => api('/api/meta/test', { method: 'POST' })); if (r) toast(`الربط يعمل: وصل ${r.received || 0} حدث اختبار${r.account ? ' · الحساب: ' + r.account.name + ' (' + r.account.currency + ')' : ''}`); });
  }
  const f = $('fbF');
  if (f) f.onsubmit = async (e) => { e.preventDefault(); const r = await tryApi(() => api('/api/fb/connect', { method: 'POST', body: { pageId: $('fbPage').value.trim(), token: $('fbTok').value.trim(), backfillDays: +$('fbBack').value } }), 'تم ربط الصفحة'); if (r) { FBF = null; await refresh(); } };
};
function setWA(w) { const i = WA.findIndex((x) => x.uid === w.uid); if (i >= 0) WA[i] = w; else WA.push(w); if (view === 'integrations' || (view === 'settings' && setTab === 'team')) render(); }

// Read an uploaded logo, trim its empty margins, and cut out the symbol for the small spots (collapsed menu, tab icon).
async function brandFromFile(file, pos) {
  if (file.size > 5e6) throw new Error('الملف كبير جداً');
  const url = URL.createObjectURL(file);
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('تعذّر قراءة الصورة')); i.src = url; });
  const W0 = img.naturalWidth || 1200, H0 = img.naturalHeight || 300, sc = Math.min(1, 2400 / Math.max(W0, H0)) || 1;
  const c = document.createElement('canvas'); c.width = Math.round(W0 * sc); c.height = Math.round(H0 * sc);
  const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
  const { data, width: W, height: H } = x.getImageData(0, 0, c.width, c.height);
  const ink = (i) => data[i + 3] > 24 && !(data[i] > 238 && data[i + 1] > 238 && data[i + 2] > 238);
  const colInk = new Uint8Array(W), rowInk = new Uint8Array(H);
  for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) if (ink((yy * W + xx) * 4)) { colInk[xx] = 1; rowInk[yy] = 1; }
  let x0 = colInk.indexOf(1), x1 = colInk.lastIndexOf(1), y0 = rowInk.indexOf(1), y1 = rowInk.lastIndexOf(1);
  if (x0 < 0) throw new Error('الصورة فارغة');
  const crop = (sx, sy, sw, sh, maxH, square) => {
    const pad = Math.round(Math.max(sw, sh) * 0.04), w = sw + pad * 2, h = sh + pad * 2;
    const S2 = square ? Math.max(w, h) : 0, cw = square ? S2 : w, ch = square ? S2 : h;
    const k = Math.min(1, maxH / ch), o = document.createElement('canvas'); o.width = Math.round(cw * k); o.height = Math.round(ch * k);
    o.getContext('2d').drawImage(c, sx, sy, sw, sh, ((cw - sw) / 2) * k, ((ch - sh) / 2) * k, sw * k, sh * k);
    return o.toDataURL('image/png');
  };
  const logo = crop(x0, y0, x1 - x0 + 1, y1 - y0 + 1, 200, false);
  // the symbol: from the chosen edge inward until a clear vertical gap (the space before the wordmark)
  let mx0 = x0, mx1 = x1;
  if (pos !== 'all') {
    const gap = Math.max(4, Math.round((y1 - y0) * 0.06)), dir = pos === 'left' ? 1 : -1;
    let i = pos === 'left' ? x0 : x1, run = 0, last = i;
    for (; i >= x0 && i <= x1; i += dir) { if (colInk[i]) { run = 0; last = i; } else if (++run >= gap) break; }
    if (pos === 'left') mx1 = last; else mx0 = last;
  }
  let my0 = H, my1 = -1;
  for (let yy = y0; yy <= y1; yy++) for (let xx = mx0; xx <= mx1; xx++) if (ink((yy * W + xx) * 4)) { if (yy < my0) my0 = yy; my1 = yy; break; }
  if (my1 < 0) { my0 = y0; my1 = y1; }
  const mark = crop(mx0, my0, mx1 - mx0 + 1, my1 - my0 + 1, 128, true);
  // home-screen icon for the phone app: the symbol centred on white, inside the safe zone phones crop to
  const mw = mx1 - mx0 + 1, mh = my1 - my0 + 1, ic = document.createElement('canvas'); ic.width = ic.height = 512;
  const ix = ic.getContext('2d'), k2 = 300 / Math.max(mw, mh);
  ix.fillStyle = '#fff'; ix.fillRect(0, 0, 512, 512); ix.imageSmoothingQuality = 'high';
  ix.drawImage(c, mx0, my0, mw, mh, (512 - mw * k2) / 2, (512 - mh * k2) / 2, mw * k2, mh * k2);
  return { logo, mark, icon: ic.toDataURL('image/png') };
}

// ---------- cleanup of test data: the manager picks; nothing is pre-selected that came from a linked WhatsApp number ----------
async function cleanupDialog() {
  const d = await tryApi(() => api('/api/cleanup')); if (!d) return;
  const grp = {};
  for (const l of d.leads) { const k = l.src === 'wa' ? 'wa' + (l.wa_user || 0) : l.src; (grp[k] ||= []).push(l); }
  const title = (k) => k.startsWith('wa') ? `واتساب · رقم ${esc(uName(+k.slice(2)) || '—')}` : esc(SRC[k] || k);
  const keys = Object.keys(grp).sort((a, b) => (a.startsWith('wa') ? 1 : 0) - (b.startsWith('wa') ? 1 : 0));
  const row = (l, on) => `<label class="cl-r"><input type="checkbox" class="clL" value="${l.id}"${on ? ' checked' : ''}><span dir="auto">${esc(l.name)}</span><span class="muted sm">${l.phone ? '+' + esc(l.phone) + ' · ' : ''}${l.msgs} رسالة · ${l.tasks} مهمة · ${dt(l.created_at)}</span></label>`;
  const sec = (k) => { const wa = k.startsWith('wa'); return `<div class="cl-g"><label class="cl-h"><input type="checkbox" class="clG" data-g="${k}"${wa ? '' : ' checked'}><b>${title(k)}</b> <span class="muted sm">(${grp[k].length})</span>${wa ? ' <span class="tag good">لن يُحذف إلا ما تحدده</span>' : ''}</label><div data-gl="${k}">${grp[k].map((l) => row(l, !wa)).join('')}</div></div>`; };
  dialog(`${dHead('تنظيف بيانات التجارب', 'حدّد ما تريد حذفه نهائياً. ليدات واتساب غير محددة افتراضياً.')}<div class="db cl">
${keys.length ? keys.map(sec).join('') : '<p class="muted">لا يوجد عملاء.</p>'}
<div class="cl-g"><b>أخرى</b>
<label class="cl-r"><input type="checkbox" id="clT"${d.loose_tasks ? ' checked' : ''}>مهام غير مرتبطة بعميل <span class="muted sm">(${d.loose_tasks})</span></label>
<label class="cl-r"><input type="checkbox" id="clN" checked>كل التنبيهات القديمة <span class="muted sm">(${d.notifs})</span></label>
<label class="cl-r"><input type="checkbox" id="clR"${d.reports ? ' checked' : ''}>التقارير المحفوظة <span class="muted sm">(${d.reports})</span></label></div>
</div><div class="df"><button class="btn danger" id="clGo">${ico('trash', 's')}حذف المحدد</button><button type="button" class="btn" data-close>إلغاء</button></div>`, true);
  bindClose();
  document.querySelectorAll('.clG').forEach((g) => g.onchange = () => document.querySelectorAll(`[data-gl="${g.dataset.g}"] .clL`).forEach((c) => c.checked = g.checked));
  $('clGo').onclick = async (e) => {
    const ids = [...document.querySelectorAll('.clL:checked')].map((c) => +c.value);
    const b = e.currentTarget;
    if (!b.dataset.c) { b.dataset.c = 1; b.textContent = `حذف ${ids.length} عميل نهائياً؟ اضغط مرة أخرى`; return; }
    const r = await tryApi(() => api('/api/cleanup', { method: 'POST', body: { lead_ids: ids, loose_tasks: $('clT').checked, notifs: $('clN').checked, reports: $('clR').checked } }));
    if (r) { closeDialog(); toast(`تم حذف ${r.leads} عميل، ${r.tasks} مهمة، ${r.notifs} تنبيه، ${r.reports} تقرير`); setTimeout(() => location.reload(), 900); }
  };
}
