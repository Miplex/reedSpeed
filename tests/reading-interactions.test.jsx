// @vitest-environment jsdom
import "fake-indexeddb/auto";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import Reading from "../src/modules/reading/Reading";
import Comprehension from "../src/modules/comprehension/Comprehension";
import { defaults } from "../src/services/storage";
import { translate } from "../src/services/localization";
import { wordRanges } from "../src/core/prompter";
const t = (k) => translate("en", k);
let host, root, now, frames, frameId, fontResolve, saves, globalUpdates;
const source = {
  id: "book",
  title: "Book",
  language: "en",
  body: Array.from({ length: 80 }, (_, i) => `word${i}`).join(" "),
  questions: [],
};
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  now = 1000;
  frames = new Map();
  frameId = 0;
  saves = [];
  globalUpdates = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("requestAnimationFrame", (cb) => {
    frames.set(++frameId, cb);
    return frameId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id) => frames.delete(id));
  vi.stubGlobal("performance", { now: () => now });
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { ready: new Promise((r) => (fontResolve = r)) },
  });
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(400);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function () {
      return new DOMRect(0, 100, 640, 400);
    },
  );
  Object.defineProperty(Range.prototype, "getClientRects", {
    configurable: true,
    value: function () {
      const p = this.startContainer.parentElement.closest("p");
      const viewport = host.querySelector(".prompter-viewport");
      const lead = parseFloat(
        viewport?.style.getPropertyValue("--lead-space") || "152",
      );
      return [
        new DOMRect(
          50,
          100 +
            lead +
            Math.floor(
              (Number(p?.dataset.start || 0) + this.startOffset) / 60,
            ) *
              30 -
            (viewport?.scrollTop || 0),
          40,
          24,
        ),
      ];
    },
  });
  Element.prototype.setPointerCapture = function (id) {
    this.captured = id;
  };
  Element.prototype.hasPointerCapture = function (id) {
    return this.captured === id;
  };
  Element.prototype.releasePointerCapture = function () {
    this.captured = null;
  };
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  delete Range.prototype.getClientRects;
  delete HTMLDialogElement.prototype.showModal;
  delete HTMLDialogElement.prototype.close;
  delete Element.prototype.setPointerCapture;
  delete Element.prototype.hasPointerCapture;
  delete Element.prototype.releasePointerCapture;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});
