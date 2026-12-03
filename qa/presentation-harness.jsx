import { GoalEditor } from "../src/modules/goals/Goals";
// Development-only browser fixture. It never opens the user's database.
import React, { useState, useLayoutEffect } from "react";
import Settings from "../src/modules/settings/Settings";
import { createRoot } from "react-dom/client";
import Reading from "../src/modules/reading/Reading";
import { defaults } from "../src/services/storage";
import {
  createTranslator,
  applyInterfaceLanguage,
} from "../src/services/localization";
import "../src/styles/tokens.css";
import "../src/styles/typography.css";
import "../src/styles/components.css";
import "../src/styles/prompter.css";
import "../src/styles/responsive.css";
import "@fontsource/noto-sans-arabic/400.css";
import "@fontsource/noto-sans-arabic/600.css";
const root = createRoot(document.getElementById("root"));
window.saves = [];
window.mountReader = (options = {}) => {
  const text = {
    id: "qa",
    title: "Presentation QA",
    language: "en",
    body: Array.from(
      { length: 40 },
      (_, i) =>
        `Paragraph ${i + 1}. ` +
        "A measured page keeps every word in the original reading order. ".repeat(
          8,
        ),
    ).join("\n\n"),
    ...options.text,
  };
  const draft = {
    id: "qa-session",
    wordPosition: 120.25,
    elapsed: 4000,
    ...options.draft,
  };
  window.fixtureText = text;
  root.render(
    <Fixture
      key={options.key || "qa"}
      options={options}
      text={text}
      draft={draft}
    />,
  );
};
function Fixture({ options, text, draft }) {
  const [settings, setSettings] = useState({
    ...defaults,
    readingMode: "standard",
    uiLanguage: options.locale || "en",
    ...options.settings,
  });
  useLayoutEffect(() => {
    applyInterfaceLanguage(settings.uiLanguage);
    if (["light", "dark"].includes(settings.theme))
      document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme, settings.uiLanguage]);
  window.fixtureSettings = settings;
  const update = (patch) => {
    window.globalUpdates = [...(window.globalUpdates || []), patch];
    setSettings((previous) => ({ ...previous, ...patch }));
  };
  window.updateFixtureSettings = update;
  if (options.screen === "goalEditor")
    return (
      <GoalEditor
        initialPeriod="daily"
        goals={[]}
        t={createTranslator(settings.uiLanguage)}
        onSave={async () => {
          throw Error("invalidGoal");
        }}
        onClose={() => {
          window.goalClosed = true;
        }}
      />
    );
  if (options.screen === "settings")
    return (
      <Settings
        settings={settings}
        updateSettings={update}
        t={createTranslator(settings.uiLanguage)}
      />
    );
  return (
    <Reading
      text={text}
      draft={draft}
      settings={settings}
      updateSettings={update}
      autoStart={options.autoStart || false}
      windowInfo={options.windowInfo || null}
      windowBlockEdge={options.windowBlockEdge}
      isDark={settings.theme === "dark"}
      onSeekGlobal={
        options.windowInfo
          ? (position, snapshot, running, edge) => {
              window.boundarySeek = { position, snapshot, running, edge };
            }
          : undefined
      }
      t={createTranslator(settings.uiLanguage)}
      onSave={(s) => {
        window.latest = s;
        window.saves.push(s);
      }}
    />
  );
}
window.mountReader();

import "../src/styles/localization.css";
