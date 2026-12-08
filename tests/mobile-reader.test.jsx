import FocusView from "../src/modules/reading/FocusView";
import { wordRanges } from "../src/core/prompter";
import Settings from "../src/modules/settings/Settings";
import MobileNativeSelect from "../src/components/MobileNativeSelect";
import { Select } from "../src/components/ui";
import ReaderRange, { rangeValueAt } from "../src/modules/reading/ReaderRange";
import ReaderColorField, {
  hexToHsv,
  hsvToHex,
} from "../src/modules/reading/ReaderColorPicker";
import { ReaderSelectionContext } from "../src/modules/reading/ReaderSelection";
// @vitest-environment jsdom
import "fake-indexeddb/auto";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import Reading from "../src/modules/reading/Reading";
import ChunkedReading from "../src/modules/reading/ChunkedReading";
import App from "../src/app/App";
import { storage, defaults } from "../src/services/storage";
import { ChunkWriter } from "../src/services/contentStore";
import { snapshotText } from "../src/core/history";
import { createTranslator } from "../src/services/localization";

const t = createTranslator("en");
const text = {
  id: "mobile-book",
  title: "Mobile book",
  language: "en",
  category: "personal",
  difficulty: "intermediate",
  imported: true,
  questions: [],
  body: Array.from({ length: 120 }, (_, i) => `word${i}`).join(" "),
};
const draft = {
  id: "mobile-attempt",
  textId: text.id,
  textSnapshot: snapshotText(text),
  sourceIdentity: "mobile-source",
  stage: "reading",
  wordPosition: 12,
  elapsed: 4000,
  scroll: 10,
};
let host,
  root,
  clock,
  frames,
  frameId,
  intervals,
  intervalId,
  saved,
  query,
  navigation;
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  document.head.innerHTML =
    '<meta name="theme-color" content="#fff"><meta name="description" content=""><link rel="manifest" href="/manifest.json">';
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  clock = 1000;
  frames = new Map();
  frameId = 0;
  intervals = new Map();
  intervalId = 0;
  saved = [];
  navigation = vi.fn(async () => true);
  query = {
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal(
    "matchMedia",
    vi.fn((value) =>
      value.includes("max-width")
        ? query
        : { matches: false, addEventListener() {}, removeEventListener() {} },
    ),
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("requestAnimationFrame", (fn) => {
    frames.set(++frameId, fn);
    return frameId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id) => frames.delete(id));
  vi.stubGlobal("performance", { now: () => clock });
  vi.spyOn(globalThis, "setInterval").mockImplementation((fn) => {
    intervals.set(++intervalId, fn);
    return intervalId;
  });
  vi.spyOn(globalThis, "clearInterval").mockImplementation((id) =>
    intervals.delete(id),
  );
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { ready: Promise.resolve() },
  });
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(400);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 100, 640, 400),
  );
  Object.defineProperty(Range.prototype, "getClientRects", {
    configurable: true,
    value: function () {
      return [
        new DOMRect(
          20,
          252 +
            Math.floor(this.startOffset / 60) * 30 -
            (host.querySelector(".prompter-viewport")?.scrollTop || 0),
          40,
          24,
        ),
      ];
    },
  });
  Range.prototype.getBoundingClientRect = function () {
    return this.getClientRects()[0];
  };
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  await storage.db.delete();
  await storage.db.open();
});
afterEach(async () => {
  await act(async () => root.unmount());
  await flush();
  host.remove();
  delete Range.prototype.getClientRects;
  delete Range.prototype.getBoundingClientRect;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
async function flush(count = 4) {
  for (let i = 0; i < count; i++)
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
}
async function mount(prefs = {}, more = {}) {
  await act(async () =>
    root.render(
      <Reading
        text={text}
        draft={draft}
        settings={{ ...defaults, readingMode: "standard", ...prefs }}
        updateSettings={() => {}}
        t={t}
        onSave={(v) => saved.push(v)}
        onNavigateSection={navigation}
        {...more}
      />,
    ),
  );
}
const byLabel = (label) =>
  [...host.querySelectorAll("button")].find(
    (b) => b.getAttribute("aria-label") === t(label),
  );
const byText = (label) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === t(label));
const click = async (element) => act(async () => element.click());
const state = () => host.querySelector(".prompter").className;
const last = () => saved.at(-1);
async function frame(dt = 100) {
  await act(async () => {
    clock += dt;
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach((fn) => fn(clock));
  });
}
async function range(label, value) {
  await act(async () => {
    const el = host.querySelector(`input[aria-label="${t(label)}"]`);
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    ).set.call(el, String(value));
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("Mobile Reader UI and existing playback", () => {
  for (const [key, prefs] of [
    ["fontSize", {}],
    ["lineHeight", {}],
    ["textWidth", {}],
    ["paragraphSpacing", {}],
    ["guidePosition", {}],
    ["footerOpacity", {}],
    ["viewMargin", { readingPresentation: "focus" }],
    ["blockWindowLines", { readingMode: "block", blockVariant: "D" }],
    [
      "maskTransitionHeight",
      { textDisplay: "maskBelow", maskStyle: "gradient" },
    ],
  ])
    it(`previews ${key} without remount and restores after touch release`, async () => {
      await mount(prefs);
      await click(host.querySelector(".reader-panel-grip"));
      const surface = host.querySelector(".prompter-text");
      const input = host.querySelector(
        `.prompter-settings input[aria-label="${t(key)}"]`,
      );
      expect(input).toBeTruthy();
      const rect = input.getBoundingClientRect();
      const x =
        rect.left +
        9 +
        ((Number(input.value) - Number(input.min)) /
          (Number(input.max) - Number(input.min))) *
          (rect.width - 18);
      const fire = async (type, clientX) =>
        act(async () => {
          const e = new Event(type, { bubbles: true, cancelable: true });
          Object.assign(e, {
            pointerType: "touch",
            pointerId: 1,
            button: 0,
            clientX,
            clientY: rect.top + rect.height / 2,
          });
          input.parentElement.dispatchEvent(e);
        });
      await fire("pointerdown", rect.right - 5);
      expect(host.querySelector(".reader-live-preview")).toBeNull();
      await fire("pointerup", rect.right - 5);
      await fire("pointerdown", x);
      expect(host.querySelector(".reader-live-preview")).toBeNull();
      const moved =
        x +
        ((Number(input.value) - Number(input.min)) /
          (Number(input.max) - Number(input.min)) >
        0.5
          ? -150
          : 150);
      await fire("pointermove", moved);
      expect(host.querySelector(".reader-live-preview")).toBeTruthy();
      expect(
        input.closest("label").classList.contains("reader-preview-active"),
      ).toBe(true);
      await fire("pointerup", moved);
      await act(async () => new Promise((r) => setTimeout(r, 220)));
      expect(host.querySelector(".reader-live-preview")).toBeNull();
      expect(host.querySelector(".prompter-text")).toBe(surface);
      expect(last().wordPosition).toBe(12);
    });
  it("clears keyboard preview when closing settings during adjustment", async () => {
    await mount();
    await click(host.querySelector(".reader-panel-grip"));
    const input = host.querySelector(`input[aria-label="${t("fontSize")}"]`);
    await act(async () =>
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
      ),
    );
    expect(host.querySelector(".reader-live-preview")).toBeNull();
    await range("fontSize", Number(input.value) + 1);
    expect(host.querySelector(".reader-live-preview")).toBeTruthy();
    await click(host.querySelector(".reader-panel-grip"));
    expect(host.querySelector(".reader-live-preview")).toBeNull();
  });
  it("converts HSV colors without losing grayscale or RGB primaries", () => {
    for (const color of [
      "#ff0000",
      "#00ff00",
      "#0000ff",
      "#ffffff",
      "#000000",
      "#879abc",
    ])
      expect(hsvToHex(hexToHsv(color))).toBe(color);
  });
  for (const action of ["cancel", "apply"])
    it(`custom picker previews immediately and supports ${action}`, async () => {
      const changed = vi.fn();
      await act(async () =>
        root.render(
          <ReaderSelectionContext.Provider value={{ closeLabel: t("close") }}>
            <div className="reader-mobile">
              <ReaderColorField
                value="#fff9dd"
                label={t("surfaceCustomColor")}
                t={t}
                onChange={changed}
              />
            </div>
          </ReaderSelectionContext.Provider>,
        ),
      );
      expect(host.querySelector('input[type="color"]')).toBeNull();
      await click(host.querySelector(".reader-color-trigger"));
      await click(
        [...host.querySelectorAll(".reader-color-swatches button")].find(
          (e) => e.getAttribute("aria-label") === "#12151c",
        ),
      );
      expect(changed).toHaveBeenLastCalledWith("#12151c");
      await click(byText(action));
      if (action === "cancel")
        expect(changed).toHaveBeenLastCalledWith("#fff9dd");
      else expect(changed).toHaveBeenLastCalledWith("#12151c");
      expect(host.querySelector(".reader-color-dialog")).toBeNull();
    });

  it("animates dismissal of existing Reader modals without completing the session", async () => {
    await mount();
    await click(host.querySelector(".reader-panel-grip"));
    await click(host.querySelector(".prompter-note-actions button"));
    expect(host.querySelector("dialog.modal[open]")).toBeTruthy();
    await click(host.querySelector(".modal-head .icon-button"));
    expect(host.querySelector(".reader-modal-closing")).toBeTruthy();
    await act(async () => new Promise((r) => setTimeout(r, 170)));
    expect(host.querySelector("dialog.modal")).toBeNull();
    expect(last()).toMatchObject({
      id: draft.id,
      stage: "reading",
      wordPosition: 12,
    });
  });
  it("uses the shared dark selection dialog and preserves the original change callback", async () => {
    await mount({ readingMode: "auto" });
    await click(host.querySelector(".reader-panel-grip"));
    const trigger = host.querySelector(
      `[role="combobox"][aria-label="${t("readingMode")}"]`,
    );
    await click(trigger);
    expect(host.querySelector(".reader-selection-dialog[open]")).toBeTruthy();
    const option = [...host.querySelectorAll('[role="option"]')].find(
      (e) => e.textContent === t("guidedTeleprompter"),
    );
    await click(option);
    await act(async () => new Promise((r) => setTimeout(r, 170)));
    expect(host.querySelector(".reader-selection-dialog")).toBeNull();
    expect(last().readingPreferences.readingMode).toBe("guided");
    expect(last().wordPosition).toBe(12);
    expect(document.activeElement).toBe(trigger);
  });
  for (const locale of ["ru", "en", "tr", "ar"])
    it(`localizes selection options and cancels without changing settings: ${locale}`, async () => {
      const translate = createTranslator(locale);
      await mount({}, { t: translate });
      await click(host.querySelector(".reader-panel-grip"));
      const trigger = host.querySelector(
        `[role="combobox"][aria-label="${translate("readingMode")}"]`,
      );
      await click(trigger);
      expect(
        host
          .querySelector(".reader-selection-dialog")
          .getAttribute("aria-label"),
      ).toBe(translate("readingMode"));
      expect(host.querySelectorAll('[role="option"]').length).toBe(5);
      await act(async () =>
        host
          .querySelector("dialog")
          .dispatchEvent(
            new Event("cancel", { bubbles: true, cancelable: true }),
          ),
      );
      await act(async () => new Promise((r) => setTimeout(r, 170)));
      expect(last().readingPreferences.readingMode).toBe("standard");
      expect(document.activeElement).toBe(trigger);
    });
  it("continues the selected document background around the floating panel on mobile only", async () => {
    await mount({ readingSurface: "custom", readingSurfaceColor: "#bada55" });
    expect(
      host
        .querySelector(".prompter")
        .style.getPropertyValue("--mobile-reader-background"),
    ).toBe("#bada55");
    const change = query.addEventListener.mock.calls.find(
      (c) => c[0] === "change",
    )[1];
    await act(async () => {
      query.matches = false;
      change();
    });
    expect(
      host
        .querySelector(".prompter")
        .style.getPropertyValue("--mobile-reader-background"),
    ).toBe("");
    expect(last().wordPosition).toBe(12);
  });
  it("resizes settings with keyboard and pointer, clamps height and preserves reading position", async () => {
    const updateSettings = vi.fn();
    await mount({}, { updateSettings });
    await click(host.querySelector(".reader-panel-grip"));
    const handle = host.querySelector(".reader-settings-resizer");
    await act(async () =>
      handle.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }),
      ),
    );
    expect(handle.getAttribute("aria-valuenow")).toBe("37");
    expect(updateSettings).toHaveBeenLastCalledWith({
      readerSettingsHeightPercent: 37,
    });
    for (const [type, y] of [
      ["pointerdown", 500],
      ["pointermove", -5000],
      ["pointerup", -5000],
    ]) {
      await act(async () => {
        const e = new Event(type, { bubbles: true });
        Object.assign(e, { clientY: y, pointerId: 1 });
        handle.dispatchEvent(e);
      });
    }
    expect(handle.getAttribute("aria-valuenow")).toBe("85");
    expect(updateSettings).toHaveBeenLastCalledWith({
      readerSettingsHeightPercent: 85,
    });
    expect(last().wordPosition).toBe(12);
    expect(last().elapsed).toBe(4000);
  });
  it("restores the saved settings menu height", async () => {
    await mount({ readerSettingsHeightPercent: 62 });
    await click(host.querySelector(".reader-panel-grip"));
    expect(
      host
        .querySelector(".reader-settings-resizer")
        .getAttribute("aria-valuenow"),
    ).toBe("62");
  });
  it("derives paragraph indicator from the existing source cursor on seek and rewind", async () => {
    const words = text.body.split(" ");
    await mount(
      {},
      {
        text: {
          ...text,
          body:
            words.slice(0, 30).join(" ") + "\n\n" + words.slice(30).join(" "),
        },
      },
    );
    expect(host.querySelector(".reader-panel-summary").textContent).toContain(
      "Paragraph 1/2",
    );
    await click(byLabel("next"));
    expect(last().wordPosition).toBe(32);
    expect(host.querySelector(".reader-panel-summary").textContent).toContain(
      "Paragraph 2/2",
    );
    await click(byLabel("previous"));
    expect(host.querySelector(".reader-panel-summary").textContent).toContain(
      "Paragraph 1/2",
    );
  });
  it("ignores disabled swipe but keeps the disclosure button usable", async () => {
    await mount({ readerPanelSwipe: false });
    const grip = host.querySelector(".reader-panel-grip");
    for (const [type, clientY] of [
      ["pointerdown", 500],
      ["pointerup", 400],
    ]) {
      await act(async () => {
        const event = new Event(type, { bubbles: true });
        Object.assign(event, { clientY, pointerId: 1 });
        grip.dispatchEvent(event);
      });
    }
    await click(grip);
    expect(state()).toContain("reader-panel-compact");
    await click(grip);
    expect(state()).toContain("reader-panel-expanded");
    expect(grip.style.touchAction).toBe("pan-y");
    expect(last().wordPosition).toBe(12);
  });
  it("does not open disabled swipe after pointercancel or a short drag and synthetic click", async () => {
    await mount({ readerPanelSwipe: false });
    const grip = host.querySelector(".reader-panel-grip");
    const pointer = async (type, y) =>
      act(async () => {
        const e = new Event(type, { bubbles: true });
        Object.assign(e, {
          clientX: 100,
          clientY: y,
          pointerId: 1,
          pointerType: "touch",
        });
        grip.dispatchEvent(e);
      });
    await pointer("pointerdown", 500);
    await pointer("pointermove", 480);
    await pointer("pointercancel", 480);
    await click(grip);
    expect(state()).toContain("reader-panel-compact");
    await pointer("pointerdown", 500);
    await pointer("pointermove", 480);
    await pointer("pointerup", 480);
    await click(grip);
    expect(state()).toContain("reader-panel-compact");
    await pointer("pointerdown", 500);
    await pointer("pointerup", 500);
    await click(grip);
    expect(state()).toContain("reader-panel-expanded");
  });
  for (const enabled of [false, true])
    it(`respects swipe=${enabled} on the reading viewport, not just the panel grip`, async () => {
      await mount({ readerPanelSwipe: enabled });
      const area = host.querySelector(".prompter-viewport");
      const bottom = area.getBoundingClientRect().bottom;
      const touch = async (type, y) =>
        act(async () => {
          const e = new Event(type, { bubbles: true });
          Object.assign(e, {
            touches: [{ clientX: 100, clientY: y }],
            changedTouches: [{ clientX: 100, clientY: y }],
          });
          area.dispatchEvent(e);
        });
      await touch("touchstart", bottom - 10);
      await touch("touchend", bottom - 120);
      expect(state()).toContain(
        enabled ? "reader-panel-expanded" : "reader-panel-compact",
      );
      expect(host.querySelector("aside").hidden).toBe(!enabled);
      expect(last().wordPosition).toBe(12);
    });
  it("does not open settings after a canceled reading-surface swipe", async () => {
    await mount({ readerPanelSwipe: true });
    const area = host.querySelector(".prompter-viewport");
    const bottom = area.getBoundingClientRect().bottom;
    for (const [type, y] of [
      ["touchstart", bottom - 10],
      ["touchcancel", bottom - 50],
      ["touchend", bottom - 120],
    ])
      await act(async () => {
        const e = new Event(type, { bubbles: true });
        Object.assign(e, {
          touches: [{ clientX: 100, clientY: y }],
          changedTouches: [{ clientX: 100, clientY: y }],
        });
        area.dispatchEvent(e);
      });
    expect(state()).toContain("reader-panel-compact");
    expect(host.querySelector("aside").hidden).toBe(true);
  });
  it("shows synchronized target speed and delegates Complete", async () => {
    const onFinish = vi.fn(async () => {});
    await mount({ scrollSpeed: 240 }, { onFinish });
    expect(host.querySelector(".reader-speed-indicator").textContent).toBe(
      "240",
    );
    await range("targetWpm", 320);
    expect(host.querySelector(".reader-speed-indicator").textContent).toBe(
      "320",
    );
    await click(byLabel("finish"));
    expect(onFinish).toHaveBeenCalledWith(
      expect.objectContaining({ stage: "quiz", wordPosition: 12 }),
    );
  });
  for (const pointerType of ["mouse", "touch"])
    it(`isolates ${pointerType} panel swipes and handles cancellation`, async () => {
      await mount();
      const pointer = async (type, y) =>
        act(async () => {
          const event = new Event(type, { bubbles: true });
          Object.assign(event, { clientY: y, pointerId: 1, pointerType });
          host.querySelector(".reader-panel-grip").dispatchEvent(event);
        });
      await pointer("pointerdown", 500);
      await pointer("pointerup", 400);
      await click(host.querySelector(".reader-panel-grip"));
      expect(state()).toContain("reader-panel-expanded");
      await pointer("pointerdown", 400);
      await pointer("pointerup", 500);
      await click(host.querySelector(".reader-panel-grip"));
      expect(state()).toContain("reader-panel-compact");
      await pointer("pointerdown", 400);
      await pointer("pointercancel", 500);
      expect(state()).toContain("reader-panel-compact");
      await pointer("pointerdown", 400);
      await pointer("pointerup", 500);
      expect(state()).toContain("reader-panel-hidden");
      await click(host.querySelector(".reader-mobile-restore"));
      expect(last().wordPosition).toBe(12);
      expect(last().elapsed).toBe(4000);
    });
  for (const presentationMode of ["book", "focus"])
    it(`retains ${presentationMode} surface and anchor through panel changes`, async () => {
      await mount({ readingPresentation: presentationMode });
      const surface = host.querySelector(
        presentationMode === "book" ? ".book-view" : ".focus-view",
      );
      expect(surface).toBeTruthy();
      await click(byLabel("readerPanelExpanded"));
      await click(byLabel("readerPanelCompact"));
      expect(surface.isConnected).toBe(true);
      expect(last().wordPosition).toBe(12);
      expect(last().readingPreferences.readingPresentation).toBe(
        presentationMode,
      );
    });
  it("supports all panel transitions without remount, cursor or preference changes", async () => {
    await mount({ readingMode: "auto", scrollSpeed: 240 });
    const surface = host.querySelector(".prompter-text");
    expect(state()).toContain("reader-panel-compact");
    await click(byLabel("readerPanelExpanded"));
    expect(state()).toContain("reader-panel-expanded");
    await click(byLabel("readerPanelCompact"));
    expect(state()).toContain("reader-panel-compact");
    await click(byLabel("readerPanelNavigation"));
    expect(state()).toContain("reader-panel-navigation");
    await click(byLabel("readerPanelNavigation"));
    expect(state()).toContain("reader-panel-compact");
    await click(byLabel("readerPanelHide"));
    expect(state()).toContain("reader-panel-hidden");
    await click(host.querySelector(".reader-mobile-restore"));
    expect(state()).toContain("reader-panel-compact");
    expect(document.activeElement).toBe(
      host.querySelector(".reader-mobile-play"),
    );
    await click(byLabel("readerPanelExpanded"));
    await click(byLabel("readerPanelHide"));
    expect(state()).toContain("reader-panel-hidden");
    await click(host.querySelector(".reader-mobile-restore"));
    expect(host.querySelector(".prompter-text")).toBe(surface);
    expect(last()).toMatchObject({
      id: draft.id,
      wordPosition: 12,
      elapsed: 4000,
      readingPreferences: { readingMode: "auto", scrollSpeed: 240 },
    });
    expect(frames.size).toBe(1);
    expect(intervals.size).toBe(1);
  });
  it("closes settings with Escape from a field and restores its opener", async () => {
    await mount();
    const opener = byLabel("readingTools");
    await click(opener);
    const input = host.querySelector(".prompter-settings input");
    input.focus();
    await act(async () =>
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      ),
    );
    expect(state()).toContain("reader-panel-compact");
    expect(document.activeElement).toBe(opener);
  });
  it("keeps one RAF/timer and the source anchor across 767→768→767", async () => {
    await mount();
    const surface = host.querySelector(".prompter-text");
    const change = query.addEventListener.mock.calls.find(
      (c) => c[0] === "change",
    )[1];
    await act(async () => {
      query.matches = false;
      change();
    });
    expect(state()).not.toContain("reader-mobile");
    expect(byLabel("library")).toBeTruthy();
    expect(host.querySelector(".reader-panel-toolbar")).toBeNull();
    await act(async () => {
      query.matches = true;
      change();
    });
    expect(host.querySelector(".prompter-text")).toBe(surface);
    expect(last().wordPosition).toBe(12);
    expect(frames.size).toBe(1);
    expect(intervals.size).toBe(1);
  });
  it("delegates WPM, Previous/Next, Play/Pause and Restart to the original handlers", async () => {
    await mount({ readingMode: "auto" });
    await range("targetWpm", 270);
    await click(byLabel("next"));
    expect(last().wordPosition).toBe(32);
    await click(byLabel("previous"));
    expect(last().wordPosition).toBe(12);
    await click(byLabel("resume"));
    await frame();
    await frame();
    await click(byLabel("pause"));
    expect(last().wordPosition).toBeGreaterThan(12);
    expect(last().elapsed).toBe(4200);
    expect(last().readingPreferences.scrollSpeed).toBe(270);
    await click(byLabel("restart"));
    expect(last().wordPosition).toBe(0);
    expect(last().elapsed).toBe(0);
  });
  for (const mode of [
    "standard",
    "auto",
    "guided",
    "rsvp",
    "A",
    "B",
    "C",
    "D",
    "E",
  ])
    it(`preserves canonical range and mode ${mode} when opening panels`, async () => {
      await mount({
        readingMode: mode.length === 1 ? "block" : mode,
        blockVariant: mode.length === 1 ? mode : "A",
      });
      const before = last();
      const ranges = [...host.querySelectorAll(".block-active")].map((e) => [
        e.dataset.startWord,
        e.dataset.endWord,
      ]);
      await click(byLabel("readerPanelExpanded"));
      await click(byLabel("readerPanelCompact"));
      expect(last().wordPosition).toBe(before.wordPosition);
      expect(last().readingPreferences).toEqual(before.readingPreferences);
      expect(
        [...host.querySelectorAll(".block-active")].map((e) => [
          e.dataset.startWord,
          e.dataset.endWord,
        ]),
      ).toEqual(ranges);
    });
});