async function mount(settings = {}, text = source, draft = {}) {
  await act(async () =>
    root.render(
      <Reading
        text={text}
        draft={{
          id: "attempt",
          textId: text.id,
          wordPosition: 12,
          elapsed: 4000,
          ...draft,
        }}
        settings={{ ...defaults, readingMode: "standard", ...settings }}
        updateSettings={(p) => globalUpdates.push(p)}
        t={t}
        onSave={(v) => saves.push(v)}
      />,
    ),
  );
}
async function fonts() {
  await act(async () => {
    fontResolve();
    await Promise.resolve();
  });
}
function button(name) {
  return [...host.querySelectorAll("button")].find(
    (b) =>
      b.getAttribute("aria-label") === name || b.textContent.trim() === name,
  );
}
async function click(name) {
  const b = button(name);
  expect(b).toBeDefined();
  await act(async () => b.click());
}
async function select(label, value) {
  const node = [...host.querySelectorAll("select")].find((s) =>
    s.parentElement.textContent.includes(label),
  );
  expect(node).toBeDefined();
  await act(async () => {
    node.value = value;
    node.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
async function pointer(node, type, id, x, y) {
  const e = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 0,
  });
  Object.defineProperties(e, {
    pointerId: { value: id },
    pointerType: { value: "touch" },
    isPrimary: { value: true },
  });
  await act(async () => node.dispatchEvent(e));
}
describe("Real reader component regressions", () => {
  it("keeps the previous active block node as readable context, then restores it on Previous", async () => {
    await mount({
      readingMode: "block",
      blockVariant: "B",
      blockLines: 2,
      blockHidePrevious: false,
      blockHideFuture: false,
    });
    await fonts();
    const activeBlock = host.querySelector(".block-active"),
      content = activeBlock.textContent;
    await click("Next block");
    expect(host.contains(activeBlock)).toBe(true);
    expect(activeBlock.classList.contains("block-context")).toBe(true);
    expect(activeBlock.textContent).toBe(content);
    expect(activeBlock.getAttribute("aria-hidden")).toBe("true");
    expect(host.querySelectorAll(".block-active")).toHaveLength(1);
    const forwardPosition = saves.at(-1).wordPosition;
    await click("Previous block");
    expect(host.querySelector(".block-active")).toBe(activeBlock);
    expect(saves.at(-1).wordPosition).toBeLessThan(forwardPosition);
  });
  it("keeps legacy A–E IDs, cursor, active time and inactive variant preferences when choosing redesigned cards", async () => {
    await mount({
      readingMode: "block",
      blockVariant: "B",
      blockLines: 7,
      blockGroupSize: 3,
      blockWindowLines: 9,
    });
    await fonts();
    const before = saves.at(-1);
    await click("Reading tools");
    for (const variant of ["C", "D", "E", "A", "B"]) {
      await act(async () => host.querySelector(`.variant-${variant}`).click());
      const saved = saves.at(-1);
      expect(saved.wordPosition).toBeCloseTo(before.wordPosition);
      expect(saved.elapsed).toBe(before.elapsed);
      expect(saved.readingPreferences).toMatchObject({
        blockVariant: variant,
        blockLines: 7,
        blockGroupSize: 3,
        blockWindowLines: 9,
      });
      expect(
        host.querySelector(`.variant-${variant}`).getAttribute("aria-pressed"),
      ).toBe("true");
    }
    expect(globalUpdates).toEqual([]);
  });
  it("shows the same fractional cursor percentage as the persisted library progress", async () => {
    await mount({}, source, { wordPosition: 12.75 });
    await fonts();
    const percent = (12.75 / 80) * 100;
    expect(
      Number(
        host
          .querySelector('[role="progressbar"]')
          .getAttribute("aria-valuenow"),
      ),
    ).toBe(Math.round(percent));
    expect(saves.at(-1).scroll).toBeCloseTo(percent);
    expect(host.querySelector(".prompter-metrics").textContent).toContain(
      "12 / 80",
    );
  });
  it("replay at the end of a chunked document seeks global zero rather than the last window", async () => {
    const seek = vi.fn();
    await act(async () =>
      root.render(
        <Reading
          text={source}
          draft={{ id: "a", wordPosition: 80, elapsed: 4000 }}
          windowInfo={{
            wordStart: 500,
            totalWords: 580,
            lower: 500,
            upper: null,
          }}
          settings={{ ...defaults, readingMode: "block", blockVariant: "E" }}
          onSeekGlobal={seek}
          t={t}
          updateSettings={() => {}}
          onSave={(v) => saves.push(v)}
        />,
      ),
    );
    await fonts();
    await click("Resume reading");
    expect(seek).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ elapsed: 4000 }),
      true,
    );
  });
  it("cancelling a pending launch consumes the authorization and never starts after fonts arrive", async () => {
    const launched = vi.fn(),
      back = vi.fn();
    await act(async () =>
      root.render(
        <Reading
          text={source}
          draft={{ id: "a", wordPosition: 0 }}
          settings={defaults}
          autoStart
          onLaunched={launched}
          onBack={back}
          t={t}
          updateSettings={() => {}}
          onSave={(v) => saves.push(v)}
        />,
      ),
    );
    await click("Library");
    expect(launched).toHaveBeenCalled();
    now += 10000;
    await fonts();
    expect(button("Pause")).toBeUndefined();
    expect(back).toHaveBeenCalledWith(
      expect.objectContaining({ elapsed: 0, wordPosition: 0 }),
    );
  });

  it("touch drag changes only guide presentation/preferences, never progress, position, timer or WPM", async () => {
    await mount({ readingMode: "guided" });
    await fonts();
    const before = saves.at(-1);
    const metrics = host.querySelector(".prompter-metrics").textContent;
    const area = host.querySelector(".prompter-viewport"),
      scroll = area.scrollTop;
    const handle = host.querySelector(".reading-guide-handle"),
      layer = host.querySelector(".reading-guide-layer");
    await pointer(handle, "pointerdown", 1, 20, 252);
    await pointer(layer, "pointermove", 1, 500, 900);
    await pointer(layer, "pointerup", 1, 500, 900);
    expect(
      host.querySelector('[role="slider"]').getAttribute("aria-valuenow"),
    ).toBe("100");
    expect(saves.at(-1).readingPreferences.guidePosition).toBe(100);
    expect(saves.at(-1).wordPosition).toBeCloseTo(before.wordPosition);
    expect(saves.at(-1).scroll).toBe(before.scroll);
    expect(saves.at(-1).elapsed).toBe(before.elapsed);
    expect(area.scrollTop).toBe(scroll);
    expect(host.querySelector(".prompter-metrics").textContent).toBe(metrics);
    expect(document.body.style.userSelect).toBe("");
    expect(globalUpdates).toEqual([]);
  });
  it("does not start a requested playback clock until fonts and measurement are ready", async () => {
    await act(async () =>
      root.render(
        <Reading
          text={source}
          draft={{ id: "a", wordPosition: 0 }}
          settings={defaults}
          autoStart
          t={t}
          updateSettings={() => {}}
          onSave={(v) => saves.push(v)}
        />,
      ),
    );
    now += 10000;
    expect(host.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(button("Pause")).toBeUndefined();
    await fonts();
    expect(button("Pause")).toBeDefined();
    now += 2000;
    await click("Pause");
    expect(saves.at(-1).elapsed).toBe(2000);
  });
  it("keeps paused active time unchanged and resumes the same word index", async () => {
    await mount();
    await fonts();
    const initial = saves.at(-1).wordPosition;
    now += 5000;
    await click("Resume reading");
    now += 1500;
    await click("Pause");
    expect(saves.at(-1).elapsed).toBe(5500);
    now += 30000;
    await click("Reading tools");
    expect(saves.at(-1).wordPosition).toBeCloseTo(initial);
    expect(saves.at(-1).elapsed).toBe(5500);
  });
  it("preserves raw Arabic offsets while toggling Harakat and A–E", async () => {
    const ar = {
      ...source,
      language: "ar",
      body: "أَكَلَ الطِّفْلُ تُفَّاحَةً.\n\nثُمَّ قَرَأَ كِتَابًا جَمِيلًا.",
    };
    await mount(
      { readingMode: "block", blockVariant: "C", arabicHarakat: "without" },
      ar,
      { wordPosition: 3 },
    );
    await fonts();
    expect(host.querySelector(".prompter-text").textContent).toContain(
      "أكل الطفل تفاحة",
    );
    const position = saves.at(-1).wordPosition;
    await click("Reading tools");
    await select("Arabic text", "with");
    expect(host.querySelector(".prompter-text").textContent).toContain("الطِّفْلُ");
    expect(saves.at(-1).wordPosition).toBeCloseTo(position);
    for (const variant of ["A", "B", "C", "D", "E"]) {
      await act(async () => host.querySelector(`.variant-${variant}`).click());
      expect(saves.at(-1).wordPosition).toBeCloseTo(position);
    }
    await select("Arabic text", "without");
    expect(host.querySelector(".prompter-text").textContent).not.toContain(
      "الطِّفْلُ",
    );
    expect(wordRanges(ar.body, "ar").length).toBe(7);
    expect(ar.body).toContain("الطِّفْلُ");
  });
  it("keeps paint-only mask changes separate from all progress state", async () => {
    await mount({ readingMode: "guided" });
    await fonts();
    const before = saves.at(-1);
    const article = host.querySelector("article").innerHTML;
    await click("Reading tools");
    await select("Text display", "maskBelow");
    await select("Mask style", "gradient");
    expect(host.querySelector("article").innerHTML).toBe(article);
    expect(saves.at(-1).wordPosition).toBeCloseTo(before.wordPosition);
    expect(saves.at(-1).elapsed).toBe(before.elapsed);
  });
});
describe("Viewport block navigation and surface interactions", () => {
  for (const [variant, noun] of [
    ["A", "Page"],
    ["B", "Chunk"],
    ["C", "Paragraph"],
  ])
    it(`${variant} navigates and saves real blocks while the shared footer is hidden`, async () => {
      const text = {
        ...source,
        body: Array.from(
          { length: 40 },
          (_, i) => `Heading${i}. Words in paragraph ${i} stay together.`,
        ).join("\n\n"),
      };
      await mount(
        {
          readingMode: "block",
          blockVariant: variant,
          blockLines: 2,
          footerMode: "hidden",
        },
        text,
        { wordPosition: 0 },
      );
      await fonts();
      expect(button("Previous " + noun).disabled).toBe(true);
      const first = host.querySelector(".block-active").textContent;
      await click("Next " + noun);
      const next = saves.at(-1);
      expect(next.wordPosition).toBeGreaterThan(0);
      expect(next.blockPosition.index).toBe(1);
      expect(host.querySelector(".block-active").textContent).not.toBe(first);
      await click("Previous " + noun);
      expect(saves.at(-1).wordPosition).toBe(0);
      expect(host.querySelector(".block-active").textContent).toBe(first);
      await click("Last " + noun);
      expect(button("Next " + noun).disabled).toBe(true);
      expect(button("Last " + noun).disabled).toBe(true);
      await click("First " + noun);
      expect(saves.at(-1).wordPosition).toBe(0);
      expect(saves.at(-1).elapsed).toBe(4000);
    });
  it("keeps the exact word anchor after changing line-group size", async () => {
    await mount({ readingMode: "block", blockVariant: "B", blockLines: 2 });
    await fonts();
    await click("Next Chunk");
    const before = saves.at(-1).wordPosition;
    await click("Reading tools");
    await select("Lines per block", "6");
    expect(saves.at(-1).wordPosition).toBe(before);
  });
  it("saves only surface preferences when changing document colors, without changing the clock/cursor or global settings", async () => {
    await mount();
    await fonts();
    const before = saves.at(-1);
    await click("Reading tools");
    const checkbox = [...host.querySelectorAll("input[type=checkbox]")].find(
      (n) => n.parentElement.textContent.includes("Use document appearance"),
    );
    await act(async () => checkbox.click());
    await select("Reading surface background", "softYellow");
    await select("Reading text color", "dark");
    expect(saves.at(-1)).toMatchObject({
      wordPosition: before.wordPosition,
      elapsed: before.elapsed,
      scroll: before.scroll,
      readingPreferences: {
        readingSurface: "softYellow",
        readingTextMode: "dark",
        surfaceOverride: true,
      },
    });
    expect(globalUpdates).toEqual([]);
  });
  it("anchors a loaded document boundary to the measured block start and immediately saves it", async () => {
    const body =
      "First paragraph.\n\nSecond paragraph is longer.\n\nLast paragraph has several more words.";
    const words = wordRanges(body),
      expected = words.findIndex(
        (w) => w.start >= body.lastIndexOf("\n\n") + 2,
      );
    await act(async () =>
      root.render(
        <Reading
          text={{ ...source, body }}
          draft={{ id: "edge", wordPosition: words.length - 1, elapsed: 4000 }}
          windowInfo={{
            wordStart: 500,
            totalWords: 500 + words.length,
            lower: null,
            upper: null,
          }}
          windowBlockEdge="blockStart"
          settings={{ ...defaults, readingMode: "block", blockVariant: "C" }}
          updateSettings={() => {}}
          t={t}
          onSave={(v) => saves.push(v)}
        />,
      ),
    );
    await fonts();
    expect(saves.at(-1).wordPosition).toBe(expected);
    expect(saves.at(-1).blockPosition.startWord).toBe(500 + expected);
  });
  it("ignores navigation keys in editable controls", async () => {
    await mount({ readingMode: "block", blockVariant: "B", blockLines: 2 });
    await fonts();
    await click("Reading tools");
    const before = saves.at(-1).wordPosition,
      input = host.querySelector("input");
    await act(async () =>
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
      ),
    );
    expect(saves.at(-1).wordPosition).toBe(before);
  });
});
describe("Quiz interactions", () => {
  const quizText = {
    ...source,
    questions: [
      { prompt: "First?", options: ["One", "Two"], correct: 0 },
      { prompt: "Second?", options: ["Three", "Four"], correct: 1 },
    ],
  };
  async function quiz() {
    const complete = vi.fn(),
      back = vi.fn();
    await act(async () =>
      root.render(
        <Comprehension
          text={quizText}
          draft={{
            id: "q",
            textId: "book",
            stage: "quiz",
            wordPosition: 20,
            elapsed: 5000,
          }}
          t={t}
          onSave={(v) => saves.push(v)}
          onComplete={complete}
          onReturn={back}
        />,
      ),
    );
    return { complete, back };
  }
  it("confirms a dirty exit, supports cancellation and preserves reading cursor without completing", async () => {
    const { complete, back } = await quiz();
    await act(async () => host.querySelector(".answer-option").click());
    await click("Close quiz");
    expect(host.querySelector("dialog")).not.toBeNull();
    expect(back).not.toHaveBeenCalled();
    await click("Cancel");
    expect(back).not.toHaveBeenCalled();
    await click("Close quiz");
    await act(async () => host.querySelector("dialog .button.danger").click());
    expect(back).toHaveBeenCalledWith(
      expect.objectContaining({
        stage: "reading",
        wordPosition: 20,
        elapsed: 5000,
        selected: [0],
      }),
    );
    expect(complete).not.toHaveBeenCalled();
  });
  it("restart clears selected answers and question number without deleting completed history", async () => {
    const { complete } = await quiz();
    await act(async () => host.querySelector(".answer-option").click());
    await act(async () => host.querySelector(".quiz-footer button").click());
    expect(host.querySelector("h2").textContent).toBe("Second?");
    await click("Restart quiz");
    expect(host.querySelector("h2").textContent).toBe("First?");
    expect(
      host.querySelectorAll('.answer-option[aria-pressed="true"]').length,
    ).toBe(0);
    expect(saves.at(-1)).toMatchObject({ selected: [], questionIndex: 0 });
    expect(complete).not.toHaveBeenCalled();
  });
});

