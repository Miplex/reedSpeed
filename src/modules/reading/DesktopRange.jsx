import React from "react";
import ReaderRange from "./ReaderRange";
import { ReaderSelectionContext } from "./ReaderSelection";
// Desktop opt-in to the existing thumb-only adapter, without changing its mobile context.
const desktopRangeContext = {};
export default function DesktopRange(props) {
  return (
    <ReaderSelectionContext.Provider value={desktopRangeContext}>
      <ReaderRange {...props} />
    </ReaderSelectionContext.Provider>
  );
}
