import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { TextAnalyzer } from "../src/core/reading.js";
import { zipSync, strToU8 } from "fflate";
const dir = process.argv[2] || "/tmp/readspeed-phase6";
fs.mkdirSync(dir, { recursive: true });
const corpus = [
  ["plain", "هذا نص عربي بلا حركات."],
  ["vowels", "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ"],
  ["shadda-tanwin", "مُعَلِّمٌ يَقْرَأُ كِتَابًا جَمِيلًا."],
  ["sukun", "قُلْ هُوَ أَحَدٌ."],
  ["multiple", "عَلَيْهِمْ مِّنْ نِعْمَةٍ شَدِيدَةٍ."],
  ["quranic", "ٱلْحَمْدُ لِلَّهِ ۖ رَبِّ ٱلْعَٰلَمِينَ ۝١ ۞ ۩ وۥ يۦ"],
  ["numbers", "١٢٣، 456؛ مَتَى؟ الآن!"],
  ["mixed", "Arabic عَرَبِيّ and Latin é — أٔ إٕ آ."],
];
const short =
  "Heading\r\n\r\nFirst sentence, with punctuation! Antidisestablishmentarianism.\r\n \t\r\nThe final paragraph ends here.";
const paragraph = (i) =>
  `Paragraph ${i}. ` +
  Array.from({ length: 25 }, (_, j) => `word${i}x${j}`).join(" ") +
  ", calm words; a question? Final sentence!";
const sources = {
  "Short.txt": short,
  "Medium.txt": Array.from({ length: 20 }, (_, i) => paragraph(i)).join(
    "\r\n\r\n",
  ),
  "Long.txt": Array.from({ length: 900 }, (_, i) => paragraph(i)).join("\n \n"),
  "Arabic.txt": corpus.map(([label, text]) => text).join("\r\n\r\n"),
  "LongWord.txt": ("a".repeat(900) + ".\n\n").repeat(3),
  "Empty.txt": " \r\n\t",
  "Broken.epub": "not a zip",
};
for (const [name, source] of Object.entries(sources))
  fs.writeFileSync(path.join(dir, name), source);
const docx = zipSync({
  "word/document.xml": strToU8(
    '<w:document xmlns:w="urn:w"><w:body><w:p><w:r><w:t>First paragraph in DOCX.</w:t></w:r></w:p><w:p><w:r><w:t>Second paragraph in order.</w:t></w:r></w:p></w:body></w:document>',
  ),
});
fs.writeFileSync(path.join(dir, "Book.docx"), docx);
fs.writeFileSync(
  path.join(dir, "Book.html"),
  "<h1>Heading</h1><p>First paragraph.</p><p>Second paragraph.</p>",
);
fs.writeFileSync(
  path.join(dir, "Book.md"),
  "# Heading\n\nFirst paragraph.\n\nSecond paragraph.",
);
const epub = {
  "META-INF/container.xml": strToU8(
    '<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>',
  ),
};
let manifest = "",
  spine = "";
for (let i = 1; i <= 120; i++) {
  manifest += `<item id="c${i}" href="c${i}.xhtml"/>`;
  spine += `<itemref idref="c${i}"/>`;
  epub[`c${i}.xhtml`] = strToU8(
    `<html><head><title>Chapter ${i}</title></head><body><h1>Chapter ${i}</h1><p>${paragraph(i)}</p></body></html>`,
  );
}
epub["book.opf"] = strToU8(
  `<package><manifest>${manifest}</manifest><spine>${spine}</spine></package>`,
);
fs.writeFileSync(path.join(dir, "Book.epub"), zipSync(epub));
function pdf(pages, lines, complex = false, empty = false) {
  let objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let kids = [];
  for (let page = 1; page <= pages; page++) {
    const pageId = objs.length + 1,
      streamId = pageId + 1;
    kids.push(`${pageId} 0 R`);
    let stream = empty
      ? "q BI /W 1 /H 1 /CS /RGB /BPC 8 /F /AHx ID FFFFFF> EI Q"
      : `BT /F1 ${lines > 70 ? 5 : 10} Tf 40 755 Td (Page ${page} heading) Tj `;
    if (!empty) {
      for (let line = 0; line < lines; line++)
        stream += `0 -${lines > 70 ? 6 : 16} Td (page${page} line${line} first second third fourth fifth sixth seventh eighth.) Tj `;
      stream += "ET";
      if (complex)
        stream +=
          " BT /F1 10 Tf 320 740 Td (Right column heading) Tj 0 -20 Td (Table A 10 B 20) Tj ET 40 40 500 10 re S";
    }
    objs.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${streamId} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages} >>`;
  let output = "%PDF-1.4\n",
    offsets = [];
  objs.forEach((obj, i) => {
    offsets.push(Buffer.byteLength(output));
    output += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = Buffer.byteLength(output);
  return (
    output +
    `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` +
    offsets.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("") +
    `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  );
}
for (const [name, pages, lines, complex, empty] of [
  ["Small.pdf", 2, 3],
  ["Hundreds.pdf", 600, 30],
  ["Dense.pdf", 40, 120],
  ["Complex.pdf", 4, 20, true],
  ["Scan.pdf", 1, 0, false, true],
])
  fs.writeFileSync(path.join(dir, name), pdf(pages, lines, complex, empty));
const report = {
  date: "2026-12-02",
  sources: Object.fromEntries(
    Object.entries(sources).map(([name, body]) => [
      name,
      {
        bytes: Buffer.byteLength(body),
        sha256: createHash("sha256").update(body).digest("hex"),
        ...TextAnalyzer.analyze(body, name === "Arabic.txt" ? "ar" : "en"),
      },
    ]),
  ),
};
fs.writeFileSync(
  path.join(dir, "manifest.json"),
  JSON.stringify(report, null, 2),
);
fs.writeFileSync("qa/arabic-corpus.json", JSON.stringify(corpus, null, 2));
console.log(
  JSON.stringify(
    { dir, files: fs.readdirSync(dir), sources: report.sources },
    null,
    2,
  ),
);