describe("Chunked Reader mobile navigation", () => {
  for (const language of ["en", "ar"])
    it(`globalizes a nonzero window base and retry for ${language}`, async () => {
      const metadata = {
        ...text,
        id: `chunks-${language}`,
        language,
        body: "",
      };
      const writer = await new ChunkWriter(storage, metadata).begin();
      for (let chunk = 0; chunk < 5; chunk++)
        await writer.append(
          Array.from({ length: 40 }, (_, i) =>
            language === "ar"
              ? `كَلِمَة${chunk * 40 + i}`
              : `word${chunk * 40 + i}`,
          ).join(" ") + "\n\n",
        );
      const source = writer.finish();
      await storage.saveText(source);
      const session = {
        ...draft,
        textId: source.id,
        textSnapshot: snapshotText(source),
        wordPosition: 90,
        scroll: 45,
      };
      navigation.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
      await act(async () =>
        root.render(
          <ChunkedReading
            text={source}
            draft={session}
            settings={{ ...defaults, readingMode: "standard" }}
            updateSettings={() => {}}
            t={t}
            onSave={(v) => saved.push(v)}
            onNavigateSection={navigation}
          />,
        ),
      );
      await flush(8);
      expect(host.querySelector(".reader-mobile")).toBeTruthy();
      // Window covers chunks 1–3 (base 40); local cursor 50 must become 90.
      expect(last().wordPosition).toBe(90);
      await click(byLabel("library"));
      expect(navigation.mock.calls[0][1]).toMatchObject({
        textId: source.id,
        wordPosition: 90,
        scroll: 45,
        elapsed: 4000,
        textSnapshot: session.textSnapshot,
      });
      expect(byText("retry")).toBeTruthy();
      await click(byText("retry"));
      expect(navigation).toHaveBeenCalledTimes(2);
      expect(navigation.mock.calls[1][1].wordPosition).toBe(90);
      expect(navigation.mock.calls[1][1].textSnapshot.contentKey).toBe(
        source.contentKey,
      );
      expect(frames.size).toBe(1);
      expect(intervals.size).toBe(1);
    });
});

