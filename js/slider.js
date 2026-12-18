export const SLIDER_LEAD_MS = 1200;

const comboColors = ['#ff66aa', '#38d9ff', '#ffd166', '#b48cff', '#66e3a4'];

export function sliderGeometry(note, width, height) {
  const x = Number(note.x);
  const y = Number(note.y);
  const fallbackDirection = x < width * 0.68 ? 1 : -1;
  const hasEndX = note.endX !== undefined && note.endX !== null && Number.isFinite(Number(note.endX));
  const hasEndY = note.endY !== undefined && note.endY !== null && Number.isFinite(Number(note.endY));
  const endX = hasEndX ? Number(note.endX) : x + fallbackDirection * 110;
  const endY = hasEndY ? Number(note.endY) : y;
  const maxX = Math.max(32, width - 32);
  const maxY = Math.max(32, height - 32);

  return {
    x,
    y,
    endX: Math.max(32, Math.min(maxX, endX)),
    endY: Math.max(32, Math.min(maxY, endY)),
    durationMs: Math.max(400, Math.min(4000, Number(note.durationMs) || 900))
  };
}

export function sliderPosition(slider, progress) {
  const amount = Math.max(0, Math.min(1, progress));
  return {
    x: slider.x + (slider.endX - slider.x) * amount,
    y: slider.y + (slider.endY - slider.y) * amount
  };
}

export function drawDottedPath(ctx, start, end, color, spacing = 14, radius = 2) {
  const distance = Math.hypot(end.x - start.x, end.y - start.y);
  const count = Math.max(1, Math.min(100, Math.floor(distance / spacing)));
  ctx.fillStyle = color;
  for (let index = 0; index <= count; index++) {
    const progress = index / count;
    ctx.beginPath();
    ctx.arc(
      start.x + (end.x - start.x) * progress,
      start.y + (end.y - start.y) * progress,
      radius,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
}

export function sliderColor(index) {
  return comboColors[index % comboColors.length];
}
