import MobileNativeSelect from "../components/MobileNativeSelect";
import { leaveQuiz, quizStarted } from "../core/quiz";
import { prepareReadingDocument } from "../services/readerDocument";
import { pickReadingPreferences } from "../core/prompter";
import { bodyFingerprint } from "../core/annotations";
import ChunkedReading from "../modules/reading/ChunkedReading";
import { backupWork } from "../services/backup";
import { resourceError } from "../services/importConfig";
import { importDocument } from "../services/documents";
import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import {
  LayoutDashboard,
  BookOpen,
  BarChart3,
  Settings as SettingsIcon,
  ArrowRight,
  ShieldCheck,
  Moon,
  Sun,
} from "lucide-react";
import {
  Button,
  IconButton,
  Modal,
  ConfirmDialog,
  Badge,
  Toast,
  LoadingState,
  EmptyState,
  Select,
} from "../components/ui";
import Dashboard from "../modules/dashboard/Dashboard";
import SessionDetails from "../modules/statistics/SessionDetails";
import { snapshotText, sessionIdFromHash } from "../core/history";
import TextDetails from "../modules/library/TextDetails";
import Library from "../modules/library/Library";
import Reading from "../modules/reading/Reading";
import Comprehension from "../modules/comprehension/Comprehension";
import Results from "../modules/results/Results";
import Statistics from "../modules/statistics/Statistics";
import Settings from "../modules/settings/Settings";
import { storage, defaults, importTxt } from "../services/storage";
import {
  createTranslator,
  applyInterfaceLanguage,
  formatNumber,
  languages,
} from "../services/localization";
import { SessionManager } from "../core/session";
import { TextAnalyzer } from "../core/reading";
import seedTexts from "../data/texts/catalog";
const navigation = [
  { key: "dashboard", icon: LayoutDashboard },
  { key: "library", icon: BookOpen },
  { key: "statistics", icon: BarChart3 },
  { key: "settings", icon: SettingsIcon },
];
const manager = new SessionManager(storage);
const route = () =>
  location.hash.startsWith("#session/")
    ? "session"
    : [
          "dashboard",
          "library",
          "statistics",
          "settings",
          "reading",
          "quiz",
          "results",
        ].includes(location.hash.slice(1))
      ? location.hash.slice(1)
      : "dashboard";