describe("Fresh snapshot navigation", () => {
  for (const section of ["dashboard", "library", "statistics", "settings"])
    it(`saves a paused Reader before ${section}`, async () => {
      await mount();
      await click(byLabel("readerPanelNavigation"));
      await click(byText(section));
      expect(navigation).toHaveBeenCalledTimes(1);
      expect(navigation.mock.calls[0][0]).toBe(section);
      expect(navigation.mock.calls[0][1]).toMatchObject({
        id: draft.id,
        wordPosition: 12,
        elapsed: 4000,
        stage: "reading",
      });
    });
  it("pauses active reading, blocks repeated clicks/playback and retries a failed save", async () => {
    let resolve;
    navigation
      .mockImplementationOnce(
        () =>
          new Promise((r) => {
            resolve = r;
          }),
      )
      .mockResolvedValue(true);
    await mount({ readingMode: "auto", scrollSpeed: 240 });
    await click(byLabel("resume"));
    await frame();
    await frame();
    await click(byLabel("library"));
    await click(byLabel("library"));
    expect(navigation).toHaveBeenCalledTimes(1);
    expect(byLabel("resume").disabled).toBe(true);
    const captured = navigation.mock.calls[0][1];
    expect(captured.wordPosition).toBeGreaterThan(12);
    expect(captured.elapsed).toBe(4200);
    expect(host.querySelector(".footer-resizer").hasAttribute("inert")).toBe(
      true,
    );
    await act(async () => {
      for (const key of [" ", "Home", "ArrowRight", "ArrowUp"])
        document.body.dispatchEvent(
          new KeyboardEvent("keydown", {
            key,
            code: key === " " ? "Space" : key,
            bubbles: true,
            cancelable: true,
          }),
        );
    });
    await frame(1000);
    expect(navigation.mock.calls[0][1]).toEqual(captured);
    await act(async () => resolve(false));
    expect(host.querySelector('[role="alert"]').textContent).toContain(
      t("readerSaveError"),
    );
    await click(byText("retry"));
    expect(navigation).toHaveBeenCalledTimes(2);
    expect(navigation.mock.calls[1][1]).toMatchObject({
      wordPosition: captured.wordPosition,
      elapsed: captured.elapsed,
    });
    expect(byLabel("resume")).toBeTruthy();
  });
  it("shows a retry action even with the panel hidden", async () => {
    navigation.mockRejectedValueOnce(new Error("disk")).mockResolvedValue(true);
    await mount();
    await click(byLabel("readerPanelHide"));
    await click(byLabel("library"));
    expect(state()).toContain("reader-panel-hidden");
    expect(byText("retry")).toBeTruthy();
    await click(byText("retry"));
    expect(navigation).toHaveBeenCalledTimes(2);
  });
});

