import { storage } from "./storage";
import { checkAllocation } from "./importConfig";
export async function backupWork(mode, value) {
  if (["parse", "restore"].includes(mode)) checkAllocation(value.size * 6);
  else
    checkAllocation(
      (value.textChunks || []).reduce((n, c) => n + c.content.length * 6, 0),
    );
  if (typeof Worker === "undefined" && mode === "restore") {
    await storage.import(JSON.parse(await value.text()));
    return true;
  }
  if (typeof Worker === "undefined")
    return mode === "parse"
      ? JSON.parse(await value.text())
      : new Blob([JSON.stringify(value)], { type: "application/json" });
  const worker = new Worker(new URL("./backup.worker.js", import.meta.url), {
    type: "module",
  });
  try {
    return await new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) =>
        data.error ? reject(Error(data.error)) : resolve(data.value);
      worker.onerror = () => reject(Error("invalidBackup"));
      worker.postMessage(
        ["parse", "restore"].includes(mode)
          ? { mode, file: value }
          : { mode, value },
      );
    });
  } finally {
    worker.terminate();
  }
}
