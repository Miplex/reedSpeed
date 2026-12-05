import { useEffect, useRef, useState } from "react";
export default function useLivePreview(enabled, panel) {
  const [preview, setPreview] = useState(false),
    active = useRef(null),
    pointer = useRef(false),
    timer = useRef(null);
  function end(delay = 180) {
    if (!enabled || !active.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      active.current?.classList.remove("reader-preview-active");
      active.current = null;
      pointer.current = false;
      setPreview(false);
    }, delay);
  }
  function start(event) {
    if (
      !enabled ||
      !panel ||
      !(
        event.target.type === "range" ||
        (event.target.closest(".reader-color-dialog") &&
          (event.target.type === "text" ||
            event.target.closest(".reader-color-swatches")))
      )
    )
      return;
    clearTimeout(timer.current);
    active.current?.classList.remove("reader-preview-active");
    active.current =
      event.target.closest("label") ||
      event.target.closest(".reader-color-swatches") ||
      event.target;
    active.current.classList.add("reader-preview-active");
    setPreview(true);
  }
  useEffect(() => {
    if (!enabled || !panel) {
      clearTimeout(timer.current);
      active.current?.classList.remove("reader-preview-active");
      active.current = null;
      pointer.current = false;
      setPreview(false);
    }
  }, [enabled, panel]);
  useEffect(() => {
    if (!enabled) return;
    const stop = () => {
      pointer.current = false;
      if (active.current) end();
    };
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      clearTimeout(timer.current);
      active.current?.classList.remove("reader-preview-active");
    };
  }, [enabled]);
  return {
    preview,
    handlers: {
      onPointerDownCapture: (e) => {
        if (e.target.type === "range") pointer.current = true;
        start(e);
      },
      onPointerUpCapture: () => end(),
      onPointerCancelCapture: () => end(),
      onInputCapture: (e) => {
        start(e);
        if (!pointer.current) end(700);
      },
      onKeyDownCapture: (e) => {
        if (
          [
            "ArrowLeft",
            "ArrowRight",
            "ArrowUp",
            "ArrowDown",
            "Home",
            "End",
            "PageUp",
            "PageDown",
          ].includes(e.key)
        ) {
          start(e);
          if (!pointer.current) end(700);
        }
      },
      onBlurCapture: () => end(),
    },
  };
}
