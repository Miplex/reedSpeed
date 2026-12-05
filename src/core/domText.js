// UTF-16 offsets span all text nodes, including BiDi isolates. No source rewriting.
export function textBoundary(element, offset) {
  const walker = element.ownerDocument.createTreeWalker(element, 4);
  let node, last;
  while ((node = walker.nextNode())) {
    last = node;
    if (offset <= node.length) return [node, offset];
    offset -= node.length;
  }
  return last ? [last, last.length] : [element, 0];
}
export function sourceRange(element, start, end) {
  const range = element.ownerDocument.createRange();
  range.setStart(...textBoundary(element, start));
  range.setEnd(...textBoundary(element, end));
  return range;
}