export default function App() {
  const [offlineReady, setOfflineReady] = useState(false),
    [page, setPage] = useState(route),
    [launchId, setLaunchId] = useState(null),
    [settings, setSettings] = useState(defaults),
    [texts, setTexts] = useState([]),
    [goals, setGoals] = useState([]),
    [textStates, setTextStates] = useState([]),
    [annotations, setAnnotations] = useState([]),
    [sessions, setSessions] = useState([]),
    [answers, setAnswers] = useState([]),
    [statsFilters, setStatsFilters] = useState(null),
    [sessionId, setSessionId] = useState(() =>
      sessionIdFromHash(location.hash),
    ),
    [draft, setDraft] = useState(null),
    [result, setResult] = useState(null),
    [preview, setPreview] = useState(null),
    [importChoice, setImportChoice] = useState(null),
    [importBusy, setImportBusy] = useState(false),
    [confirm, setConfirm] = useState(null),
    [toast, setToast] = useState(""),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(false),
    [installPrompt, setInstallPrompt] = useState(null),
    [systemDark, setSystemDark] = useState(
      matchMedia("(prefers-color-scheme: dark)").matches,
    );
  const draftRef = useRef(null);
  const readerNavigationFlight = useRef(false);
  const [quizNavigation, setQuizNavigation] = useState(null);
  const pageRef = useRef(page);
  pageRef.current = page;
  const [importLanguageBusy, setImportLanguageBusy] = useState(false),
    [importLanguageError, setImportLanguageError] = useState(false);
  const importController = useRef(null);
  const draftWrites = useRef(Promise.resolve()),
    startRequest = useRef(0);
  const [importProgress, setImportProgress] = useState(null);
  const settingsRef = useRef(defaults);
  const settingsWrites = useRef(Promise.resolve());
  const effectiveTheme =
    settings.theme === "system"
      ? systemDark
        ? "dark"
        : "light"
      : settings.theme;
  const t = useMemo(
    () => createTranslator(settings.uiLanguage),
    [settings.uiLanguage],
  );
  const notify = (key) => setToast(key);
  const navigate = (key) => {
    location.hash = key;
    setPage(key.startsWith("session/") ? "session" : key);
    setSessionId(sessionIdFromHash(`#${key}`));
    window.scrollTo(0, 0);
  };
  async function load(options = {}) {
    const quiet = options.quiet === true;
    if (!quiet) setLoading(true);
    setError(false);
    try {
      await storage.cleanupImports();
      await storage.reconcileTextStates();
      const [
        prefs,
        storedTexts,
        history,
        savedDraft,
        savedGoals,
        savedStates,
        savedAnswers,
        savedAnnotations,
        removedIds,
      ] = await Promise.all([
        storage.settings(),
        storage.db.texts.toArray(),
        storage.db.sessions.orderBy("date").reverse().toArray(),
        storage.draft(),
        storage.db.readingGoals.toArray(),
        storage.db.textStates.toArray(),
        storage.db.answers.toArray(),
        storage.db.annotations.toArray(),
        storage.db.settings
          .get("libraryRemoved")
          .then((row) => row?.value || []),
      ]);
      settingsRef.current = prefs;
      setSettings(prefs);
      setGoals(savedGoals);
      setTextStates(savedStates);
      setTexts([
        ...seedTexts.filter(
          (x) =>
            !removedIds.includes(x.id) &&
            !savedStates.some((s) => s.id === x.id && s.deleted),
        ),
        ...storedTexts.filter(
          (x) =>
            !removedIds.includes(x.id) &&
            !savedStates.some((s) => s.id === x.id && s.deleted) &&
            !seedTexts.some((y) => y.id === x.id),
        ),
      ]);
      setSessions(history);
      setAnswers(savedAnswers);
      setAnnotations(savedAnnotations);
      setResult(history[0] || null);
      const valid =
        savedDraft &&
        (savedDraft.textSnapshot ||
          [...seedTexts, ...storedTexts].some(
            (x) => x.id === savedDraft.textId,
          ))
          ? savedDraft
          : null;
      setDraft(valid);
      draftRef.current = valid;
    } catch {
      setError(true);
    } finally {
      if (!quiet) setLoading(false);
    }
  }
  useEffect(() => {
    const ready = () => setOfflineReady(true);
    addEventListener("readspeed-offline-ready", ready);
    if (import.meta.env.PROD && navigator.serviceWorker?.controller)
      navigator.serviceWorker.ready.then(ready);
    load();
    const change = () => {
      if (
        pageRef.current === "quiz" &&
        route() !== "quiz" &&
        draftRef.current?.stage === "quiz" &&
        quizStarted(draftRef.current.selected || [])
      ) {
        const target = location.hash.slice(1) || "dashboard";
        history.replaceState(null, "", "#quiz");
        setQuizNavigation(target);
        return;
      }
      setPage(route());
      setSessionId(sessionIdFromHash(location.hash));
      window.scrollTo(0, 0);
    };
    addEventListener("hashchange", change);
    const media = matchMedia("(prefers-color-scheme: dark)");
    const theme = (e) => setSystemDark(e.matches);
    media.addEventListener("change", theme);
    const install = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    addEventListener("beforeinstallprompt", install);
    return () => {
      removeEventListener("readspeed-offline-ready", ready);
      removeEventListener("hashchange", change);
      media.removeEventListener("change", theme);
      removeEventListener("beforeinstallprompt", install);
    };
  }, []);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme =
      settings.theme === "system"
        ? systemDark
          ? "dark"
          : "light"
        : settings.theme;
    applyInterfaceLanguage(settings.uiLanguage);
    document.querySelector('meta[name="theme-color"]').content =
      document.documentElement.dataset.theme === "dark" ? "#11131B" : "#F7F8FC";
  }, [settings, systemDark]);
  useEffect(() => {
    if (toast) {
      const id = setTimeout(() => setToast(""), 4000);
      return () => clearTimeout(id);
    }
  }, [toast]);
  async function updateSettings(patch) {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    setSettings(next);
    try {
      settingsWrites.current = settingsWrites.current
        .catch(() => {})
        .then(() => storage.saveSettings(next));
      await settingsWrites.current;
    } catch {
      notify("error");
    }
  }
  async function saveDraft(value) {
    const previous = draftRef.current;
    draftRef.current = value;
    setDraft(value);
    const write = draftWrites.current
      .catch(() => {})
      .then(async () => {
        const state = await storage.saveReadingDraft(value, {
          system: seedTexts.some((t) => t.id === value?.textId),
        });
        if (state)
          setTextStates((previous) => [
            ...previous.filter((s) => s.id !== state.id),
            state,
          ]);
      });
    draftWrites.current = write;
    try {
      await write;
      return true;
    } catch {
      if (draftRef.current === value) {
        draftRef.current = previous;
        setDraft(previous);
      }
      notify("error");
      return false;
    }
  }
  async function navigateReaderSection(section, value) {
    if (
      !["dashboard", "library", "statistics", "settings"].includes(section) ||
      readerNavigationFlight.current
    )
      return false;
    const owner = draftRef.current;
    const owns = () =>
      !!owner &&
      pageRef.current === "reading" &&
      draftRef.current?.stage === "reading" &&
      value.stage === "reading" &&
      draftRef.current.id === owner.id &&
      value.id === owner.id &&
      draftRef.current.textId === owner.textId &&
      value.textId === owner.textId &&
      draftRef.current.sourceIdentity === owner.sourceIdentity &&
      value.sourceIdentity === owner.sourceIdentity;
    if (!owns()) return false;
    readerNavigationFlight.current = true;
    try {
      if (!(await saveDraft(value)) || !owns()) return false;
      setLaunchId(null);
      navigate(section);
      return true;
    } finally {
      readerNavigationFlight.current = false;
    }
  }
  async function start(text, anchorOffset) {
    const request = ++startRequest.current;
    let prepared;
    try {
      prepared = await prepareReadingDocument(storage, text.id, seedTexts);
    } catch {
      notify("error");
      return;
    }
    text = prepared.text;
    const state = prepared.state;
    if (request !== startRequest.current) return;
    const sourceIdentity = text.contentKey || bodyFingerprint(text.body);
    const resume =
      state?.readingResume?.sourceIdentity === sourceIdentity &&
      anchorOffset === undefined
        ? state.readingResume
        : null;
    const value = {
      id: crypto.randomUUID(),
      textId: text.id,
      textSnapshot: snapshotText(text),
      ...(Number.isInteger(anchorOffset) ? { anchorOffset } : {}),
      elapsed: 0,
      stage: "reading",
      scroll: 0,
      ...(resume || {}),
      sourceIdentity,
      readingPreferences:
        state?.readingPreferences ||
        pickReadingPreferences(settingsRef.current),
    };
    if (!(await saveDraft(value)) || request !== startRequest.current) return;
    setLaunchId(resume ? null : value.id);
    setPreview(null);
    navigate("reading");
  }
  function requestStart(text, { offset } = {}) {
    if (
      draft?.textId === text.id &&
      (!draft.textSnapshot ||
        (text.chunked
          ? draft.textSnapshot.contentKey === text.contentKey
          : draft.textSnapshot.body === text.body)) &&
      (offset === undefined || draft.stage === "reading")
    ) {
      if (offset !== undefined) saveDraft({ ...draft, anchorOffset: offset });
      setPreview(null);
      resume();
      return;
    }
    if (draft) {
      setPreview(null);
      setConfirm({ kind: "replace", text, offset });
    } else start(text, offset);
  }
  function resume() {
    if (draft) navigate(draft.stage === "quiz" ? "quiz" : "reading");
  }
  async function complete(selected) {
    try {
      const text =
        draft.textSnapshot || texts.find((x) => x.id === draft.textId);
      await draftWrites.current;
      const saved = await manager.complete(text, draft, selected);
      draftRef.current = null;
      setDraft(null);
      setResult(saved);
      setAnswers(await storage.db.answers.toArray());
      setTextStates(await storage.db.textStates.toArray());
      setSessions(
        await storage.db.sessions.orderBy("date").reverse().toArray(),
      );
      navigate("results");
    } catch {
      notify("error");
    }
  }
  async function importText(file, language) {
    if (!file) return;
    try {
      setImportBusy(true);
      importController.current = new AbortController();
      const text = await importDocument(file, language, {
        storage,
        signal: importController.current.signal,
        onProgress: setImportProgress,
      });
      setImportLanguageError(false);
      setImportChoice(text);
    } catch (e) {
      if (e.name === "AbortError") return;
      if (e.message === "noExtractableText" && !/\.pdf$/i.test(file.name)) {
        notify("emptyDocument");
        return;
      }
      notify(
        [
          "documentError",
          "storageCapacity",
          "memoryCapacity",
          "workerUnavailable",
          "noExtractableText",
        ].includes(e.message) || e.message in inErrorKeys
          ? e.message
          : "error",
      );
    } finally {
      setImportBusy(false);
      importController.current = null;
    }
  }
  async function exportData() {
    try {
      const data = await storage.export();
      const blob = await backupWork("stringify", data);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `readspeed-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      notify("error");
    }
  }
  async function importData(file) {
    if (!file) return;
    try {
      await backupWork("restore", file);
      await load();
      notify("imported");
    } catch (e) {
      notify(
        ["memoryCapacity", "storageCapacity"].includes(resourceError(e).message)
          ? resourceError(e).message
          : "invalidBackup",
      );
    }
  }
  const activeText =
    draft?.textSnapshot || texts.find((x) => x.id === draft?.textId);
  // A restored timer is always paused; no wall-clock gap is counted.
  const activeReading =
    page === "reading" && draft?.stage === "reading" && activeText;
  const ReadingScreen = activeText?.chunked ? ChunkedReading : Reading;
  const activeQuiz = page === "quiz" && draft?.stage === "quiz" && activeText;
  const common = {
    t,
    settings: { ...settings, resolvedTheme: effectiveTheme },
    texts,
    sessions,
    annotations,
    onSaveAnnotation: async (value) => {
      await storage.saveAnnotation(value);
      setAnnotations(await storage.db.annotations.toArray());
    },
    onDeleteAnnotation: async (id) => {
      await storage.deleteAnnotation(id);
      setAnnotations(await storage.db.annotations.toArray());
    },
    filters: statsFilters,
    onFiltersChange: setStatsFilters,
    onViewSession: (id) => navigate(`session/${encodeURIComponent(id)}`),
    textStates,
    onToggleFavorite: async (text) => {
      try {
        const state = await storage.patchTextState(text.id, (state) => ({
          favorite: !state.favorite,
        }));
        setTextStates((prev) => [
          ...prev.filter((x) => x.id !== state.id),
          state,
        ]);
      } catch {
        notify("error");
      }
    },
    goals,
    onSaveGoal: async (goal) => {
      await storage.saveGoal(goal);
      setGoals(await storage.db.readingGoals.toArray());
    },
    draft,
    onOpen: setPreview,
    navigate,
    resume,
    updateSettings,
  };
  if (loading) return <LoadingState label={t("loading")} />;
  if (error)
    return (
      <EmptyState
        title={t("storageError")}
        action={<Button onClick={load}>{t("retry")}</Button>}
      />
    );
  return (
    <>
      {activeReading ? (
        <ReadingScreen
          annotations={annotations}
          onSaveAnnotation={common.onSaveAnnotation}
          onDeleteAnnotation={common.onDeleteAnnotation}
          isDark={effectiveTheme === "dark"}
          autoStart={launchId === draft.id}
          onLaunched={() => setLaunchId(null)}
          key={draft.id}
          text={activeText}
          draft={draft}
          settings={settings}
          updateSettings={updateSettings}
          t={t}
          onSave={(value) => {
            if (
              draftRef.current?.stage === "reading" &&
              draftRef.current.id === value.id &&
              draftRef.current.textId === value.textId
            )
              saveDraft(value);
          }}
          onNavigateSection={navigateReaderSection}
          onBack={async (value) => {
            await saveDraft(value);
            navigate("dashboard");
          }}
          onFinish={async (value) => {
            await saveDraft(value);
            navigate("quiz");
          }}
        />
      ) : (
        <div className="app-shell">
          <aside className="sidebar">
            <a className="brand" href="#dashboard">
              <span className="logo-mark">
                <BookOpen size={22} />
              </span>
              readspeed<span className="brand-dot">.</span>
            </a>
            <nav aria-label={t("dashboard")}>
              {navigation.map(({ key, icon: Icon }) => (
                <a
                  key={key}
                  aria-label={t(key)}
                  title={t(key)}
                  aria-current={
                    page === key || (page === "session" && key === "statistics")
                      ? "page"
                      : undefined
                  }
                  href={`#${key}`}
                  className={
                    page === key || (page === "session" && key === "statistics")
                      ? "active"
                      : ""
                  }
                >
                  <Icon size={20} />
                  <span>{t(key)}</span>
                  {page === key && <span className="nav-active-dot" />}
                </a>
              ))}
            </nav>
            <div className="sidebar-bottom">
              <div className="sidebar-note">
                <BookOpen size={25} strokeWidth={1.3} />
                <p>{t("offline")}</p>
                <span>READSPEED</span>
              </div>
              <div className="local-label">
                <ShieldCheck size={15} />
                {t("local")}
              </div>
            </div>
          </aside>
          <div className="main-shell">
            <header className="topbar">
              <div className="breadcrumb">
                ReadSpeed
                <span>/</span>
                <strong>
                  {t(
                    page === "quiz"
                      ? "comprehension"
                      : page === "results"
                        ? "results"
                        : page === "session"
                          ? "sessionDetails"
                          : navigation.some((n) => n.key === page)
                            ? page
                            : "reading",
                  )}
                </strong>
              </div>
              <a href="#dashboard" className="brand mobile-brand">
                readspeed<span>.</span>
              </a>
              <div className="topbar-actions">
                <MobileNativeSelect
                  closeLabel={t("close")}
                  className="language-chip interface-language-select"
                  aria-label={t("uiLanguage")}
                  title={t("uiLanguage")}
                  value={settings.uiLanguage}
                  onChange={(e) =>
                    updateSettings({ uiLanguage: e.target.value })
                  }
                >
                  {Object.keys(languages).map((language) => (
                    <option key={language} value={language}>
                      {t("language" + language)}
                    </option>
                  ))}
                </MobileNativeSelect>
                <span className="vertical-line" />
                <IconButton
                  label={t("theme")}
                  onClick={() =>
                    updateSettings({
                      theme:
                        document.documentElement.dataset.theme === "dark"
                          ? "light"
                          : "dark",
                    })
                  }
                >
                  {effectiveTheme === "dark" ? (
                    <Sun size={19} />
                  ) : (
                    <Moon size={19} />
                  )}
                </IconButton>
                <span className="avatar" aria-hidden="true">
                  r.
                </span>
              </div>
            </header>
            <main className="main-content" id="main-content">
              {activeQuiz ? (
                <Comprehension
                  key={draft.id}
                  text={activeText}
                  draft={draft}
                  t={t}
                  onSave={(value) =>
                    draftRef.current?.id === value.id ? saveDraft(value) : false
                  }
                  onReturn={async (value) => {
                    if (await saveDraft(value)) navigate("reading");
                  }}
                  onComplete={complete}
                />
              ) : page === "results" && result ? (
                <Results
                  onViewSession={common.onViewSession}
                  onStatistics={() => {
                    setStatsFilters({
                      period: "30",
                      language: result.language,
                      textId: result.textId,
                    });
                    navigate("statistics");
                  }}
                  result={result}
                  sessions={sessions}
                  t={t}
                  navigate={navigate}
                  onAgain={() =>
                    setPreview(texts.find((x) => x.id === result.textId))
                  }
                />
              ) : page === "session" ? (
                <SessionDetails
                  session={sessions.find((s) => s.id === sessionId)}
                  sessions={sessions}
                  answers={answers}
                  texts={texts}
                  t={t}
                  settings={settings}
                  navigate={navigate}
                  onOpen={setPreview}
                />
              ) : page === "library" ? (
                <Library
                  {...common}
                  importing={importBusy}
                  onImport={importText}
                  onDeleteText={(text) =>
                    setConfirm({ kind: "deleteText", text })
                  }
                  onClearLibrary={() => setConfirm({ kind: "clearLibrary" })}
                />
              ) : page === "statistics" ? (
                <Statistics {...common} />
              ) : page === "settings" ? (
                <Settings
                  {...common}
                  onExport={exportData}
                  onImport={importData}
                  onClear={() => setConfirm({ kind: "clear" })}
                  install={
                    installPrompt
                      ? async () => {
                          await installPrompt.prompt();
                          setInstallPrompt(null);
                        }
                      : null
                  }
                />
              ) : (
                <Dashboard {...common} />
              )}
            </main>
            <footer className="app-footer">
              <span>{offlineReady ? t("offlineReady") : "ReadSpeed"}</span>
              <span>
                {t("local")}
                <ShieldCheck size={13} />
              </span>
            </footer>
          </div>
          <nav className="bottom-nav" aria-label={t("dashboard")}>
            {navigation.map(({ key, icon: Icon }) => (
              <a
                key={key}
                aria-label={t(key)}
                title={t(key)}
                aria-current={
                  page === key || (page === "session" && key === "statistics")
                    ? "page"
                    : undefined
                }
                href={`#${key}`}
                className={
                  page === key || (page === "session" && key === "statistics")
                    ? "active"
                    : ""
                }
              >
                <Icon size={21} />
                <span>{t(key)}</span>
              </a>
            ))}
          </nav>
        </div>
      )}
      {preview && (
        <TextDetails
          key={preview.id}
          text={preview}
          annotations={annotations}
          onSaveAnnotation={common.onSaveAnnotation}
          onDeleteAnnotation={common.onDeleteAnnotation}
          draft={draft}
          t={t}
          onClose={() => setPreview(null)}
          onStart={requestStart}
          initialMode={preview.editQuestions ? "questions" : "info"}
          onSaveText={async (text) => {
            const savedText = await storage.saveText(text);
            setTexts((prev) =>
              prev.map((x) => (x.id === text.id ? savedText : x)),
            );
            setPreview(savedText);
          }}
        />
      )}
      {importBusy && (
        <Modal
          className="document-dialog import-dialog"
          title={t("importingText")}
          closeLabel={t("cancel")}
          onClose={() => importController.current?.abort()}
        >
          <ImportProgress value={importProgress} t={t} />
          <Button
            variant="secondary"
            onClick={() => importController.current?.abort()}
          >
            {t("cancel")}
          </Button>
        </Modal>
      )}
      {importChoice && (
        <Modal
          className="document-dialog import-dialog"
          title={t("importText")}
          closeLabel={t("close")}
          onClose={() => {
            if (importLanguageBusy) return;
            storage.discardImport(importChoice).catch(() => notify("error"));
            setImportChoice(null);
          }}
        >
          <h3 dir="auto" lang={importChoice.language}>
            {importChoice.title}
          </h3>
          <Select
            label={t("readingLanguage")}
            disabled={importLanguageBusy}
            value={importChoice.language}
            onChange={async (e) => {
              const language = e.target.value;
              setImportLanguageBusy(true);
              setImportLanguageError(false);
              try {
                setImportChoice(
                  await storage.relabelImport(importChoice, language),
                );
              } catch {
                setImportLanguageError(true);
                notify("error");
              } finally {
                setImportLanguageBusy(false);
              }
            }}
          >
            {Object.entries(languages).map(([id, label]) => (
              <option key={id} value={id}>
                {t("language" + id)}
              </option>
            ))}
          </Select>
          {importLanguageBusy && <p role="status">{t("loading")}</p>}
          {importLanguageError && <p role="alert">{t("error")}</p>}
          <ImportProgress
            value={{
              ...importProgress,
              words: importChoice.wordCount ?? importProgress?.words,
            }}
            t={t}
          />
          <p>{t("importChoiceSub")}</p>
          {importChoice.importInfo?.textLayerWarning && (
            <p role="alert" className="form-error">
              {t("pdfUnicodeWarning")}
            </p>
          )}
          <div className="stack-form">
            {[false, true].map((questions) => (
              <Button
                key={String(questions)}
                disabled={importLanguageBusy || importLanguageError}
                variant={questions ? "primary" : "secondary"}
                onClick={async () => {
                  try {
                    const text = await storage.saveText(importChoice);
                    setTexts((prev) => [
                      ...prev.filter((x) => x.id !== text.id),
                      text,
                    ]);
                    setImportChoice(null);
                    setPreview({ ...text, editQuestions: questions });
                    notify("imported");
                  } catch (e) {
                    notify(
                      ["storageCapacity", "memoryCapacity"].includes(
                        resourceError(e).message,
                      )
                        ? resourceError(e).message
                        : "error",
                    );
                  }
                }}
              >
                {t(questions ? "addQuestionsNow" : "saveWithoutQuestions")}
              </Button>
            ))}
          </div>
        </Modal>
      )}
      {confirm && ["deleteText", "clearLibrary"].includes(confirm.kind) && (
        <ConfirmDialog
          className="document-dialog"
          title={t(
            confirm.kind === "deleteText"
              ? "deleteTextTitle"
              : "clearLibraryTitle",
          )}
          body={t(
            confirm.kind === "deleteText"
              ? "deleteTextBody"
              : "clearLibraryBody",
          )}
          confirm={t(
            confirm.kind === "deleteText" ? "deleteText" : "clearLibrary",
          )}
          cancel={t("cancel")}
          closeLabel={t("close")}
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            try {
              ++startRequest.current;
              await draftWrites.current.catch(() => {});
              const id = confirm.text?.id;
              if (confirm.kind === "deleteText") await storage.deleteText(id);
              else await storage.clearLibrary(seedTexts.map((t) => t.id));
              if (!id || draftRef.current?.textId === id) {
                draftRef.current = null;
                setDraft(null);
                setLaunchId(null);
              }
              if (!id || result?.textId === id) setResult(null);
              setPreview(null);
              setConfirm(null);
              await load({ quiet: true });
              notify("libraryDeleted");
            } catch {
              notify("error");
            }
          }}
        />
      )}
      {confirm && !["deleteText", "clearLibrary"].includes(confirm.kind) && (
        <ConfirmDialog
          title={t(confirm.kind === "clear" ? "confirmTitle" : "replaceTitle")}
          body={t(confirm.kind === "clear" ? "confirmBody" : "replaceBody")}
          confirm={t(confirm.kind === "clear" ? "clear" : "abandon")}
          cancel={t("cancel")}
          closeLabel={t("close")}
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            const action = confirm;
            setConfirm(null);
            try {
              if (action.kind === "clear") {
                await storage.clearHistory();
                setSessions([]);
                setAnswers([]);
                notify("cleared");
              } else await start(action.text, action.offset);
            } catch {
              notify("error");
            }
          }}
        />
      )}{" "}
      {quizNavigation && (
        <ConfirmDialog
          title={t("leaveQuizTitle")}
          body={t("leaveQuizBody")}
          confirm={t("leaveQuiz")}
          cancel={t("cancel")}
          closeLabel={t("close")}
          onClose={() => setQuizNavigation(null)}
          onConfirm={async () => {
            const target = quizNavigation;
            if (await saveDraft(leaveQuiz(draftRef.current))) {
              setQuizNavigation(null);
              navigate(target);
            }
          }}
        />
      )}
      <Toast message={toast ? t(toast) : ""} />
    </>
  );
}
const inErrorKeys = {
  invalidFormat: true,
  tooLarge: true,
  encoding: true,
  emptyFile: true,
};

function ImportProgress({ value, t }) {
  if (!value) return <p>{t("loading")}</p>;
  const percent = value.total
    ? Math.min(100, Math.round((value.processed / value.total) * 100))
    : 0;
  return (
    <div className="import-progress" aria-live="polite">
      <p dir="auto">
        <strong>{value.name}</strong>
      </p>
      <p className="small muted">
        {value.format?.toUpperCase()} ·{" "}
        {formatNumber(value.size / 1024 / 1024, t, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}{" "}
        {t("megabytes")}
      </p>
      <progress max="100" value={percent} aria-label={t("importProgress")} />
      <p>
        {t("importSummary", {
          percent: formatNumber(percent, t),
          words: formatNumber(value.words || 0, t),
          sections: formatNumber(value.sections || 0, t),
        })}
      </p>
      <p className="small muted">
        {t("availableStorage")}:{" "}
        {value.available === null
          ? t("storageUnknown")
          : `${formatNumber(value.available / 1024 / 1024, t, { maximumFractionDigits: 0 })} ${t("megabytes")}`}
      </p>
    </div>
  );
}
