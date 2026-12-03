import { translate, directionFor } from "../services/localization";
import React, { useEffect, useRef } from "react";
import Chart from "chart.js/auto";
export default function ProgressChart({
  sessions,
  metric = "wpm",
  title,
  language,
  theme,
  bar = false,
}) {
  const ref = useRef();
  useEffect(() => {
    const style = getComputedStyle(document.documentElement);
    const colors = [
      style.getPropertyValue("--primary").trim(),
      style.getPropertyValue("--success").trim(),
      style.getPropertyValue("--warning").trim(),
      style.getPropertyValue("--muted").trim(),
    ];
    let labels, datasets;
    if (bar) {
      const groups = {};
      sessions.forEach((s) => {
        const date = new Date(s.date);
        date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
        date.setHours(0, 0, 0, 0);
        const key = date.toISOString();
        groups[key] = (groups[key] || 0) + 1;
      });
      const keys = Object.keys(groups).sort();
      labels = keys.map((d) =>
        new Date(d).toLocaleDateString(language, {
          day: "numeric",
          month: "short",
        }),
      );
      datasets = [
        {
          label: translate(language, "sessions"),
          data: keys.map((k) => groups[k]),
          backgroundColor: colors[0],
          borderRadius: 5,
          maxBarThickness: 40,
        },
      ];
    } else {
      const sorted = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
      labels = sorted.map((s) =>
        new Date(s.date).toLocaleDateString(language, {
          day: "numeric",
          month: "short",
        }),
      );
      datasets = ["ru", "en", "tr", "ar"]
        .filter((l) =>
          sorted.some((s) => s.language === l && s[metric] !== null),
        )
        .map((l, i) => ({
          label: translate(language, "language" + l),
          data: sorted.map((s) => (s.language === l ? s[metric] : null)),
          borderColor: colors[i],
          backgroundColor: colors[i] + "12",
          fill: true,
          spanGaps: true,
          pointRadius: 4,
          pointHoverRadius: 6,
          borderWidth: 2,
          tension: 0.35,
        }));
    }
    const chart = new Chart(ref.current, {
      type: bar ? "bar" : "line",
      data: { labels, datasets },
      options: {
        locale: language === "ar" ? "ar-u-nu-arab" : language,
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          tooltip: {
            rtl: directionFor(language) === "rtl",
            textDirection: directionFor(language),
          },
          legend: {
            rtl: directionFor(language) === "rtl",
            textDirection: directionFor(language),
            display: !bar,
            position: "bottom",
            labels: {
              color: style.getPropertyValue("--muted"),
              usePointStyle: true,
              boxWidth: 6,
              padding: 20,
            },
          },
        },
        scales: {
          x: {
            reverse: directionFor(language) === "rtl",
            grid: { display: false },
            ticks: {
              color: style.getPropertyValue("--muted"),
              maxTicksLimit: 6,
            },
            border: { display: false },
          },
          y: {
            beginAtZero: true,
            ...(metric === "comprehension" && !bar ? { max: 100 } : {}),
            ticks: {
              color: style.getPropertyValue("--muted"),
              maxTicksLimit: 5,
              precision: 0,
            },
            grid: { color: style.getPropertyValue("--border") },
            border: { display: false },
          },
        },
      },
    });
    return () => chart.destroy();
  }, [sessions, metric, language, theme, bar]);
  return (
    <div className="chart-wrap">
      <canvas
        ref={ref}
        role="img"
        aria-label={title}
        lang={language}
        dir={directionFor(language)}
      />
    </div>
  );
}
