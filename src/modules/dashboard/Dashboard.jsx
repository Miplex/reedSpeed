import { textMetrics } from "../../core/content";
import BidiText from "../../components/BidiText";
import { contentDirection } from "../../core/textDirection";
import React from "react";
import Goals from "../goals/Goals";
import {
  ArrowUpRight,
  ArrowRight,
  BookOpen,
  Gauge,
  Target,
  Layers,
  Sparkles,
  Play,
} from "lucide-react";
import { Button, Card, EmptyState, TextCard, Badge } from "../../components/ui";
import ProgressChart from "../../components/Chart";
import { TextAnalyzer, duration } from "../../core/reading";
export function Metric({ icon: Icon, title, value, unit, detail }) {
  return (
    <Card className="metric">
      <div className="metric-top">
        <span>{title}</span>
        <Icon size={19} />
      </div>
      <div className="metric-number">
        {value}
        <small>{unit}</small>
      </div>
      {detail && <span className="muted small">{detail}</span>}
    </Card>
  );
}
export default function Dashboard({
  t,
  goals = [],
  onSaveGoal,
  settings,
  sessions,
  texts,
  draft,
  onOpen,
  navigate,
  resume,
}) {
  const same = sessions.filter((s) => s.language === settings.readingLanguage);
  const avg = (key) =>
    same.length
      ? Math.round(same.reduce((n, s) => n + s[key], 0) / same.length)
      : "—";
  const scored = same.filter((s) => s.comprehension !== null);
  const recommended =
    texts.find((x) => x.language === settings.readingLanguage) || texts[0];
  const week = same.filter(
    (s) => Date.now() - Date.parse(s.date) < 7 * 86400000,
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow brand-eyebrow">{t("brandEyebrow")}</div>
          <h1>{t("welcome")}</h1>
          <p>{t("welcomeSub")}</p>
        </div>
        <span className="date-label">
          {new Date().toLocaleDateString(settings.uiLanguage, {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
        </span>
      </div>
      <section className="hero">
        <div className="hero-copy">
          <Badge>
            <Sparkles size={13} />
            {t("tagline")}
          </Badge>
          <h2>{t("ready")}</h2>
          <p>{t("readySub")}</p>
          <Button onClick={() => (draft ? resume() : onOpen(recommended))}>
            <Play size={16} fill="currentColor" />
            {t(draft ? "continue" : "start")}
            <ArrowRight className="directional-icon" size={18} />
          </Button>
        </div>
        <div className="book-scene" aria-hidden="true">
          <div className="scene-circle" />
          <div className="floating-line line-one" />
          <div className="floating-line line-two" />
          <div className="book book-back" />
          <div className="book book-front">
            <span className="book-mark">r.</span>
            <span className="book-title">{t("bookCover")}</span>
            <div className="book-wave" />
            <span className="book-foot">READSPEED / 01</span>
          </div>
          <span className="scene-dot dot-one" />
          <span className="scene-dot dot-two" />
        </div>
      </section>
      <Goals goals={goals} sessions={sessions} t={t} onSaveGoal={onSaveGoal} />
      <div className="section-heading">
        <h2>{t("yourProgress")}</h2>
        <span className="muted small">
          {t("language" + settings.readingLanguage)} · {t("allTime")}
        </span>
      </div>
      <div className="metrics-grid">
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
        <Metric icon={Layers} title={t("sessions")} value={same.length} />
      </div>
      <div className={`dashboard-grid ${same.length ? "" : "no-history"}`}>
        <Card className="progress-card">
          <div className="section-heading">
            <h2>{t("speedChart")}</h2>
            <Badge>{t("week")}</Badge>
          </div>
          {week.length ? (
            <ProgressChart
              sessions={week}
              title={t("speedChart")}
              language={settings.uiLanguage}
              theme={settings.resolvedTheme || settings.theme}
            />
          ) : (
            <EmptyState
              compact
              title={t("firstTitle")}
              body={t("firstSub")}
              action={
                <Button variant="secondary" onClick={() => onOpen(recommended)}>
                  {t("start")}
                  <ArrowUpRight className="directional-icon" size={16} />
                </Button>
              }
            />
          )}
        </Card>
        <Card className={`recent-card ${same.length ? "has-recent" : ""}`}>
          <div className="section-heading">
            <h2>{t("recent")}</h2>
            <BookOpen size={18} />
          </div>
          {same.length ? (
            <>
              <Badge>{t("language" + same[0].language)}</Badge>
              <h3 dir={contentDirection(same[0].title)} lang={same[0].language}>
                <BidiText text={same[0].title} />
              </h3>
              <div className="recent-value">
                {same[0].wpm}
                <small>{t("wpm")}</small>
              </div>
              <p className="muted">
                {duration(same[0].seconds)} ·{" "}
                {new Date(same[0].date).toLocaleDateString(settings.uiLanguage)}
              </p>
              <Button
                variant="secondary"
                onClick={() => navigate("statistics")}
              >
                {t("statistics")}
                <ArrowRight className="directional-icon" size={16} />
              </Button>
            </>
          ) : (
            <>
              <div className="recent-illustration">
                <BookOpen size={42} strokeWidth={1} />
              </div>
              <h3>{t("noHistory")}</h3>
              <p className="muted small">{t("notEnough")}</p>
            </>
          )}
        </Card>
      </div>
      <div className="section-heading">
        <h2>{t("recommended")}</h2>
        <Button variant="text" onClick={() => navigate("library")}>
          {t("viewAll")}
          <ArrowRight className="directional-icon" size={17} />
        </Button>
      </div>
      <div className="recommend-grid">
        {[recommended, ...texts.filter((x) => x.id !== recommended.id)]
          .slice(0, 2)
          .map((text) => (
            <TextCard
              key={text.id}
              text={text}
              t={t}
              onOpen={onOpen}
              featured
              analysis={textMetrics(text)}
            />
          ))}
      </div>
    </>
  );
}