async function mountApp() {
  await storage.saveText(text);
  await storage.saveSettings({
    ...defaults,
    uiLanguage: "en",
    readingLanguage: "en",
    readingMode: "auto",
  });
  await storage.saveReadingDraft({
    ...draft,
    readingPreferences: { ...defaults, readingMode: "auto", scrollSpeed: 270 },
  });
  history.replaceState(null, "", "#reading");
  await act(async () => root.render(<App />));
  await flush(12);
  expect(host.querySelector(".reader-mobile")).toBeTruthy();
}
describe("App serialized navigation and Resume", () => {
  it("persists swipe preference through Reader unmount and restores it without closing Expanded", async () => {
    await mountApp();
    await click(host.querySelector(".reader-panel-grip"));
    await click(host.querySelector(".reader-swipe-setting input"));
    await flush();
    expect(state()).toContain("reader-panel-expanded");
    expect((await storage.settings()).readerPanelSwipe).toBe(false);
    await click(byLabel("library"));
    await flush(8);
    await click(host.querySelector(".mobile-current-document"));
    await flush();
    await click(host.querySelector(".reader-panel-grip"));
    expect(host.querySelector(".reader-swipe-setting input").checked).toBe(
      false,
    );
    expect(host.querySelector(".reader-panel-grip").style.touchAction).toBe(
      "pan-y",
    );
  });
  for (const section of ["dashboard", "statistics", "settings"])
    it(`persists the same attempt before opening ${section}`, async () => {
      await mountApp();
      const readerIntervals = [...intervals.keys()];
      await click(byLabel("readerPanelNavigation"));
      await click(byText(section));
      await flush(8);
      expect(location.hash).toBe(`#${section}`);
      expect(host.querySelector(".reader-mobile")).toBeNull();
      expect(await storage.draft()).toMatchObject({
        id: draft.id,
        textId: text.id,
        stage: "reading",
        wordPosition: 12,
        elapsed: 4000,
      });
      expect(await storage.db.sessions.count()).toBe(0);
      expect(frames.size).toBe(0);
      // Overview/Statistics mount Goals, which owns a separate minute clock.
      for (const id of readerIntervals) expect(intervals.has(id)).toBe(false);
    });
  it("survives autosave and restores the same paused attempt from Library", async () => {
    await mountApp();
    await click(byLabel("resume"));
    await frame();
    await frame();
    await click(byLabel("library"));
    await flush(8);
    expect(location.hash).toBe("#library");
    const persisted = await storage.draft();
    expect(persisted.id).toBe(draft.id);
    expect(persisted.wordPosition).toBeGreaterThan(12);
    expect(await storage.db.sessions.count()).toBe(0);
    await click(host.querySelector(".mobile-current-document"));
    await flush();
    expect(byLabel("resume")).toBeTruthy();
    expect(byLabel("pause")).toBeUndefined();
    expect((await storage.draft()).id).toBe(draft.id);
    expect((await storage.draft()).wordPosition).toBeCloseTo(
      persisted.wordPosition,
      6,
    );
    expect((await storage.draft()).elapsed).toBe(persisted.elapsed);
    expect(
      host.querySelector('input[aria-label="' + t("targetWpm") + '"]').value,
    ).toBe("270");
  });
  it("keeps the route on write failure and allows a successful retry", async () => {
    await mountApp();
    const failure = vi
      .spyOn(storage, "saveReadingDraft")
      .mockRejectedValue(new Error("quota"));
    await click(byLabel("library"));
    await flush();
    expect(location.hash).toBe("#reading");
    expect(host.querySelector(".reader-navigation-error")).toBeTruthy();
    expect(byLabel("resume")).toBeTruthy();
    failure.mockRestore();
    await click(byText("retry"));
    await flush(8);
    expect(location.hash).toBe("#library");
    expect((await storage.draft()).wordPosition).toBe(12);
  });
  it("waits for writes, tolerates concurrent autosave and does not override a later browser route", async () => {
    await mountApp();
    let release;
    const gate = new Promise((r) => {
      release = r;
    });
    const original = storage.saveReadingDraft.bind(storage);
    vi.spyOn(storage, "saveReadingDraft").mockImplementation(
      async (...args) => {
        await gate;
        return original(...args);
      },
    );
    await click(byLabel("library"));
    await act(async () => {
      [...intervals.values()].forEach((fn) => fn());
    });
    expect(location.hash).toBe("#reading");
    await act(async () => {
      location.hash = "#settings";
    });
    await flush();
    await act(async () => release());
    await flush(8);
    expect(location.hash).toBe("#settings");
    expect((await storage.draft()).id).toBe(draft.id);
    expect(await storage.db.sessions.count()).toBe(0);
  });
});

