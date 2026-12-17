// Splits an editor document (TipTap JSON) into the pieces of text a translator
// should see, and puts translated pieces back into the same structure. Images,
// layout and block settings never pass through the translator.
//
// Inline formatting inside a paragraph travels as tags the translator keeps:
// <t0>bold words</t0> for marked text and <x0/> for inline blocks such as a
// footnote. Plain < > & are escaped.

// Text settings that readers see, per block type. Arrays name a list attribute
// and the fields of each item.
const TEXT_ATTRS = {
  image: ['alt'],
  ufImage: ['alt', 'caption'],
  parallaxImage: ['alt', 'caption'],
  stickyStory: ['alt'],
  ufFootnote: ['note'],
  ufPlaylist: ['caption'],
  ufPodcast: ['caption'],
  ufLinkCard: ['title', 'description'],
  ufPoll: ['question', ['options', 'text']],
  ufCallout: ['label'],
  gallery: [['images', 'alt', 'caption']],
  slideGallery: [['images', 'alt', 'caption']],
};
const SKIP = new Set(['codeBlock']);

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unescape = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const hasWords = (value) => typeof value === 'string' && /\S/.test(value);
const clone = (value) => JSON.parse(JSON.stringify(value));

export function encodeInline(nodes = []) {
  const marks = [];
  const atoms = [];
  let text = '';
  for (const node of nodes) {
    if (node.type !== 'text') {
      text += `<x${atoms.length}/>`;
      atoms.push(node);
    } else if (node.marks?.length) {
      const key = JSON.stringify(node.marks);
      let index = marks.findIndex((entry) => JSON.stringify(entry) === key);
      if (index < 0) index = marks.push(node.marks) - 1;
      text += `<t${index}>${escape(node.text)}</t${index}>`;
    } else {
      text += escape(node.text || '');
    }
  }
  return { text, marks, atoms };
}

export function decodeInline(text, { marks = [], atoms = [] } = {}) {
  const nodes = [];
  const used = new Set();
  const pushText = (value, nodeMarks) => {
    const plain = unescape(value);
    if (!plain) return;
    const last = nodes.at(-1);
    const sameMarks = JSON.stringify(last?.marks || null) === JSON.stringify(nodeMarks || null);
    if (last?.type === 'text' && sameMarks) last.text += plain;
    else nodes.push(nodeMarks ? { type: 'text', marks: clone(nodeMarks), text: plain } : { type: 'text', text: plain });
  };
  const pattern = /<t(\d+)>([\s\S]*?)<\/t\1>|<x(\d+)\s*\/>|<\/?[tx]\d+\s*\/?>/g;
  let at = 0;
  for (const match of String(text).matchAll(pattern)) {
    pushText(String(text).slice(at, match.index));
    at = match.index + match[0].length;
    if (match[1] !== undefined) pushText(match[2], marks[Number(match[1])]);
    else if (match[3] !== undefined && atoms[Number(match[3])] && !used.has(Number(match[3]))) {
      used.add(Number(match[3]));
      nodes.push(clone(atoms[Number(match[3])]));
    }
  }
  pushText(String(text).slice(at));
  const restored = atoms.map((_, index) => index).filter((index) => !used.has(index));
  restored.forEach((index) => nodes.push(clone(atoms[index])));
  return { nodes, restored: restored.length };
}

const isTextblock = (node) => Array.isArray(node.content) && node.content.some((child) => child.type === 'text');

// Visits every translatable piece in a fixed order. `visit(id, text, write)`
// receives a writer that stores the replacement on the copy being walked.
function walk(node, visit, counter) {
  if (!node || SKIP.has(node.type)) return;
  if (isTextblock(node)) {
    const { text, marks, atoms } = encodeInline(node.content);
    const id = `b${counter.n++}`;
    if (hasWords(text.replace(/<\/?[tx]\d+\/?>/g, ''))) visit(id, text, (value, report) => {
      const { nodes, restored } = decodeInline(value, { marks, atoms });
      if (restored) report('atom-restored');
      node.content = nodes;
    });
    // Inline blocks (footnotes) carry their own text settings.
    node.content.forEach((child) => { if (child.type !== 'text') walkAttrs(child, visit, counter); });
    return;
  }
  walkAttrs(node, visit, counter);
  (node.content || []).forEach((child) => walk(child, visit, counter));
}

function walkAttrs(node, visit, counter) {
  for (const field of TEXT_ATTRS[node.type] || []) {
    if (Array.isArray(field)) {
      const [list, ...keys] = field;
      (Array.isArray(node.attrs?.[list]) ? node.attrs[list] : []).forEach((item) => {
        for (const key of keys) {
          const id = `a${counter.n++}`;
          if (item && hasWords(item[key])) visit(id, item[key], (value) => { item[key] = value; });
        }
      });
    } else {
      const id = `a${counter.n++}`;
      if (hasWords(node.attrs?.[field])) visit(id, node.attrs[field], (value) => { node.attrs[field] = value; });
    }
  }
}

export function collectSegments(doc) {
  const segments = [];
  walk(clone(doc), (id, text) => segments.push({ id, text }), { n: 0 });
  return { segments };
}

// `translations` maps segment id → translated text. Anything missing keeps
// its Korean text and is reported, so staff can fix it in the editor.
export function applyTranslations(doc, translations = {}) {
  const out = clone(doc);
  const problems = [];
  walk(out, (id, text, write) => {
    const value = translations[id];
    if (typeof value !== 'string' || !value.trim()) { problems.push({ id, kind: 'missing' }); return; }
    write(value, (kind) => problems.push({ id, kind }));
  }, { n: 0 });
  return { doc: out, problems };
}
