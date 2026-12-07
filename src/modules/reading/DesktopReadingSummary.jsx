import React from "react";
import { formatNumber } from "../../services/localization";
export default function DesktopReadingSummary({
  paragraph,
  paragraphs,
  block,
  blocks,
  actualWpm,
  t,
}) {
  return (
    <div className="desktop-reading-summary">
      <span>
        {block !== null ? t("blockReading") : t("mobileParagraph")}{" "}
        {formatNumber((block ?? paragraph) + 1, t)}/
        {formatNumber(block !== null ? blocks : paragraphs, t)}
      </span>
      <strong aria-label={t("actualWpm")} title={t("actualWpm")}>
        {actualWpm === null ? "—" : formatNumber(actualWpm, t)}
      </strong>
      <small>{t("wpm")}</small>
    </div>
  );
}
