import ChunkedReading from "../modules/reading/ChunkedReading";
import { backupWork } from "../services/backup";
import { resourceError } from "../services/importConfig";
import { importDocument } from "../services/documents";
import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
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
import { translate, languages } from "../services/localization";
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
  const importController = useRef(null);
  const [importProgress, setImportProgress] = useState(null);
  const settingsRef = useRef(defaults);
  const settingsWrites = useRef(Promise.resolve());
  const effectiveTheme =
    settings.theme === "system"
      ? systemDark
        ? "dark"
        : "light"
      : settings.theme;
  const t = useCallback(
    (key) => translate(settings.uiLanguage, key),
    [settings.uiLanguage],
  );
  const notify = (key) => setToast(t(key));
  const navigate = (key) => {
    location.hash = key;
    setPage(key.startsWith("session/") ? "session" : key);
    setSessionId(sessionIdFromHash(`#${key}`));
    window.scrollTo(0, 0);
  };
  async function load() {
    setLoading(true);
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
      ] = await Promise.all([
        storage.settings(),
        storage.db.texts.toArray(),
        storage.db.sessions.orderBy("date").reverse().toArray(),
        storage.draft(),
        storage.db.readingGoals.toArray(),
        storage.db.textStates.toArray(),
        storage.db.answers.toArray(),
        storage.db.annotations.toArray(),
      ]);
      settingsRef.current = prefs;
      setSettings(prefs);
      setGoals(savedGoals);
      setTextStates(savedStates);
      setTexts([
        ...seedTexts,
        ...storedTexts.filter((x) => !seedTexts.some((y) => y.id === x.id)),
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
      setLoading(false);
    }
  }
  useEffect(() => {
    const ready = () => setOfflineReady(true);
    addEventListener("readspeed-offline-ready", ready);
    if (import.meta.env.PROD && navigator.serviceWorker?.controller)
      navigator.serviceWorker.ready.then(ready);
    load();
    const change = () => {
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
    document.documentElement.lang = settings.uiLanguage;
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
    draftRef.current = value;
    setDraft(value);
    try {
      await storage.draft(value);
      if (value) {
        const state = await storage.patchTextState(value.textId, {
          progress: value.stage === "quiz" ? 100 : value.scroll || 0,
          lastOpenedAt: new Date().toISOString(),
        });
        setTextStates((prev) => [
          ...prev.filter((x) => x.id !== state.id),
          state,
        ]);
      }
    } catch {
      notify("error");
    }
  }
  async function start(text, anchorOffset) {
    const value = {
      id: crypto.randomUUID(),
      textId: text.id,
      textSnapshot: snapshotText(text),
      ...(Number.isInteger(anchorOffset) ? { anchorOffset } : {}),
      elapsed: 0,
      stage: "reading",
      scroll: 0,
    };
    await saveDraft(value);
    setLaunchId(value.id);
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
      setImportChoice(text);
    } catch (e) {
      if (e.name === "AbortError") return;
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
            if (draftRef.current?.stage === "reading") saveDraft(value);
          }}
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
                <span className="language-chip">
                  {languages[settings.uiLanguage]}
                </span>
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
                  onSave={saveDraft}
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
          title={t("importText")}
          closeLabel={t("close")}
          onClose={() => {
            storage.discardImport(importChoice).catch(() => notify("error"));
            setImportChoice(null);
          }}
        >
          <h3 dir="auto" lang={importChoice.language}>
            {importChoice.title}
          </h3>
          <ImportProgress
            value={{
              ...importProgress,
              words: importChoice.wordCount ?? importProgress?.words,
            }}
            t={t}
          />
          <p>{t("importChoiceSub")}</p>
          <div className="stack-form">
            {[false, true].map((questions) => (
              <Button
                key={String(questions)}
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
      {confirm && (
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
      <Toast message={toast} />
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
        {value.format?.toUpperCase()} · {(value.size / 1024 / 1024).toFixed(2)}{" "}
        MB
      </p>
      <progress max="100" value={percent} aria-label={t("importProgress")} />
      <p>
        {percent}% · {t("words")}: {value.words?.toLocaleString()} ·{" "}
        {t("importSections")}: {value.sections || 0}
      </p>
      <p className="small muted">
        {t("availableStorage")}:{" "}
        {value.available === null
          ? t("storageUnknown")
          : `${(value.available / 1024 / 1024).toFixed(0)} MB`}
      </p>
    </div>
  );
}
