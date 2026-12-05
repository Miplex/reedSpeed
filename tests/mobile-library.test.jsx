// @vitest-environment jsdom
import "fake-indexeddb/auto";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import Library from "../src/modules/library/Library";
import { createTranslator } from "../src/services/localization";
import catalog from "../src/data/texts/catalog";
import { Modal } from "../src/components/ui";

let host, root, props;
const t = createTranslator("en");
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  HTMLDialogElement.prototype.showModal ??= function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function () {
    this.removeAttribute("open");
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  props = {
    t,
    texts: catalog,
    settings: { readingLanguage: "ru", uiLanguage: "en" },
    onOpen: vi.fn(),
    onImport: vi.fn(),
    onToggleFavorite: vi.fn(),
    resume: vi.fn(),
    draft: { textId: catalog[0].id, scroll: 42 },
    textStates: [{ id: catalog[0].id, favorite: true, progress: 42 }],
  };
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  host.remove();
});
const mount = async () => act(async () => root.render(<Library {...props} />));
const click = async (element) => act(async () => element.click());
const button = (selector, text) =>
  [...host.querySelectorAll(selector)].find((el) => el.textContent === text);
async function select(element, value) {
  await act(async () => {
    element.value = value;
    element.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
async function search(value) {
  const el = host.querySelector(".mobile-library-search input");
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    ).set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("Mobile Library reuses existing document state and actions", () => {
  it("shares filters and search with the desktop controls, including reset", async () => {
    await mount();
    const mobile = host.querySelectorAll(".mobile-filter-fields select");
    await select(mobile[0], "en");
    expect(host.querySelector(".library-toolbar select").value).toBe("en");
    expect(host.querySelectorAll(".library-grid .text-card")).toHaveLength(1);
    expect(host.querySelector(".library-grid h3").textContent).toBe(
      catalog[1].title,
    );
    await search("no matching text");
    expect(host.querySelector(".library-toolbar input").value).toBe(
      "no matching text",
    );
    expect(host.querySelector(".library-grid")).toBeNull();
    await click(button(".mobile-filter-fields button", t("reset")));
    expect(host.querySelectorAll(".library-grid .text-card")).toHaveLength(4);
    expect(host.querySelector(".mobile-library-search input").value).toBe("");
  });

  it("resumes the current draft through the existing callback without opening another document", async () => {
    await mount();
    const current = host.querySelector(".mobile-current-document");
    expect(current.textContent).toContain(catalog[0].title);
    expect(
      current
        .querySelector('[role="progressbar"]')
        .getAttribute("aria-valuenow"),
    ).toBe("42");
    await click(current);
    expect(props.resume).toHaveBeenCalledTimes(1);
    expect(props.onOpen).not.toHaveBeenCalled();
  });

  it("never advertises a missing draft document or one outside the selected language", async () => {
    props.draft = { textId: "deleted", scroll: 50 };
    await mount();
    expect(host.querySelector(".mobile-current-document")).toBeNull();
    props.draft = { textId: catalog[1].id, scroll: 50 };
    await mount();
    expect(host.querySelector(".mobile-current-document")).toBeNull();
  });

  it("keeps favorites, bookmarks and completed recent distinct from an active draft", async () => {
    await mount();
    await click(button(".mobile-library-collections button", t("favorites")));
    expect(host.querySelectorAll(".library-grid .text-card")).toHaveLength(1);
    expect(host.querySelector(".mobile-current-document")).toBeNull();
    await click(
      button(".mobile-library-collections button", t("recentCollection")),
    );
    expect(host.querySelector(".library-grid")).toBeNull();
    await click(button(".mobile-library-collections button", t("bookmarks")));
    expect(host.querySelector(".library-grid")).toBeNull();
  });

  it("closes the filter panel and returns keyboard focus to its trigger", async () => {
    await mount();
    const details = host.querySelector(".mobile-library-filters");
    details.open = true;
    await click(button(".mobile-filter-fields button", t("close")));
    expect(details.open).toBe(false);
    expect(document.activeElement).toBe(details.querySelector("summary"));
  });

  it("opens a library document through the original preview action", async () => {
    await mount();
    await click(host.querySelector(".library-grid .text-card"));
    expect(props.onOpen).toHaveBeenCalledWith(catalog[0]);
    expect(props.resume).not.toHaveBeenCalled();
  });

  it("offers import rather than filter reset for a genuinely empty library", async () => {
    props.texts = [];
    await mount();
    expect(host.querySelector(".empty-state").textContent).toContain(
      t("emptyLibrary"),
    );
    expect(host.querySelector(".mobile-current-document")).toBeNull();
    const chooser = vi.spyOn(host.querySelector('input[type="file"]'), "click");
    await click(host.querySelector(".empty-state button"));
    expect(chooser).toHaveBeenCalledTimes(1);
    expect(props.onImport).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    "restores document-dialog focus only at mobile width: %s",
    async (mobile) => {
      vi.stubGlobal("matchMedia", () => ({ matches: mobile }));
      vi.spyOn(HTMLDialogElement.prototype, "showModal").mockImplementation(
        function () {
          this.setAttribute("open", "");
          this.querySelector("button").focus();
        },
      );
      vi.spyOn(HTMLDialogElement.prototype, "close").mockImplementation(
        function () {
          this.removeAttribute("open");
        },
      );
      const opener = document.createElement("button");
      document.body.append(opener);
      opener.focus();
      const focus = vi.spyOn(opener, "focus");
      try {
        await act(async () =>
          root.render(
            <Modal
              title="Document"
              closeLabel="Close"
              className="document-dialog"
              onClose={() => {}}
            >
              Content
            </Modal>,
          ),
        );
        await act(async () => root.render(null));
        expect(focus.mock.calls.length).toBe(mobile ? 1 : 0);
        if (mobile) expect(document.activeElement).toBe(opener);
      } finally {
        opener.remove();
      }
    },
  );

  it.each([true, false])(
    "keeps one action panel open only on mobile: %s",
    async (mobile) => {
      vi.stubGlobal("matchMedia", () => ({ matches: mobile }));
      props.settings.readingLanguage = "";
      await mount();
      const menus = host.querySelectorAll(".library-actions details");
      for (const menu of [menus[0], menus[1]]) {
        await act(async () => {
          menu.open = true;
          menu.dispatchEvent(new Event("toggle"));
        });
      }
      expect(menus[0].open).toBe(!mobile);
      expect(menus[1].open).toBe(true);
    },
  );

  it("dismisses a mobile action panel and returns focus to the document menu", async () => {
    await mount();
    const menu = host.querySelector(".library-actions details");
    menu.open = true;
    await click(menu.querySelector(".mobile-library-menu-close"));
    expect(menu.open).toBe(false);
    expect(document.activeElement).toBe(menu.querySelector("summary"));
  });
});
