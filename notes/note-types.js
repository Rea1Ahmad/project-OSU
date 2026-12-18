export const CIRCLE_LIFETIME_MS = 1200;

function hasValidPath(note) {
  return note?.type === 'path' &&
    Number.isFinite(Number(note.pathEnd?.x)) &&
    Number.isFinite(Number(note.pathEnd?.y));
}

export function getPathDurationMs(note) {
  if (!hasValidPath(note)) return 0;
  const distance = Math.hypot(note.pathEnd.x - note.x, note.pathEnd.y - note.y);
  const speed = Math.max(30, Math.min(1200, Number(note.speed) || 180));
  return distance / speed * 1000;
}

export function getVisibleLifetimeMs(note) {
  return Math.max(CIRCLE_LIFETIME_MS, getPathDurationMs(note));
}

export function positionAt(note, timeMs) {
  const duration = getPathDurationMs(note);
  if (!duration) return { x: note.x, y: note.y };
  const progress = Math.max(0, Math.min(1, (timeMs - (note.time - duration)) / duration));
  return {
    x: note.x + (note.pathEnd.x - note.x) * progress,
    y: note.y + (note.pathEnd.y - note.y) * progress
  };
}

export function drawPath(ctx, note, alpha = 1) {
  if (!hasValidPath(note)) return;

  const dx = note.pathEnd.x - note.x;
  const dy = note.pathEnd.y - note.y;
  const angle = Math.atan2(dy, dx);
  const arrowSize = 12;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#00e6bd';
  ctx.fillStyle = '#00e6bd';
  ctx.lineWidth = 3;
  ctx.setLineDash([9, 7]);
  ctx.beginPath();
  ctx.moveTo(note.x, note.y);
  ctx.lineTo(note.pathEnd.x, note.pathEnd.y);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.moveTo(note.pathEnd.x, note.pathEnd.y);
  ctx.lineTo(
    note.pathEnd.x - arrowSize * Math.cos(angle - Math.PI / 6),
    note.pathEnd.y - arrowSize * Math.sin(angle - Math.PI / 6)
  );
  ctx.lineTo(
    note.pathEnd.x - arrowSize * Math.cos(angle + Math.PI / 6),
    note.pathEnd.y - arrowSize * Math.sin(angle + Math.PI / 6)
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function getNoteLabel(note, comboNumber) {
  if (note.type === 'key') return String(note.keyNumber || 1);
  if (note.type === 'path') return '➜';
  return String(comboNumber || 1);
}
