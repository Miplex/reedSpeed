import React, { useEffect, useState } from "react";
import {
  ReaderSelection,
  ReaderSelectionContext,
} from "../modules/reading/ReaderSelection";
// Explicit opt-in for a verified native/system selector; never wraps an app subtree.
export default function MobileNativeSelect({
  label,
  closeLabel,
  children,
  ...props
}) {
  const [mobile, setMobile] = useState(
    () =>
      typeof window !== "undefined" &&
      !!window.matchMedia?.("(max-width: 767px)").matches,
  );
  useEffect(() => {
    const q = window.matchMedia?.("(max-width: 767px)");
    const change = () => setMobile(!!q?.matches);
    q?.addEventListener?.("change", change);
    return () => q?.removeEventListener?.("change", change);
  }, []);
  if (!mobile) {
    const native = <select {...props}>{children}</select>;
    return label ? (
      <label className="select-label">
        <span>{label}</span>
        {native}
      </label>
    ) : (
      native
    );
  }
  return (
    <span
      className={`mobile-native-selection reader-selection-scope ${label ? "" : "without-label"}`}
    >
      <ReaderSelectionContext.Provider
        value={{ closeLabel, hideLabel: !label }}
      >
        <ReaderSelection label={label || props["aria-label"]} {...props}>
          {children}
        </ReaderSelection>
      </ReaderSelectionContext.Provider>
    </span>
  );
}
