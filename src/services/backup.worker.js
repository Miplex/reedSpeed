import { storage } from "./storage";
import { resourceError } from "./importConfig";
self.onmessage = async ({ data }) => {
  try {
    if (data.mode === "restore") {
      await storage.import(JSON.parse(await data.file.text()));
      self.postMessage({ value: true });
    } else if (data.mode === "parse")
      self.postMessage({ value: JSON.parse(await data.file.text()) });
    else
      self.postMessage({
        value: new Blob([JSON.stringify(data.value)], {
          type: "application/json",
        }),
      });
  } catch (e) {
    const error = resourceError(e);
    self.postMessage({
      error: ["storageCapacity", "memoryCapacity"].includes(error.message)
        ? error.message
        : "invalidBackup",
    });
  }
};
