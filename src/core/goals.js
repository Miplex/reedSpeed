export function localDay(value = new Date()) {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function periodStart(value, period) {
  const d = new Date(value);
  d.setHours(0, 0, 0, 0);
  if (period === "weekly") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}
export function validateGoal(goal) {
  if (
    !goal ||
    !["daily", "weekly"].includes(goal.period) ||
    !["minutes", "words"].includes(goal.metric) ||
    !Number.isInteger(goal.target) ||
    goal.target < 1 ||
    goal.target >
      (goal.metric === "minutes"
        ? goal.period === "daily"
          ? 1440
          : 10080
        : 1000000) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(goal.startsOn) ||
    localDay(new Date(`${goal.startsOn}T12:00:00`)) !== goal.startsOn
  )
    throw Error("invalidGoal");
  if (
    goal.period === "weekly" &&
    localDay(periodStart(new Date(`${goal.startsOn}T12:00:00`), "weekly")) !==
      goal.startsOn
  )
    throw Error("invalidGoal");
  return goal;
}
export function goalFor(goals, period, date = new Date()) {
  const key = localDay(periodStart(date, period));
  return goals
    .filter((g) => g.period === period && g.startsOn <= key)
    .sort(
      (a, b) =>
        b.startsOn.localeCompare(a.startsOn) ||
        Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
        b.id.localeCompare(a.id),
    )[0];
}
export function goalProgress(goal, sessions, date = new Date()) {
  const start = periodStart(date, goal.period),
    end = new Date(start);
  end.setDate(end.getDate() + (goal.period === "weekly" ? 7 : 1));
  const completed = sessions.filter(
    (s) =>
      Date.parse(s.date) >= +start &&
      Date.parse(s.date) < +end &&
      Number.isFinite(s.words) &&
      Number.isFinite(s.seconds) &&
      s.seconds > 0,
  );
  const value = completed.reduce(
    (n, s) => n + (goal.metric === "minutes" ? s.seconds / 60 : s.words),
    0,
  );
  return {
    key: localDay(start),
    value,
    target: goal.target,
    percent: Math.min(100, (value / goal.target) * 100),
    completed: value >= goal.target,
    metric: goal.metric,
  };
}
export function goalHistory(goals, sessions, period, now = new Date()) {
  const matching = goals.filter((g) => g.period === period);
  if (!matching.length) return [];
  const first = matching.map((g) => g.startsOn).sort()[0];
  const day = new Date(`${first}T12:00:00`),
    last = periodStart(now, period),
    history = [];
  while (localDay(day) <= localDay(last)) {
    const goal = goalFor(goals, period, day);
    if (goal) history.push({ ...goalProgress(goal, sessions, day), period });
    day.setDate(day.getDate() + (period === "weekly" ? 7 : 1));
  }
  return history.reverse();
}
