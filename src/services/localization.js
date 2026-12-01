import ru from "../data/translations/ru.json";
import en from "../data/translations/en.json";
import tr from "../data/translations/tr.json";
export const dictionaries = { ru, en, tr };
export const translate = (language, key) =>
  dictionaries[language]?.[key] ?? en[key] ?? key;
export const languages = {
  ru: "Русский",
  en: "English",
  tr: "Türkçe",
  ar: "العربية",
};
