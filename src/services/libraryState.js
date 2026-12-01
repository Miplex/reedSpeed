/** Backfill metadata from actual completed history, without replacing user preferences. */
export async function reconcileHistoryMetadata(tx) {
  const [sessions, states] = await Promise.all([
    tx.table("sessions").toArray(),
    tx.table("textStates").toArray(),
  ]);
  const existing = new Map(states.map((s) => [s.id, s])),
    latest = new Map();
  for (const session of sessions) {
    if (
      typeof session.textId !== "string" ||
      !Number.isFinite(Date.parse(session.date)) ||
      !(session.seconds > 0)
    )
      continue;
    const old = latest.get(session.textId);
    if (!old || Date.parse(old.date) < Date.parse(session.date))
      latest.set(session.textId, session);
  }
  const updates = [];
  for (const [id, session] of latest) {
    const state = existing.get(id);
    if (
      !state ||
      !state.lastReadAt ||
      Date.parse(state.lastReadAt) < Date.parse(session.date)
    )
      updates.push({
        id,
        favorite: false,
        progress: 100,
        ...state,
        lastReadAt: session.date,
      });
  }
  if (updates.length) await tx.table("textStates").bulkPut(updates);
}
