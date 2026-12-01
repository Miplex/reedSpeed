import { TextAnalyzer } from "../core/reading";
import { extractDocument } from "./extractPipeline";
let ack;
self.onmessage = async ({ data }) => {
  if (data.type === "analyze") {
    self.postMessage({
      metrics: TextAnalyzer.analyze(data.content, data.language),
    });
    return;
  }
  if (data.type === "ack") {
    ack?.();
    return;
  }
  if (data.type !== "start") return;
  try {
    await extractDocument(
      data,
      (message) =>
        new Promise((resolve) => {
          ack = resolve;
          self.postMessage(
            message.type === "chunk"
              ? {
                  ...message,
                  metrics: TextAnalyzer.analyze(message.content, data.language),
                }
              : message,
          );
        }),
    );
    self.postMessage({ type: "done" });
  } catch (error) {
    self.postMessage({
      type: "error",
      error:
        error.message === "memoryCapacity" || error instanceof RangeError
          ? "memoryCapacity"
          : error instanceof TypeError
            ? "encoding"
            : "documentError",
    });
  }
};
