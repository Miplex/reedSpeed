import { Parser } from "htmlparser2";
/** Inert token extraction; no browser DOM, resource loads, or executable markup. */
export function textExtractor(format, onText) {
  let ignored = 0,
    inText = 0,
    paragraph = false;
  const blocks = new Set([
    "p",
    "div",
    "section",
    "article",
    "h1",
    "h2",
    "h3",
    "h4",
    "li",
    "tr",
    "blockquote",
    "pre",
  ]);
  return new Parser(
    {
      onopentag(name) {
        name = name.toLowerCase();
        if (format === "docx") {
          name = name.split(":").at(-1);
          if (name === "t") inText++;
          if (name === "tab") onText("\t");
          if (name === "br") onText("\n");
          return;
        }
        if (
          [
            "script",
            "style",
            "iframe",
            "object",
            "embed",
            "nav",
            "head",
            "noscript",
          ].includes(name)
        )
          ignored++;
        if (!ignored && name === "br") onText("\n");
      },
      ontext(value) {
        if (format === "docx" ? inText > 0 : ignored === 0) onText(value);
      },
      onclosetag(name) {
        name = name.toLowerCase();
        if (format === "docx") {
          name = name.split(":").at(-1);
          if (name === "t") inText = Math.max(0, inText - 1);
          if (name === "p") onText("\n\n");
          return;
        }
        if (
          [
            "script",
            "style",
            "iframe",
            "object",
            "embed",
            "nav",
            "head",
            "noscript",
          ].includes(name)
        )
          ignored = Math.max(0, ignored - 1);
        if (!ignored && blocks.has(name)) onText("\n\n");
      },
    },
    { xmlMode: format === "docx", decodeEntities: true },
  );
}
export function htmlText(source) {
  let text = "";
  const parser = textExtractor("html", (v) => (text += v));
  parser.end(source);
  return text
    .replace(/[\t ]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
export function xmlEntries(source, name) {
  const result = [];
  const p = new Parser(
    {
      onopentag(tag, attributes) {
        if (tag.split(":").at(-1) === name) result.push(attributes);
      },
    },
    { xmlMode: true, decodeEntities: true },
  );
  p.end(source);
  return result;
}
export function markdownText(source) {
  return source
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*```[^\n]*\n/gm, "")
    .replace(/[*_`]/g, "");
}
