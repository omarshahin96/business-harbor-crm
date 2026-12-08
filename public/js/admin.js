// Settings (team, distribution, pipeline, fields, API keys, webhooks) and Integrations (WhatsApp, Facebook lead forms)
let setTab = 'team', KEYS = null, HOOKS = null, NEWKEY = null, FBF = null, FBP = null;
const STABS = [['team', 'الفريق', 'users'], ['dist', 'التوزيع والمهلة', 'bolt'], ['stages', 'المراحل والأسباب', 'kanban'], ['fields', 'الحقول والوسوم', 'list'], ['api', 'مفاتيح API', 'key'], ['hooks', 'Webhooks', 'link']];
const RF = () => [['src', 'المصدر'], ['campaign', 'اسم الحملة'], ['form', 'اسم الفورم'], ['adset', 'المجموعة الإعلانية'], ['ad', 'الإعلان'], ...S.fields.map((f) => ['cf:' + f.id, f.n])];
const scard = (title, sub, body, act = '') => `<div class="card"><div class="hd"><div><h3>${title}</h3>${sub ? `<p>${sub}</p>` : ''}</div>${act ? `<div class="act">${act}</div>` : ''}</div><div class="bd">${body}</div></div>`;
async function saveSettings(patch, msg = 'اتحفظ') { const r = await tryApi(() => api('/api/settings', { method: 'PUT', body: patch }), msg); if (r) { S = r; S.lostReasons = S.lostReasons || []; S.junkReasons = S.junkReasons || []; FCACHE = null; render(); } return r; }