describe("Thumb-only ReaderRange", () => {
  const event = async (type, x, y = 300, pointerType = "touch") =>
    act(async () => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(e, {
        clientX: x,
        clientY: y,
        pointerId: 1,
        pointerType,
        button: 0,
      });
      host.querySelector(".reader-range").dispatchEvent(e);
    });
  async function slider(disabled = false) {
    const changes = vi.fn();
    function Controlled() {
      const [v, set] = React.useState(50);
      return (
        <ReaderSelectionContext.Provider value={{ closeLabel: t("close") }}>
          <ReaderRange
            type="range"
            aria-label={t("targetWpm")}
            min={0}
            max={100}
            step={1}
            value={v}
            disabled={disabled}
            onChange={(e) => {
              set(Number(e.target.value));
              changes(Number(e.target.value));
            }}
          />
        </ReaderSelectionContext.Provider>
      );
    }
    await act(async () => root.render(<Controlled />));
    return changes;
  }
  for (const pointer of ["touch", "mouse", "pen"])
    it(`ignores track, drags thumb both ways and stops on cancel: ${pointer}`, async () => {
      const changed = await slider();
      await event("pointerdown", 100, 300, pointer);
      await event("pointermove", 500, 300, pointer);
      await event("pointerup", 500, 300, pointer);
      expect(changed).not.toHaveBeenCalled();
      await event("pointerdown", 320, 300, pointer);
      await event("pointermove", 500, 300, pointer);
      expect(changed).toHaveBeenLastCalledWith(79);
      await event("pointermove", 100, 300, pointer);
      expect(changed).toHaveBeenLastCalledWith(15);
      await event("pointercancel", 100, 300, pointer);
      await event("pointermove", 600, 300, pointer);
      expect(changed).toHaveBeenCalledTimes(2);
    });
  it("does not turn a vertical panel swipe into a value change", async () => {
    const changed = await slider();
    await event("pointerdown", 320);
    await event("pointermove", 322, 350);
    await event("pointermove", 500, 350);
    expect(changed).not.toHaveBeenCalled();
  });
  it("grabs the invisible thumb halo without jumping and responds immediately", async () => {
    const changed = await slider();
    await event("pointerdown", 340, 315);
    expect(changed).not.toHaveBeenCalled();
    await event("pointermove", 347, 315);
    expect(changed).toHaveBeenLastCalledWith(51);
    await event("pointermove", 1000, 315);
    expect(changed).toHaveBeenLastCalledWith(100);
    await event("pointermove", 0, 315);
    expect(changed).toHaveBeenLastCalledWith(0);
    await event("pointercancel", 0, 315);
    await event("pointermove", 500, 315);
    expect(changed).toHaveBeenCalledTimes(3);
  });
  it("ignores disabled thumb", async () => {
    const changed = await slider(true);
    await event("pointerdown", 320);
    await event("pointermove", 500);
    expect(changed).not.toHaveBeenCalled();
  });
  it("keeps step precision, bounds and RTL mapping", () => {
    const rect = { left: 0, width: 118 };
    expect(rangeValueAt(59, rect, 0, 1, 0.05)).toBe(0.5);
    expect(rangeValueAt(34, rect, 0, 100, 1, true)).toBe(75);
    expect(rangeValueAt(-100, rect, 0, 100, 1)).toBe(0);
    expect(rangeValueAt(999, rect, 0, 100, 1)).toBe(100);
  });
  it("keeps desktop native input without a pointer adapter", async () => {
    await act(async () =>
      root.render(
        <ReaderRange
          type="range"
          min={1}
          max={10}
          step={1}
          value={5}
          onChange={() => {}}
        />,
      ),
    );
    expect(host.querySelector(".reader-range")).toBeNull();
    expect(host.querySelector("input").type).toBe("range");
  });
});

describe("Selective native language replacement", () => {
  it("replaces only the opted-in control and reuses original callbacks", async () => {
    const changed = vi.fn();
    await act(async () =>
      root.render(
        <>
          <MobileNativeSelect
            label={t("uiLanguage")}
            closeLabel={t("close")}
            value="ru"
            onChange={changed}
          >
            <option value="ru">{t("languageru")}</option>
            <option value="en">{t("languageen")}</option>
          </MobileNativeSelect>
          <Select label={t("theme")} value="light" onChange={() => {}}>
            <option value="light">{t("light")}</option>
          </Select>
        </>,
      ),
    );
    expect(host.querySelectorAll("select").length).toBe(1);
    const trigger = host.querySelector('[role="combobox"]');
    await click(trigger);
    await click(
      [...host.querySelectorAll('[role="option"]')].find(
        (e) => e.textContent === t("languageen"),
      ),
    );
    await act(async () => new Promise((r) => setTimeout(r, 170)));
    expect(changed).toHaveBeenCalledWith(
      expect.objectContaining({ target: { value: "en" } }),
    );
    expect(document.activeElement).toBe(trigger);
  });
  it("preserves desktop select markup and class", async () => {
    query.matches = false;
    await act(async () =>
      root.render(
        <MobileNativeSelect
          aria-label={t("uiLanguage")}
          closeLabel={t("close")}
          className="interface-language-select"
          value="ru"
          onChange={() => {}}
        >
          <option value="ru">{t("languageru")}</option>
        </MobileNativeSelect>,
      ),
    );
    expect(host.firstElementChild.tagName).toBe("SELECT");
    expect(host.firstElementChild.className).toBe("interface-language-select");
    expect(host.querySelector("dialog")).toBeNull();
  });
  it("keeps cancellation from writing a setting", async () => {
    const changed = vi.fn();
    await act(async () =>
      root.render(
        <MobileNativeSelect
          label={t("uiLanguage")}
          closeLabel={t("close")}
          value="ru"
          onChange={changed}
        >
          <option value="ru">{t("languageru")}</option>
        </MobileNativeSelect>,
      ),
    );
    await click(host.querySelector('[role="combobox"]'));
    await act(async () =>
      host
        .querySelector("dialog")
        .dispatchEvent(
          new Event("cancel", { bubbles: true, cancelable: true }),
        ),
    );
    await act(async () => new Promise((r) => setTimeout(r, 170)));
    expect(changed).not.toHaveBeenCalled();
  });
});

