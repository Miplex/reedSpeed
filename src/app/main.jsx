import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "@fontsource/noto-sans-arabic/arabic-400.css";
import "@fontsource/noto-sans-arabic/arabic-600.css";
import "@fontsource/noto-naskh-arabic/arabic-400.css";
import "@fontsource/noto-naskh-arabic/arabic-600.css";
import "@fontsource/noto-naskh-arabic/arabic-700.css";
import "../styles/tokens.css";
import "../styles/typography.css";
import "../styles/components.css";
import "../styles/responsive.css";
import "../styles/prompter.css";
createRoot(document.getElementById("root")).render(<App />);
if ("serviceWorker" in navigator && import.meta.env.PROD)
  window.addEventListener("load", () =>
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then(() => navigator.serviceWorker.ready)
      .then(() => window.dispatchEvent(new Event("readspeed-offline-ready")))
      .catch(console.error),
  );

import "../styles/localization.css";
import "../styles/mobile.css";
import "../modules/library/mobileLibrary.css";

import "../modules/reading/mobile.css";
