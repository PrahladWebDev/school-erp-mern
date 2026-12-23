/**
 * Hindi screens.
 *
 * Pages are written in plain English. When Hindi is on, this file watches the
 * page and swaps every text that is in hi.js for its Hindi version. Anything
 * not in the list (names, notices typed by the school) stays as it is.
 * To add a translation, add one line to hi.js. translate="no" skips an element.
 */
let lang = 'en';
try { lang = localStorage.getItem('lang') === 'hi' ? 'hi' : 'en'; } catch { /* storage blocked */ }
let dict = null;      // lower-case English → Hindi
let templates = [];   // "{} students" style entries
const seen = new WeakMap(); // text node → { src, out }
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
const cache = new Map();

const load = async () => {
  if (dict) return;
  const { default: hi } = await import('./hi'); // downloaded only when Hindi is used
  dict = new Map();
  Object.entries(hi).forEach(([en, out]) => {
    if (!/\{#?\}/.test(en)) { dict.set(en.toLowerCase(), out); return; }
    const rx = en.split(/(\{#?\})/).map(s => (s === '{}' ? '(.+?)' : s === '{#}' ? '([₹\\d].*?)' : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('');
    templates.push([new RegExp(`^${rx}$`, 'is'), out]);
  });
  // Longest first, so a specific sentence wins over a general one
  templates.sort((a, b) => b[0].source.length - a[0].source.length);
};

const core = (s) => {
  const exact = dict.get(s.toLowerCase());
  if (exact !== undefined) return exact;
  for (const [rx, out] of templates) {
    const m = s.match(rx);
    // Parts that are known words are translated too: "Overdue" inside a sentence
    if (m) { let i = 1; return out.replace(/\{(\d?)\}/g, (_, n) => { const v = m[n ? Number(n) : i++]; return dict.get(v.toLowerCase()) ?? v; }); }
  }
  return null;
};

export const t = (text) => {
  if (lang !== 'hi' || !dict || !/[A-Za-z]{2}/.test(text)) return text;
  if (cache.has(text)) return cache.get(text);
  const full = text.trim();
  // Without its full stop first, so a name or date at the end does not keep it
  const cut = /[^.]\.$/.test(full) ? core(full.slice(0, -1)) : null;
  let out = cut !== null ? `${cut}।` : core(full);
  if (out !== null) out = text.replace(full, () => out);
  else {
    // Icons, brackets and dots around the words stay in place: "⬆ Import CSV", "Saving..."
    const m = text.match(/^([^A-Za-z]*)([\s\S]*?)([^A-Za-z]*)$/);
    // ...but ADM260008, Admin@1234 or a web address is a code, never a word
    const code = /[\d@_/\-+=&]$/.test(m[1]) || /^([\d@_/=&]|[-.][A-Za-z\d])/.test(m[3]);
    const inner = !code && m[2] && core(m[2]);
    out = inner ? m[1] + inner + m[3].replace(/^\.(?=\s|$)/, '।') : text;
  }
  if (cache.size > 5000) cache.clear();
  cache.set(text, out);
  return out;
};

const skip = (el) => !el || !!el.closest('[translate="no"], code, script, style, textarea, .leaflet-container');

const doText = (node) => {
  const old = seen.get(node);
  if (old && node.nodeValue === old.out) return;   // our own change
  if (skip(node.parentElement)) return;
  const src = node.nodeValue;
  const out = t(src);
  if (out !== src) { seen.set(node, { src, out }); node.nodeValue = out; } else if (old) seen.delete(node);
};
const doAttrs = (el) => {
  if (skip(el)) return;
  const old = seen.get(el) || {};
  ATTRS.forEach(a => {
    const src = el.getAttribute(a);
    if (!src || old[a]?.out === src) return;
    const out = t(src);
    if (out !== src) { old[a] = { src, out }; el.setAttribute(a, out); } else delete old[a];
  });
  seen.set(el, old);
};
const walk = (root) => {
  if (root.nodeType === 3) { doText(root); return; }
  if (root.nodeType !== 1) return;
  doAttrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  while (w.nextNode()) (w.currentNode.nodeType === 3 ? doText : doAttrs)(w.currentNode);
};
const restore = () => {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  while (w.nextNode()) {
    const n = w.currentNode, old = seen.get(n);
    if (!old) continue;
    if (n.nodeType === 3) { if (n.nodeValue === old.out) n.nodeValue = old.src; }
    else ATTRS.forEach(a => { if (old[a] && n.getAttribute(a) === old[a].out) n.setAttribute(a, old[a].src); });
    seen.delete(n);
  }
};

const observer = new MutationObserver(list => list.forEach(m => {
  if (m.type === 'characterData') doText(m.target);
  else if (m.type === 'attributes') doAttrs(m.target);
  else m.addedNodes.forEach(walk);
}));

// Browser question boxes are not part of the page
['confirm', 'prompt', 'alert'].forEach(name => {
  const original = window[name].bind(window);
  window[name] = (msg, ...rest) => original(typeof msg === 'string' ? t(msg) : msg, ...rest);
});

const apply = async () => {
  document.documentElement.lang = lang;
  observer.disconnect();
  if (lang !== 'hi') { restore(); return; }
  try { await load(); } catch { return; }  // offline: stay in English
  if (lang !== 'hi') return;               // switched back while loading
  walk(document.body);
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
};

export const getLang = () => lang;
export const setLang = (next) => {
  lang = next;
  try { localStorage.setItem('lang', next); } catch { /* storage blocked */ }
  cache.clear();
  apply();
};
export const startI18n = apply;