describe("Settings native selection follow-up", () => {
  async function renderSettings(changed) {
    await act(async () =>
      root.render(
        <Settings settings={defaults} updateSettings={changed} t={t} />,
      ),
    );
  }
  it("uses the themed mobile theme menu and preserves numeric settings callbacks", async () => {
    const changed = vi.fn();
    await renderSettings(changed);
    expect(host.querySelectorAll("select")).toHaveLength(0);
    const trigger = (label) =>
      host.querySelector(`[role="combobox"][aria-label="${t(label)}"]`);
    await click(trigger("theme"));
    await click(
      [...host.querySelectorAll('[role="option"]')].find(
        (e) => e.textContent === t("dark"),
      ),
    );
    await act(async () => new Promise((r) => setTimeout(r, 170)));
    expect(changed).toHaveBeenLastCalledWith({ theme: "dark" });
    await click(trigger("fontSize"));
    await click(
      [...host.querySelectorAll('[role="option"]')].find(
        (e) => e.textContent === "24",
      ),
    );
    await act(async () => new Promise((r) => setTimeout(r, 170)));
    expect(changed).toHaveBeenLastCalledWith({ fontSize: 24 });
  });
  it("preserves all eight native Settings selects on desktop", async () => {
    query.matches = false;
    await renderSettings(vi.fn());
    expect(host.querySelectorAll("select")).toHaveLength(8);
    expect(host.querySelector(".mobile-native-selection")).toBeNull();
    expect(host.querySelector('[role="combobox"]')).toBeNull();
  });
});

describe("Final mobile glass panels", () => {
  it("makes playback inert while settings are open and preserves the reading DOM", async () => {
    await mount();
    const surface = host.querySelector(".prompter-text");
    const footer = host.querySelector("footer.prompter-controls");
    await click(
      host.querySelector(`header button[aria-label="${t("readingTools")}"]`),
    );
    expect(footer.getAttribute("aria-hidden")).toBe("true");
    expect(footer.hasAttribute("inert")).toBe(true);
    expect(host.querySelector(".prompter-text")).toBe(surface);
    await click(
      host.querySelector("aside button[aria-label='" + t("close") + "']"),
    );
    expect(footer.hasAttribute("inert")).toBe(false);
    expect(state()).toContain("reader-panel-compact");
    expect(host.querySelector(".prompter-text")).toBe(surface);
  });
  it("returns to navigation after closing settings", async () => {
    await mount();
    await click(byLabel("readerPanelNavigation"));
    await click(
      host.querySelector(
        'header button[aria-label="' + t("readingTools") + '"]',
      ),
    );
    await click(
      host.querySelector('aside button[aria-label="' + t("close") + '"]'),
    );
    expect(state()).toContain("reader-panel-navigation");
  });
  it("keeps custom button color global and independent of document settings", async () => {
    const changed = vi.fn();
    await mount(
      { readerPlayColorMode: "custom", readerPlayColor: "#55aabb" },
      { updateSettings: changed },
    );
    expect(
      host
        .querySelector(".reader-mobile")
        .style.getPropertyValue("--mobile-reader-accent"),
    ).toBe("#55aabb");
    await click(byText("readerAccentReset"));
    expect(changed).toHaveBeenLastCalledWith({
      mobileReaderAccent: "#eab65f",
      mobileReaderGlowIntensity: 70,
      mobileReaderGlow: true,
    });
    expect(
      changed.mock.calls.flat().some((patch) => "readerPlayColor" in patch),
    ).toBe(false);
  });
  it("persists theme and custom button color for every UI/document language combination", async () => {
    for (const uiLanguage of ["ru", "en", "tr", "ar"])
      for (const readingLanguage of ["ru", "en", "tr", "ar"])
        for (const theme of ["light", "dark"]) {
          await storage.saveSettings({
            ...defaults,
            uiLanguage,
            readingLanguage,
            theme,
            readerPlayColorMode: "custom",
            readerPlayColor: "#55aabb",
          });
          expect(await storage.settings()).toMatchObject({
            uiLanguage,
            readingLanguage,
            theme,
            readerPlayColorMode: "custom",
            readerPlayColor: "#55aabb",
          });
        }
  });
});

describe("Mobile WPM popover", () => {
  it("toggles a shared-speed slider and keeps speed available in settings without +/- buttons", async () => {
    await mount();
    const trigger = host.querySelector(".reader-speed-toggle");
    expect(host.querySelector(".reader-speed-stepper")).toBeNull();
    await click(trigger);
    const slider = host.querySelector(
      '#mobile-speed-popup input[type="range"]',
    );
    expect(slider).toBeTruthy();
    expect(slider.min).toBe("50");
    expect(slider.max).toBe("1000");
    expect(slider.step).toBe("10");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    await click(trigger);
    expect(host.querySelector("#mobile-speed-popup")).toBeNull();
    await click(
      host.querySelector(
        'header button[aria-label="' + t("readingTools") + '"]',
      ),
    );
    expect(
      host.querySelector('aside input[aria-label="' + t("targetWpm") + '"]'),
    ).toBeTruthy();
  });
});

describe("Three targeted Reader UX fixes", () => {
  for (const locale of ["ru", "en", "tr", "ar"])
    it(`switches categories without scroll or settings loss: ${locale}`, async () => {
      const localized = createTranslator(locale);
      document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
      await mount({}, { t: localized });
      const aside = host.querySelector("aside");
      const before = host.querySelector(
        'input[aria-label="' + localized("fontSize") + '"]',
      );
      await act(async () => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        ).set.call(before, "28");
        before.dispatchEvent(new Event("input", { bubbles: true }));
      });
      const scroll = vi.fn();
      aside.scrollIntoView = scroll;
      const tabs = [...aside.querySelectorAll('[role="tab"]')];
      for (const [index, category] of [
        "guide",
        "text",
        "background",
        "reading",
        "appearance",
      ].entries()) {
        await click(tabs[index]);
        expect(tabs[index].getAttribute("aria-selected")).toBe("true");
        expect(
          tabs.filter((tab) => tab.getAttribute("aria-selected") === "true"),
        ).toHaveLength(1);
        expect(
          [
            ...aside.querySelectorAll("[data-settings-category]:not([hidden])"),
          ].every((e) => e.dataset.settingsCategory === category),
        ).toBe(true);
        expect(aside.scrollTop).toBe(0);
      }
      expect(
        host.querySelector('input[aria-label="' + localized("fontSize") + '"]'),
      ).toBe(before);
      expect(before.value).toBe("28");
      expect(scroll).not.toHaveBeenCalled();
      document.documentElement.dir = "ltr";
    });
  it("closes WPM outside but leaves inside pointer events and the speed intact", async () => {
    await mount({ scrollSpeed: 240 });
    const trigger = host.querySelector(".reader-speed-toggle");
    const down = async (el) =>
      act(async () =>
        el.dispatchEvent(new Event("pointerdown", { bubbles: true })),
      );
    await click(trigger);
    const popup = host.querySelector("#mobile-speed-popup");
    await down(popup);
    expect(host.querySelector("#mobile-speed-popup")).toBe(popup);
    await down(trigger);
    await click(trigger);
    expect(host.querySelector("#mobile-speed-popup")).toBeNull();
    await click(trigger);
    await down(host.querySelector(".prompter-caption"));
    expect(host.querySelector("#mobile-speed-popup")).toBeNull();
    expect(trigger.textContent).toBe("240");
    expect(document.activeElement).toBe(trigger);
  });
  it("does not add mobile category containers or popup on desktop", async () => {
    query.matches = false;
    await mount();
    expect(
      host.querySelector('[role="tablist"].reader-settings-categories'),
    ).toBeNull();
    expect(host.querySelector("[data-settings-category]")).toBeNull();
    expect(host.querySelector("#mobile-speed-popup")).toBeNull();
    expect(
      host.querySelector('input[aria-label="' + t("fontSize") + '"]'),
    ).toBeTruthy();
  });
});

