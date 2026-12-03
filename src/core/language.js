/** Strong script evidence wins over the UI's library filter. Ambiguous/mixed input keeps the user's choice. */
export function documentLanguage(sample, preferred = "en") {
  const counts = { ar: 0, ru: 0, latin: 0 };
  for (const c of sample) {
    if (!/\p{Letter}/u.test(c)) continue;
    if (/\p{Script=Arabic}/u.test(c)) counts.ar++;
    else if (/\p{Script=Cyrillic}/u.test(c)) counts.ru++;
    else if (/\p{Script=Latin}/u.test(c)) counts.latin++;
  }
  const total = counts.ar + counts.ru + counts.latin;
  for (const script of ["ar", "ru", "latin"])
    if (counts[script] >= 10 && counts[script] / total >= 0.7) {
      if (script !== "latin") return script;
      return (sample.match(/[ğĞıİşŞçÇöÖüÜ]/gu) || []).length >= 2 ||
        /[ğĞıışŞ]/u.test(sample) ||
        preferred === "tr"
        ? "tr"
        : "en";
    }
  return preferred;
}
