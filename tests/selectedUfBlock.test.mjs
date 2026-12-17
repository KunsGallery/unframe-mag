import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

test("quick settings retain and map their input target, then reject its deletion", async () => {
  let selected;
  let focused = false;
  const handlers = {};
  const type = { name: "ufImage" };
  const first = { type, nodeSize: 1, attrs: { caption: "first" } };
  const second = { type, nodeSize: 1, attrs: { caption: "second" } };
  const nodes = new Map([[0, first], [3, second]]);
  const editor = {
    state: { selection: { from: 0, node: first }, doc: { nodeAt: (pos) => nodes.get(pos) } },
    on: (name, callback) => { handlers[name] = callback; },
    off() {},
  };
  const context = vm.createContext({ document: { get activeElement() { return { closest: () => focused }; } } });
  const react = new vm.SyntheticModule(["useState", "useEffect"], function () {
    this.setExport("useState", () => [null, (value) => { selected = value; }]);
    this.setExport("useEffect", (callback) => callback());
  }, { context });
  const module = new vm.SourceTextModule(await readFile(new URL("../src/hooks/useSelectedUfBlock.js", import.meta.url), "utf8"), { context });
  const tracking = new vm.SourceTextModule(await readFile(new URL("../src/lib/editorBlockTracking.js", import.meta.url), "utf8"), { context });
  await module.link((specifier) => (specifier === "react" ? react : tracking));
  await module.evaluate();
  module.namespace.useSelectedUfBlock(editor);
  assert.equal(selected.pos, 0);
  focused = true;
  editor.state.selection = { from: 3, node: second };
  handlers.selectionUpdate();
  assert.equal(selected.node, first);
  nodes.delete(0);
  nodes.set(2, first);
  // Text inserted above shifts the block by 2.
  handlers.transaction({ transaction: { mapping: { mapResult: (pos) => ({ pos: pos + 2, deletedAcross: false }) } } });
  assert.equal(selected.pos, 2);
  assert.equal(selected.node, first);
  nodes.set(2, second);
  // The block is deleted and another image moves into its place.
  handlers.transaction({ transaction: { mapping: { mapResult: () => ({ pos: 2, deletedAcross: true }) } } });
  assert.equal(selected, null);
  // An attribute change (a typed caption) keeps the block selected.
  nodes.set(2, first);
  editor.state.selection = { from: 2, node: first };
  focused = false;
  handlers.selectionUpdate();
  focused = true;
  const captioned = { type, nodeSize: 1, attrs: { caption: "first!" } };
  nodes.set(2, captioned);
  handlers.transaction({ transaction: { mapping: { mapResult: (pos) => ({ pos, deletedAcross: false }) } } });
  assert.equal(selected.node, captioned);
  nodes.set(2, second);
  editor.state.selection = { from: 3, node: second };
  focused = false;
  handlers.selectionUpdate();
  assert.equal(selected.node, second);
});
