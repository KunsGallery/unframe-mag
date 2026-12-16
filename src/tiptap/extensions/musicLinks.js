import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { legacyMusicBlock, playableMusicLink } from "../../lib/ufEmbed";

export const musicAttributes = {
  size: { default: "full" },
  align: { default: "center" },
  caption: { default: "" },
  autoplay: {
    default: false,
    parseHTML: (element) => element.getAttribute("data-muted-autoplay") === "true",
    renderHTML: (attrs) => attrs.autoplay === true ? { "data-muted-autoplay": "true" } : {},
  },
};

function asPlayer(state, node, pos) {
  if (!node || !["paragraph", "ufLinkCard"].includes(node.type.name)) return null;
  const $pos = state.doc.resolve(pos);
  const type = state.schema.nodes.ufPlaylist;
  if (!$pos.parent.canReplaceWith($pos.index(), $pos.index() + 1, type)) return null;
  const attrs = legacyMusicBlock(node.toJSON());
  return attrs ? type.create(attrs) : null;
}

export function pasteMusicLink(view, text) {
  const { state } = view;
  const { $from, empty } = state.selection;
  if (!empty || !$from.parent.isTextblock || $from.parent.type.name !== "paragraph" || $from.parent.content.size) return false;
  const source = playableMusicLink(text);
  if (!source || !$from.node(-1).canReplaceWith($from.index(-1), $from.index(-1) + 1, state.schema.nodes.ufPlaylist)) return false;
  const block = state.schema.nodes.ufPlaylist.create({ url: source.url, embedUrl: source.embedUrl });
  view.dispatch(state.tr.replaceWith($from.before(), $from.after(), block).scrollIntoView());
  return true;
}

// Reader-only conversion: no migration or write to a published document. The
// editor offers an explicit undoable conversion instead of modifying old drafts.
export function musicLinks(editor) {
  return new Plugin({
    appendTransaction(transactions, _oldState, state) {
      if (editor.isEditable || !transactions.some((tr) => tr.docChanged)) return null;
      const tr = state.tr;
      state.doc.descendants((node, pos) => {
        const block = asPlayer(state, node, pos);
        if (block) tr.replaceWith(tr.mapping.map(pos), tr.mapping.map(pos + node.nodeSize), block);
      });
      return tr.docChanged ? tr.setMeta("addToHistory", false) : null;
    },
    props: {
      decorations(state) {
        if (!editor.isEditable) return null;
        const { $from, node } = state.selection;
        if (!node && !$from.depth) return null;
        const target = node || $from.parent;
        const pos = node ? $from.pos : $from.before();
        const block = asPlayer(state, target, pos);
        if (!block) return null;
        return DecorationSet.create(state.doc, [Decoration.widget(pos + target.nodeSize, (view) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "uf-music-convert";
          button.textContent = "음악 플레이어로 바꾸기";
          button.onmousedown = (event) => event.preventDefault();
          button.onclick = () => {
            if (view.state.doc.nodeAt(pos) === target) view.dispatch(view.state.tr.replaceWith(pos, pos + target.nodeSize, block));
          };
          return button;
        }, { stopEvent: () => true })]);
      },
      // Keep prose intact: only an ordinary click on a supported song in a
      // sentence opens a player beneath that paragraph. Modified clicks keep
      // native link behaviour. The player never autostarts on insertion.
      handleDOMEvents: {
        click(view, event) {
          if (editor.isEditable || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return false;
          const anchor = event.target.closest?.("p a[href]");
          if (!anchor || anchor.closest(".uf-embed")) return false;
          const source = playableMusicLink(anchor.getAttribute("href"));
          if (!source) return false;
          const { state } = view;
          const $pos = state.doc.resolve(view.posAtDOM(anchor, 0));
          if (!$pos.depth || $pos.parent.type.name !== "paragraph") return false;
          const at = $pos.after();
          const type = state.schema.nodes.ufPlaylist;
          if (!$pos.node(-1).canReplaceWith($pos.indexAfter(-1), $pos.indexAfter(-1), type)) return false;
          event.preventDefault();
          const next = state.doc.nodeAt(at);
          if (next?.type !== type || next.attrs.url !== source.url) {
            view.dispatch(state.tr.insert(at, type.create({ url: source.url, embedUrl: source.embedUrl })).setMeta("addToHistory", false));
          }
          view.nodeDOM(at)?.scrollIntoView?.({ block: "nearest" });
          return true;
        },
      },
    },
  });
}