const SP = {
  team: () => scard('أعضاء الفريق', 'المدير بيشوف كل الليدات. البياع بيشوف الليدات بتاعته بس.', `<div class="tw" style="box-shadow:none"><table><thead><tr><th>الاسم</th><th>الإيميل</th><th>الصلاحية</th><th>في التوزيع</th><th class="n">الوزن</th><th>اللغة</th><th>واتساب</th><th>نشط</th><th></th></tr></thead><tbody>
${USERS.map((u) => { const w = WA.find((x) => x.uid === u.id); return `<tr><td><span class="row">${avatar(u.name, u.id, 'sm')}<input data-un="${u.id}" value="${esc(u.name)}" style="width:150px"></span></td><td dir="ltr" class="muted">${esc(u.email)}</td><td><select data-ur="${u.id}">${opt([['agent', 'بياع'], ['admin', 'مدير']], u.role)}</select></td>
<td><input type="checkbox" data-up="${u.id}"${u.in_pool ? ' checked' : ''} aria-label="في التوزيع"></td><td class="n"><input type="number" min="1" max="10" data-uw="${u.id}" value="${u.weight || 1}" style="width:64px"></td><td><select data-ul="${u.id}">${opt([['ar', 'عربي'], ['tr', 'تركي'], ['en', 'إنجليزي']], u.lang)}</select></td>
<td>${w?.status === 'open' ? '<span class="tag good">متصل</span>' : '<span class="tag o">مش متصل</span>'}</td><td><input type="checkbox" data-ua="${u.id}"${u.active ? ' checked' : ''}${u.id === ME.id ? ' disabled' : ''} aria-label="نشط"></td><td><button class="btn xs" data-upw="${u.id}">${ico('key', 's')}باسورد</button></td></tr>`; }).join('')}</tbody></table></div>`)
    + `<div style="height:14px"></div>` + scard('إضافة عضو', '', `<form id="uAdd" class="row wrap"><input id="nuN" placeholder="الاسم" required><input id="nuE" type="email" dir="ltr" placeholder="email@example.com" required><input id="nuP" type="text" dir="ltr" placeholder="باسورد (8 حروف أو أكتر)" required minlength="8"><select id="nuR">${opt([['agent', 'بياع'], ['admin', 'مدير']], 'agent')}</select><select id="nuL">${opt([['ar', 'عربي'], ['tr', 'تركي'], ['en', 'إنجليزي']], 'ar')}</select><button class="btn pri">${ico('plus', 's')}إضافة</button></form>`)
    + `<div style="height:14px"></div>` + scard('بيانات تجريبية', 'عملاء ومحادثات وملاحظات وتاسكات وهمية لتجربة النظام. لا تؤثر على العملاء الحقيقيين ويمكن حذفها بضغطة.', `<div class="row wrap"><button class="btn" id="demoAdd">${ico('plus', 's')}إضافة بيانات تجريبية</button><button class="btn danger" id="demoDel">${ico('trash', 's')}حذف البيانات التجريبية</button></div>`),
  dist: () => `<div class="g2">${scard('طريقة التوزيع', 'الليد الجديد يروح لمين', `<div class="opts">${[['rr', 'بالتناوب', 'كل ليد للبياع اللي عليه الدور'], ['weighted', 'بالوزن', 'حسب الوزن اللي تحدده لكل بياع في تبويب الفريق'], ['load', 'الأقل ضغطاً', 'للبياع اللي عنده أقل ليدات مفتوحة']].map(([k, n, d]) => `<label class="opt"><input type="radio" name="meth" value="${k}"${S.method === k ? ' checked' : ''}><span><b>${n}</b><small>${d}</small></span></label>`).join('')}</div>`)}
${scard('المهلة والتكرار', '', `<div class="form"><label class="f"><span>مهلة أول رد (دقيقة)</span><input type="number" id="sla" value="${S.sla}" min="1" style="width:110px"><small>بعدها الكارت بيحمر ويوصل تنبيه.</small></label>
<label class="chk"><input type="checkbox" id="waAuto"${S.waAutoCreate ? ' checked' : ''}> أي رقم جديد يبعت على واتساب البياع يتعمله ليد تلقائياً</label>
<div class="f"><span>لو نفس العميل دخل تاني (نفس الرقم أو الإيميل)</span><div class="opts">${[['merge', 'ادمجه في الكارت القديم', 'يتسجل في السجل إنه دخل تاني، والبيانات الجديدة تتضاف، والبياع ياخد تنبيه'], ['off', 'اعمل ليد جديد', 'كل دخول يبقى ليد منفصل']].map(([k, n, d]) => `<label class="opt"><input type="radio" name="dd" value="${k}"${(S.dedupe || 'merge') === k ? ' checked' : ''}><span><b>${n}</b><small>${d}</small></span></label>`).join('')}</div></div>
<p class="sm muted">3 محاولات اتصال من غير رد خلال 48 ساعة: بيوصل تنبيه للإدارة.</p></div>`)}</div>
<div style="height:14px"></div>${scard('قواعد التوجيه', 'بالترتيب، قبل طريقة التوزيع. مثال: لو الحملة فيها "TR" تروح للبياع التركي.', `<div class="stack" style="gap:8px">${S.routes.map((r, i) => `<div class="row wrap" style="padding:8px 10px;border:1px solid var(--line);border-radius:10px"><b class="faint">${i + 1}</b> لو <select data-rf="${i}">${opt(RF(), r.f)}</select><select data-ro="${i}">${opt([['contains', 'فيه'], ['eq', 'بالظبط =']], r.op || 'contains')}</select><input data-rv="${i}" value="${esc(r.v || '')}" placeholder="القيمة" style="width:150px"> وزّع على ${agents().filter((a) => a.in_pool).map((a) => `<label class="chk sm"><input type="checkbox" data-ra="${i}" value="${a.id}"${(r.a || []).includes(a.id) ? ' checked' : ''}> ${esc(a.name)}</label>`).join('')}<span class="grow"></span><button class="btn xs danger" data-rd="${i}">${ico('trash', 's')}</button></div>`).join('') || '<p class="empty">مافيش قواعد لسه.</p>'}</div>`, `<button class="btn sm" id="addRule">${ico('plus', 's')}قاعدة</button>`)}`,
  stages: () => scard('مراحل البيع', 'اسحب الليد بين المراحل دي في البورد. المراحل المقفولة (تعاقد / خسارة / غير صالح) ثابتة.', `${S.stages.map((s, i) => `<div class="srow"><i class="dot" style="background:${stC(s.id)}"></i><input data-sn="${i}" value="${esc(s.n)}" aria-label="الاسم"><input data-ss="${i}" value="${esc(s.sla || '')}" placeholder="المهلة أو الشرط (يظهر تحت العمود)" aria-label="المهلة"><span>${(s.k || 'open') !== 'open' ? `<span class="tag ${s.k === 'won' ? 'good' : s.k === 'lost' ? 'bad' : 'o'}">${KN[s.k]}</span>` : `<span class="row" style="gap:2px">${i > 0 && (S.stages[i - 1].k || 'open') === 'open' ? `<button class="btn xs ghost" data-sm="${i}" data-dir="-1" title="لفوق">▲</button>` : ''}${(S.stages[i + 1]?.k || 'open') === 'open' && S.stages[i + 1] ? `<button class="btn xs ghost" data-sm="${i}" data-dir="1" title="لتحت">▼</button>` : ''}</span>`}</span><span>${['new', 'won', 'lost', 'junk'].includes(s.id) ? '' : `<button class="btn xs danger" data-sd="${i}">${ico('trash', 's')}</button>`}</span></div>`).join('')}
<form id="stAdd" class="row wrap" style="margin-top:10px"><input id="stN" placeholder="اسم مرحلة جديدة" required><input id="stE" dir="ltr" placeholder="English name"><button class="btn">${ico('plus', 's')}إضافة مرحلة</button></form>`)
    + `<div class="g2" style="margin-top:14px">${scard('أسباب الخسارة', 'عميل حقيقي ماكملش · سبب في كل سطر', `<form data-rs="lostReasons" class="stack" style="gap:8px"><textarea rows="7">${esc(S.lostReasons.join('\n'))}</textarea><div><button class="btn sm">حفظ</button></div></form>`)}${scard('أسباب غير صالح', 'ليد مش صالح · سبب في كل سطر', `<form data-rs="junkReasons" class="stack" style="gap:8px"><textarea rows="7">${esc(S.junkReasons.join('\n'))}</textarea><div><button class="btn sm">حفظ</button></div></form>`)}</div>`,
  fields: () => scard('الحقول المخصصة', 'بتظهر في كارت العميل، وتقدر تفلتر بيها وتعرضها كأعمدة. "على الكارت" يعني تظهر على كارت البورد.', `<div class="tw" style="box-shadow:none"><table><thead><tr><th>اسم الحقل</th><th>النوع</th><th>الاختيارات</th><th>على الكارت</th><th></th></tr></thead><tbody>${S.fields.map((f, i) => `<tr><td><input data-fn="${i}" value="${esc(f.n)}"></td><td><span class="tag o">${FT[f.t] || f.t}</span></td><td>${['select', 'multi'].includes(f.t) ? `<input data-fo="${i}" value="${esc((f.o || []).join('، '))}" style="width:260px">` : '<span class="faint">—</span>'}</td><td><input type="checkbox" data-fc="${i}"${f.card ? ' checked' : ''} aria-label="على الكارت"></td><td><button class="btn xs danger" data-fx="${i}">${ico('trash', 's')}</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">مافيش حقول لسه</td></tr>'}</tbody></table></div>
<form id="fAdd" class="row wrap" style="margin-top:12px"><input id="nfN" placeholder="اسم الحقل، مثلاً: القطاع" required><select id="nfT">${Object.entries(FT).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><input id="nfO" placeholder="الاختيارات مفصولة بفاصلة (للقائمة)" style="width:240px"><label class="chk sm"><input type="checkbox" id="nfC"> على الكارت</label><button class="btn pri">${ico('plus', 's')}إضافة حقل</button></form>
<p class="sm muted" style="margin-top:8px">ربط أسئلة فورم فيسبوك بالحقول بقى من صفحة الربط ← الفورمز.</p>`)
    + `<div style="height:14px"></div>` + scard('الوسوم', 'مفصولة بفاصلة. مثلاً: Round 2، لاحقاً، No-show، VIP', `<form id="tagF" class="row"><input id="tagsI" value="${esc(S.tags.join('، '))}" class="grow"><button class="btn">حفظ الوسوم</button></form>`),
  api: () => {
    const ex = `curl -X POST ${BASE}/api/v1/leads \\\n  -H "Authorization: Bearer YOUR_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"name":"أحمد","phone":"+905551234567","email":"a@b.com",\n       "utm_campaign":"TR-Residency","source":"website",\n       "fields":{"${esc(S.fields[0]?.n || 'المدينة')}":"إسطنبول"},"tags":["VIP"],"note":"جه من صفحة الهبوط"}'`;
    return `${NEWKEY ? `<div class="card" style="margin-bottom:14px;border-color:#b5e2c7"><div class="bd"><b>المفتاح اتعمل. انسخه دلوقتي، مش هيظهر تاني.</b><div class="kbox" style="margin-top:8px"><code>${esc(NEWKEY)}</code><button class="btn sm" id="kCopy">${ico('copy', 's')}نسخ</button></div></div></div>` : ''}
${scard('مفاتيح API', 'لربط الموقع أو صفحات الهبوط أو Zapier/Make أو أي سيستم تاني يبعت ليدات أو يقرأها.', KEYS == null ? '<p class="empty">بيحمّل...</p>' : `<div class="list">${KEYS.map((k) => `<div class="li">${ico('key')}<div class="grow"><b>${esc(k.name)}</b> <code class="faint" dir="ltr">${esc(k.prefix)}…</code><div class="xs faint">اتعمل ${dt(k.created_at)} · ${k.last_used_at ? 'آخر استخدام ' + ago(T(k.last_used_at)) : 'لسه ما استُخدمش'}</div></div>${k.revoked ? '<span class="tag o">ملغي</span>' : `<button class="btn xs danger" data-krev="${k.id}">إلغاء</button>`}</div>`).join('') || '<p class="empty">مافيش مفاتيح لسه</p>'}</div>
<form id="kAdd" class="row" style="margin-top:12px"><input id="kN" placeholder="اسم المفتاح، مثلاً: الموقع" class="grow"><button class="btn pri">${ico('plus', 's')}مفتاح جديد</button></form>`)}
<div style="height:14px"></div>${scard('إزاي تستخدمه', `العنوان الأساسي: <code dir="ltr">${esc(BASE)}/api/v1</code>`, `<div class="code">${ex}</div>
<ul class="steps"><li><b>POST /leads</b>: يعمل ليد (أو يدمجه لو الرقم/الإيميل موجود) ويوزّعه بقواعد التوزيع. الحقول المخصصة بالاسم أو الـ id.</li><li><b>GET /leads</b>: فلترة بـ <code>stage, phone, email, created_since, updated_since</code>.</li><li><b>PATCH /leads/:id</b>: تغيير المرحلة (مع <code>close_reason</code> للخسارة)، البياع بالإيميل، القيمة، الوسوم، الحقول.</li><li><b>POST /leads/:id/notes</b> و <b>/tasks</b>: ملاحظة أو تاسك.</li><li><b>GET /stages, /fields, /users</b>: القوائم المتاحة.</li><li>الحد: 120 طلب في الدقيقة لكل مفتاح.</li></ul>`)}`;
  },
  hooks: () => scard('Webhooks', 'السيستم يبعت حدث لأي لينك (Zapier، Make، سيستم المحاسبة...) أول ما حاجة تحصل. كل طلب متوقّع بـ X-BH-Signature (HMAC-SHA256 بالسر).', HOOKS == null ? '<p class="empty">بيحمّل...</p>' : `<div class="stack" style="gap:10px">${HOOKS.hooks.map((h) => `<div style="border:1px solid var(--line);border-radius:12px;padding:12px"><div class="row wrap"><code dir="ltr" class="grow" style="overflow:hidden;text-overflow:ellipsis">${esc(h.url)}</code>${h.last_status ? `<span class="tag ${h.last_status >= 200 && h.last_status < 300 ? 'good' : 'bad'}">${h.last_status} · ${ago(T(h.last_at))}</span>` : '<span class="tag o">لسه مابعتش</span>'}<label class="chk sm"><input type="checkbox" data-hact="${h.id}"${h.active ? ' checked' : ''}> شغال</label><button class="btn xs" data-htest="${h.id}">تجربة</button><button class="btn xs" data-hsec="${esc(h.secret)}">${ico('copy', 's')}السر</button><button class="btn xs danger" data-hdel="${h.id}">${ico('trash', 's')}</button></div>
<div class="row wrap" style="margin-top:8px">${Object.entries(HOOKS.events).map(([k, n]) => `<label class="chk xs"><input type="checkbox" data-hev="${h.id}" value="${k}"${h.events.includes(k) ? ' checked' : ''}> ${esc(n)}</label>`).join('')}</div></div>`).join('') || '<p class="empty">مافيش webhooks لسه</p>'}</div>
<form id="hAdd" class="stack" style="gap:8px;margin-top:14px;border-top:1px solid var(--line);padding-top:14px"><input id="hU" dir="ltr" placeholder="https://hooks.zapier.com/..." required><div class="row wrap">${Object.entries(HOOKS.events).map(([k, n]) => `<label class="chk xs"><input type="checkbox" name="hE" value="${k}"${['lead.created', 'lead.stage_changed'].includes(k) ? ' checked' : ''}> ${esc(n)}</label>`).join('')}</div><div><button class="btn pri">${ico('plus', 's')}إضافة webhook</button></div></form>`),
};
V.settings = () => {
  if (setTab === 'api' && KEYS == null) api('/api/keys').then((r) => { KEYS = r; if (view === 'settings') render(); }).catch(() => (KEYS = []));
  if (setTab === 'hooks' && HOOKS == null) api('/api/hooks').then((r) => { HOOKS = r; if (view === 'settings') render(); }).catch(() => (HOOKS = { hooks: [], events: {} }));
  return `<div class="page"><div class="ph"><div><h2>الإعدادات</h2></div></div><div class="set"><div class="snav" role="tablist">${STABS.map(([k, n, ic]) => `<button role="tab" data-st2="${k}" aria-selected="${setTab === k}">${ico(ic, 's')}${n}</button>`).join('')}</div><div>${SP[setTab]()}</div></div></div>`;
};
B.settings = (v) => {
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
  v.querySelectorAll('[data-sd]').forEach((c) => (c.onclick = () => { const st = structuredClone(S.stages); const [x] = st.splice(+c.dataset.sd, 1); if (LEADS.some((l) => l.stage === x.id)) return toast('فيه ليدات في المرحلة دي، انقلهم الأول', true); saveSettings({ stages: st }); }));
  on('stAdd', 'onsubmit', (e) => { e.preventDefault(); const st = structuredClone(S.stages); const i = st.findIndex((s) => s.k && s.k !== 'open'); st.splice(i < 0 ? st.length : i, 0, { id: 's' + Date.now().toString(36), n: $('stN').value.trim(), en: $('stE').value.trim(), sla: '', k: 'open' }); saveSettings({ stages: st }); });
  v.querySelectorAll('[data-rs]').forEach((f) => (f.onsubmit = (e) => { e.preventDefault(); const list = f.querySelector('textarea').value.split('\n').map((x) => x.trim()).filter(Boolean); if (!list.length) return toast('لازم سبب واحد على الأقل', true); saveSettings({ [f.dataset.rs]: list }); }));
  // fields + tags
  on('tagF', 'onsubmit', (e) => { e.preventDefault(); saveSettings({ tags: $('tagsI').value.split(/[،,]/).map((x) => x.trim()).filter(Boolean) }); });
  const up = (a, fn) => v.querySelectorAll(`[data-${a}]`).forEach((e) => (e.onchange = () => { const f = structuredClone(S.fields); fn(f[+e.dataset[a]], e); saveSettings({ fields: f }); }));
  up('fn', (f, e) => (f.n = e.value.trim() || f.n)); up('fo', (f, e) => (f.o = e.value.split(/[،,]/).map((x) => x.trim()).filter(Boolean))); up('fc', (f, e) => (f.card = e.checked));
  v.querySelectorAll('[data-fx]').forEach((b) => (b.onclick = () => { if (!b.dataset.c) { b.dataset.c = 1; b.textContent = 'متأكد؟'; return; } const f = structuredClone(S.fields); f.splice(+b.dataset.fx, 1); saveSettings({ fields: f }, 'اتحذف الحقل'); }));
  on('fAdd', 'onsubmit', (e) => { e.preventDefault(); const t = $('nfT').value; const o = $('nfO').value.split(/[،,]/).map((x) => x.trim()).filter(Boolean); if (['select', 'multi'].includes(t) && !o.length) return toast('اكتب الاختيارات مفصولة بفاصلة', true); saveSettings({ fields: [...S.fields, { id: 'f' + Date.now().toString(36), n: $('nfN').value.trim(), t, o, card: $('nfC').checked }] }, 'اتضاف الحقل'); });
  // team
  const pu = async (id, body, msg = 'اتحفظ') => { await tryApi(() => api('/api/users/' + id, { method: 'PATCH', body }), msg); await refresh(); };
  v.querySelectorAll('[data-un]').forEach((e) => (e.onchange = () => pu(e.dataset.un, { name: e.value })));
  v.querySelectorAll('[data-ur]').forEach((e) => (e.onchange = () => pu(e.dataset.ur, { role: e.value })));
  v.querySelectorAll('[data-up]').forEach((e) => (e.onchange = () => pu(e.dataset.up, { in_pool: e.checked })));
  v.querySelectorAll('[data-uw]').forEach((e) => (e.onchange = () => pu(e.dataset.uw, { weight: +e.value })));
  v.querySelectorAll('[data-ul]').forEach((e) => (e.onchange = () => pu(e.dataset.ul, { lang: e.value })));
  v.querySelectorAll('[data-ua]').forEach((e) => (e.onchange = () => pu(e.dataset.ua, { active: e.checked })));
  v.querySelectorAll('[data-upw]').forEach((b) => (b.onclick = () => {
    const u = USERS.find((x) => x.id === +b.dataset.upw);
    dialog(`${dHead('باسورد جديد', esc(u.name))}<form id="pwF"><div class="db"><input id="pwI" dir="ltr" minlength="8" required placeholder="8 حروف أو أكتر"></div><div class="df"><button class="btn pri">حفظ</button><button type="button" class="btn" data-close>إلغاء</button></div></form>`);
    bindClose(); $('pwF').onsubmit = async (e) => { e.preventDefault(); await pu(u.id, { password: $('pwI').value }, 'اتغير الباسورد'); closeDialog(); };
  }));
  on('uAdd', 'onsubmit', async (e) => { e.preventDefault(); const r = await tryApi(() => api('/api/users', { method: 'POST', body: { name: $('nuN').value.trim(), email: $('nuE').value.trim(), password: $('nuP').value, role: $('nuR').value, lang: $('nuL').value } }), 'اتضاف العضو'); if (r) refresh(); });
  on('demoAdd', 'onclick', async () => { const r = await tryApi(() => api('/api/demo', { method: 'POST' })); if (r) { toast(r.added ? `تمت إضافة ${r.added} عميل تجريبي` : 'البيانات التجريبية موجودة بالفعل'); refresh(); } });
  on('demoDel', 'onclick', async (e) => { const b = e.currentTarget; if (!b.dataset.c) { b.dataset.c = 1; b.textContent = 'متأكد؟ اضغط مرة أخرى'; return; } const r = await tryApi(() => api('/api/demo', { method: 'DELETE' })); if (r) { toast(`تم حذف ${r.removed} عميل تجريبي`); refresh(); } });
  // api keys
  on('kAdd', 'onsubmit', async (e) => { e.preventDefault(); const r = await tryApi(() => api('/api/keys', { method: 'POST', body: { name: $('kN').value } })); if (r) { NEWKEY = r.key; KEYS = null; render(); } });
  on('kCopy', 'onclick', () => copy(NEWKEY));
  v.querySelectorAll('[data-krev]').forEach((b) => (b.onclick = async () => { if (!b.dataset.c) { b.dataset.c = 1; b.textContent = 'متأكد؟ أي حاجة بتستخدمه هتقف'; return; } await tryApi(() => api('/api/keys/' + b.dataset.krev, { method: 'DELETE' }), 'اتلغى المفتاح'); KEYS = null; render(); }));
  // webhooks
  const rh = () => { HOOKS = null; render(); };
  on('hAdd', 'onsubmit', async (e) => { e.preventDefault(); const ev = [...v.querySelectorAll('[name=hE]:checked')].map((x) => x.value); const r = await tryApi(() => api('/api/hooks', { method: 'POST', body: { url: $('hU').value.trim(), events: ev } }), 'اتضاف'); if (r) rh(); });
  v.querySelectorAll('[data-hact]').forEach((c) => (c.onchange = async () => { await tryApi(() => api('/api/hooks/' + c.dataset.hact, { method: 'PATCH', body: { active: c.checked } }), c.checked ? 'اتشغل' : 'اتوقف'); rh(); }));
  v.querySelectorAll('[data-hev]').forEach((c) => (c.onchange = async () => { const id = c.dataset.hev; const ev = [...v.querySelectorAll(`[data-hev="${id}"]:checked`)].map((x) => x.value); await tryApi(() => api('/api/hooks/' + id, { method: 'PATCH', body: { events: ev } }), 'اتحفظ'); }));
  v.querySelectorAll('[data-htest]').forEach((b) => (b.onclick = async () => { b.disabled = true; const r = await tryApi(() => api(`/api/hooks/${b.dataset.htest}/test`, { method: 'POST' })); if (r) toast(r.status >= 200 && r.status < 300 ? `وصل ✓ (${r.status})` : `مارجعش 2xx (${r.status || 'مفيش رد'})`, !(r.status >= 200 && r.status < 300)); rh(); }));
  v.querySelectorAll('[data-hsec]').forEach((b) => (b.onclick = () => copy(b.dataset.hsec)));
  v.querySelectorAll('[data-hdel]').forEach((b) => (b.onclick = async () => { if (!b.dataset.c) { b.dataset.c = 1; b.textContent = 'متأكد؟'; return; } await tryApi(() => api('/api/hooks/' + b.dataset.hdel, { method: 'DELETE' }), 'اتحذف'); rh(); }));
};

// ---------- integrations ----------
function waBlock(u) {
  const w = WA.find((x) => x.uid === u.id) || { status: 'disconnected' };
  const me = u.id === ME.id;
  const st = { open: `<span class="tag good">متصل${w.me ? ' · <bdi dir="ltr">+' + esc(w.me) + '</bdi>' : ''}</span>`, qr: '<span class="tag pri">امسح الكود</span>', connecting: '<span class="tag">بيتصل...</span>', reconnecting: '<span class="tag">بيتصل...</span>', disconnected: '<span class="tag bad">مش متصل</span>' }[w.status] || esc(w.status);
  return `<div class="card"><div class="bd"><div class="ihead"><span class="lg" style="background:#16824b">${ico('wa')}</span><div class="grow"><h3>${me ? 'رقم الواتساب بتاعي' : 'واتساب ' + esc(u.name)}</h3><p>${st}</p></div></div>${w.error ? `<p class="sm" style="color:var(--warn);margin-top:8px">${esc(w.error)}</p>` : ''}
${w.status === 'qr' && w.qr ? `<img class="qr" src="${esc(w.qr)}" alt="كود QR لربط واتساب"><ol class="steps"><li>افتح واتساب على الموبايل</li><li>الإعدادات ← الأجهزة المرتبطة</li><li>ربط جهاز، وامسح الكود ده</li></ol>` : ''}
${w.status === 'open' ? `<p class="sm muted" style="margin:10px 0">كل رسايل العملاء على الرقم ده بتظهر في المحادثات وفي كارت كل عميل.</p><button class="btn sm danger" data-wl="${u.id}">فصل الرقم</button>` : w.status === 'disconnected' ? `<div style="margin-top:12px"><button class="btn pri" data-wc="${u.id}">ربط واتساب</button></div>` : ''}</div></div>`;
}
function fbStatus(fb) {
  const sub = fb.subscribed;
  const ok = sub && sub.page && !(sub.errors || []).length;
  return `<div class="kv" style="margin-top:12px">
<div><span>الصفحة</span><b>${fb.enabled ? `${fb.pagePic ? `<img src="${esc(fb.pagePic)}" alt="" style="width:20px;height:20px;border-radius:50%;vertical-align:middle"> ` : ''}${esc(fb.pageName || fb.pageId)}` : '—'}</b></div>
<div><span>الاستقبال اللحظي (Webhook)</span><b>${ok ? '<span class="tag good">شغال</span>' : sub ? `<span class="tag warn">ناقص</span> <small class="faint">${esc((sub.errors || []).join(' · '))}</small>` : '<span class="tag o">مش متفعل · السحب كل دقيقتين شغال</span>'}</b></div>
<div><span>آخر ليد وصل لحظي</span><b>${fb.lastWebhook ? ago(T(fb.lastWebhook)) : '—'}</b></div>
<div><span>آخر سحب</span><b>${fb.lastPoll ? ago(T(fb.lastPoll)) : '—'}${fb.lastImport ? ` · آخر دفعة ${fb.lastImport.count} ليد` : ''}</b></div>
${fb.connectedBy ? `<div><span>اتربطت بواسطة</span><b>${esc(fb.connectedBy)} · ${dShort(fb.connectedAt)}</b></div>` : ''}</div>${fb.lastError ? `<p class="sm" style="color:var(--bad);margin-top:8px">آخر خطأ: ${esc(fb.lastError)}</p>` : ''}`;
}
V.integrations = () => {
  const fb = S.fb || {};
  if (isAdmin() && fb.enabled && FBF == null) { FBF = []; api('/api/fb/forms2').then((r) => { FBF = r.forms || []; if (view === 'integrations') render(); }).catch((e) => { FBF = []; FBF.err = e.message; if (view === 'integrations') render(); }); }
  const needs = (FBF || []).filter((f) => f.needs).length;
  return `<div class="page"><div class="ph"><div><h2>الربط</h2><p>واتساب البياعين وفورمز فيسبوك وصفحات الهبوط. مافيش إرسال جماعي.</p></div><div class="act"><button class="btn" id="notifP">${ico('bell', 's')}تفعيل إشعارات المتصفح</button></div></div>
${isAdmin() ? `<div class="card" style="margin-bottom:14px"><div class="bd"><div class="ihead"><span class="lg" style="background:#1877f2">${ico('fb')}</span><div class="grow"><h3>فورمز فيسبوك وإنستجرام ${fb.enabled ? '<span class="tag good">متصل</span>' : '<span class="tag bad">مش متصل</span>'}</h3><p>كل ليد بيملى الفورم يدخل لحظياً، يتوزع، ويوصل للبياع تنبيه.</p></div>
<div class="row wrap">${S.fb?.oauth ? `<a class="btn ${fb.enabled ? '' : 'pri'}" href="/api/fb/oauth/start">${ico('fb', 's')}${fb.enabled ? 'تغيير الصفحة' : 'متابعة مع فيسبوك'}</a>` : ''}${fb.enabled ? `<button class="btn" id="fbPoll">اسحب دلوقتي</button>${fb.token ? '<button class="btn" id="fbSub">فعّل اللحظي تاني</button>' : ''}<button class="btn danger" id="fbOff">إيقاف</button>` : ''}</div></div>
${fb.enabled ? fbStatus(fb) : ''}
${!S.fb?.oauth ? `<div class="warnbar" style="margin-top:12px;display:block"><b>الربط بضغطة زرار محتاج تطبيق Meta مرة واحدة:</b><ol class="steps"><li>من developers.facebook.com اعمل App نوع Business، وضيف Facebook Login for Business و Webhooks.</li><li>في Facebook Login ← Settings، ضيف Redirect URI: <code dir="ltr">${esc(BASE)}/api/fb/oauth/callback</code></li><li>في Railway ← Variables ضيف <code>FB_APP_ID</code> و <code>FB_APP_SECRET</code> من App Settings ← Basic.</li><li>بعد الـ deploy هيظهر هنا زرار "متابعة مع فيسبوك": تختار الصفحة وخلاص، والسيستم بيشترك في الـ webhook لوحده على <code dir="ltr">${esc(BASE)}/webhooks/fb</code>.</li></ol></div>` : ''}
${fb.enabled ? `<div style="margin-top:16px"><div class="row"><h3 style="font-size:14px">الفورمز</h3>${needs ? `<span class="tag warn">${needs} محتاج ربط أسئلة</span>` : ''}<span class="grow"></span><button class="btn xs ghost" id="fbRef">تحديث</button></div>
<div class="tw" style="box-shadow:none;margin-top:8px"><table><thead><tr><th>الفورم</th><th>الحالة</th><th class="n">ليدات على فيسبوك</th><th class="n">في الـ CRM</th><th>الأسئلة</th><th></th></tr></thead><tbody>${(FBF || []).map((f) => `<tr><td><b>${esc(f.name)}</b></td><td>${f.status === 'ACTIVE' ? '<span class="tag good">شغال</span>' : `<span class="tag o">${esc(f.status || '')}</span>`}</td><td class="n">${f.leads ?? '—'}</td><td class="n">${LEADS.filter((l) => l.form === f.name).length}</td><td>${f.needs ? '<span class="tag warn">محتاج ربط</span>' : `<span class="tag good">${(f.questions || []).length} سؤال مربوط</span>`}</td><td><button class="btn xs" data-fmap="${esc(f.id)}">ربط الأسئلة</button></td></tr>`).join('') || `<tr><td colspan="6" class="empty">${FBF?.err ? esc(FBF.err) : FBF ? 'مافيش فورمز على الصفحة' : 'بيحمّل...'}</td></tr>`}</tbody></table></div></div>` : ''}
<details style="margin-top:14px"><summary class="sm muted">ربط يدوي بالتوكن (لو مش عايز تعمل تطبيق Meta)</summary><form id="fbF" class="row wrap" style="margin-top:10px"><input id="fbPage" dir="ltr" placeholder="Page ID" value="${esc(fb.pageId || '')}" required><input id="fbTok" type="password" dir="ltr" placeholder="${fb.token ? 'التوكن محفوظ، اكتب جديد للتغيير' : 'Page Access Token'}" style="flex:1;min-width:220px"><select id="fbBack">${opt([['0', 'من دلوقتي بس'], ['7', 'اسحب آخر 7 أيام'], ['30', 'اسحب آخر 30 يوم'], ['90', 'اسحب آخر 90 يوم']], '0')}</select><button class="btn">ربط</button></form>
<ol class="steps"><li>Business Manager ← System Users ← System User بصلاحية Admin.</li><li>ضيفله الصفحة كأصل بصلاحية كاملة، وضيفله التطبيق.</li><li>Generate Token بصلاحيات: leads_retrieval, pages_show_list, pages_read_engagement, pages_manage_ads, pages_manage_metadata, ads_read.</li></ol></details></div></div>` : ''}
<div class="card" style="margin-bottom:14px"><div class="bd"><div class="ihead"><span class="lg" style="background:#6E3287">${ico('link')}</span><div class="grow"><h3>الموقع وصفحات الهبوط و Zapier</h3><p>أي فورم برّه فيسبوك يقدر يبعت الليدات مباشرة على الـ API، والسيستم يبعت أحداث لأي سيستم تاني بالـ Webhooks.</p></div>${isAdmin() ? `<a class="btn" href="#settings?tab=api">${ico('key', 's')}مفاتيح API</a><a class="btn" href="#settings?tab=hooks">Webhooks</a>` : ''}</div></div></div>
<div class="integ">${waBlock(ME)}${isAdmin() ? USERS.filter((u) => u.id !== ME.id && u.active).map(waBlock).join('') : ''}</div></div>`;
};
function fbMapDialog(f) {
  const STDK = { full_name: 'name', first_name: 'name', last_name: 'name', phone_number: 'phone', phone: 'phone', email: 'email', work_email: 'email', work_phone_number: 'phone' };
  const T0 = [['name', 'الاسم'], ['phone', 'الرقم'], ['email', 'الإيميل'], ...S.fields.map((x) => ['cf:' + x.id, 'حقل: ' + x.n]), ['note', 'ملاحظة على الكارت'], ['keep', 'سيبها في إجابات الفورم بس']];
  dialog(`${dHead('ربط أسئلة الفورم', esc(f.name))}<div class="db"><p class="sm muted">كل سؤال يتملى في أنهي خانة. الأسئلة اللي مش مربوطة بتتحفظ برضه في "إجابات الفورم" جوه الكارت.</p>
${(f.questions || []).map((q) => { const cur = f.map?.[q.key] || STDK[q.key] || ''; return `<div class="mapr${!cur ? ' need' : ''}"><div><b>${esc(q.label)}</b><small>${esc(q.key)}${q.options?.length ? ' · ' + esc(q.options.slice(0, 4).join(' / ')) : ''}</small></div><select data-mq="${esc(q.key)}">${opt(T0, cur, '— اختار —')}</select></div>`; }).join('') || '<p class="empty">الفورم مافيهوش أسئلة</p>'}
<button type="button" class="btn sm" id="mapNew" style="justify-self:start">${ico('plus', 's')}اعمل حقل جديد من سؤال</button></div>
<div class="df"><button class="btn pri" id="mapSave">حفظ الربط</button><button class="btn" data-close>إلغاء</button></div>`, true);
  bindClose();
  $('mapNew').onclick = () => { closeDialog(); setTab = 'fields'; location.hash = '#settings?tab=fields'; toast('اعمل الحقل، وارجع اربطه من صفحة الربط'); };
  $('mapSave').onclick = async () => {
    const map = {}; $('dlg').querySelectorAll('[data-mq]').forEach((s) => { if (s.value) map[s.dataset.mq] = s.value; });
    const r = await tryApi(() => api(`/api/fb/forms/${f.id}/map`, { method: 'PUT', body: { map } }), 'اتحفظ الربط، والليدات الجاية هتتملى صح');
    if (r) { closeDialog(); FBF = null; render(); }
  };
}
async function fbPickDialog() {
  const r = await tryApi(() => api('/api/fb/pages'));
  if (!r || !r.pages.length) return toast('مالقيناش صفحات. سجّل دخول فيسبوك تاني واتأكد إنك أدمن على الصفحة', true);
  dialog(`${dHead('اختار الصفحة', r.user?.name ? 'داخل بحساب ' + esc(r.user.name) : '')}<div class="db"><div class="pgpick">${r.pages.map((p) => `<button data-pg="${esc(p.id)}">${p.pic ? `<img src="${esc(p.pic)}" alt="">` : `<span class="av" style="--c:#1877f2">${ini(p.name)}</span>`}<span><b>${esc(p.name)}</b><small class="faint" dir="ltr" style="display:block">${esc(p.id)}</small></span></button>`).join('')}</div>
<label class="form f"><span>الليدات القديمة</span><select id="pgBack">${opt([['0', 'من دلوقتي بس'], ['7', 'اسحب آخر 7 أيام'], ['30', 'اسحب آخر 30 يوم'], ['90', 'اسحب آخر 90 يوم']], '7')}</select></label></div>`, true);
  bindClose();
  $('dlg').querySelectorAll('[data-pg]').forEach((b) => (b.onclick = async () => {
    $('dlg').querySelectorAll('[data-pg]').forEach((x) => (x.disabled = true)); b.querySelector('b').textContent += ' · بيتربط...';
    const res = await tryApi(() => api('/api/fb/pick', { method: 'POST', body: { pageId: b.dataset.pg, backfillDays: +$('pgBack').value } }));
    closeDialog();
    if (res) { FBF = res.forms || null; toast((res.sub?.errors || []).length ? 'الصفحة اتربطت، بس الاستقبال اللحظي محتاج مراجعة. السحب كل دقيقتين شغال.' : 'الصفحة اتربطت والليدات بتدخل لحظياً ✓', !!(res.sub?.errors || []).length); await refresh(); if ((FBF || []).some((f) => f.needs)) fbMapDialog(FBF.find((f) => f.needs)); }
  }));
}
B.integrations = (v) => {
  v.querySelectorAll('[data-wc]').forEach((b) => (b.onclick = async () => { b.disabled = true; b.textContent = 'بيجهز الكود...'; const r = await tryApi(() => api('/api/wa/connect', { method: 'POST', body: { uid: +b.dataset.wc } })); if (r) setWA(r); }));
  v.querySelectorAll('[data-wl]').forEach((b) => (b.onclick = async () => { if (!b.dataset.c) { b.dataset.c = 1; b.textContent = 'متأكد؟ اضغط تاني'; return; } await tryApi(() => api('/api/wa/logout', { method: 'POST', body: { uid: +b.dataset.wl } }), 'اتفصل الرقم'); }));
  const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
  on('notifP', async () => { if (!('Notification' in window)) return toast('المتصفح مش بيدعم الإشعارات', true); const p = await Notification.requestPermission(); toast(p === 'granted' ? 'الإشعارات اتفعلت' : 'الإشعارات مش متفعلة', p !== 'granted'); });
  on('fbPoll', async () => { await tryApi(() => api('/api/fb/poll', { method: 'POST' }), 'اتسحب'); refresh(); });
  on('fbSub', async () => { const r = await tryApi(() => api('/api/fb/resubscribe', { method: 'POST' })); if (r) toast((r.errors || []).length ? 'لسه فيه مشكلة: ' + r.errors.join(' · ') : 'الاستقبال اللحظي اتفعل ✓', !!(r.errors || []).length); refresh(); });
  on('fbOff', async () => { await tryApi(() => api('/api/fb/disable', { method: 'POST' }), 'اتوقف'); FBF = null; refresh(); });
  on('fbRef', () => { FBF = null; render(); });
  v.querySelectorAll('[data-fmap]').forEach((b) => (b.onclick = () => fbMapDialog(FBF.find((f) => f.id === b.dataset.fmap))));
  const f = $('fbF');
  if (f) f.onsubmit = async (e) => { e.preventDefault(); const r = await tryApi(() => api('/api/fb/connect', { method: 'POST', body: { pageId: $('fbPage').value.trim(), token: $('fbTok').value.trim(), backfillDays: +$('fbBack').value } }), 'اتربطت الصفحة'); if (r) { FBF = null; await refresh(); } };
};
function setWA(w) { const i = WA.findIndex((x) => x.uid === w.uid); if (i >= 0) WA[i] = w; else WA.push(w); if (view === 'integrations' || (view === 'settings' && setTab === 'team')) render(); }
