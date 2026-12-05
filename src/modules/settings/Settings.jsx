import MobileNativeSelect from "../../components/MobileNativeSelect";
import ReadingSurfaceControls from "../reading/ReadingSurfaceControls";
import Appearance from "../reading/Appearance";
import React, { useRef } from "react";
import {
  Download,
  Upload,
  Trash2,
  ShieldCheck,
  Monitor,
  Type,
} from "lucide-react";
import { Button, Card } from "../../components/ui";
import { languages, formatNumber } from "../../services/localization";
export default function Settings({
  settings,
  updateSettings,
  t,
  onExport,
  onImport,
  onClear,
  install,
}) {
  const file = useRef();
  const select = (key, options) => {
    return (
      <MobileNativeSelect
        closeLabel={t("close")}
        label={t(key)}
        value={settings[key]}
        onChange={(e) =>
          updateSettings({
            [key]: ["fontSize", "lineHeight", "textWidth"].includes(key)
              ? +e.target.value
              : e.target.value,
          })
        }
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </MobileNativeSelect>
    );
  };
  const options = (keys) => keys.map((key) => ({ value: key, label: t(key) }));
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>{t("settings")}</h1>
          <p>{t("settingsSub")}</p>
        </div>
      </div>
      <div className="settings-layout">
        <div>
          <Card className="settings-card">
            <h2>
              <Monitor size={20} />
              {t("preferences")}
            </h2>
            <div className="settings-grid">
              {select(
                "uiLanguage",
                Object.keys(languages).map((value) => ({
                  value,
                  label: t("language" + value),
                })),
              )}
              {select(
                "readingLanguage",
                Object.entries(languages).map(([value, label]) => ({
                  value,
                  label: t("language" + value),
                })),
              )}
              {select("theme", options(["light", "dark", "system"]))}
            </div>
          </Card>
          <Card className="settings-card">
            <h2>
              <Type size={20} />
              {t("readingStyle")}
            </h2>
            <div className="settings-grid">
              {select(
                "fontSize",
                [
                  ...new Set([
                    16,
                    18,
                    20,
                    22,
                    24,
                    28,
                    32,
                    40,
                    48,
                    64,
                    settings.fontSize,
                  ]),
                ]
                  .sort((a, b) => a - b)
                  .map((value) => ({
                    value,
                    label: formatNumber(value, t, { useGrouping: false }),
                  })),
              )}
              {select(
                "lineHeight",
                [...new Set([1.5, 1.7, 1.9, 2.1, settings.lineHeight])]
                  .sort((a, b) => a - b)
                  .map((value) => ({
                    value,
                    label: formatNumber(value, t, { useGrouping: false }),
                  })),
              )}
              {select(
                "textWidth",
                [
                  ...new Set([
                    320,
                    420,
                    520,
                    680,
                    840,
                    1000,
                    settings.textWidth || 680,
                  ]),
                ]
                  .sort((a, b) => a - b)
                  .map((value) => ({
                    value,
                    label: formatNumber(value, t, { useGrouping: false }),
                  })),
              )}
              <Appearance
                settings={settings}
                updateSettings={updateSettings}
                t={t}
              />
            </div>
            <div className={`reading-palette ${settings.background}`}>
              <ReadingSurfaceControls
                mobileNativeSelections
                settings={settings}
                updateSettings={updateSettings}
                t={t}
              />
            </div>
            <div
              className={`font-preview reading-palette ${settings.background}`}
              style={{
                fontSize: settings.fontSize,
                lineHeight: settings.lineHeight,
                background: "var(--reading-background)",
                color: "var(--reading-text)",
                backgroundImage: "var(--reading-texture)",
              }}
            >
              {t("tagline")}
            </div>
          </Card>
        </div>
        <Card className="settings-card data-card">
          <div className="privacy-icon">
            <ShieldCheck size={28} />
          </div>
          <h2>{t("data")}</h2>
          <p>{t("dataSub")}</p>
          <Button variant="secondary" onClick={onExport}>
            <Download size={17} />
            {t("export")}
          </Button>
          <Button variant="secondary" onClick={() => file.current.click()}>
            <Upload size={17} />
            {t("import")}
          </Button>
          <input
            hidden
            ref={file}
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              onImport(e.target.files[0]);
              e.target.value = "";
            }}
          />
          <div className="danger-zone">
            <Button variant="text danger-text" onClick={onClear}>
              <Trash2 size={17} />
              {t("clear")}
            </Button>
          </div>
          {install && (
            <Button variant="secondary" onClick={install}>
              {t("install")}
            </Button>
          )}
        </Card>
      </div>
    </>
  );
}
