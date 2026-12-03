import { formatNumber } from "../../services/localization";
import React from "react";
import {
  ChevronsLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
} from "lucide-react";
import { IconButton } from "../../components/ui";
import "./blockNavigation.css";
export default function BlockNavigation({
  variant,
  index,
  total,
  percent,
  previous,
  next,
  navigate,
  t,
  windowed,
}) {
  const noun = { A: "Page", B: "Chunk", C: "Paragraph" }[variant];
  return (
    <nav className="block-navigation" aria-label={t("blockNavigation")}>
      <IconButton
        label={t("navFirst" + noun)}
        disabled={!previous}
        onClick={() => navigate("first")}
      >
        <ChevronsLeft className="directional-icon" size={20} />
      </IconButton>
      <IconButton
        label={t("navPrevious" + noun)}
        disabled={!previous}
        onClick={() => navigate("previous")}
      >
        <ChevronLeft className="directional-icon" size={20} />
      </IconButton>
      <div className="block-navigation-status">
        <output aria-live="polite">
          {t("nav" + noun)} {formatNumber(total ? index + 1 : 0, t)} /{" "}
          {formatNumber(total, t)}
          {windowed ? ` ${t("loadedWindowPages")}` : ""}
        </output>
        <span>
          {t("positionProgress")} {formatNumber(Math.round(percent), t)}%
        </span>
      </div>
      <IconButton
        label={t("navNext" + noun)}
        disabled={!next}
        onClick={() => navigate("next")}
      >
        <ChevronRight className="directional-icon" size={20} />
      </IconButton>
      <IconButton
        label={t("navLast" + noun)}
        disabled={!next}
        onClick={() => navigate("last")}
      >
        <ChevronsRight className="directional-icon" size={20} />
      </IconButton>
    </nav>
  );
}
