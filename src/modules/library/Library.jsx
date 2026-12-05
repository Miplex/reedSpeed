import MobileNativeSelect from "../../components/MobileNativeSelect";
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
  TextCard,
  EmptyState,
  Dropdown,
} from "../../components/ui";
import BidiText from "../../components/BidiText";
import { contentDirection } from "../../core/textDirection";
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
  draft = null,
  resume,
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
  const filterPanel = useRef();
  const currentText = draft && texts.find((text) => text.id === draft.textId);
  function toggleMobileMenu(event) {
    const current = event.currentTarget;
    if (!current.open || !window.matchMedia?.("(max-width: 767px)").matches)
      return;
    current
      .closest(".library-screen")
      .querySelectorAll(".library-actions details[open]")
      .forEach((menu) => {
        if (menu !== current) menu.open = false;
      });
  }
  function resetFilters() {
    setCollection("all");
    setLanguage("");
    setDifficulty("");
    setCategory("");
    setQuery("");
  }
  const collections = ["all", "favorites", "bookmarks", "recent"].map(
    (value) => ({
      value,
      label: t(value === "recent" ? "recentCollection" : value),
    }),
  );
  function renderSearch() {
    return (
      <div className="search-field">
        <Search size={18} />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
        />
      </div>
    );
  }
  function renderFilters() {
    return (
      <>
        <MobileNativeSelect
          closeLabel={t("close")}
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
        </MobileNativeSelect>
        <MobileNativeSelect
          closeLabel={t("close")}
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
        </MobileNativeSelect>
        <MobileNativeSelect
          closeLabel={t("close")}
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
        </MobileNativeSelect>
      </>
    );
  }
  return (
    <section className="library-screen">
      <div className="page-heading">
        <div>
          <h1>{t("library")}</h1>
          <p>{t("librarySub")}</p>
        </div>
        <Button
          variant="secondary"
          className="library-import"
          aria-label={t(importing ? "importingText" : "importText")}
          disabled={importing}
          onClick={() => input.current.click()}
        >
          <Upload size={17} />
          <span>{t(importing ? "importingText" : "importText")}</span>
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
      <div className="library-mobile">
        <div className="mobile-library-search">{renderSearch()}</div>
        <div className="mobile-library-collections">
          <Tabs
            label={t("collection")}
            value={collection}
            onChange={setCollection}
            options={collections}
          />
        </div>
        <details className="mobile-library-filters" ref={filterPanel}>
          <summary>
            <SlidersHorizontal size={18} />
            <span>
              <strong>{t("libraryFilters")}</strong>
              <small>
                {[
                  t(language ? "language" + language : "allLanguages"),
                  difficulty && t(difficulty),
                  category && t(category),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </span>
          </summary>
          <div className="mobile-filter-fields">
            {renderFilters()}
            <div className="actions">
              <Button variant="text" onClick={resetFilters}>
                {t("reset")}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  filterPanel.current.open = false;
                  filterPanel.current.querySelector("summary").focus();
                }}
              >
                {t("close")}
              </Button>
            </div>
            <p className="small muted">{t("importFormats")}</p>
            {onClearLibrary && (
              <Button
                variant="text"
                className="danger-text"
                disabled={importing || !texts.length}
                onClick={onClearLibrary}
              >
                {t("clearLibrary")}
              </Button>
            )}
          </div>
        </details>
        {currentText &&
          resume &&
          !query &&
          collection === "all" &&
          !difficulty &&
          !category &&
          (!language || language === currentText.language) && (
            <button
              className="mobile-current-document"
              aria-label={`${t("continue")}: ${draft.textSnapshot?.title || currentText.title}`}
              onClick={resume}
            >
              <span className="mobile-current-progress">
                <span>{t("readingNow")}</span>
                <span>{Math.round(draft.scroll || 0)}%</span>
              </span>
              <strong
                dir={contentDirection(
                  draft.textSnapshot?.title || currentText.title,
                )}
                lang={currentText.language}
              >
                <BidiText
                  text={draft.textSnapshot?.title || currentText.title}
                />
              </strong>
              <ProgressBar
                value={draft.scroll || 0}
                label={t("readingProgress")}
              />
            </button>
          )}
      </div>
      {onClearLibrary && (
        <div className="library-management library-desktop">
          <Button
            variant="text"
            disabled={importing || !texts.length}
            onClick={onClearLibrary}
          >
            {t("clearLibrary")}
          </Button>
        </div>
      )}
      <p className="small muted library-desktop" role="status">
        {t("importFormats")}
      </p>
      <div className="collection-tabs library-desktop">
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
      <div className="library-toolbar library-desktop">
        {renderSearch()}
        {renderFilters()}
      </div>
      <div className="section-heading library-count">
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
                    onToggle={toggleMobileMenu}
                  >
                    <p
                      className="library-mobile mobile-library-menu-title"
                      dir={contentDirection(text.title)}
                      lang={text.language}
                    >
                      <BidiText text={text.title} />
                    </p>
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
                    <button
                      type="button"
                      className="library-mobile mobile-library-menu-close"
                      onClick={(event) => {
                        const menu = event.currentTarget.closest("details");
                        menu.open = false;
                        menu.querySelector("summary").focus();
                      }}
                    >
                      {t("close")}
                    </button>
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
                resetFilters();
              }}
            >
              {t(texts.length ? "reset" : "importText")}
            </Button>
          }
        />
      )}
    </section>
  );
}