describe("Desktop Reader redesign", () => {
  it("uses three desktop zones while keeping Target and Actual WPM distinct", async () => {
    await mount({ scrollSpeed: 380 });
    expect(host.querySelector(".reader-desktop")).toBeTruthy();
    expect(host.querySelector(".desktop-reading-summary")).toBeTruthy();
    expect(
      host.querySelector(".desktop-reading-summary strong").textContent,
    ).toBe("—");
    expect(host.querySelector(".prompter-speed output").textContent).toBe(
      "380",
    );
    expect(host.querySelectorAll(".prompter-transport > button")).toHaveLength(
      5,
    );
    expect(
      host.querySelector(".prompter-finish").getAttribute("aria-label"),
    ).toBe(t("finish"));
    expect(host.querySelector(".reader-panel-toolbar")).toBeNull();
  });
  it("keeps detailed/compact/hidden settings in the existing controller", async () => {
    await mount();
    for (const mode of ["expanded", "hidden", "compact"]) {
      await click(t("footer" + mode));
      expect(host.querySelector(".reading-mode").className).toContain(
        "footer-" + mode,
      );
      expect(saves.at(-1).readingPreferences.footerMode).toBe(mode);
      expect(saves.at(-1).wordPosition).toBe(12);
    }
  });
  it("pauses and hands the existing snapshot to Library navigation", async () => {
    const navigate = vi.fn(async () => true);
    await act(async () =>
      root.render(
        <Reading
          text={source}
          draft={{ id: "desktop-navigation", wordPosition: 12, elapsed: 4000 }}
          settings={defaults}
          t={t}
          updateSettings={() => {}}
          onSave={(v) => saves.push(v)}
          onNavigateSection={navigate}
        />,
      ),
    );
    await click(t("library"));
    expect(navigate).toHaveBeenCalledWith(
      "library",
      expect.objectContaining({ wordPosition: 12, elapsed: 4000 }),
    );
    expect(button(t("resume"))).toBeDefined();
  });
  it("uses thumb-only pointer input and unchanged WPM limits/steps", async () => {
    await mount({ scrollSpeed: 180 });
    const wrapper = host.querySelector(".prompter-speed .reader-range");
    const input = wrapper.querySelector("input");
    const pointer = async (type, x) =>
      act(async () => {
        const e = new Event(type, { bubbles: true, cancelable: true });
        Object.assign(e, { clientX: x, clientY: 300, pointerId: 1, button: 0 });
        wrapper.dispatchEvent(e);
      });
    expect([input.min, input.max, input.step]).toEqual(["50", "1000", "10"]);
    await pointer("pointerdown", 500);
    await pointer("pointermove", 600);
    expect(input.value).toBe("180");
    const center = 9 + ((180 - 50) / 950) * 622;
    await pointer("pointerdown", center);
    await pointer("pointermove", center + 100);
    expect(Number(input.value)).toBeGreaterThan(180);
    await pointer("pointercancel", center + 100);
    const value = input.value;
    await pointer("pointermove", 0);
    expect(input.value).toBe(value);
    expect(saves.at(-1).wordPosition).toBe(12);
  });
});


describe("Desktop compact panel follow-up", () => {
  it("restores only playback controls and opens settings exclusively from its button", async () => {
    await mount({footerMode:"hidden"});
    expect(host.querySelector("aside").hidden).toBe(true);
    await click(t("showControls"));
    expect(host.querySelector('.reading-mode').className).toContain("footer-compact");
    expect(host.querySelector("aside").hidden).toBe(true);
    expect(host.querySelector(".chrome-restore")).toBeNull();
    expect(saves.at(-1).wordPosition).toBe(12);
    await click(t("readingTools"));
    expect(host.querySelector("aside").hidden).toBe(false);
  });
});
