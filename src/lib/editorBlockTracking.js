// Follows a selected block through a document change, so a settings field that
// is being typed into keeps editing the same block. `target` is { pos, node }
// from before the change; returns the block's new { pos, node }, or null once
// the block is gone.
//
// Both ends are mapped: an attribute change (setNodeMarkup) replaces the block's
// opening token, which a single mapped position reports as deleted even though
// the block is still there with the same size.
export function followBlock(mapping, doc, target) {
  if (!target?.node) return null;
  const start = mapping.mapResult(target.pos, -1);
  const end = mapping.mapResult(target.pos + target.node.nodeSize, 1);
  if (start.deletedAcross || end.deletedAcross) return null;
  const node = doc.nodeAt(start.pos);
  if (!node || node.type !== target.node.type) return null;
  if (end.pos - start.pos !== node.nodeSize) return null;
  return { pos: start.pos, node };
}
