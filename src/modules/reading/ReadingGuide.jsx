import { formatNumber } from "../../services/localization";
import React, { useEffect, useRef, useState } from "react";
import { GripHorizontal } from "lucide-react";
import { GuideDrag, clampGuide } from "../../core/guide";
export default function ReadingGuide({
  position,
  visible,
  draggable,
  opacity,
  thickness,
  onPreview,
  onCommit,
  onDragActivity,
  t,
}) {
  const surface = useRef(null),
    gesture = useRef(new GuideDrag()),
    restoreSelection = useRef(null),
    latest = useRef({ onCommit, onDragActivity });
  const [value, setValue] = useState(position),
    [dragging, setDragging] = useState(false);
  latest.current = { onCommit, onDragActivity };
  useEffect(() => {
    if (gesture.current.pointer === null) setValue(position);
  }, [position]);
  function finish(pointerId) {
    const next = gesture.current.end(pointerId);
    if (next === null) return;
    restoreSelection.current?.();
    restoreSelection.current = null;
    setDragging(false);
    latest.current.onDragActivity(false);
    latest.current.onCommit(next);
  }
  useEffect(
    () => () => {
      restoreSelection.current?.();
      if (gesture.current.pointer !== null)
        latest.current.onDragActivity(false);
    },
    [],
  );
  useEffect(() => {
    if (!draggable || !visible) {
      if (gesture.current.pointer !== null) finish(gesture.current.pointer);
    }
  }, [draggable, visible]);
  if (!visible) return null;
  function preview(next) {
    setValue(next);
    onPreview(next);
  }
  return (
    <div
      ref={surface}
      className={`reading-guide-layer ${dragging ? "is-dragging" : ""} ${draggable ? "is-draggable" : ""}`}
      style={{
        "--guide-position": `${value}%`,
        "--guide-opacity": opacity,
        "--guide-thickness": `${thickness}px`,
      }}
      onTouchStart={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        if (!draggable || e.isPrimary === false || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        if (
          !gesture.current.start(
            e,
            surface.current.getBoundingClientRect(),
            value,
            thickness,
          )
        )
          return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const previous = document.body.style.userSelect,
          previousWebkit = document.body.style.webkitUserSelect;
        document.body.style.userSelect = "none";
        document.body.style.webkitUserSelect = "none";
        restoreSelection.current = () => {
          document.body.style.userSelect = previous;
          document.body.style.webkitUserSelect = previousWebkit;
        };
        setDragging(true);
        onDragActivity(true);
      }}
      onPointerMove={(e) => {
        if (gesture.current.pointer !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        const next = gesture.current.move(
          e,
          surface.current.getBoundingClientRect(),
        );
        if (next !== null) preview(next);
      }}
      onPointerUp={(e) => {
        if (gesture.current.pointer !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        finish(e.pointerId);
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onPointerCancel={(e) => {
        e.stopPropagation();
        finish(e.pointerId);
      }}
      onLostPointerCapture={(e) => finish(e.pointerId)}
    >
      <div className="reading-guide-track" aria-hidden="true">
        <span />
      </div>
      {draggable && (
        <button
          type="button"
          className="reading-guide-handle"
          role="slider"
          aria-label={t("guidePosition")}
          aria-orientation="vertical"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow={Math.round(value)}
          aria-valuetext={`${formatNumber(Math.round(value), t)}% ${t("guideFromTop")}`}
          title={t("guideDragHint")}
          onKeyDown={(e) => {
            if (
              ![
                "ArrowUp",
                "ArrowDown",
                "Home",
                "End",
                "PageUp",
                "PageDown",
              ].includes(e.key)
            )
              return;
            e.preventDefault();
            e.stopPropagation();
            const step = e.shiftKey || e.key.startsWith("Page") ? 10 : 1;
            const next = clampGuide(
              e.key === "Home"
                ? 0
                : e.key === "End"
                  ? 100
                  : value +
                    (["ArrowUp", "PageUp"].includes(e.key) ? -step : step),
            );
            preview(next);
            onCommit(next);
          }}
        >
          <span>
            <GripHorizontal size={16} aria-hidden="true" />
          </span>
        </button>
      )}
    </div>
  );
}
