export const SLOTS = ['slot_1', 'slot_2', 'slot_3'];

export function readMap(slot) {
  try {
    const raw = localStorage.getItem(`osu2_map_${slot}`);
    if (!raw) return null;
    const map = JSON.parse(raw);
    return map && typeof map === 'object' && !Array.isArray(map) ? map : null;
  } catch (error) {
    console.error(`Could not read beatmap in ${slot}.`, error);
    return null;
  }
}

export function readMapNotes(map) {
  if (!Array.isArray(map?.hitObjects)) return [];
  return map.hitObjects.filter(note =>
    note &&
    Number.isFinite(Number(note.time)) &&
    Number.isFinite(Number(note.x)) &&
    Number.isFinite(Number(note.y))
  );
}

export function readStats() {
  return {
    last: Number(localStorage.getItem('osu2_last_score')) || 0,
    best: Number(localStorage.getItem('osu2_best_score')) || 0,
    combo: Number(localStorage.getItem('osu2_max_combo')) || 0
  };
}

export function saveResult(score, maxCombo) {
  localStorage.setItem('osu2_last_score', String(score));
  localStorage.setItem(
    'osu2_best_score',
    String(Math.max(score, Number(localStorage.getItem('osu2_best_score')) || 0))
  );
  localStorage.setItem(
    'osu2_max_combo',
    String(Math.max(maxCombo, Number(localStorage.getItem('osu2_max_combo')) || 0))
  );
}
