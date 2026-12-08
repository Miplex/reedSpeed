import React, { useEffect, useRef, useState } from "react";
import { GripVertical, Pause, Play, X } from "lucide-react";
import { IconButton } from "../../components/ui";
import { formatNumber } from "../../services/localization";

export const clampUnit = (value, fallback) =>
  Number.isFinite(Number(value))
    ? Math.max(0, Math.min(1, Number(value)))
    : fallback;
export function floatPosition(point, bounds) {
  return {
    x: clampUnit(point?.x, 1) * bounds.x,
    y: clampUnit(point?.y, 0.9) * bounds.y,
  };
}

// UI position only: playback, speed and persistence stay with Reading/App.
export default function MobileFloatingController({
  position,
  guidePosition = 40,
  onPosition,
  paused,
  onToggle,
  speed,
  onSpeed,
  speedOpen,
  onClose,
  disabled,
  t,
}) {
  const area = useRef(null),
    capsule = useRef(null),
    gesture = useRef(null);
  const [bounds, setBounds] = useState({ x: 0, y: 0 });
  const [dragPoint, setDragPoint] = useState(null);
  useEffect(() => {
    const measure = () => {
      const a = area.current?.getBoundingClientRect(),
        c = capsule.current?.getBoundingClientRect();
      if (a && c)
        setBounds({
          x: Math.max(0, a.width - c.width),
          y: Math.max(0, a.height - c.height),
        });
    };
    measure();
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(measure)
        : null;
    if (area.current) observer?.observe(area.current);
    if (capsule.current) observer?.observe(capsule.current);
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, []);
  // Choose a quiet corner once; saved placement always takes priority.
  const initial = useRef(
    position || { x: 1, y: guidePosition > 70 ? 0.1 : 0.9 },
  );
  const placement = position || initial.current;
  const point = floatPosition(dragPoint || placement, bounds);
  const finish = (event, canceled = false) => {
    const drag = gesture.current;
    if (!drag || drag.id !== event.pointerId) return;
    gesture.current = null;
    if (!canceled && drag.moved) onPosition(drag.last);
    setDragPoint(null);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return (
    <div className="reader-float-area" ref={area}>
      <div
        ref={capsule}
        className="reader-float-controller"
        role="group"
        aria-label={t("readerFloat")}
        style={{ left: point.x, top: point.y }}
      >
        <button
          type="button"
          className="reader-float-grip"
          aria-label={t("readerFloatDrag")}
          onPointerDown={(e) => {
            if (e.button !== 0 || e.isPrimary === false) return;
            e.preventDefault();
            e.stopPropagation();
            gesture.current = {
              id: e.pointerId,
              x: e.clientX,
              y: e.clientY,
              point,
              last: placement,
              moved: false,
            };
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={(e) => {
            const drag = gesture.current;
            if (!drag || drag.id !== e.pointerId) return;
            const dx = e.clientX - drag.x,
              dy = e.clientY - drag.y;
            if (!drag.moved && Math.hypot(dx, dy) < 4) return;
            drag.moved = true;
            e.preventDefault();
            e.stopPropagation();
            drag.last = {
              x: bounds.x
                ? Math.max(0, Math.min(1, (drag.point.x + dx) / bounds.x))
                : 0,
              y: bounds.y
                ? Math.max(0, Math.min(1, (drag.point.y + dy) / bounds.y))
                : 0,
            };
            setDragPoint(drag.last);
          }}
          onPointerUp={(e) => finish(e)}
          onPointerCancel={(e) => finish(e, true)}
          onLostPointerCapture={(e) => finish(e, true)}
          onKeyDown={(e) => {
            if (
              ![
                "ArrowLeft",
                "ArrowRight",
                "ArrowUp",
                "ArrowDown",
                "Home",
                "End",
              ].includes(e.key)
            )
              return;
            e.preventDefault();
            e.stopPropagation();
            const p = floatPosition(placement, bounds);
            const x =
              e.key === "Home"
                ? 0
                : e.key === "End"
                  ? bounds.x
                  : p.x +
                    (e.key === "ArrowRight"
                      ? 10
                      : e.key === "ArrowLeft"
                        ? -10
                        : 0);
            const y =
              p.y +
              (e.key === "ArrowDown" ? 10 : e.key === "ArrowUp" ? -10 : 0);
            onPosition({
              x: bounds.x ? Math.max(0, Math.min(1, x / bounds.x)) : 0,
              y: bounds.y ? Math.max(0, Math.min(1, y / bounds.y)) : 0,
            });
          }}
        >
          <GripVertical size={16} />
        </button>
        <IconButton
          label={t(paused ? "resume" : "pause")}
          disabled={disabled}
          onClick={onToggle}
        >
          {paused ? <Play size={21} /> : <Pause size={21} />}
        </IconButton>
        <button
          type="button"
          className="reader-speed-toggle reader-float-speed"
          aria-label={t("targetWpm")}
          aria-expanded={speedOpen}
          aria-controls="mobile-speed-popup"
          disabled={disabled}
          onClick={onSpeed}
        >
          {formatNumber(speed, t)}
        </button>
        <IconButton label={t("readerFloatClose")} onClick={onClose}>
          <X size={19} />
        </IconButton>
      </div>
    </div>
  );
}
