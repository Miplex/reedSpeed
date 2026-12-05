import { Unzlib } from "fflate";

// Best-effort preflight of direct Unicode CMap streams (CMapType 2). This does
// not repair PDF text, infer language, or claim to validate every PDF encoding.
export function incompleteUnicodeMap(bytes) {
  const source = new TextDecoder("latin1").decode(bytes);
  if (/\/Encrypt\b/.test(source)) return false;
  // Font dictionaries can themselves be compressed in ObjStm; stream objects
  // cannot. Identify Unicode CMaps by their own type, not by visible references.
  for (const object of source.matchAll(/(?:^|[\r\n])\d+\s+\d+\s+obj\b/g)) {
    const header = source.slice(object.index, object.index + 4096);
    const stream = /stream(?:\r\n|\n|\r)/.exec(header);
    if (!stream) continue;
    if (
      header.indexOf("endobj") >= 0 &&
      header.indexOf("endobj") < stream.index
    )
      continue;
    const dictionary = header.slice(0, stream.index);
    const length = /\/Length\s+(\d+)\s*(?=\/|>>)/.exec(dictionary);
    if (!length || +length[1] > 2 * 1024 * 1024) continue;
    const start = object.index + stream.index + stream[0].length;
    const data = bytes.subarray(start, start + +length[1]);
    let decoded;
    try {
      if (/\/Filter\b/.test(dictionary)) {
        if (
          !/\/Filter\s*(?:\/FlateDecode\b|\[\s*\/FlateDecode\s*\])/.test(
            dictionary,
          )
        )
          continue;
        let text = "",
          size = 0;
        const decoder = new TextDecoder("latin1");
        const unzip = new Unzlib((chunk) => {
          size += chunk.length;
          if (size > 2 * 1024 * 1024) throw Error("diagnostic budget");
          text += decoder.decode(chunk);
        });
        for (let i = 0; i < data.length; i += 1024)
          unzip.push(data.subarray(i, i + 1024), i + 1024 >= data.length);
        decoded = text;
      } else decoded = new TextDecoder("latin1").decode(data);
    } catch {
      continue;
    }
    if (!/begincmap\b/.test(decoded) || !/\/CMapType\s+2\b/.test(decoded))
      continue;
    const clean = decoded.replace(/%[^\r\n]*/g, "");
    for (const block of clean.matchAll(
      /\bbeginbfchar\b([\s\S]*?)\bendbfchar\b/g,
    ))
      if (/<[\da-f\s]+>\s*<\s*>/i.test(block[1])) return true;
  }
  return false;
}
