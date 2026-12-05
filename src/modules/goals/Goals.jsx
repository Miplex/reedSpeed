import MobileNativeSelect from "../../components/MobileNativeSelect";
import { formatNumber } from "../../services/localization";
import React, { useState, useEffect } from "react";
import { Target, Check, Pencil } from "lucide-react";
import {
  Button,
  Card,
  Modal,
  Input,
  ProgressBar,
  EmptyState,
} from "../../components/ui";
import {
  goalFor,
  goalProgress,
  goalHistory,
  localDay,
  periodStart,
} from "../../core/goals";
export function GoalEditor({
  goals,
  t,
  onSave,
  onClose,
  initialPeriod = "daily",
}) {
  const [period, setPeriod] = useState(initialPeriod);
  const initial = goalFor(goals, period);
  const [metric, setMetric] = useState(initial?.metric || "minutes"),
    [target, setTarget] = useState(
      initial?.target || (initialPeriod === "weekly" ? 60 : 10),
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  function changePeriod(value) {
    setPeriod(value);
    const g = goalFor(goals, value);
    setMetric(g?.metric || "minutes");
    setTarget(g?.target || (value === "weekly" ? 60 : 10));
  }
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave({
        id: crypto.randomUUID(),
        period,
        metric,
        target: Number(target),
        startsOn: localDay(periodStart(new Date(), period)),
        createdAt: new Date().toISOString(),
      });
      onClose();
    } catch (e) {
      setError(e.message === "invalidGoal" ? "invalidGoal" : "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={t("readingGoals")} closeLabel={t("close")} onClose={onClose}>
      <form className="stack-form" onSubmit={submit}>
        <MobileNativeSelect
          closeLabel={t("close")}
          label={t("goalPeriod")}
          value={period}
          onChange={(e) => changePeriod(e.target.value)}
        >
          {["daily", "weekly"].map((k) => (
            <option key={k} value={k}>
              {t(k)}
            </option>
          ))}
        </MobileNativeSelect>
        <MobileNativeSelect
          closeLabel={t("close")}
          label={t("goalMetric")}
          value={metric}
          onChange={(e) => setMetric(e.target.value)}
        >
          {["minutes", "words"].map((k) => (
            <option key={k} value={k}>
              {t(k)}
            </option>
          ))}
        </MobileNativeSelect>
        <label className="select-label">
          <span>{t("goalTarget")}</span>
          <Input
            type="number"
            min="1"
            max={
              metric === "minutes"
                ? period === "daily"
                  ? 1440
                  : 10080
                : 1000000
            }
            step="1"
            required
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          />
        </label>
        <p className="small muted">{t("goalEditHint")}</p>
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
        <Button disabled={busy} type="submit">
          {t("save")}
        </Button>
      </form>
    </Modal>
  );
}
export default function Goals({
  goals = [],
  sessions = [],
  t,
  onSaveGoal,
  history = false,
}) {
  const [editing, setEditing] = useState(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const daily = goalHistory(goals, sessions, "daily", now),
    weekly = goalHistory(goals, sessions, "weekly", now);
  const today = localDay(now),
    closed = daily.filter((g) => g.key < today || g.completed),
    successful = closed.length
      ? Math.round(
          (closed.filter((g) => g.completed).length / closed.length) * 100,
        )
      : null;
  return (
    <>
      <Card className="goals-card">
        <div className="section-heading">
          <h2>
            <Target size={18} />
            {t("readingGoals")}
          </h2>
          <Button variant="text" onClick={() => setEditing("daily")}>
            <Pencil size={15} />
            {t("configure")}
          </Button>
        </div>
        {!goals.length ? (
          <div className="goals-empty">
            <p className="muted">{t("goalsEmpty")}</p>
            <Button variant="secondary" onClick={() => setEditing("daily")}>
              {t("setGoal")}
            </Button>
          </div>
        ) : (
          <div className="goal-grid">
            {["daily", "weekly"].map((period) => {
              const goal = goalFor(goals, period, now);
              if (!goal)
                return (
                  <div key={period}>
                    <h3>{t(period)}</h3>
                    <Button variant="text" onClick={() => setEditing(period)}>
                      {t("setGoal")}
                    </Button>
                  </div>
                );
              const progress = goalProgress(goal, sessions, now);
              return (
                <div key={period}>
                  <div className="goal-heading">
                    <h3>{t(period)}</h3>
                    {progress.completed && (
                      <Check size={18} className="success-text" />
                    )}
                  </div>
                  <p>
                    <strong>
                      {formatNumber(Math.floor(progress.value), t)}
                    </strong>
                    <span className="muted">
                      {" "}
                      / {formatNumber(goal.target, t)} {t(goal.metric)}
                    </span>
                  </p>
                  <ProgressBar value={progress.percent} label={t(period)} />
                </div>
              );
            })}
          </div>
        )}
        <p className="goals-scope small muted">{t("goalsScope")}</p>
        {history && goals.length > 0 && (
          <div className="goal-history">
            <p className="muted small">{t("goalHistoryHint")}</p>
            <h3>
              {t("successfulDays")}:{" "}
              {successful === null ? "—" : `${successful}%`}
            </h3>
            {[
              ["daily", daily],
              ["weekly", weekly],
            ].map(([period, items]) => (
              <details key={period}>
                <summary>
                  {t(period)} · {t("goalHistory")}
                </summary>
                <div className="goal-history-list">
                  {items.length ? (
                    items.map((g) => (
                      <div key={g.key}>
                        <span>
                          <time dateTime={g.key}>
                            {new Date(g.key + "T12:00:00").toLocaleDateString(
                              t.locale || "en",
                            )}
                          </time>
                        </span>
                        <span>
                          {Math.floor(g.value)} / {g.target} {t(g.metric)}
                        </span>
                        <span
                          className={g.completed ? "success-text" : "muted"}
                        >
                          {t(g.completed ? "goalDone" : "goalPending")}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="muted">{t("goalsEmpty")}</p>
                  )}
                </div>
              </details>
            ))}
          </div>
        )}
      </Card>
      {editing && (
        <GoalEditor
          initialPeriod={editing}
          goals={goals}
          t={t}
          onSave={onSaveGoal}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
