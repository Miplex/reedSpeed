import { Unzip, UnzipInflate, unzipSync } from "fflate";
import { textExtractor, htmlText, xmlEntries, markdownText } from "./extract";
import { importConfig, checkAllocation } from "./importConfig";
export async function extractDocument({ file, format, budget }, send) {
  let pending = "",
    queue = [],
    processed = 0,
    chapterIndex = 0;
  function add(text, flush = false) {
    pending += text;
    while (
      pending.length >= importConfig.chunkCharacters ||
      (flush && pending)
    ) {
      let end = Math.min(pending.length, importConfig.chunkCharacters);
      const paragraph = pending.lastIndexOf("\n\n", end);
      if (paragraph > 0 && end < pending.length) end = paragraph + 2;
      if (end < pending.length && paragraph <= 0) {
        while (end < pending.length && !/\s/u.test(pending[end])) end++;
        if (end === pending.length && !flush) break;
        if (end < pending.length) end++;
      }
      queue.push(pending.slice(0, end));
      pending = pending.slice(end);
    }
    checkAllocation(
      (pending.length + queue.reduce((n, c) => n + c.length, 0)) * 4,
      budget,
    );
  }
  async function drain() {
    while (queue.length)
      await send({
        type: "chunk",
        content: queue.shift(),
        chapterIndex,
        processed,
        total: file.size,
      });
  }
  try {
    if (["txt", "md", "html", "htm"].includes(format)) {
      const decoder = new TextDecoder("utf-8", { fatal: true }),
        reader = file.stream().getReader();
      const parser = ["html", "htm"].includes(format)
        ? textExtractor("html", add)
        : null;
      let lines = "";
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          processed += value.byteLength;
          let text = decoder.decode(value, { stream: true });
          if (parser) parser.write(text);
          else if (format === "md") {
            lines += text;
            const cut = lines.lastIndexOf("\n");
            if (cut >= 0) {
              add(markdownText(lines.slice(0, cut + 1)));
              lines = lines.slice(cut + 1);
            }
          } else add(text);
          await drain();
        }
        const tail = decoder.decode();
        if (parser) {
          parser.end(tail);
        } else add(format === "md" ? markdownText(lines + tail) : tail);
        add("", true);
        await drain();
      } finally {
        reader.releaseLock();
      }
    } else if (format === "docx") {
      const decoder = new TextDecoder("utf-8", { fatal: true });
      let found = false;
      const parser = textExtractor("docx", add);
      const unzip = new Unzip((entry) => {
        if (entry.name !== "word/document.xml") {
          entry.terminate();
          return;
        }
        found = true;
        entry.ondata = (error, data, final) => {
          if (error) throw error;
          parser.write(decoder.decode(data, { stream: !final }));
          if (final) {
            parser.end();
            add("", true);
          }
        };
        entry.start();
      });
      unzip.register(UnzipInflate);
      const reader = file.stream().getReader();
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) {
            unzip.push(new Uint8Array(), true);
            break;
          }
          processed += value.byteLength;
          unzip.push(value);
          await drain();
        }
        await drain();
        if (!found) throw Error("documentError");
      } finally {
        reader.releaseLock();
      }
    } else if (format === "epub") {
      checkAllocation(file.size * 2, budget);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const extract = (name) => {
        let size = 0;
        const files = unzipSync(bytes, {
          filter: (f) => {
            if (f.name !== name) return false;
            size = f.originalSize;
            checkAllocation(bytes.length + size * 6, budget);
            return true;
          },
        });
        if (!files[name]) throw Error("documentError");
        return new TextDecoder("utf-8", { fatal: true }).decode(files[name]);
      };
      const root = xmlEntries(
        extract("META-INF/container.xml"),
        "rootfile",
      )[0]?.["full-path"];
      if (!root) throw Error("documentError");
      const opf = extract(root),
        manifest = new Map(xmlEntries(opf, "item").map((i) => [i.id, i.href])),
        spine = xmlEntries(opf, "itemref");
      for (let i = 0; i < spine.length; i++) {
        const href = manifest.get(spine[i].idref);
        if (!href) throw Error("documentError");
        const parts = root.split("/");
        parts.pop();
        for (const part of decodeURIComponent(href.split("#")[0]).split("/")) {
          if (part === "..") parts.pop();
          else if (part && part !== ".") parts.push(part);
        }
        const source = extract(parts.join("/")),
          title =
            htmlText(
              source.match(/<h[12][^>]*>[\s\S]*?<\/h[12]>/i)?.[0] || "",
            ).trim() || String(i + 1);
        chapterIndex = i;
        if (i) add("\n\n");
        add("", true);
        await drain();
        await send({
          type: "section",
          title,
          chapterIndex: i,
          totalSections: spine.length,
        });
        const parser = textExtractor("html", add);
        for (
          let start = 0;
          start < source.length;
          start += importConfig.chunkCharacters
        ) {
          parser.write(
            source.slice(start, start + importConfig.chunkCharacters),
          );
          await drain();
        }
        parser.end();
        add("", true);
        processed = Math.round((file.size * (i + 1)) / spine.length);
        await drain();
      }
    }
    return;
  } catch (error) {
    throw error;
  }
}
