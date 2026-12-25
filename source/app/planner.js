// Planning logic only (no screen code). Times are minutes after midnight.
(function (root) {
  const round5 = m => Math.ceil(m / 5) * 5;
  const overlaps = (a, b) => a.start < b.end && b.start < a.end;

  function plan({ tasks, events, blocks, now, dayStart, dayEnd }) {
    const from = Math.max(dayStart, round5(now));
    const byId = new Map(tasks.map(t => [t.id, t]));
    const kept = [];

    for (const b of blocks) {
      const t = byId.get(b.taskId);
      if (!t) continue;
      if (t.done) {
        // Keep finished work as history and free any time left over.
        if (b.start < now) kept.push({ ...b, end: Math.min(b.end, from) });
      } else if (b.start <= now && now < b.end && !events.some(e => overlaps(b, e))) {
        kept.push({ ...b }); // never move what you are working on
      }
    }

    const placed = new Set(kept.map(b => b.taskId));
    const queue = tasks
      .filter(t => !t.done && !placed.has(t.id))
      .sort((a, b) => a.priority - b.priority || (a.due || '9999').localeCompare(b.due || '9999'));

    const result = [...kept];
    const unplaced = [];
    for (const t of queue) {
      const busy = [...events, ...result].sort((a, b) => a.start - b.start);
      let start = from;
      for (const x of busy) {
        if (overlaps({ start, end: start + t.mins }, x)) start = x.end;
      }
      if (start + t.mins <= dayEnd) result.push({ taskId: t.id, start, end: start + t.mins });
      else unplaced.push(t.id);
    }
    result.sort((a, b) => a.start - b.start);
    return { blocks: result, unplaced };
  }

  // What would change if the proposal were accepted.
  function diff(oldBlocks, newBlocks) {
    const before = new Map(oldBlocks.map(b => [b.taskId, b]));
    const after = new Map(newBlocks.map(b => [b.taskId, b]));
    const changes = [];
    for (const [id, b] of after) {
      const a = before.get(id);
      if (!a) changes.push({ taskId: id, type: 'added', to: b });
      else if (a.start !== b.start || a.end !== b.end) changes.push({ taskId: id, type: 'moved', from: a, to: b });
    }
    for (const [id, a] of before) {
      if (!after.has(id)) changes.push({ taskId: id, type: 'removed', from: a });
    }
    return changes;
  }

  const api = { plan, diff };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Planner = api;
})(this);
