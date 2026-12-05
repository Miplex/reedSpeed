import { previousSession } from "../../core/history";
import BidiText from "../../components/BidiText";
import { contentDirection } from "../../core/textDirection";
import React from "react";
import { Check, Gauge, BookOpen, Target, ArrowRight } from "lucide-react";
import { Button, Card, Badge } from "../../components/ui";
import { Metric } from "../dashboard/Dashboard";
import { duration } from "../../core/reading";
export default function Results({
  result,
  sessions,
  t,
  navigate,
  onAgain,
  onViewSession,
  onStatistics,
}) {
  const previous = previousSession(sessions, result);
  return (
    <div className="results">
      <div className="result-check">
        <Check size={30} />
      </div>
      <Badge>{t("language" + result.language)}</Badge>
      <h1>{t("resultTitle")}</h1>
      <p>{t("resultSub")}</p>
      <h3 dir={contentDirection(result.title)} lang={result.language}>
        <BidiText text={result.title} />
      </h3>
      <div className="metrics-grid">
        <Metric
          icon={Gauge}
          title={t("averageWpm")}
          value={result.wpm}
          unit={t("wpm")}
        />
        <Metric
          icon={BookOpen}
          title={t("averageCpm")}
          value={result.cpm}
          unit={t("cpm")}
        />
        <Metric
          icon={Target}
          title={t("comprehension")}
          value={result.comprehension ?? "—"}
          unit={result.comprehension === null ? "" : "%"}
        />
      </div>
      <Card className="result-details">
        <div>
          <span>{t("elapsed")}</span>
          <strong>{duration(result.seconds)}</strong>
        </div>
        <div>
          <span>{t("words")}</span>
          <strong>{result.words}</strong>
        </div>
        <div>
          <span>{t("correct")}</span>
          <strong>
            {result.totalQuestions
              ? `${result.correctAnswers} / ${result.totalQuestions}`
              : t("unscored")}
          </strong>
        </div>
        {previous && (
          <div>
            <span>{t("comparison")}</span>
            <strong>
              {result.wpm - previous.wpm > 0 ? "+" : ""}
              {result.wpm - previous.wpm} {t("wpm")}
            </strong>
          </div>
        )}
      </Card>
      {onViewSession && (
        <Button variant="text" onClick={() => onViewSession(result.id)}>
          {t("sessionDetails")}
        </Button>
      )}
      <div className="actions result-actions">
        <Button onClick={onAgain}>
          {t("again")}
          <ArrowRight className="directional-icon" size={16} />
        </Button>
        <Button variant="secondary" onClick={() => navigate("library")}>
          {t("library")}
        </Button>
        <Button
          variant="text"
          onClick={onStatistics || (() => navigate("statistics"))}
        >
          {t("statistics")}
        </Button>
      </div>
    </div>
  );
}
