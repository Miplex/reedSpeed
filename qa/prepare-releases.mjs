// Instrument disposable copies only. Production dist and application data are untouched.
import fs from "node:fs";
import path from "node:path";
import { serviceWorkerSource } from "../src/services/offline.js";
const base = process.argv[2] || "/tmp/readspeed-phase6";
function walk(dir, root = dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory()
        ? walk(path.join(dir, e.name), root)
        : [
            "/" +
              path
                .relative(root, path.join(dir, e.name))
                .replaceAll(path.sep, "/"),
          ],
    );
}
for (const release of ["A", "B"]) {
  const dest = path.join(base, `release-${release.toLowerCase()}`);
  fs.mkdirSync(dest, { recursive: true });
  fs.cpSync("dist", dest, { recursive: true });
  const html = path.join(dest, "index.html");
  fs.writeFileSync(
    html,
    fs.readFileSync(html, "utf8").replace(
      "</body>",
      `
  <aside style="position:fixed;bottom:0;right:0;z-index:99999;background:#fff;color:#111;font:12px monospace;padding:4px;border:1px solid">
    QA release <b id="qa-release">${release}</b>
    <button id="qa-update">Check update</button><output id="qa-sw">Loading SW state</output>
  </aside>
  <script>
    document.querySelector('#qa-update').onclick = async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration) await registration.update();
    };
    setInterval(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      document.querySelector('#qa-sw').textContent = JSON.stringify({
        controlled: !!navigator.serviceWorker.controller,
        active: registration?.active?.state,
        waiting: registration?.waiting?.state,
        caches: await caches.keys()
      });
    }, 500);
  </script></body>`,
    ),
  );
  const urls = walk(dest)
    .filter((p) => p !== "/sw.js")
    .sort();
  fs.writeFileSync(
    path.join(dest, "sw.js"),
    serviceWorkerSource(`qa-${release.toLowerCase()}`, urls),
  );
  console.log(`${release}: ${dest}, ${urls.length} precached files`);
}
