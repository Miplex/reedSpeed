import MobileNativeSelect from "../../components/MobileNativeSelect";
import { filterSessions } from "../../core/history";
import Goals from "../goals/Goals";
import React, { useState, useEffect } from "react";
import {
  Gauge,
  BookOpen,
  Target,
  Layers,
  Clock,
  AlignLeft,
} from "lucide-react";
import { Card, Tabs, EmptyState, Button } from "../../components/ui";
import { Metric } from "../dashboard/Dashboard";
import ProgressChart from "../../components/Chart";
import { languages } from "../../services/localization";
import { duration } from "../../core/reading";
export default function Statistics({
  sessions,
  settings,
  t,
  navigate,
  goals = [],
  onSaveGoal,
  onViewSession,
  filters,
  onFiltersChange,
}) {
  const [period, setPeriod] = useState(filters?.period || "30"),
    [language, setLanguage] = useState(
      filters?.language || settings.readingLanguage,
    );
  const [textId, setTextId] = useState(filters?.textId || "");
  useEffect(() => {
    onFiltersChange?.({ period, language, textId });
  }, [period, language, textId]);
  const filtered = filterSessions(sessions, { period, language, textId });
  const scored = filtered.filter((s) => s.comprehension !== null),
    sum = (key) => filtered.reduce((n, s) => n + s[key], 0),
    avg = (key) =>
      filtered.length ? Math.round(sum(key) / filtered.length) : "—";
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>{t("statistics")}</h1>
          <p>{t("statsSub")}</p>
        </div>
      </div>
      <Goals
        goals={goals}
        sessions={sessions}
        t={t}
        onSaveGoal={onSaveGoal}
        history
      />
      <div className="stats-toolbar">
        <Tabs
          label={t("statistics")}
          value={period}
          onChange={setPeriod}
          options={["7", "30", "90", "all"].map((k) => ({
            value: k,
            label: t(k === "all" ? "allTime" : `days${k}`),
          }))}
        />
        <MobileNativeSelect
          closeLabel={t("close")}
          label={t("readingLanguage")}
          value={language}
          onChange={(e) => {
            setLanguage(e.target.value);
            setTextId("");
          }}
        >
          {Object.entries(languages).map(([key, name]) => (
            <option key={key} value={key}>
              {t("language" + key)}
            </option>
          ))}
        </MobileNativeSelect>
        <MobileNativeSelect
          closeLabel={t("close")}
          label={t("historyText")}
          value={textId}
          onChange={(e) => setTextId(e.target.value)}
        >
          <option value="">{t("all")}</option>
          {[
            ...new Map(
              sessions
                .filter((s) => s.language === language)
                .map((s) => [s.textId, s.title]),
            ).entries(),
          ].map(([id, title]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </MobileNativeSelect>
      </div>
      <p className="small muted language-note">{t("languageNote")}</p>
      <div className="metrics-grid stats-metrics">
        <Metric
          icon={Gauge}
          title={t("averageWpm")}
          value={avg("wpm")}
          unit={t("wpm")}
        />
        <Metric
          icon={BookOpen}
          title={t("averageCpm")}
          value={avg("cpm")}
          unit={t("cpm")}
        />
        <Metric
          icon={Target}
          title={t("comprehension")}
          value={
            scored.length
              ? Math.round(
                  scored.reduce((n, s) => n + s.comprehension, 0) /
                    scored.length,
                )
              : "—"
          }
          unit="%"
        />
        <Metric icon={Layers} title={t("sessions")} value={filtered.length} />
        <Metric
          icon={Clock}
          title={t("totalTime")}
          value={duration(sum("seconds"))}
        />
        <Metric icon={AlignLeft} title={t("totalWords")} value={sum("words")} />
      </div>
      {!filtered.length ? (
        <Card>
          <EmptyState
            title={t("firstTitle")}
            body={t("notEnough")}
            action={
              <Button onClick={() => navigate("library")}>{t("start")}</Button>
            }
          />
        </Card>
      ) : (
        <>
          <Card className="chart-card">
            <h2>{t("speedChart")}</h2>
            <ProgressChart
              sessions={filtered}
              title={t("speedChart")}
              language={settings.uiLanguage}
              theme={settings.resolvedTheme || settings.theme}
            />
          </Card>
          <div className="chart-grid">
            <Card className="chart-card">
              <h2>{t("comprehensionChart")}</h2>
              {scored.length ? (
                <ProgressChart
                  sessions={scored}
                  metric="comprehension"
                  title={t("comprehensionChart")}
                  language={settings.uiLanguage}
                  theme={settings.resolvedTheme || settings.theme}
                />
              ) : (
                <EmptyState
                  compact
                  title={t("unscored")}
                  body={t("noQuizSub")}
                />
              )}
            </Card>
            <Card className="chart-card">
              <h2>{t("sessionsChart")}</h2>
              <ProgressChart
                sessions={filtered}
                bar
                title={t("sessionsChart")}
                language={settings.uiLanguage}
                theme={settings.resolvedTheme || settings.theme}
              />
            </Card>
          </div>
          <Card className="history-list">
            <h2>{t("sessions")}</h2>
            {filtered.map((s) => (
              <button
                className="history-row history-button"
                key={s.id}
                onClick={() => onViewSession(s.id)}
              >
                <div>
                  <strong dir="auto" lang={s.language}>
                    {s.title}
                  </strong>
                  <span className="muted small">
                    {new Date(s.date).toLocaleDateString(settings.uiLanguage)} ·{" "}
                    {duration(s.seconds)}
                  </span>
                </div>
                <strong>
                  {s.wpm} <small>{t("wpm")}</small>
                </strong>
                <span>
                  {s.comprehension === null ? "—" : `${s.comprehension}%`}
                </span>
              </button>
            ))}
          </Card>
        </>
      )}
    </>
  );
}
