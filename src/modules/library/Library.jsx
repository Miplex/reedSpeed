import { storage } from "../../services/storage";
import { textMetrics } from "../../core/content";
import React, { useRef, useState, useEffect } from "react";
import {
  Search,
  Upload,
  SlidersHorizontal,
  MoreHorizontal,
} from "lucide-react";
import {
  Button,
  Tabs,
  ProgressBar,
  Input,
  Select,
  TextCard,
  EmptyState,
  Dropdown,
} from "../../components/ui";
import { languages } from "../../services/localization";
export default function Library({
  t,
  texts,
  settings,
  onOpen,
  onImport,
  onDeleteText,
  onClearLibrary,
  importing = false,
  textStates = [],
  onToggleFavorite,
  annotations = [],
}) {
  const [query, setQuery] = useState(""),
    [language, setLanguage] = useState(settings.readingLanguage),
    [difficulty, setDifficulty] = useState(""),
    [category, setCategory] = useState("");
  const [collection, setCollection] = useState("all");
  const input = useRef();
  const [searchMatches, setSearchMatches] = useState(new Set());
  useEffect(() => {
    let live = true;
    const normalized = query.toLocaleLowerCase();
    setSearchMatches(new Set());
    if (!normalized) return;
    (async () => {
      const found = new Set();
      for (const text of texts.filter((t) => t.chunked)) {
        if (!live) break;
        let carry = "",
          matched = false;
        await storage.db.textChunks
          .where("[contentKey+chunkIndex]")
          .between([text.contentKey, 0], [text.contentKey, Infinity])
          .each((row, cursor) => {
            if (!live || matched) {
              cursor.stop();
              return;
            }
            const value = carry + row.content.toLocaleLowerCase();
            if (value.includes(normalized)) matched = true;
            carry = value.slice(-Math.max(0, normalized.length - 1));
          });
        if (matched) found.add(text.id);
        if (live) setSearchMatches(new Set(found));
      }
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [query, texts]);
  const filtered = texts.filter(
    (x) =>
      (collection === "all" ||
        (collection === "favorites" &&
          textStates.some((s) => s.id === x.id && s.favorite)) ||
        (collection === "bookmarks" &&
          annotations.some(
            (a) => a.textId === x.id && a.type === "bookmark",
          )) ||
        (collection === "recent" &&
          textStates.some((s) => s.id === x.id && s.lastReadAt))) &&
      (!language || x.language === language) &&
      (!difficulty || x.difficulty === difficulty) &&
      (!category || x.category === category) &&
      (searchMatches.has(x.id) ||
        `${x.title} ${x.body} ${x.excerpt || ""}`
          .toLocaleLowerCase()
          .includes(query.toLocaleLowerCase())),
  );
  if (collection === "recent")
    filtered.sort((a, b) =>
      (textStates.find((s) => s.id === b.id)?.lastReadAt || "").localeCompare(
        textStates.find((s) => s.id === a.id)?.lastReadAt || "",
      ),
    );
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>{t("library")}</h1>
          <p>{t("librarySub")}</p>
        </div>
        <Button
          variant="secondary"
          disabled={importing}
          onClick={() => input.current.click()}
        >
          <Upload size={17} />
          {t(importing ? "importingText" : "importText")}
        </Button>
        <input
          ref={input}
          hidden
          type="file"
          accept=".txt,.epub,.pdf,.docx,.md,.html,.htm"
          onChange={(e) => {
            onImport(e.target.files[0], language || settings.readingLanguage);
            e.target.value = "";
          }}
        />
      </div>
      {onClearLibrary && (
        <div className="library-management">
          <Button
            variant="text"
            disabled={importing || !texts.length}
            onClick={onClearLibrary}
          >
            {t("clearLibrary")}
          </Button>
        </div>
      )}
      <p className="small muted" role="status">
        {t("importFormats")}
      </p>
      <div className="collection-tabs">
        <Tabs
          label={t("collection")}
          value={collection}
          onChange={setCollection}
          options={["all", "favorites", "bookmarks", "recent"].map((value) => ({
            value,
            label: t(value === "recent" ? "recentCollection" : value),
          }))}
        />
      </div>
      <div className="library-toolbar">
        <div className="search-field">
          <Search size={18} />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("search")}
            aria-label={t("search")}
          />
        </div>
        <Select
          label={t("readingLanguage")}
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
        >
          <option value="">{t("allLanguages")}</option>
          {Object.entries(languages).map(([key, name]) => (
            <option key={key} value={key}>
              {t("language" + key)}
            </option>
          ))}
        </Select>
        <Select
          label={t("allDifficulties")}
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value)}
        >
          <option value="">{t("allDifficulties")}</option>
          {["beginner", "intermediate", "advanced"].map((k) => (
            <option key={k} value={k}>
              {t(k)}
            </option>
          ))}
        </Select>
        <Select
          label={t("allCategories")}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">{t("allCategories")}</option>
          {["nature", "culture", "science", "personal"].map((k) => (
            <option key={k} value={k}>
              {t(k)}
            </option>
          ))}
        </Select>
      </div>
      <div className="section-heading">
        <span className="muted small">
          {filtered.length} / {texts.length}
        </span>
        <SlidersHorizontal size={17} className="muted" />
      </div>
      {filtered.length ? (
        <div className="library-grid">
          {filtered.map((text) => {
            const state = textStates.find((s) => s.id === text.id),
              count = annotations.filter((a) => a.textId === text.id).length;
            return (
              <div key={text.id} className="library-item">
                <TextCard
                  text={text}
                  t={t}
                  onOpen={onOpen}
                  analysis={textMetrics(text)}
                  footer={
                    <div className="library-card-state">
                      {state?.progress > 0 && (
                        <>
                          <span>
                            {t("readingProgress")}: {Math.round(state.progress)}
                            %
                          </span>
                          <ProgressBar
                            value={state.progress}
                            label={t("readingProgress")}
                          />
                        </>
                      )}
                      {state?.lastReadAt && (
                        <span>
                          {t("lastRead")}:{" "}
                          <time dateTime={state.lastReadAt}>
                            {new Date(state.lastReadAt).toLocaleDateString(
                              settings.uiLanguage,
                            )}
                          </time>
                        </span>
                      )}
                      {count > 0 && (
                        <span>
                          {t("savedItems")}: {count}
                        </span>
                      )}
                    </div>
                  }
                />
                <div className="library-actions">
                  <Dropdown
                    label={<MoreHorizontal size={20} />}
                    ariaLabel={t("textActions") + ": " + text.title}
                  >
                    <button type="button" onClick={() => onOpen(text)}>
                      {t("openText")}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(text)}
                    >
                      {t(state?.favorite ? "removeFavorite" : "addFavorite")}
                    </button>
                    {onDeleteText && (
                      <button
                        type="button"
                        disabled={importing}
                        onClick={() => onDeleteText(text)}
                      >
                        {t("deleteText")}
                      </button>
                    )}
                  </Dropdown>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title={t(texts.length ? "noResults" : "emptyLibrary")}
          body={t(texts.length ? "noResultsSub" : "emptyLibraryBody")}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                if (!texts.length) {
                  input.current.click();
                  return;
                }
                setCollection("all");
                setLanguage("");
                setDifficulty("");
                setCategory("");
                setQuery("");
              }}
            >
              {t(texts.length ? "reset" : "importText")}
            </Button>
          }
        />
      )}
    </>
  );
}
