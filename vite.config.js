import { defineConfig } from "vite";
import { serviceWorkerSource } from "./src/services/offline.js";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
export default defineConfig({
  plugins: [
    {
      name: "offline-precache",
      closeBundle() {
        if (!fs.existsSync("dist/index.html")) return;
        const walk = (dir) =>
          fs
            .readdirSync(dir, { withFileTypes: true })
            .flatMap((e) =>
              e.isDirectory()
                ? walk(path.join(dir, e.name))
                : [path.join(dir, e.name)],
            );
        const files = walk("dist")
          .filter((p) => !p.endsWith("/sw.js"))
          .sort();
        const hash = createHash("sha256").update(
          serviceWorkerSource.toString(),
        );
        for (const file of files)
          hash
            .update(file)
            .update("\0")
            .update(fs.readFileSync(file))
            .update("\0");
        const version = hash.digest("hex").slice(0, 12);
        const urls = files.map((p) => "/" + p.replace(/^dist\//, ""));
        fs.writeFileSync("dist/sw.js", serviceWorkerSource(version, urls));
      },
    },
  ],
  test: { environment: "node" },
  build: {
    rollupOptions: {
      output: { manualChunks: { charts: ["chart.js"], database: ["dexie"] } },
    },
  },
});
