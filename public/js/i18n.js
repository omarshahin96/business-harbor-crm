// Language layer. The interface is written in Arabic; in English mode every Arabic phrase the app renders
// is swapped for its English entry (I18N_EN), numbers kept. User content (names, chats, notes) is marked
// dir="auto" or translate="no" and is never touched.
const DICT = {};
const NUMX = /\d+(?:[.,]\d+)*/g;
const ARX = /[؀-ۿ][؀-ۿ\s،؟:.\-/…%0-9]*[؀-ۿ]|[؀-ۿ]/g;
const normKey = (s) => s.trim().replace(NUMX, '{n}').replace(/\s+/g, ' ').replace(/[\s.:؟?!،؛✓]+$/, '');
function addDict(map) { for (const [k, v] of Object.entries(map || {})) { const nk = normKey(k); if (nk && v != null && !(nk in DICT)) DICT[nk] = v; } }
if (typeof I18N_EXTRA !== 'undefined') addDict(I18N_EXTRA);
if (typeof I18N_EN !== 'undefined') addDict(I18N_EN);
function lk(s) {
  const k = normKey(s); const v = DICT[k];
  if (v == null) return null;
  const nums = s.match(NUMX) || []; let i = 0;
  const out = v.replace(/\{n\}/g, () => nums[i++] ?? '');
  let o = /\s*✓$/.test(out) && !s.includes('✓') ? out.replace(/\s*✓$/, '') : out;
  return /[.!?]$/.test(o) && !/[.!؟]\s*$/.test(s) ? o.slice(0, -1) : o;
}
function trSeg(seg) {
  const hit = lk(seg); if (hit != null) return hit;
  // "verb + name" phrases (e.g. a button plus a stage name): try every split into two known halves
  const w = seg.trim().split(/\s+/);
  for (let i = 1; i < w.length; i++) { const a = lk(w.slice(0, i).join(' ')), b = lk(w.slice(i).join(' ')); if (a != null && b != null) return a + ' ' + b; }
  // fall back to the pieces between punctuation and numbers
  return seg.replace(/[^:،.؟\d]+/g, (p) => { const t = p.trim(); if (!t) return p; const h = lk(t); return h == null ? p : p.replace(t, h); });
}
function tr(text) {
  if (LANG !== 'en' || !text || !/[؀-ۿ]/.test(text)) return text;
  // "3 من 5" means "3 of 5", not "3 from 5"
  text = text.replace(/(\d[\d,.]*)\s*(عميل محتمل|عملاء محتملين|عملاء|عميل)(?![؀-ۿ])/g, (m, n) => n + (n === '1' ? ' lead' : ' leads'));
  text = text.replace(/(^|\d)(\s*)من(\s*)(?=\d)/g, '$1$2of$3');
  return text.replace(ARX, trSeg).replace(/،/g, ',').replace(/؟/g, '?').replace(/؛/g, ';');
}
const SKIP = '[dir=auto],[translate=no],textarea,script,style,.notr';
function trNode(n) {
  const p = n.parentElement; if (!p || p.closest(SKIP)) return;
  const v = n.nodeValue; if (!/[؀-ۿ]/.test(v)) return;
  const t = tr(v); if (t !== v) n.nodeValue = t;
}
function trAttrs(el) {
  // placeholders/tooltips are interface text even on user-input fields (textarea, dir=auto)
  if (el.closest('[translate=no],script,style,.notr,[data-keepattr]')) return;
  for (const a of ['placeholder', 'title', 'aria-label']) { const v = el.getAttribute(a); if (v && /[؀-ۿ]/.test(v)) { const t = tr(v); if (t !== v) el.setAttribute(a, t); } }
}
function trTree(root) {
  if (LANG !== 'en' || !root) return;
  if (root.nodeType === 3) return trNode(root);
  if (root.nodeType !== 1) return;
  if (root.closest && root.closest('[translate=no],.notr')) return;
  trAttrs(root);
  root.querySelectorAll('[placeholder],[title],[aria-label]').forEach(trAttrs);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n; while ((n = w.nextNode())) trNode(n);
}
function initLang() {
  document.documentElement.lang = LANG; document.documentElement.dir = LANG === 'en' ? 'ltr' : 'rtl';
  document.body.classList.toggle('en', LANG === 'en');
  if (LANG !== 'en') return;
  trTree(document.body);
  new MutationObserver((ms) => { for (const m of ms) { if (m.type === 'characterData') trNode(m.target); else if (m.type === 'attributes') trAttrs(m.target); else m.addedNodes.forEach(trTree); } })
    .observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'title', 'aria-label'] });
}
async function setLang(l) { LS.set('lang', l); if (ME) { PREFS.lang = l; await api('/api/me/prefs', { method: 'PUT', body: { lang: l } }).catch(() => {}); } location.reload(); }
