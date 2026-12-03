import { describe, it, expect, vi } from "vitest";
import vm from "node:vm";
import { serviceWorkerSource } from "../src/services/offline";
function worker() {
  const events = {};
  const cached = new Map([
    ["/index.html", "<main>ReadSpeed</main>"],
    ["/assets/app.js", "app-code"],
    ["/assets/app.css", "app-style"],
  ]);
  const match = vi.fn(async (path, options) =>
    options.ignoreVary ? cached.get(path) : undefined,
  );
  const addAll = vi.fn(async () => {}),
    deleted = [];
  const context = {
    URL,
    self: {
      location: { origin: "https://readspeed.test" },
      clients: { claim: vi.fn() },
      addEventListener: (name, fn) => (events[name] = fn),
    },
    caches: {
      open: async () => ({ match, addAll }),
      keys: async () => ["readspeed-old", "readspeed-v1", "other-app"],
      delete: async (key) => deleted.push(key),
    },
    fetch: vi.fn(async () => {
      throw Error("offline");
    }),
  };
  vm.runInNewContext(serviceWorkerSource("v1", [...cached.keys()]), context);
  const request = async (path, mode = "cors", method = "GET") => {
    let result;
    events.fetch({
      request: {
        url: new URL(path, "https://readspeed.test").href,
        mode,
        method,
      },
      respondWith: (p) => (result = p),
    });
    return result === undefined ? undefined : await result;
  };
  return { events, context, request, addAll, deleted, match };
}
describe("Production offline worker", () => {
  it("keeps HTML and lazy chunks on the active version while an update waits", async () => {
    const w = worker();
    w.context.fetch.mockResolvedValue("<main>new-version HTML</main>");
    expect(await w.request("/", "navigate")).toBe("<main>ReadSpeed</main>");
    expect(await w.request("/assets/app.js")).toBe("app-code");
    expect(serviceWorkerSource("v1", [])).not.toContain("skipWaiting()");
  });

  it("precaches all build resources and only removes obsolete app caches", async () => {
    const w = worker();
    await new Promise((resolve) =>
      w.events.install({ waitUntil: (p) => p.then(resolve) }),
    );
    expect(w.addAll).toHaveBeenCalledWith([
      "/index.html",
      "/assets/app.js",
      "/assets/app.css",
    ]);
    await new Promise((resolve) =>
      w.events.activate({ waitUntil: (p) => p.then(resolve) }),
    );
    expect(w.deleted).toEqual(["readspeed-old"]);
  });
  it("serves navigation and static resources offline despite Vary headers", async () => {
    const w = worker();
    expect(await w.request("/", "navigate")).toContain("ReadSpeed");
    expect(await w.request("/assets/app.js")).toBe("app-code");
    expect(await w.request("/assets/app.css")).toBe("app-style");
    expect(w.context.fetch).not.toHaveBeenCalled();
  });
  it("falls back to network if the shell cache was evicted", async () => {
    const w = worker();
    w.match.mockResolvedValueOnce(undefined);
    w.context.fetch.mockResolvedValueOnce("online shell");
    expect(await w.request("/", "navigate")).toBe("online shell");
  });
  it("keeps the active cache intact when installing a new manifest fails", async () => {
    const w = worker();
    w.addAll.mockRejectedValueOnce(Error("failed resource"));
    let pending;
    w.events.install({ waitUntil: (p) => (pending = p) });
    await expect(pending).rejects.toThrow("failed resource");
    expect(w.deleted).toEqual([]);
  });
  it("does not intercept external resources, writes or arbitrary paths", async () => {
    const w = worker();
    expect(await w.request("https://other.test/file.js")).toBeUndefined();
    expect(await w.request("/assets/app.js", "cors", "POST")).toBeUndefined();
    expect(await w.request("/unknown.json")).toBeUndefined();
  });
});
