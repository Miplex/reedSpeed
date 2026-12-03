import React, { useEffect, useRef, useState } from "react";

// Visual geometry only: the current word always comes from the shared reader.
export default function FocusWordHighlight({ host, word, layoutKey }) {
  const previous = useRef(null);
  const [box, setBox] = useState(null);
  useEffect(() => {
    const article = host.current;
    const target = article?.querySelector(`[data-word="${word}"]`);
    if (!target) {
      setBox(null);
      return;
    }
    const measure = () => {
      let x = 0,
        y = 0,
        node = target;
      while (node && node !== article) {
        x += node.offsetLeft;
        y += node.offsetTop;
        node = node.offsetParent;
      }
      const next = {
        x,
        y,
        width: target.offsetWidth,
        height: target.offsetHeight,
        word,
        line: target.closest("[data-line]")?.dataset.line,
      };
      const before = previous.current;
      if (
        before &&
        before.word === word &&
        ["x", "y", "width", "height"].every((key) => before[key] === next[key])
      )
        return;
      // Never sweep across intervening text on a seek or a new visual line.
      next.animate =
        !!before &&
        before.line === next.line &&
        Math.abs(before.word - word) === 1 &&
        Math.abs(before.y - next.y) < 2;
      previous.current = next;
      setBox(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(article);
    observer.observe(target);
    document.fonts?.addEventListener?.("loadingdone", measure);
    return () => {
      observer.disconnect();
      document.fonts?.removeEventListener?.("loadingdone", measure);
    };
  }, [host, word, layoutKey]);
  return (
    box && (
      <span
        className="focus-word-highlight"
        aria-hidden="true"
        style={{
          transform: `translate(${box.x}px, ${box.y}px)`,
          width: box.width,
          height: box.height,
          transition: box.animate ? undefined : "none",
        }}
      />
    )
  );
}
