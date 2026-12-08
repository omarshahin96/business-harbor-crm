// Demo data: realistic sample leads, chats, notes and tasks. Every demo lead carries cf._demo = true so it can be removed in one go.
import { q, one, all, getSettings } from './db.js';

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const MIN = 60000, H = 60 * MIN, D = 24 * H;

const AR = ['أحمد الشمري', 'محمد العتيبي', 'خالد القحطاني', 'سارة الحربي', 'عبدالله الدوسري', 'فهد المطيري', 'نورة السبيعي', 'يوسف الزهراني', 'ريم العنزي', 'عمر الغامدي', 'ليلى حداد', 'طارق منصور', 'هند الكعبي', 'سلطان المري', 'مريم الشامسي', 'ماجد الرشيدي', 'دانة الهاجري', 'بدر العجمي', 'رنا يوسف', 'إبراهيم سعيد'];
const TR = ['Mehmet Yılmaz', 'Ayşe Demir', 'Emre Kaya', 'Zeynep Şahin', 'Burak Çelik', 'Elif Arslan', 'Can Öztürk', 'Selin Aydın', 'Murat Koç', 'Deniz Kurt', 'Kaan Polat', 'Ece Yıldız'];
const CAMPS = [
  { c: 'SA-AR-Company-Setup', as: 'KSA Business Owners 30-55', ad: 'Video - تأسيس شركة في تركيا', f: 'تأسيس شركة - السعودية', ar: true },
  { c: 'AE-AR-Residency', as: 'UAE Investors', ad: 'Carousel - الإقامة التجارية', f: 'الإقامة - الإمارات', ar: true },
  { c: 'TR-Company-Setup', as: 'Istanbul SMEs', ad: 'Static - Şirket Kuruluşu', f: 'TR Şirket Kuruluşu', ar: false },
  { c: 'TR-Accounting', as: 'Small Business TR', ad: 'Video - Muhasebe Hizmeti', f: 'TR Muhasebe', ar: false },
];
const CITIES = ['Istanbul', 'Ankara', 'Bursa', 'Antalya', 'Izmir', 'الرياض', 'جدة', 'دبي'];
const SERVICES = ['تأسيس شركة', 'إقامة تجارية', 'محاسبة شهرية', 'فتح حساب بنكي', 'ترخيص'];
const CHAT_AR = [
  ['in', 'السلام عليكم، أريد أن أعرف تكلفة تأسيس شركة في إسطنبول'],
  ['out', 'وعليكم السلام، أهلاً بك. ما نوع النشاط الذي تريد تأسيس الشركة له؟'],
  ['in', 'تجارة عامة واستيراد وتصدير'],
  ['out', 'ممتاز. التكلفة تبدأ من 2,500 دولار وتشمل التسجيل والسجل الضريبي. هل يناسبك اتصال قصير اليوم؟'],
  ['in', 'نعم، بعد الساعة الخامسة لو سمحت'],
];
const CHAT_TR = [
  ['in', 'Merhaba, şirket kuruluşu için fiyat alabilir miyim?'],
  ['out', 'Merhaba, tabii. Şirketinizin faaliyet alanı nedir?'],
  ['in', 'E-ticaret, limited şirket düşünüyoruz'],
  ['out', 'Anladım. Size detaylı teklifi WhatsApp üzerinden gönderiyorum, yarın görüşebilir miyiz?'],
  ['in', 'Olur, saat 11 uygun'],
];
const NOTES = ['العميل يفضّل التواصل عبر واتساب بعد الظهر', 'طلب عرض سعر مفصل يشمل المحاسبة لمدة سنة', 'لديه شريك سيحضر الاجتماع', 'يحتاج إقامة لعائلته أيضاً (3 أفراد)', 'Müşteri fiyat konusunda hassas, indirim sordu'];
const TASKS = [['call', 'اتصال للمتابعة بعد إرسال العرض'], ['whatsapp', 'إرسال قائمة المستندات المطلوبة'], ['meeting', 'اجتماع في المكتب لمراجعة العقد'], ['docs', 'استلام صورة جواز السفر'], ['followup', 'متابعة قرار العميل']];

export async function hasDemo() { return !!(await one(`SELECT 1 FROM leads WHERE cf->>'_demo'='true' LIMIT 1`)); }
export async function clearDemo() { const r = await q(`DELETE FROM leads WHERE cf->>'_demo'='true'`); return r.rowCount; }

