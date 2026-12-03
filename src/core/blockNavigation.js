import { blockAt } from "./blocks";
export const hasBlockNavigation = (p) =>
  p.readingMode === "block" && ["A", "B", "C"].includes(p.blockVariant);
// Navigation moves between block starts, even after automatic playback has entered a block.
export function navigationTarget(blocks, position, action) {
  if (!blocks.length) return 0;
  const i = blockAt(blocks, position);
  const target =
    action === "first"
      ? 0
      : action === "last"
        ? blocks.length - 1
        : Math.max(
            0,
            Math.min(blocks.length - 1, i + (action === "previous" ? -1 : 1)),
          );
  return blocks[target].start;
}
export function swipeDirection(start, end) {
  const dx = end.x - start.x,
    dy = end.y - start.y;
  return Math.abs(dx) >= 60 && Math.abs(dx) > Math.abs(dy) * 1.5
    ? dx < 0
      ? "next"
      : "previous"
    : null;
}
