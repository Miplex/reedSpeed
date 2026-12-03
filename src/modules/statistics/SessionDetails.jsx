import ContentSource from "../library/ContentSource";
import React from "react";
import { ArrowLeft, BookOpen, Gauge, Target } from "lucide-react";
import { Button, Card, Badge, EmptyState } from "../../components/ui";
import { Metric } from "../dashboard/Dashboard";
import { duration } from "../../core/reading";
import { previousSession } from "../../core/history";
export default function SessionDetails({
  session,
  sessions,
  answers,
  texts,
  t,
  settings,
  navigate,
  onOpen,
}) {
  if (!session)
    return (
      <EmptyState
        title={t("sessionMissing")}
        body={t("sessionMissingHint")}
        action={
          <Button onClick={() => navigate("statistics")}>
            {t("statistics")}
          </Button>
        }
      />
    );
  const source = session.textSnapshot,
    current = texts.find((x) => x.id === session.textId),
    previous = previousSession(sessions, session),
    savedAnswers = answers
      .filter((a) => a.sessionId === session.id)
      .sort((a, b) => a.question - b.question);
  return (
    <div className="session-details">
      <Button variant="text" onClick={() => navigate("statistics")}>
        <ArrowLeft className="directional-icon" size={18} />
        {t("statistics")}
      </Button>
      <div className="page-heading">
        <div>
          <Badge>{t("language" + session.language)}</Badge>
          <h1>{t("sessionDetails")}</h1>
          <h3 dir="auto" lang={session.language}>
            {session.title}
          </h3>
          <p>
            <time dateTime={session.date}>
              {new Date(session.date).toLocaleString(settings.uiLanguage)}
            </time>{" "}
            · {duration(session.seconds)} · {session.words} {t("words")}
          </p>
        </div>
      </div>
      <div className="metrics-grid session-metrics">
        <Metric
          icon={Gauge}
          title={t("averageWpm")}
          value={session.wpm}
          unit={t("wpm")}
        />
        <Metric
          icon={BookOpen}
          title={t("averageCpm")}
          value={session.cpm}
          unit={t("cpm")}
        />
        <Metric
          icon={Target}
          title={t("comprehension")}
          value={session.comprehension ?? "—"}
          unit={session.comprehension === null ? "" : "%"}
        />
      </div>
      {previous && (
        <p className="comparison-note">
          {t("comparison")}:{" "}
          <strong>
            {session.wpm - previous.wpm > 0 ? "+" : ""}
            {session.wpm - previous.wpm} {t("wpm")}
          </strong>
        </p>
      )}
      <Card className="session-source">
        <h2>{t("usedText")}</h2>
        {!source && <p className="muted">{t("legacySnapshot")}</p>}
        {source || current ? (
          <details>
            <summary>{t("viewText")}</summary>
            <ContentSource text={source || current} t={t} />
          </details>
        ) : (
          <p>{t("textUnavailable")}</p>
        )}
        {current && (
          <Button variant="secondary" onClick={() => onOpen(current)}>
            {t("openText")}
          </Button>
        )}
      </Card>
      <Card className="session-answers">
        <h2>{t("yourAnswers")}</h2>
        {!session.totalQuestions ? (
          <p className="muted">{t("unscored")}</p>
        ) : !savedAnswers.length ? (
          <p className="muted">{t("answersUnavailable")}</p>
        ) : (
          savedAnswers.map((a) => {
            const question = source?.questions[a.question];
            return (
              <div key={a.id} className="saved-answer">
                <Badge>
                  {t("question")} {a.question + 1}
                </Badge>
                {question ? (
                  <div>
                    <h3
                      dir={session.language === "ar" ? "rtl" : "ltr"}
                      lang={session.language}
                    >
                      {question.prompt}
                    </h3>
                    <p
                      className={
                        a.answer === question.correct
                          ? "success-text"
                          : "form-error"
                      }
                    >
                      {t("yourAnswer")}:{" "}
                      <bdi
                        dir={session.language === "ar" ? "rtl" : "ltr"}
                        lang={session.language}
                      >
                        {question.options[a.answer]}
                      </bdi>
                    </p>
                    {a.answer !== question.correct && (
                      <p>
                        {t("correctAnswer")}:{" "}
                        <bdi
                          dir={session.language === "ar" ? "rtl" : "ltr"}
                          lang={session.language}
                        >
                          {question.options[question.correct]}
                        </bdi>
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="muted">
                    {t("legacyAnswer")} {a.answer + 1}
                  </p>
                )}
              </div>
            );
          })
        )}
      </Card>
    </div>
  );
}
