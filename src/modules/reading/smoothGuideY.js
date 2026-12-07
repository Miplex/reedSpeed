// Visual projection only: canonical beat/word tracking still uses interpolate().
// Monotone Hermite slopes keep vertical velocity continuous at line boundaries.
export function smoothGuideY(points, beat) {
  if (!points.length) return 0;
  if (beat <= points[0].beat) return points[0].y;
  if (beat >= points.at(-1).beat) return points.at(-1).y;
  let i = 1;
  while (points[i].beat < beat) i++;
  const a = points[i - 1],
    b = points[i];
  const secant = (k) =>
    (points[k + 1].y - points[k].y) / (points[k + 1].beat - points[k].beat);
  const slope = (k) => {
    if (k === 0) return secant(0);
    if (k === points.length - 1) return secant(k - 1);
    const left = secant(k - 1),
      right = secant(k);
    if (left * right <= 0) return 0;
    const h0 = points[k].beat - points[k - 1].beat,
      h1 = points[k + 1].beat - points[k].beat;
    const w0 = 2 * h1 + h0,
      w1 = h1 + 2 * h0;
    return (w0 + w1) / (w0 / left + w1 / right);
  };
  const h = b.beat - a.beat,
    t = (beat - a.beat) / h;
  const y =
    (2 * t ** 3 - 3 * t ** 2 + 1) * a.y +
    (t ** 3 - 2 * t ** 2 + t) * h * slope(i - 1) +
    (-2 * t ** 3 + 3 * t ** 2) * b.y +
    (t ** 3 - t ** 2) * h * slope(i);
  return Math.max(Math.min(a.y, b.y), Math.min(Math.max(a.y, b.y), y));
}