describe("Mobile settings outside dismissal", () => {
  it("keeps settings open for inside pointers and closes outside without resetting reading", async () => {
    await mount();
    const surface = host.querySelector(".prompter-text");
    await click(byLabel("readingTools"));
    const aside = host.querySelector("aside");
    const down = async (el) =>
      act(async () =>
        el.dispatchEvent(new Event("pointerdown", { bubbles: true })),
      );
    await down(aside.querySelector('[role="tab"]'));
    expect(aside.hidden).toBe(false);
    await down(aside.querySelector(".reader-range"));
    expect(aside.hidden).toBe(false);
    await down(surface);
    expect(aside.hidden).toBe(true);
    expect(state()).toContain("reader-panel-compact");
    expect(host.querySelector(".prompter-text")).toBe(surface);
    expect(last().wordPosition).toBe(12);
  });
  it("does not dismiss desktop settings on outside pointers", async () => {
    query.matches = false;
    await mount();
    await click(byLabel("readingTools"));
    await act(async () =>
      host
        .querySelector(".prompter-text")
        .dispatchEvent(new Event("pointerdown", { bubbles: true })),
    );
    expect(host.querySelector("aside").hidden).toBe(false);
  });
});

describe("Mobile WPM circles and optional smooth guide", () => {
  it("adjusts target WPM through the existing preferences without seeking", async () => {
    await mount({ scrollSpeed: 230 });
    const summary = host.querySelector(".reader-panel-summary");
    await click(
      summary.querySelector('[aria-label="' + t("readerSpeedUp") + '"]'),
    );
    expect(summary.querySelector(".reader-speed-toggle").textContent).toBe(
      "240",
    );
    await click(
      summary.querySelector('[aria-label="' + t("readerSpeedDown") + '"]'),
    );
    expect(summary.querySelector(".reader-speed-toggle").textContent).toBe(
      "230",
    );
    expect(last().wordPosition).toBe(12);
  });
  it("saves optional guide movement without replacing the existing word-focus preference", async () => {
    await mount({ readingMode: "guided", readingPresentation: "focus" });
    const source = host.querySelector(".prompter-text");
    const rafCount = frames.size;
    await click(byLabel("readingTools"));
    const selector = host.querySelector(
      '[aria-label="' + t("guidedMotion") + '"][role="combobox"]',
    );
    expect(selector).toBeTruthy();
    await click(selector);
    await click(
      [...host.querySelectorAll('[role="option"]')].find(
        (e) => e.textContent === t("guidedMotionSmooth"),
      ),
    );
    await act(async () => new Promise((r) => setTimeout(r, 170)));
    expect(last().readingPreferences.guidedMotion).toBe("smooth");
    expect(last().readingPreferences.readingPresentation).toBe("focus");
    expect(last().wordPosition).toBe(12);
    expect(host.querySelector(".prompter-text")).toBe(source);
    expect(frames.size).toBe(rafCount);
  });
});

describe("Mobile Focus vertical motion", () => {
  for (const smooth of [true, false])
    it(`keeps words unchanged while smoothScroll=${smooth}`, async () => {
      vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(
        function () {
          return 400 + Number(this.dataset.line || 0) * 100;
        },
      );
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(
        48,
      );
      const seek = vi.fn();
      const render = async (position) =>
        act(async () =>
          root.render(
            <FocusView
              body={text.body}
              words={wordRanges(text.body)}
              position={position}
              prefs={{ ...defaults, focusWords: 3, focusWord: true }}
              language="en"
              onSeek={seek}
              t={t}
              smoothScroll={smooth}
            />,
          ),
        );
      await render(0);
      const viewport = host.querySelector(".focus-viewport");
      viewport.scrollTo = vi.fn();
      await render(4);
      expect(host.querySelector(".focus-active-word").dataset.word).toBe("4");
      if (smooth) {
        expect(viewport.scrollTo).toHaveBeenCalledWith({
          top: 372,
          behavior: "smooth",
        });
        await act(async () =>
          viewport.dispatchEvent(new Event("scroll", { bubbles: true })),
        );
        expect(seek).not.toHaveBeenCalled();
        await act(async () =>
          viewport.dispatchEvent(new Event("wheel", { bubbles: true })),
        );
        viewport.scrollTop = 500;
        await act(async () =>
          viewport.dispatchEvent(new Event("scroll", { bubbles: true })),
        );
        expect(seek).toHaveBeenCalled();
      } else {
        expect(viewport.scrollTo).not.toHaveBeenCalled();
        expect(viewport.scrollTop).toBe(372);
      }
    });
});

