import { documentLanguage } from "../core/language";
import { TextAnalyzer } from "../core/reading";
import { ChunkWriter } from "./contentStore";
import {
  importConfig,
  checkAbort,
  abortImport,
  storageCapacity,
  memoryCapacity,
  checkAllocation,
  resourceError,
  yieldToUI,
} from "./importConfig";
import { htmlText, markdownText } from "./extract";
export { htmlText };
export function joinSections(parts) {
  let length = 0;
  const content = [],
    sections = [];
  for (const part of parts) {
    const body = part.body.trim();
    if (!body) continue;
    if (content.length) {
      content.push("\n\n");
      length += 2;
    }
    sections.push({
      title: String(part.title || sections.length + 1).slice(0, 500),
      start: length,
      ...(part.page ? { page: part.page } : {}),
    });
    content.push(body);
    length += [...body].length;
  }
  return { body: content.join(""), sections };
}
export async function importDocument(
  file,
  language,
  { storage, signal, onProgress = () => {} } = {},
) {
  const format = file.name.split(".").at(-1).toLowerCase();
  if (!["txt", "md", "html", "htm", "docx", "epub", "pdf"].includes(format))
    throw Error("invalidFormat");
  checkAbort(signal);
  const available = await storageCapacity(),
    budget = memoryCapacity();
  const metadata = {
    id: crypto.randomUUID(),
    title: file.name.replace(/\.[^.]+$/, "").slice(0, 500),
    body: "",
    language,
    difficulty: "intermediate",
    category: "personal",
    questions: [],
    imported: true,
    sourceFormat: format,
  };
  const writer = storage
    ? await new ChunkWriter(storage, metadata).begin()
    : null;
  const collected = [],
    sections = [];
  let points = 0,
    words = 0,
    processed = 0,
    sectionCount = 0,
    textLayerWarning = false,
    worker,
    task,
    statistics,
    statsReject,
    pendingWrite = Promise.resolve();
  const report = () =>
    onProgress({
      name: file.name,
      format,
      size: file.size,
      processed,
      total: file.size,
      words,
      sections: sectionCount,
      available,
    });
  let languageSample = "";
  async function analyze(content, targetLanguage = language) {
    if (typeof Worker === "undefined")
      return TextAnalyzer.analyze(content, targetLanguage);
    if (!statistics)
      statistics = new Worker(new URL("./import.worker.js", import.meta.url), {
        type: "module",
      });
    return new Promise((resolve, reject) => {
      statsReject = reject;
      statistics.onmessage = ({ data }) => {
        statsReject = null;
        resolve(data.metrics);
      };
      statistics.onerror = () => reject(Error("documentError"));
      statistics.postMessage({
        type: "analyze",
        content,
        language: targetLanguage,
      });
    });
  }
  async function append(content, extra = {}) {
    checkAbort(signal);
    if (!content) return;
    languageSample += content.slice(
      0,
      Math.max(0, 8192 - languageSample.length),
    );
    const metrics = extra.metrics || (await analyze(content));
    checkAbort(signal);
    if (writer) await writer.append(content, extra, metrics);
    else {
      checkAllocation((points + content.length) * 6, budget);
      collected.push(content);
    }
    points += [...content].length;
    words += (metrics || TextAnalyzer.analyze(content, language)).words;
    report();
    await yieldToUI();
  }
  const cancel = () => {
    worker?.terminate();
    statsReject?.(abortImport());
    statistics?.terminate();
    task?.destroy();
  };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    report();
    if (format === "pdf") {
      checkAllocation(file.size * 2, budget);
      const pdfjs = await import("pdfjs-dist");
      checkAbort(signal);
      const { default: url } =
        await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
      pdfjs.GlobalWorkerOptions.workerSrc = url;
      const data = new Uint8Array(await file.arrayBuffer());
      const { incompleteUnicodeMap } = await import("./pdfTextQuality");
      textLayerWarning = incompleteUnicodeMap(data);
      checkAbort(signal);
      task = pdfjs.getDocument({
        data,
        isEvalSupported: false,
        useSystemFonts: true,
      });
      const doc = await task.promise;
      for (let page = 1; page <= doc.numPages; page++) {
        checkAbort(signal);
        const p = await doc.getPage(page);
        try {
          const tc = await p.getTextContent();
          const body = tc.items
            .filter((i) => "str" in i)
            .map((i) => i.str + (i.hasEOL ? "\n" : " "))
            .join("")
            .trim();
          sectionCount = page;
          processed = Math.round((file.size * page) / doc.numPages);
          if (body) {
            if (points) await append("\n\n");
            sections.push({ title: String(page), page, start: points });
            for (let start = 0; start < body.length;) {
              let end = Math.min(
                body.length,
                start + importConfig.chunkCharacters,
              );
              while (end < body.length && !/\s/u.test(body[end])) end++;
              if (end < body.length) end++;
              await append(body.slice(start, end), {
                page,
                chapterIndex: page - 1,
              });
              start = end;
            }
          }
          report();
        } finally {
          p.cleanup();
        }
      }
    } else if (typeof Worker !== "undefined") {
      worker = new Worker(new URL("./import.worker.js", import.meta.url), {
        type: "module",
      });
      await new Promise((resolve, reject) => {
        const abort = () => reject(abortImport());
        signal?.addEventListener("abort", abort, { once: true });
        const finish = (fn, value) => {
          signal?.removeEventListener("abort", abort);
          fn(value);
        };
        worker.onerror = () => finish(reject, Error("documentError"));
        worker.onmessage = async ({ data }) => {
          try {
            checkAbort(signal);
            if (data.type === "chunk") {
              processed = data.processed;
              pendingWrite = append(data.content, {
                chapterIndex: data.chapterIndex,
                metrics: data.metrics,
              });
              await pendingWrite;
              checkAbort(signal);
              worker.postMessage({ type: "ack" });
            } else if (data.type === "section") {
              sections.push({ title: data.title, start: points });
              sectionCount = data.chapterIndex + 1;
              report();
              worker.postMessage({ type: "ack" });
            } else if (data.type === "done") finish(resolve);
            else if (data.type === "error") finish(reject, Error(data.error));
          } catch (e) {
            finish(reject, e);
          }
        };
        worker.postMessage({ type: "start", file, format, budget, language });
      });
    } else {
      if (typeof window !== "undefined") throw Error("workerUnavailable");
      const { extractDocument } = await import("./extractPipeline");
      await extractDocument(
        {
          file:
            typeof file.stream === "function"
              ? file
              : new Blob([await file.arrayBuffer()]),
          format,
          budget,
        },
        async (data) => {
          checkAbort(signal);
          if (data.type === "chunk") {
            processed = data.processed;
            await append(data.content, { chapterIndex: data.chapterIndex });
          } else if (data.type === "section") {
            sections.push({ title: data.title, start: points });
            sectionCount = data.chapterIndex + 1;
            report();
          }
        },
      );
    }
    checkAbort(signal);
    if (!words) throw Error("noExtractableText");
    const detected = documentLanguage(languageSample, language);
    if (detected !== language) {
      language = detected;
      metadata.language = detected;
      if (writer) {
        await writer.relabel(detected, async (content, locale) => {
          checkAbort(signal);
          return analyze(content, locale);
        });
        words = writer.words;
      }
    }
    checkAbort(signal);
    processed = file.size;
    report();
    return writer
      ? writer.finish({
          ...(sections.length ? { sections } : {}),
          importInfo: {
            name: file.name,
            size: file.size,
            format,
            sections: sectionCount,
            ...(textLayerWarning ? { textLayerWarning: true } : {}),
          },
        })
      : {
          ...metadata,
          body: collected.join("").trim(),
          ...(textLayerWarning
            ? { importInfo: { textLayerWarning: true } }
            : {}),
          ...(sections.length ? { sections } : {}),
        };
  } catch (e) {
    worker?.terminate();
    await pendingWrite.catch(() => {});
    if (writer) await writer.abort();
    if (signal?.aborted) throw abortImport();
    const error = resourceError(e);
    if (
      [
        "storageCapacity",
        "memoryCapacity",
        "noExtractableText",
        "encoding",
        "workerUnavailable",
      ].includes(error.message)
    )
      throw error;
    throw Error("documentError");
  } finally {
    worker?.terminate();
    statistics?.terminate();
    if (task) await task.destroy().catch(() => {});
    signal?.removeEventListener("abort", cancel);
  }
}
