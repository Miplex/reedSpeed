// Run with: READSPEED_PLAYWRIGHT_MODULE=/absolute/path/to/playwright-core/index.mjs node qa/presentation-browser.mjs
// Uses the existing Vite dev server and an isolated, ephemeral browser profile.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const dictionaries = Object.fromEntries(
  ["ru", "en", "tr", "ar"].map((locale) => [
    locale,
    JSON.parse(
      readFileSync(
        new URL(`../src/data/translations/${locale}.json`, import.meta.url),
        "utf8",
      ),
    ),
  ]),
);
import { pathToFileURL } from "node:url";
const { chromium } = await import(
  pathToFileURL(process.env.READSPEED_PLAYWRIGHT_MODULE).href
);
const browser = await chromium.launch({
  executablePath:
    process.env.READSPEED_CHROMIUM ||
    "/home/master/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
  headless: true,
  args: ["--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => {
  errors.push(e.message);
  console.log("PAGE ERROR", e.message);
});
page.on("console", (msg) => {
  if (msg.type() === "error") console.log("CONSOLE", msg.text());
});
const passed = [];
const check = async (name, fn) => {
  if (
    process.argv.includes("--localization") &&
    !name.startsWith("Localization:")
  )
    return;
  await fn();
  passed.push(name);
  console.log("PASS", name);
};
const settle = () => page.waitForTimeout(180);
const selectNode = (label) =>
  page
    .locator("label.select-label")
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator("select");
const select = async (label, value) => {
  await selectNode(label).selectOption(value);
  await settle();
};
const range = async (label, value) => {
  await page
    .getByRole("slider", { name: label, exact: true })
    .fill(String(value));
  await settle();
};
const cursor = () => page.evaluate(() => window.latest.wordPosition);
try {
  await page.goto("http://localhost:5173/qa/presentation.html");
  await page
    .waitForSelector(".prompter:not(.reading-initializing)", { timeout: 10000 })
    .catch(async (e) => {
      console.log(
        await page.evaluate(() => ({
          body: document.body.innerText.slice(0, 1500),
          fonts: document.fonts.status,
          viewport: document
            .querySelector(".prompter-viewport")
            ?.getBoundingClientRect()
            .toJSON(),
          words: document.querySelectorAll("p[data-start]").length,
        })),
      );
      throw e;
    });
  await page.getByRole("button", { name: "Reading tools" }).click();
  await check("Book: switching retains exact shared cursor", async () => {
    const before = await cursor();
    await select("Text presentation", "book");
    assert.equal(await cursor(), before);
    await page.waitForSelector(".book-page");
    assert.ok(await page.locator(".book-page").count());
  });
  await check(
    "Book: forward, backward and transport arrows change canonical cursor",
    async () => {
      const a = await page
        .locator(".book-page")
        .first()
        .getAttribute("data-page");
      await page
        .getByRole("button", { name: "Next page", exact: true })
        .click();
      await settle();
      const next = await cursor();
      assert.ok(next > 120);
      assert.ok(
        Number(
          await page.locator(".book-page").first().getAttribute("data-page"),
        ) > Number(a),
      );
      await page
        .getByRole("button", { name: "Previous page", exact: true })
        .click();
      await settle();
      assert.ok((await cursor()) < next);
      await page.keyboard.press("ArrowRight");
      await settle();
      assert.equal(await cursor(), next);
    },
  );
  await check(
    "Book: typography and resize reflow retain exact cursor",
    async () => {
      const before = await cursor();
      const count = await page
        .locator(".presentation-navigation output")
        .textContent();
      await range("Font size", 32);
      await select("Font", "serif");
      assert.equal(await cursor(), before);
      assert.notEqual(
        await page.locator(".presentation-navigation output").textContent(),
        count,
      );
      await page.setViewportSize({ width: 1000, height: 800 });
      await settle();
      assert.equal(await cursor(), before);
    },
  );
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await settle();
  await check(
    "Book: every rendered page fits its measured height",
    async () => {
      for (let i = 0; i < 5; i++) {
        const overflow = await page
          .locator(".book-page")
          .first()
          .evaluate((n) => {
            const p = [...n.querySelectorAll("p")]
              .filter((p) => p.textContent.trim())
              .at(-1);
            const r = document.createRange();
            r.selectNodeContents(p);
            return (
              r.getBoundingClientRect().bottom -
              (n.getBoundingClientRect().bottom -
                parseFloat(getComputedStyle(n).paddingBottom))
            );
          });
        assert.ok(overflow <= 1, `page text overflow ${overflow}`);
        await page
          .getByRole("button", { name: "Next page", exact: true })
          .click();
        await settle();
      }
    },
  );
  await page.getByRole("button", { name: "Reading tools" }).click();
  await settle();
  await check(
    "Book: spread and mobile single page, with no horizontal overflow",
    async () => {
      await page.setViewportSize({ width: 1500, height: 1000 });
      await page.getByLabel("Two pages", { exact: true }).check();
      await settle();
      assert.equal(await page.locator(".book-page").count(), 2);
      const before = await cursor();
      await page.setViewportSize({ width: 390, height: 844 });
      await settle();
      await page.getByRole("button", { name: "Close", exact: true }).click();
      await settle();
      assert.equal(await page.locator(".book-page").count(), 1);
      assert.equal(await cursor(), before);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    },
  );
  await check(
    "Focus: line/word focus, marker, manual line and word seeking",
    async () => {
      await page.setViewportSize({ width: 1280, height: 1000 });
      await page.getByRole("button", { name: "Reading tools" }).click();
      const before = await cursor();
      await select("Text presentation", "focus");
      assert.equal(await cursor(), before);
      assert.equal(await page.locator('[aria-current="true"]').count(), 1);
      const line = await page
        .locator(".focus-active-line")
        .getAttribute("data-line");
      await page
        .getByRole("button", { name: "Next line", exact: true })
        .click();
      await settle();
      assert.ok(
        Number(
          await page.locator(".focus-active-line").getAttribute("data-line"),
        ) > Number(line),
      );
      const target = await page
        .locator(".focus-active-line [data-word]")
        .last()
        .getAttribute("data-word");
      await page.locator(`.focus-active-line [data-word="${target}"]`).click();
      await settle();
      assert.equal(Math.floor(await cursor()), Number(target));
      assert.equal(await page.locator(".focus-marker").count(), 1);
      await range("Active line position (%)", 65);
      const delta = await page.evaluate(() => {
        const a = document
            .querySelector(".focus-active-line")
            .getBoundingClientRect(),
          b = document.querySelector(".focus-band").getBoundingClientRect();
        return Math.abs(a.top + a.height / 2 - b.top - b.height / 2);
      });
      assert.ok(delta < 3, `focus alignment delta ${delta}`);
      const beforeScroll = await cursor();
      await page.locator(".focus-viewport").evaluate((n) => {
        n.scrollTop += 240;
        n.dispatchEvent(new Event("scroll"));
      });
      await settle();
      assert.ok((await cursor()) > beforeScroll);
    },
  );
  await check(
    "Focus: dimming, independent focus toggles and mirror preserve cursor/order",
    async () => {
      const before = await cursor();
      const order = await page
        .locator("[data-word]")
        .evaluateAll((ns) => ns.map((n) => n.dataset.word));
      await page.getByLabel("Mirror horizontally", { exact: true }).check();
      await page.getByLabel("Mirror vertically", { exact: true }).check();
      await settle();
      assert.equal(await cursor(), before);
      assert.deepEqual(
        await page
          .locator("[data-word]")
          .evaluateAll((ns) => ns.map((n) => n.dataset.word)),
        order,
      );
      assert.equal(
        await page
          .locator(".focus-viewport")
          .evaluate((n) => getComputedStyle(n).transform),
        "matrix(-1, 0, 0, -1, 0, 0)",
      );
      await range("Dim previous lines", 0.8);
      await range("Dim following lines", 0.4);
      await page.getByLabel("Highlight active line", { exact: true }).uncheck();
      await page.getByLabel("Highlight active word", { exact: true }).uncheck();
      await page.getByLabel("Position marker", { exact: true }).uncheck();
      await settle();
      assert.equal(
        await page
          .locator('.focus-band, .focus-marker, [aria-current="true"]')
          .count(),
        0,
      );
      assert.equal(await cursor(), before);
    },
  );
  await check(
    "Focus: auto playback advances same cursor, word and marker follow, pause stops",
    async () => {
      await page.getByLabel("Highlight active line", { exact: true }).check();
      await page.getByLabel("Highlight active word", { exact: true }).check();
      await page.getByLabel("Position marker", { exact: true }).check();
      await select("Reading mode", "auto");
      const before = await cursor();
      await page
        .getByRole("button", { name: "Resume reading", exact: true })
        .click();
      await page.waitForTimeout(1800);
      await page.getByRole("button", { name: "Pause", exact: true }).click();
      await settle();
      assert.ok((await cursor()) > before);
      const after = await cursor();
      await page.waitForTimeout(250);
      assert.equal(await cursor(), after);
      assert.equal(
        Number(
          await page.locator('[aria-current="true"]').getAttribute("data-word"),
        ),
        Math.floor(after),
      );
    },
  );
  await check(
    "Mode compatibility: RSVP and all Block A–E retain original displays",
    async () => {
      const before = await cursor();
      await select("Reading mode", "rsvp");
      assert.equal(await page.locator(".focus-view, .book-view").count(), 0);
      assert.equal(await selectNode("Text presentation").isDisabled(), true);
      assert.equal(await cursor(), before);
      await select("Reading mode", "block");
      // Select each existing card by its unchanged variant ID.
      for (const variant of ["A", "B", "C", "D", "E"]) {
        await page.locator(`.block-variant.variant-${variant}`).click();
        await settle();
        assert.equal(await page.locator(".focus-view, .book-view").count(), 0);
      }
      await select("Reading mode", "guided");
      assert.equal(await page.locator(".focus-view").count(), 1);
    },
  );
  await check(
    "Focus: restored preferences/cursor, RTL and 390px viewport",
    async () => {
      const saved = await page.evaluate(() => window.latest);
      await page.evaluate(
        (saved) =>
          window.mountReader({
            key: "restored",
            draft: saved,
            text: {
              language: "ar",
              body: "هذا نص عربي جميل مع علامات، وفواصل. ".repeat(150),
            },
          }),
        saved,
      );
      await settle();
      await page.waitForSelector(".prompter:not(.reading-initializing)");
      assert.equal(await cursor(), saved.wordPosition);
      assert.equal(
        await page.locator(".focus-text").getAttribute("dir"),
        "rtl",
      );
      assert.equal(
        await page
          .locator(".focus-viewport")
          .evaluate((n) => getComputedStyle(n).transform),
        "matrix(-1, 0, 0, -1, 0, 0)",
      );
      await page.setViewportSize({ width: 390, height: 844 });
      await settle();
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await page.screenshot({ path: "/tmp/readspeed-focus-mobile.png" });
    },
  );
  await check("Book: RTL pagination and source integrity", async () => {
    await page.getByRole("button", { name: "Reading tools" }).click();
    await select("Text presentation", "book");
    assert.equal(await page.locator(".book-pages").getAttribute("dir"), "rtl");
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await settle();
    await page.screenshot({ path: "/tmp/readspeed-book-mobile.png" });
  });
  await check(
    "Book: auto playback turns pages with the shared engine",
    async () => {
      await page.setViewportSize({ width: 1280, height: 1000 });
      await page.evaluate(() =>
        window.mountReader({
          key: "book-auto-setup",
          draft: { wordPosition: 0 },
          settings: {
            readingPresentation: "book",
            readingMode: "auto",
            scrollSpeed: 600,
            fontSize: 32,
          },
        }),
      );
      await settle();
      await page.waitForSelector(".book-page");
      const end = Number(
        await page.locator(".book-page").getAttribute("data-end-word"),
      );
      await page.evaluate(
        (end) =>
          window.mountReader({
            key: "book-auto-run",
            draft: { wordPosition: end - 1 },
            autoStart: true,
            settings: {
              readingPresentation: "book",
              readingMode: "auto",
              scrollSpeed: 600,
              fontSize: 32,
            },
          }),
        end,
      );
      await page.waitForTimeout(1300);
      await page.getByRole("button", { name: "Pause", exact: true }).click();
      await settle();
      assert.ok((await cursor()) >= end);
      assert.ok(
        Number(await page.locator(".book-page").getAttribute("data-page")) > 1,
      );
      await page.evaluate(
        () => (document.documentElement.dataset.theme = "dark"),
      );
      await page.screenshot({ path: "/tmp/readspeed-book-desktop-dark.png" });
    },
  );
  await check(
    "Window boundaries: Book and Focus seek without skipping a source word",
    async () => {
      for (const view of ["book", "focus"]) {
        await page.evaluate(
          (view) =>
            window.mountReader({
              key: "boundary-" + view,
              text: {
                body: "one two three four five six seven eight nine ten",
              },
              draft: { wordPosition: 0 },
              windowInfo: { wordStart: 400, pointStart: 0, totalWords: 800 },
              settings: { readingPresentation: view },
            }),
          view,
        );
        await settle();
        await page.waitForSelector(".prompter:not(.reading-initializing)");
        await page
          .getByRole("button", {
            name: view === "book" ? "Previous page" : "Previous line",
            exact: true,
          })
          .click();
        assert.equal(
          await page.evaluate(() => window.boundarySeek.position),
          399,
        );
        await page
          .getByRole("button", {
            name: view === "book" ? "Next page" : "Next line",
            exact: true,
          })
          .click();
        await settle();
        if (view === "focus") {
          await page
            .getByRole("button", { name: "Next line", exact: true })
            .click();
        }
        assert.equal(
          await page.evaluate(() => window.boundarySeek.position),
          410,
        );
      }
    },
  );
  await check(
    "Block A–C: viewport controls, edges, arrows, exact blocks and restore",
    async () => {
      for (const [variant, noun] of [
        ["A", "Page"],
        ["B", "Chunk"],
        ["C", "Paragraph"],
      ]) {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.evaluate(
          (variant) =>
            window.mountReader({
              key: "nav-" + variant,
              draft: { wordPosition: 0 },
              settings: {
                readingMode: "block",
                blockVariant: variant,
                blockLines: 3,
                footerMode: "hidden",
                theme: "light",
              },
            }),
          variant,
        );
        await settle();
        await page.waitForSelector(".block-navigation");
        const nav = page.getByRole("navigation", { name: "Block navigation" });
        const previous = nav.getByRole("button", {
            name: "Previous " + noun,
            exact: true,
          }),
          next = nav.getByRole("button", { name: "Next " + noun, exact: true });
        assert.equal(await previous.isDisabled(), true);
        const original = await page.locator(".block-active").textContent();
        const nextStart = Number(
          await page.locator(".block-active").getAttribute("data-end-word"),
        );
        await next.click();
        await settle();
        assert.equal(await cursor(), nextStart);
        assert.equal(
          Number(
            await page.locator(".block-active").getAttribute("data-start-word"),
          ),
          nextStart,
        );
        assert.notEqual(
          await page.locator(".block-active").textContent(),
          original,
        );
        await page.keyboard.press("ArrowLeft");
        await settle();
        assert.equal(await cursor(), 0);
        await page.keyboard.press("ArrowRight");
        await settle();
        assert.equal(await cursor(), nextStart);
        const save = await page.evaluate(() => window.latest);
        await page.evaluate(
          ({ save, variant }) =>
            window.mountReader({ key: "restored-nav-" + variant, draft: save }),
          { save, variant },
        );
        await settle();
        assert.equal(await cursor(), nextStart);
        await page
          .getByRole("button", { name: "Last " + noun, exact: true })
          .click();
        await settle();
        assert.equal(
          await page
            .getByRole("button", { name: "Next " + noun, exact: true })
            .isDisabled(),
          true,
        );
        assert.equal(
          await page
            .getByRole("button", { name: "Last " + noun, exact: true })
            .isDisabled(),
          true,
        );
        await page
          .getByRole("button", { name: "First " + noun, exact: true })
          .click();
        await settle();
        assert.equal(await cursor(), 0);
        const overlap = await page.evaluate(() => {
          const a = document
              .querySelector(".block-display")
              .getBoundingClientRect(),
            b = document
              .querySelector(".block-navigation")
              .getBoundingClientRect();
          return a.bottom - b.top;
        });
        assert.ok(overlap <= 1);
      }
    },
  );
  await check(
    "Block B: swipes, vertical scroll, disable switch, group reflow and Play after seeking",
    async () => {
      await page.evaluate(() =>
        window.mountReader({
          key: "swipes",
          draft: { wordPosition: 0 },
          settings: {
            readingMode: "block",
            blockVariant: "B",
            blockLines: 3,
            blockAuto: true,
            scrollSpeed: 300,
          },
        }),
      );
      await settle();
      const swipe = async (dx, dy) => {
        await page.locator(".block-display").evaluate(
          (n, { dx, dy }) => {
            const a = new Event("touchstart", { bubbles: true });
            Object.defineProperty(a, "touches", {
              value: [{ clientX: 200, clientY: 200 }],
            });
            n.dispatchEvent(a);
            const b = new Event("touchend", { bubbles: true });
            Object.defineProperty(b, "changedTouches", {
              value: [{ clientX: 200 + dx, clientY: 200 + dy }],
            });
            n.dispatchEvent(b);
          },
          { dx, dy },
        );
        await settle();
      };
      await swipe(-120, 5);
      const next = await cursor();
      assert.ok(next > 0);
      await swipe(5, 200);
      assert.equal(await cursor(), next);
      await swipe(120, 5);
      assert.equal(await cursor(), 0);
      await page.getByRole("button", { name: "Reading tools" }).click();
      await page.getByLabel("Swipe between blocks", { exact: true }).uncheck();
      await page.getByRole("button", { name: "Close", exact: true }).click();
      await swipe(-120, 5);
      assert.equal(await cursor(), 0);
      await page
        .getByRole("button", { name: "Next Chunk", exact: true })
        .click();
      await settle();
      const before = await cursor();
      await page.getByRole("button", { name: "Reading tools" }).click();
      await select("Lines per block", "6");
      assert.equal(await cursor(), before);
      await page.getByRole("button", { name: "Close", exact: true }).click();
      await page
        .getByRole("button", { name: "Resume reading", exact: true })
        .click();
      await page.waitForTimeout(1200);
      await page.getByRole("button", { name: "Pause", exact: true }).click();
      await settle();
      assert.ok((await cursor()) > before);
      await page.getByRole("button", { name: "Restart", exact: true }).click();
      await settle();
      assert.equal(await cursor(), 0);
    },
  );
  await check(
    "Surface: exact yellow, independent viewport, text color, custom color and warning",
    async () => {
      await page.evaluate(() =>
        window.mountReader({
          key: "surface",
          settings: { theme: "dark", readingMode: "block", blockVariant: "A" },
        }),
      );
      await settle();
      await page.getByRole("button", { name: "Reading tools" }).click();
      await settle();
      const chrome = () =>
        page.evaluate(() =>
          Object.fromEntries(
            [
              ".prompter-header",
              ".prompter-settings",
              ".block-variant",
              ".prompter-controls",
              ".prompter",
            ].map((s) => [
              s,
              {
                bg: getComputedStyle(document.querySelector(s)).backgroundColor,
                color: getComputedStyle(document.querySelector(s)).color,
              },
            ]),
          ),
        );
      const beforeChrome = await chrome(),
        before = await cursor();
      const original = await page
        .locator(".prompter-stage")
        .evaluate((n) => getComputedStyle(n).backgroundColor);
      await page.getByLabel("Use document appearance", { exact: true }).check();
      await select("Reading surface background", "softYellow");
      assert.equal(
        await page
          .locator(".prompter-stage")
          .evaluate((n) => getComputedStyle(n).backgroundColor),
        "rgb(255, 249, 221)",
      );
      assert.equal(
        await page
          .locator(".block-display")
          .evaluate((n) => getComputedStyle(n).color),
        "rgb(23, 27, 35)",
      );
      assert.deepEqual(await chrome(), beforeChrome);
      assert.equal(await cursor(), before);
      await select("Reading text color", "light");
      assert.ok(
        await page
          .getByText("Low text/background contrast", { exact: false })
          .count(),
      );
      await page
        .getByRole("button", { name: "Use automatic contrast", exact: true })
        .click();
      await settle();
      await select("Reading surface background", "custom");
      await page
        .getByLabel("Custom background color", { exact: true })
        .fill("#002244");
      await settle();
      assert.equal(
        await page
          .locator(".prompter-stage")
          .evaluate((n) => getComputedStyle(n).backgroundColor),
        "rgb(0, 34, 68)",
      );
      await select("Reading text color", "custom");
      await page
        .getByLabel("Custom text color", { exact: true })
        .fill("#eeeeee");
      await settle();
      assert.equal(
        await page
          .locator(".block-active")
          .evaluate((n) => getComputedStyle(n).color),
        "rgb(238, 238, 238)",
      );
      assert.equal(await cursor(), before);
      assert.deepEqual(await chrome(), beforeChrome);
      await page
        .getByRole("button", { name: "Restore Original", exact: true })
        .click();
      await settle();
      assert.equal(
        await page
          .locator(".prompter-stage")
          .evaluate((n) => getComputedStyle(n).backgroundColor),
        original,
      );
    },
  );
  await check(
    "Surface: global defaults, document priority and global Settings screen",
    async () => {
      await select("Reading surface background", "softYellow");
      await page
        .getByRole("button", { name: "Use as reading default", exact: true })
        .click();
      await settle();
      assert.equal(
        await page.evaluate(() => window.fixtureSettings.readingSurface),
        "softYellow",
      );
      assert.equal(
        await page.evaluate(() => window.fixtureSettings.theme),
        "dark",
      );
      const saved = await page.evaluate(() => window.latest),
        global = await page.evaluate(() => window.fixtureSettings);
      await page.evaluate(
        ({ global }) =>
          window.mountReader({
            key: "inherited",
            settings: { ...global, readingSurface: "sage" },
            draft: {
              readingPreferences: {
                ...window.latest.readingPreferences,
                surfaceOverride: false,
              },
            },
          }),
        { global },
      );
      await settle();
      assert.equal(
        await page
          .locator(".prompter-stage")
          .evaluate((n) => getComputedStyle(n).backgroundColor),
        "rgb(232, 238, 227)",
      );
      await page.evaluate(
        ({ global, saved }) =>
          window.mountReader({
            key: "doc-color-restored",
            settings: { ...global, readingSurface: "night" },
            draft: saved,
          }),
        { global, saved },
      );
      await settle();
      assert.equal(
        await page
          .locator(".prompter-stage")
          .evaluate((n) => getComputedStyle(n).backgroundColor),
        "rgb(255, 249, 221)",
      );
      await page.evaluate(() =>
        window.mountReader({
          key: "settings-screen",
          screen: "settings",
          settings: { theme: "light" },
        }),
      );
      await settle();
      await select("Reading surface background", "softYellow");
      assert.equal(
        await page.evaluate(() => window.fixtureSettings.readingSurface),
        "softYellow",
      );
      await select("Reading surface background", "custom");
      await page
        .getByLabel("Custom background color", { exact: true })
        .fill("#abcdef");
      await settle();
      assert.equal(
        await page
          .locator(".surface-sample")
          .evaluate((n) => getComputedStyle(n).backgroundColor),
        "rgb(171, 205, 239)",
      );
    },
  );
  await check(
    "Surface: every mode/presentation, RTL, mobile and fullscreen",
    async () => {
      const cases = [
        ...["standard", "auto", "guided", "rsvp"].map((mode) => ({
          readingMode: mode,
        })),
        ...["A", "B", "C", "D", "E"].map((v) => ({
          readingMode: "block",
          blockVariant: v,
        })),
        { readingMode: "standard", readingPresentation: "book" },
        { readingMode: "guided", readingPresentation: "focus" },
      ];
      let i = 0;
      for (const c of cases) {
        await page.evaluate(
          ({ c, i }) =>
            window.mountReader({
              key: "surface-mode-" + i,
              text: {
                language: "ar",
                body: "هذا نص عربي طويل مع كلمات وعلامات، وفواصل. ".repeat(100),
              },
              settings: {
                ...c,
                theme: i % 2 ? "dark" : "light",
                readingSurface: "softYellow",
              },
            }),
          { c, i: i++ },
        );
        await settle();
        await page.waitForSelector(".prompter:not(.reading-initializing)");
        assert.equal(
          await page
            .locator(".prompter-stage")
            .evaluate((n) => getComputedStyle(n).backgroundColor),
          "rgb(255, 249, 221)",
        );
        const ink = await page
          .locator(".prompter-reading-surface")
          .evaluate((n) => getComputedStyle(n).color);
        assert.equal(ink, "rgb(23, 27, 35)");
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await settle();
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await page
        .getByRole("button", { name: "Fullscreen", exact: true })
        .click();
      await settle();
      assert.equal(
        await page.evaluate(() => !!document.fullscreenElement),
        true,
      );
      assert.equal(
        await page
          .locator(".prompter-stage")
          .evaluate((n) => getComputedStyle(n).backgroundColor),
        "rgb(255, 249, 221)",
      );
      await page
        .getByRole("button", { name: "Exit fullscreen", exact: true })
        .click();
      await settle();
      await page.screenshot({ path: "/tmp/readspeed-yellow-focus-mobile.png" });
    },
  );
  await check(
    "Localization: live UI language changes preserve document, cursor, settings and content typography",
    async () => {
      await page.setViewportSize({ width: 1280, height: 1000 });
      await page.evaluate(() =>
        window.mountReader({
          key: "live-locale",
          text: { language: "en" },
          settings: {
            uiLanguage: "en",
            readingMode: "block",
            blockVariant: "B",
            blockLines: 6,
          },
          draft: { wordPosition: 120.25 },
        }),
      );
      await settle();
      const before = await page.evaluate(() => ({
        position: window.latest.wordPosition,
        prefs: window.latest.readingPreferences,
        source: document.querySelector(".prompter-text").innerHTML,
        font: getComputedStyle(document.querySelector(".prompter-text"))
          .fontFamily,
      }));
      for (const locale of ["ru", "tr", "ar", "en"]) {
        await page.evaluate(
          (locale) => window.updateFixtureSettings({ uiLanguage: locale }),
          locale,
        );
        await settle();
        assert.equal(await page.getAttribute("html", "lang"), locale);
        assert.equal(
          await page.getAttribute("html", "dir"),
          locale === "ar" ? "rtl" : "ltr",
        );
        assert.equal(await cursor(), before.position);
        assert.deepEqual(
          await page.evaluate(() => window.latest.readingPreferences),
          before.prefs,
        );
        assert.equal(
          await page.locator(".prompter-text").innerHTML(),
          before.source,
        );
        assert.equal(
          await page
            .locator(".prompter-text")
            .evaluate((n) => getComputedStyle(n).direction),
          "ltr",
        );
        assert.equal(
          await page
            .locator(".prompter-text")
            .evaluate((n) => getComputedStyle(n).fontFamily),
          before.font,
        );
        await page
          .getByRole("button", {
            name: dictionaries[locale].readingTools,
            exact: true,
          })
          .click();
        await settle();
        const mode = page
          .locator("label.select-label")
          .filter({
            has: page.getByText(dictionaries[locale].readingMode, {
              exact: true,
            }),
          })
          .locator("select");
        assert.equal(
          await mode.locator('option[value="block"]').textContent(),
          dictionaries[locale].blockReading,
        );
        assert.equal(
          await page.locator(".variant-B strong").textContent(),
          dictionaries[locale].blockB,
        );
        const nav = page.locator(".block-navigation");
        assert.equal(
          await nav.getAttribute("aria-label"),
          dictionaries[locale].blockNavigation,
        );
        const icon = nav.locator(".directional-icon").first();
        assert.equal(
          await icon.evaluate((n) => getComputedStyle(n).transform),
          locale === "ar" ? "matrix(-1, 0, 0, 1, 0, 0)" : "none",
        );
        await page
          .getByRole("button", {
            name: dictionaries[locale].close,
            exact: true,
          })
          .click();
      }
    },
  );
  await check(
    "Localization: all UI/content direction combinations and Book/Focus remain independent",
    async () => {
      for (const locale of ["ru", "en", "tr", "ar"])
        for (const language of ["en", "ar"])
          for (const view of ["book", "focus"]) {
            await page.evaluate(
              ({ locale, language, view }) =>
                window.mountReader({
                  key: [locale, language, view].join("-"),
                  locale,
                  text: {
                    language,
                    body:
                      language === "ar"
                        ? "هذا نص عربي أصلي مع كلمات واضحة. ".repeat(60)
                        : "An original English text with clear words. ".repeat(
                            60,
                          ),
                  },
                  settings: {
                    readingMode: "guided",
                    readingPresentation: view,
                  },
                  draft: { wordPosition: 12.25 },
                }),
              { locale, language, view },
            );
            await settle();
            assert.equal(
              await page.getAttribute("html", "dir"),
              locale === "ar" ? "rtl" : "ltr",
            );
            const contentNode = page.locator(
              view === "book" ? ".book-pages" : ".focus-text",
            );
            assert.equal(
              await contentNode.evaluate((n) => getComputedStyle(n).direction),
              language === "ar" ? "rtl" : "ltr",
            );
            const nav = page.locator(".presentation-navigation");
            assert.equal(
              await nav.evaluate((n) => getComputedStyle(n).direction),
              locale === "ar" ? "rtl" : "ltr",
            );
            assert.equal(await cursor(), 12.25);
          }
      await page.setViewportSize({ width: 390, height: 844 });
      await settle();
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      const focusDelta = await page.evaluate(() => {
        const a = document
            .querySelector(".focus-active-line")
            .getBoundingClientRect(),
          b = document.querySelector(".focus-band").getBoundingClientRect();
        return Math.abs(a.top + a.height / 2 - b.top - b.height / 2);
      });
      assert.ok(focusDelta < 3, `RTL mobile focus alignment ${focusDelta}`);
      await page.screenshot({ path: "/tmp/readspeed-arabic-focus.png" });
    },
  );
  await check(
    "Localization: real App settings, library menus, dialogs, import and persisted Arabic UI",
    async () => {
      const app = await browser.newPage({
        viewport: { width: 1280, height: 1000 },
      });
      app.on("pageerror", (e) => errors.push(e.message));
      try {
        await app.goto("http://localhost:5173/#settings");
        await app.waitForSelector(".settings-card");
        const choose = async (label, value) => {
          await app
            .locator("label.select-label")
            .filter({ has: app.getByText(label, { exact: true }) })
            .locator("select")
            .selectOption(value);
          await app.waitForTimeout(200);
        };
        const before = await app.evaluate(async () => {
          const { storage } = await import("/src/services/storage.js");
          return await storage.settings();
        });
        await choose(dictionaries.ru.uiLanguage, "ar");
        assert.equal(await app.getAttribute("html", "lang"), "ar");
        assert.equal(await app.getAttribute("html", "dir"), "rtl");
        const after = await app.evaluate(async () => {
          const { storage } = await import("/src/services/storage.js");
          return await storage.settings();
        });
        assert.deepEqual({ ...after, uiLanguage: before.uiLanguage }, before);
        assert.equal(await app.title(), dictionaries.ar.appTitle);
        await app.reload();
        await app.waitForSelector(".settings-card");
        assert.equal(await app.getAttribute("html", "lang"), "ar");
        await app.goto("http://localhost:5173/#library");
        await app.waitForSelector(".library-toolbar");
        await choose(dictionaries.ar.readingLanguage, "en");
        await app.locator(".library-actions summary").first().click();
        assert.ok(
          await app
            .getByRole("button", {
              name: dictionaries.ar.addFavorite,
              exact: true,
            })
            .count(),
        );
        await app.locator(".library-actions summary").first().click();
        await app.locator('.text-card:has(h3[lang="en"])').first().click();
        await app.waitForSelector("dialog[open]");
        assert.equal(
          await app
            .locator("dialog")
            .evaluate((n) => getComputedStyle(n).direction),
          "rtl",
        );
        assert.equal(
          await app
            .locator('.preview-title[lang="en"]')
            .evaluate((n) => getComputedStyle(n).direction),
          "ltr",
        );
        await app
          .getByRole("button", { name: dictionaries.ar.close, exact: true })
          .click();
        await app.locator('input[type="file"]').setInputFiles({
          name: "English-example.txt",
          mimeType: "text/plain",
          buffer: Buffer.from(
            "An original imported English document. It must keep its own language and text. ".repeat(
              15,
            ),
          ),
        });
        await app
          .getByRole("button", {
            name: dictionaries.ar.saveWithoutQuestions,
            exact: true,
          })
          .waitFor({ state: "visible" });
        assert.ok(
          (await app.locator("dialog").innerText()).includes(
            dictionaries.ar.importChoiceSub,
          ),
        );
        assert.ok(
          (await app.locator("dialog .import-progress").innerText()).includes(
            dictionaries.ar.megabytes,
          ),
        );
        assert.equal(
          await app.locator('dialog h3[lang="en"]').textContent(),
          "English-example",
        );
        await app
          .getByRole("button", {
            name: dictionaries.ar.saveWithoutQuestions,
            exact: true,
          })
          .click();
        await app.waitForTimeout(350);
        const imported = await app.evaluate(async () => {
          const { storage } = await import("/src/services/storage.js");
          return (await storage.db.texts.toArray()).find(
            (t) => t.title === "English-example",
          );
        });
        assert.equal(imported.language, "en");
        assert.ok(
          (await app.locator(".toast").innerText()).includes(
            dictionaries.ar.imported,
          ),
        );

        await app
          .getByRole("button", { name: dictionaries.ar.start, exact: true })
          .click();
        await app.waitForSelector(".prompter:not(.reading-initializing)");
        const pause = app.getByRole("button", {
          name: dictionaries.ar.pause,
          exact: true,
        });
        if (await pause.isVisible()) await pause.click();
        await app.waitForTimeout(150);
        await app
          .getByRole("button", {
            name: dictionaries.ar.readingTools,
            exact: true,
          })
          .click();
        assert.equal(
          await app
            .locator('.prompter-text[lang="en"]')
            .evaluate((n) => getComputedStyle(n).direction),
          "ltr",
        );
        const draft = await app.evaluate(async () => {
          const { storage } = await import("/src/services/storage.js");
          return await storage.draft();
        });
        await app
          .getByRole("button", { name: dictionaries.ar.back, exact: true })
          .click();
        await app.waitForTimeout(200);
        await app.goto("http://localhost:5173/#settings");
        await app.waitForSelector(".settings-card");
        await choose(dictionaries.ar.uiLanguage, "tr");
        const retained = await app.evaluate(async () => {
          const { storage } = await import("/src/services/storage.js");
          return await storage.draft();
        });
        assert.equal(retained.wordPosition, draft.wordPosition);
        assert.deepEqual(retained.readingPreferences, draft.readingPreferences);
        await choose(dictionaries.tr.uiLanguage, "ar");
        await app.setViewportSize({ width: 390, height: 844 });
        await app.waitForTimeout(200);
        assert.ok(
          await app.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        await app
          .getByRole("button", { name: dictionaries.ar.clear, exact: true })
          .click();
        assert.equal(
          await app.locator("dialog h2").textContent(),
          dictionaries.ar.confirmTitle,
        );
        await app
          .getByRole("button", { name: dictionaries.ar.cancel, exact: true })
          .click();
        await app
          .getByRole("button", { name: dictionaries.ar.clear, exact: true })
          .click();
        await app
          .getByRole("dialog")
          .getByRole("button", { name: dictionaries.ar.clear, exact: true })
          .click();
        await app
          .getByText(dictionaries.ar.cleared, { exact: true })
          .waitFor({ state: "visible" });
        const toast = await app.locator(".toast").last().boundingBox();
        assert.ok(
          toast.x >= 0 &&
            toast.x + toast.width <= 390 &&
            Math.abs(toast.x + toast.width / 2 - 195) < 2,
          `RTL toast bounds ${JSON.stringify(toast)}`,
        );
        await app.screenshot({
          path: "/tmp/readspeed-arabic-settings.png",
          fullPage: true,
        });
      } finally {
        await app.close();
      }
    },
  );
  await check(
    "Localization: existing form errors follow live locale changes without resetting inputs",
    async () => {
      await page.setViewportSize({ width: 1280, height: 1000 });
      await page.evaluate(() =>
        window.mountReader({
          key: "goal-error-locale",
          screen: "goalEditor",
          locale: "ar",
        }),
      );
      await settle();
      await page
        .getByRole("button", { name: dictionaries.ar.save, exact: true })
        .click();
      await settle();
      assert.equal(
        await page.locator('[role="alert"]').textContent(),
        dictionaries.ar.invalidGoal,
      );
      const target = await page.locator('input[type="number"]').inputValue();
      await page.evaluate(() =>
        window.updateFixtureSettings({ uiLanguage: "ru" }),
      );
      await settle();
      assert.equal(
        await page.locator('[role="alert"]').textContent(),
        dictionaries.ru.invalidGoal,
      );
      assert.equal(
        await page.locator('input[type="number"]').inputValue(),
        target,
      );
      await page
        .getByRole("button", { name: dictionaries.ru.close, exact: true })
        .click();
    },
  );
  await check(
    "Localization: header language picker persists and works on mobile without changing reading preferences",
    async () => {
      const app = await browser.newPage({
        viewport: { width: 1280, height: 900 },
      });
      try {
        await app.goto("http://localhost:5173/#dashboard");
        const picker = app.locator(".interface-language-select");
        await picker.waitFor();
        const before = await app.evaluate(async () => {
          const { storage } = await import("/src/services/storage.js");
          return await storage.settings();
        });
        for (const locale of ["en", "tr", "ar", "ru"]) {
          await picker.selectOption(locale);
          await app.waitForTimeout(150);
          assert.equal(await app.getAttribute("html", "lang"), locale);
          assert.equal(
            await app.getAttribute("html", "dir"),
            locale === "ar" ? "rtl" : "ltr",
          );
        }
        await picker.selectOption("ar");
        await app.waitForTimeout(200);
        await app.reload();
        await picker.waitFor();
        assert.equal(await picker.inputValue(), "ar");
        const after = await app.evaluate(async () => {
          const { storage } = await import("/src/services/storage.js");
          return await storage.settings();
        });
        assert.deepEqual({ ...after, uiLanguage: before.uiLanguage }, before);
        for (const width of [360, 390]) {
          await app.setViewportSize({ width, height: 844 });
          await app.waitForTimeout(150);
          assert.ok(await picker.isVisible());
          assert.ok(
            await app.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          );
        }
      } finally {
        await app.close();
      }
    },
  );
  await check(
    "Localization: optional smooth Focus highlight follows words and preserves instant mode",
    async () => {
      await page.setViewportSize({ width: 1280, height: 1000 });
      for (const language of ["en", "ar"]) {
        await page.evaluate(
          (language) =>
            window.mountReader({
              key: "smooth-" + language,
              text: {
                language,
                body:
                  language === "ar"
                    ? "هذا نص عربي واضح للقراءة مع كلمات كثيرة. ".repeat(40)
                    : "First second third fourth fifth sixth seventh eighth. ".repeat(
                        40,
                      ),
              },
              draft: { wordPosition: 0 },
              settings: {
                readingMode: "standard",
                readingPresentation: "focus",
                focusWordTransition: "smooth",
              },
            }),
          language,
        );
        await settle();
        await page.waitForSelector(".focus-word-highlight");
        const word = page.locator('[data-word="1"]');
        await word.click();
        await page.waitForTimeout(200);
        const state = await page.evaluate(() => {
          const a = document
              .querySelector(".focus-word-highlight")
              .getBoundingClientRect(),
            b = document
              .querySelector('[aria-current="true"]')
              .getBoundingClientRect();
          return {
            dx: Math.abs(a.left - b.left),
            dy: Math.abs(a.top - b.top),
            duration: getComputedStyle(
              document.querySelector(".focus-word-highlight"),
            ).transitionDuration,
            cursor: window.latest.wordPosition,
          };
        });
        assert.ok(state.dx < 2 && state.dy < 2, JSON.stringify(state));
        assert.ok(state.cursor >= 1 && state.cursor < 2);
        assert.notEqual(state.duration, "0s");
        await page
          .getByRole("button", { name: "Reading tools", exact: true })
          .click();
        await select("Word transition", "instant");
        assert.equal(await page.locator(".focus-word-highlight").count(), 0);
        assert.equal(await page.locator(".focus-active-word").count(), 1);
        assert.ok(Math.abs((await cursor()) - state.cursor) < 1e-8);
      }
    },
  );
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ passed: passed.length, errors }, null, 2));
} finally {
  await browser.close();
}