describe("Mobile Float and independent accent", () => {
  async function live(prefs = {}, localized = t) {
    const changed = vi.fn();
    function Harness() {
      const [settings, setSettings] = React.useState({
        ...defaults,
        readingMode: "standard",
        ...prefs,
      });
      return (
        <Reading
          text={text}
          draft={draft}
          settings={settings}
          t={localized}
          updateSettings={(patch) => {
            changed(patch);
            setSettings((s) => ({ ...s, ...patch }));
          }}
          onSave={(v) => saved.push(v)}
          onNavigateSection={navigation}
        />
      );
    }
    await act(async () => root.render(<Harness />));
    return changed;
  }
  const floatButton = () => host.querySelector(".reader-toolbar-float");
  const openSettings = () =>
    host.querySelector('header button[aria-controls="mobile-reader-tools"]');
  it("switches full/Float/settings/hidden without remounting text or starting playback", async () => {
    const changed = await live();
    const source = host.querySelector(".prompter-text");
    await click(floatButton());
    expect(state()).toContain("reader-panel-float");
    expect(host.querySelector(".reader-float-controller")).toBeTruthy();
    expect(host.querySelector("footer").hasAttribute("inert")).toBe(true);
    expect(host.querySelector(".prompter-text")).toBe(source);
    expect(
      host.querySelector(
        '.reader-float-controller button[aria-label="' + t("resume") + '"]',
      ).disabled,
    ).toBe(false);
    await click(openSettings());
    expect(host.querySelector(".reader-float-controller")).toBeNull();
    expect(host.querySelector("aside").hidden).toBe(false);
    await click(
      host.querySelector('aside button[aria-label="' + t("close") + '"]'),
    );
    expect(state()).toContain("reader-panel-float");
    await click(byLabel("readerFloatClose"));
    expect(state()).toContain("reader-panel-compact");
    await click(byLabel("readerPanelHide"));
    expect(state()).toContain("reader-panel-hidden");
    expect(host.querySelector(".reader-float-controller")).toBeNull();
    await click(host.querySelector(".reader-mobile-restore"));
    expect(state()).toContain("reader-panel-compact");
    expect(changed).toHaveBeenCalledWith({ mobileReaderPanel: "float" });
    await act(async () => [...intervals.values()].forEach((fn) => fn()));
    expect(last().wordPosition).toBe(12);
    expect(last().elapsed).toBe(4000);
  });
  it("keeps the single clock and word position advancing through Float and Hidden", async () => {
    await live({ readingMode: "rsvp", scrollSpeed: 180 });
    await click(byLabel("resume"));
    await frame(100);
    await frame(1000);
    await act(async () => [...intervals.values()].forEach((fn) => fn()));
    const before = last().wordPosition;
    await click(floatButton());
    await frame(1000);
    await act(async () => [...intervals.values()].forEach((fn) => fn()));
    expect(last().wordPosition).toBeGreaterThan(before);
    expect(frames.size).toBe(1);
    expect(intervals.size).toBe(1);
    await click(byLabel("pause"));
    const paused = last().wordPosition;
    await frame(1000);
    expect(last().wordPosition).toBe(paused);
    await click(byLabel("readerFloatClose"));
    await click(byLabel("resume"));
    await click(byLabel("readerPanelHide"));
    await frame(1000);
    await act(async () => [...intervals.values()].forEach((fn) => fn()));
    expect(last().wordPosition).toBeGreaterThan(paused);
  });
  it("opens Float WPM without dragging; outside closes without resetting speed", async () => {
    await live({ mobileReaderPanel: "float", scrollSpeed: 330 });
    const speed = host.querySelector(".reader-float-speed");
    await click(speed);
    expect(host.querySelector("#mobile-speed-popup input").value).toBe("330");
    await act(async () =>
      host
        .querySelector("#mobile-speed-popup")
        .dispatchEvent(new Event("pointerdown", { bubbles: true })),
    );
    expect(host.querySelector("#mobile-speed-popup")).toBeTruthy();
    await act(async () =>
      host
        .querySelector("header")
        .dispatchEvent(new Event("pointerdown", { bubbles: true })),
    );
    expect(host.querySelector("#mobile-speed-popup")).toBeNull();
    expect(speed.textContent).toBe("330");
  });
  it("persists a bounded Float drag only on release and cancels safely", async () => {
    const changed = await live({
      mobileReaderPanel: "float",
      mobileReaderFloatPosition: { x: 0.5, y: 0.5 },
    });
    const area = host.querySelector(".reader-float-area"),
      capsule = host.querySelector(".reader-float-controller");
    area.getBoundingClientRect = () => new DOMRect(0, 0, 350, 700);
    capsule.getBoundingClientRect = () => new DOMRect(0, 0, 200, 50);
    await act(async () => window.dispatchEvent(new Event("resize")));
    const grip = host.querySelector(".reader-float-grip");
    const capture = vi.fn(),
      release = vi.fn();
    grip.setPointerCapture = capture;
    grip.hasPointerCapture = () => true;
    grip.releasePointerCapture = release;
    const pointer = async (type, x, y) =>
      act(async () => {
        const e = new Event(type, { bubbles: true });
        Object.assign(e, {
          pointerId: 4,
          clientX: x,
          clientY: y,
          button: 0,
          isPrimary: true,
        });
        grip.dispatchEvent(e);
      });
    await pointer("pointerdown", 100, 200);
    await pointer("pointermove", 1000, -1000);
    expect(capture).toHaveBeenCalledWith(4);
    expect(capsule.style.left).toBe("150px");
    expect(capsule.style.top).toBe("0px");
    expect(changed).not.toHaveBeenCalled();
    await pointer("pointerup", 1000, -1000);
    expect(changed).toHaveBeenLastCalledWith({
      mobileReaderFloatPosition: { x: 1, y: 0 },
    });
    await pointer("pointerdown", 100, 200);
    await pointer("pointermove", 0, 600);
    await pointer("pointercancel", 0, 600);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(4);
    area.getBoundingClientRect = () => new DOMRect(0, 0, 300, 400);
    await act(async () => window.dispatchEvent(new Event("resize")));
    expect(capsule.style.left).toBe("100px");
    expect(capsule.style.top).toBe("0px");
  });
  for (const lang of ["ru", "en", "tr", "ar"])
    it(`applies all accents and glow controls independently in ${lang}`, async () => {
      const localized = createTranslator(lang);
      document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
      const changed = await live(
        { readerPlayColorMode: "custom", readerPlayColor: "#55aabb" },
        localized,
      );
      await click(openSettings());
      await click(host.querySelector("#reader-tab-appearance"));
      for (const button of host.querySelectorAll(
        ".reader-accent-presets button",
      )) {
        await click(button);
        expect(
          host
            .querySelector(".reader-mobile")
            .style.getPropertyValue("--mobile-reader-accent"),
        ).toBe(button.getAttribute("aria-label"));
        expect(button.getAttribute("aria-pressed")).toBe("true");
      }
      const slider = host.querySelector(
        'input[aria-label="' + localized("readerGlowIntensity") + '"]',
      );
      await act(async () => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        ).set.call(slider, "0");
        slider.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(
        host
          .querySelector(".reader-mobile")
          .style.getPropertyValue("--reader-glow-alpha"),
      ).toBe("0");
      const checkbox = host.querySelector(
        '.reader-mobile-appearance input[type="checkbox"]',
      );
      await click(checkbox);
      expect(changed).toHaveBeenLastCalledWith({ mobileReaderGlow: false });
      expect(
        changed.mock.calls.every(
          ([patch]) =>
            !("readerPlayColor" in patch) &&
            !("background" in patch) &&
            !("uiLanguage" in patch),
        ),
      ).toBe(true);
      expect(host.querySelectorAll('[role="tab"]')).toHaveLength(5);
      document.documentElement.dir = "ltr";
    });
  it("previews custom HEX immediately, rolls back Cancel and applies without starting playback", async () => {
    const changed = await live({ mobileReaderAccent: "#eab65f" });
    await click(openSettings());
    await click(host.querySelector("#reader-tab-appearance"));
    const custom = () =>
      host.querySelector(
        '.reader-mobile-appearance button[aria-label="' +
          t("readerCustomAccent") +
          '"]',
      );
    await click(custom());
    const hex = host.querySelector(
      '.reader-color-dialog input[aria-label="' + t("colorHex") + '"]',
    );
    const enter = async (value) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        ).set.call(hex, value);
        hex.dispatchEvent(new Event("input", { bubbles: true }));
      });
    await enter("#3456ab");
    expect(
      host
        .querySelector(".reader-mobile")
        .style.getPropertyValue("--mobile-reader-accent"),
    ).toBe("#3456ab");
    await click(byText("cancel"));
    expect(
      host
        .querySelector(".reader-mobile")
        .style.getPropertyValue("--mobile-reader-accent"),
    ).toBe("#eab65f");
    await click(custom());
    const input = host.querySelector(
      '.reader-color-dialog input[aria-label="' + t("colorHex") + '"]',
    );
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      ).set.call(input, "#12ab34");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(byText("apply"));
    expect(host.querySelector(".reader-color-dialog")).toBeNull();
    expect(host.querySelector("aside").hidden).toBe(false);
    expect(changed).toHaveBeenLastCalledWith({ mobileReaderAccent: "#12ab34" });
    expect(
      host.querySelector(".reader-mobile-play").getAttribute("aria-label"),
    ).toBe(t("resume"));
  });
  it("restores persisted Float, color and position without autoplay; ignores mobile UI on desktop", async () => {
    const value = {
      ...defaults,
      mobileReaderPanel: "float",
      mobileReaderAccent: "#2266bb",
      mobileReaderGlowIntensity: 45,
      mobileReaderGlow: false,
      mobileReaderFloatPosition: { x: 0.2, y: 0.7 },
    };
    await storage.saveSettings(value);
    const loaded = await storage.settings();
    expect(loaded).toMatchObject(value);
    await live(loaded);
    expect(state()).toContain("reader-panel-float");
    expect(
      host.querySelector(
        '.reader-float-controller button[aria-label="' + t("resume") + '"]',
      ),
    ).toBeTruthy();
    expect(
      host
        .querySelector(".reader-mobile")
        .style.getPropertyValue("--mobile-reader-accent"),
    ).toBe("#2266bb");
    query.matches = false;
    await act(async () =>
      query.addEventListener.mock.calls.find((c) => c[0] === "change")[1](),
    );
    expect(host.querySelector(".reader-float-controller")).toBeNull();
    expect(
      host
        .querySelector(".reader-desktop")
        .style.getPropertyValue("--mobile-reader-accent"),
    ).toBe("");
  });
});
