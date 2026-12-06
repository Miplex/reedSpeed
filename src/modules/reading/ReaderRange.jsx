import React, { useContext, useEffect, useRef } from "react";
import { ReaderSelectionContext } from "./ReaderSelection";
export function rangeValueAt(
  clientX,
  rect,
  min,
  max,
  step,
  rtl = false,
  offset = 0,
) {
  const span = Math.max(1, rect.width - 18),
    fraction = Math.max(
      0,
      Math.min(1, (clientX - offset - rect.left - 9) / span),
    );
  const raw = min + (rtl ? 1 - fraction : fraction) * (max - min);
  return Number(
    Math.max(
      min,
      Math.min(
        max,
        min +
          Math.min(
            Math.floor((max - min) / step + 1e-9),
            Math.round((raw - min) / step),
          ) *
            step,
      ),
    ).toFixed(10),
  );
}
export default function ReaderRange(props) {
  const context = useContext(ReaderSelectionContext),
    input = useRef(null),
    drag = useRef(null),
    latest = useRef(props);
  latest.current = props;
  useEffect(
    () => () => {
      if (drag.current) context?.rangePreview?.endRange(input.current);
      drag.current = null;
    },
    [!!context],
  );
  if (!context) return <input {...props} />;
  const finish = (e) => {
    if (!drag.current) return;
    const id = drag.current.id;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture?.(id))
      e.currentTarget.releasePointerCapture(id);
    context.rangePreview?.endRange(input.current);
  };
  return (
    <span
      className="reader-range"
      style={{
        "--reader-range-fill": `${Math.max(0, Math.min(100, ((Number(props.value) - Number(props.min ?? 0)) / Math.max(1e-10, Number(props.max ?? 100) - Number(props.min ?? 0))) * 100))}%`,
      }}
      onClick={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (
          drag.current ||
          props.disabled ||
          e.isPrimary === false ||
          (e.button !== undefined && e.button !== 0)
        )
          return;
        const rect = input.current.getBoundingClientRect(),
          min = Number(props.min ?? 0),
          max = Number(props.max ?? 100),
          value = Number(input.current.value),
          rtl = getComputedStyle(input.current).direction === "rtl";
        const fraction = max === min ? 0 : (value - min) / (max - min),
          center =
            rect.left + 9 + (rtl ? 1 - fraction : fraction) * (rect.width - 18),
          cy = rect.top + rect.height / 2;
        if (Math.abs(e.clientX - center) > 22 || Math.abs(e.clientY - cy) > 22)
          return;
        e.preventDefault();
        e.stopPropagation();
        input.current.focus({ preventScroll: true });
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = {
          id: e.pointerId,
          offset: e.clientX - center,
          last: value,
          startX: e.clientX,
          startY: e.clientY,
          started: false,
        };
        context.rangePreview?.beginRange(input.current);
      }}
      onPointerMove={(e) => {
        const active = drag.current;
        if (!active || active.id !== e.pointerId) return;
        if (latest.current.disabled) {
          finish(e);
          return;
        }
        if (!active.started) {
          const dx = Math.abs(e.clientX - active.startX),
            dy = Math.abs(e.clientY - active.startY);
          if (Math.max(dx, dy) < 1) return;
          if (dy > dx) {
            finish(e);
            return;
          }
          active.started = true;
        }
        e.preventDefault();
        e.stopPropagation();
        const p = latest.current,
          rect = input.current.getBoundingClientRect();
        const next = rangeValueAt(
          e.clientX,
          rect,
          Number(p.min ?? 0),
          Number(p.max ?? 100),
          Number(p.step) || 1,
          getComputedStyle(input.current).direction === "rtl",
          active.offset,
        );
        if (next === active.last) return;
        active.last = next;
        p.onChange?.({
          target: { value: String(next) },
          currentTarget: { value: String(next) },
        });
        context.rangePreview?.changeRange(input.current);
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
    >
      <input {...props} ref={input} />
    </span>
  );
}