export async function seedDemo(n = 48) {
  if (await hasDemo()) return 0;
  seed = 7;
  const s = await getSettings();
  let agents = await all('SELECT id FROM users WHERE active AND in_pool ORDER BY id');
  if (!agents.length) agents = await all('SELECT id FROM users WHERE active ORDER BY id');
  if (!agents.length) return 0;
  const stages = s.stages.map((x) => x.id);
  const open = s.stages.filter((x) => (x.k || 'open') === 'open').map((x) => x.id);
  const won = s.stages.find((x) => x.k === 'won')?.id, lost = s.stages.find((x) => x.k === 'lost')?.id, junk = s.stages.find((x) => x.k === 'junk')?.id;
  // weighted stage mix: mostly open, some won/lost
  const mix = [...Array(14).fill(open[0]), ...Array(8).fill(open[1] || open[0]), ...Array(9).fill(open[2] || open[0]), ...Array(6).fill(open[3] || open[0]), ...Array(4).fill(open[4] || open[0]), ...Array(5).fill(won), ...Array(5).fill(lost), ...Array(3).fill(junk)].filter(Boolean);
  const now = Date.now();
  let made = 0;
  for (let i = 0; i < n; i++) {
    const cmp = rnd() < 0.7 ? pick(CAMPS) : null;
    const src = cmp ? 'fb' : pick(['wa', 'wa', 'manual', 'api']);
    const ar = cmp ? cmp.ar : rnd() < 0.55;
    const name = ar ? pick(AR) : pick(TR);
    const phone = ar ? pick(['9665', '9715']) + String(10000000 + Math.floor(rnd() * 89999999)) : '905' + String(300000000 + Math.floor(rnd() * 99999999));
    let stage = i < 3 ? open[0] : mix[i % mix.length];
    const created = stage === open[0] ? now - Math.floor(rnd() * 3 * D) - 20 * MIN : now - Math.floor(rnd() * 44 * D) - Math.floor(rnd() * 8 * H);
    const k = s.stages.find((x) => x.id === stage)?.k || 'open';
    const agent = pick(agents).id;
    const idx = stages.indexOf(stage);
    const reached = {};
    open.forEach((id, j) => { if (j <= (k === 'open' ? open.indexOf(stage) : Math.floor(rnd() * open.length))) reached[id] = new Date(created + j * D).toISOString(); });
    if (k === 'won') reached[won] = new Date(Math.min(now - H, created + 8 * D)).toISOString();
    const touched = stage !== open[0] || rnd() < 0.3;
    const frm = touched ? Math.floor(rnd() < 0.7 ? rnd() * 14 + 1 : rnd() * 240 + 16) : null;
    const value = ['proposal', 'meeting'].includes(stage) || k === 'won' ? pick([2500, 3500, 4800, 6000, 9500, 12000]) : 0;
    const closedAt = k !== 'open' ? new Date(Math.min(now - H, created + (3 + rnd() * 10) * D)) : null;
    const cf = { _demo: true };
    for (const f of s.fields || []) {
      if (f.id === 'city' || /مدين/.test(f.n)) cf[f.id] = pick(CITIES);
      else if (['select', 'multi'].includes(f.t) && f.o?.length) cf[f.id] = f.t === 'multi' ? [pick(f.o)] : pick(f.o);
      else if (/خدم/.test(f.n)) cf[f.id] = pick(SERVICES);
    }
    const answers = cmp ? { 'نوع_النشاط': pick(['تجارة عامة', 'مطاعم', 'عقارات', 'برمجيات', 'سياحة']), 'متى_تريد_البدء': pick(['خلال شهر', 'خلال 3 أشهر', 'أبحث فقط']) } : {};
    const tags = rnd() < 0.2 ? [pick(s.tags || ['VIP'])] : [];
    const reason = k === 'lost' ? pick(s.lostReasons || ['السعر']) : k === 'junk' ? pick(s.junkReasons || ['رقم غلط']) : null;
    const l = await one(`INSERT INTO leads(name,phone,email,src,campaign,adset,ad,form,stage,agent_id,first_agent,value,tags,cf,answers,first_response_min,attempts,reached,close_reason,closed_at,won_at,lost_at,created_at,updated_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$22) RETURNING id`,
    [name, phone, rnd() < 0.4 ? `${name.split(' ')[0].toLowerCase().replace(/[^a-z]/g, '') || 'client'}${i}@example.com` : null, src, cmp?.c || null, cmp?.as || null, cmp?.ad || null, cmp?.f || null,
      stage, agent, value, tags, JSON.stringify(cf), JSON.stringify(answers), frm, stage === open[1] ? 1 + Math.floor(rnd() * 3) : touched ? Math.floor(rnd() * 2) : 0,
      JSON.stringify(reached), reason, closedAt, k === 'won' ? closedAt : null, k === 'lost' ? closedAt : null, new Date(created)]);
    const lid = l.id;
    await q('INSERT INTO activity(lead_id,text,user_id,created_at) VALUES($1,$2,NULL,$3)', [lid, `تم إنشاء العميل من ${{ fb: 'نموذج فيسبوك', wa: 'واتساب', manual: 'إدخال يدوي', api: 'API' }[src]}`, new Date(created)]);
    for (const [j, id] of Object.keys(reached).entries()) if (j > 0) await q('INSERT INTO activity(lead_id,text,user_id,created_at) VALUES($1,$2,$3,$4)', [lid, `المرحلة: ${s.stages.find((x) => x.id === id)?.n || id}`, agent, reached[id]]);
    if (reason) await q('INSERT INTO activity(lead_id,text,user_id,created_at) VALUES($1,$2,$3,$4)', [lid, `المرحلة: ${s.stages[idx].n} · السبب: ${reason}`, agent, closedAt]);
    // chat
    if (src === 'wa' || touched) {
      const chat = (ar ? CHAT_AR : CHAT_TR).slice(0, 2 + Math.floor(rnd() * 4));
      // a few leads end with an unanswered customer message
      const pending = k === 'open' && i % 6 === 0;
      while (chat.length > 1 && chat[chat.length - 1][0] === 'in') chat.pop();
      if (!touched) chat.splice(1);
      if (pending) chat.push(['in', ar ? 'هل يمكن إرسال التفاصيل مكتوبة؟' : 'Detayları yazılı gönderebilir misiniz?']);
      let t = created + (frm || 5) * MIN;
      let last = null;
      for (const [ci, [dir, body]] of chat.entries()) { t += Math.floor(rnd() * 3 * H) + 2 * MIN; if (t > now - 10 * MIN) t = now - (pending ? 25 * MIN + i * MIN : 3 * H); if (pending && ci === chat.length - 1) t = Math.max(t, now - (25 + i * 2) * MIN); await q('INSERT INTO messages(lead_id,dir,body,by_user,created_at) VALUES($1,$2,$3,$4,$5)', [lid, dir, body, dir === 'out' ? agent : null, new Date(t)]); last = { dir, body, t }; }
      if (last) await q(`UPDATE leads SET last_msg_at=$2,last_msg_text=$3,last_msg_dir=$4,last_in_at=(SELECT max(created_at) FROM messages WHERE lead_id=$1 AND dir='in'),last_out_at=(SELECT max(created_at) FROM messages WHERE lead_id=$1 AND dir='out'),unread=$5 WHERE id=$1`, [lid, new Date(last.t), last.body, last.dir, last.dir === 'in' ? (pending ? 1 : 1) : 0]);
    }
    if (rnd() < 0.45) await q('INSERT INTO messages(lead_id,dir,body,by_user,created_at,pinned) VALUES($1,$2,$3,$4,$5,$6)', [lid, 'nt', pick(NOTES), agent, new Date(created + 2 * H), rnd() < 0.3]);
    // tasks: open leads get a next step (some overdue, some today, some later); a few done ones for history
    if (k === 'open' && stage !== open[0] && rnd() < 0.85) {
      const [type, text] = pick(TASKS);
      const due = now + pick([-26 * H, -3 * H, 2 * H, 5 * H, 26 * H, 3 * D, 6 * D]);
      await q('INSERT INTO tasks(lead_id,text,due_at,assignee,type,priority,created_by,created_at) VALUES($1,$2,$3,$4,$5,$6,$4,$7)', [lid, text, new Date(due), agent, type, pick(['normal', 'normal', 'high', 'low']), new Date(created + H)]);
    }
    if (touched && rnd() < 0.5) await q('INSERT INTO tasks(lead_id,text,due_at,assignee,type,done,done_at,created_by,created_at) VALUES($1,$2,$3,$4,$5,true,$3,$4,$6)', [lid, 'أول تواصل مع العميل', new Date(created + 20 * MIN), agent, 'call', new Date(created)]);
    made++;
  }
  return made;
}
