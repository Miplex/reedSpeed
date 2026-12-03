import ru from "../data/translations/ru.json";
import en from "../data/translations/en.json";
import tr from "../data/translations/tr.json";
import ar from "../data/translations/ar.json";
export const dictionaries = { ru, en, tr, ar };
export const interfaceLanguages = Object.keys(dictionaries);
export const directionFor = (language) => (language === "ar" ? "rtl" : "ltr");
export function translate(language, key, params = {}) {
  const dictionary = dictionaries[language] || en;
  const message =
    dictionary[key] ?? (import.meta.env?.DEV ? en[key] : undefined) ?? key;
  return message.replace(/\{(\w+)\}/g, (match, name) =>
    Object.hasOwn(params, name) ? String(params[name]) : match,
  );
}
export function createTranslator(language) {
  return Object.assign((key, params) => translate(language, key, params), {
    locale: language,
  });
}
// UI formatting never reads or changes the document's language/direction.
export function formatNumber(value, locale = "en", options = {}) {
  if (typeof value !== "number" || !Number.isFinite(value)) return value;
  const language =
    typeof locale === "function" ? locale.locale || "en" : locale;
  return new Intl.NumberFormat(language, {
    ...(language === "ar" ? { numberingSystem: "arab" } : {}),
    ...options,
  }).format(value);
}
export function applyInterfaceLanguage(language) {
  const locale = interfaceLanguages.includes(language) ? language : "en";
  document.documentElement.lang = locale;
  document.documentElement.dir = directionFor(locale);
  document.title = translate(locale, "appTitle");
  document
    .querySelector('meta[name="description"]')
    ?.setAttribute("content", translate(locale, "appDescription"));
  document
    .querySelector('link[rel="manifest"]')
    ?.setAttribute(
      "href",
      locale === "en" ? "/manifest.json" : `/manifest.${locale}.json`,
    );
}
// Native names remain available as identifiers; visible labels use language* keys.
export const languages = {
  ru: "Русский",
  en: "English",
  tr: "Türkçe",
  ar: "العربية",
};
