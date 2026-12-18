import { drawPath, getNoteLabel, getVisibleLifetimeMs, positionAt } from '../notes/note-types.js';

export class HitCircle {
  constructor(ctx, note, comboNumber, radius = 45) {
    this.ctx = ctx;
    this.note = { ...note, type: note.type || 'click' };
    this.x = note.x;
    this.y = note.y;
    this.hitTime = note.time;
    this.comboNumber = comboNumber;
    this.radius = radius;
  }

  draw(songTimeMs, lifetime = getVisibleLifetimeMs(this.note)) {
    const untilHit = this.hitTime - songTimeMs;
    const position = positionAt(this.note, songTimeMs);
    this.x = position.x;
    this.y = position.y;
    if (untilHit < -200) return false;
    if (untilHit > lifetime) return true;

    const progress = Math.max(0, Math.min(1, 1 - untilHit / lifetime));
    drawPath(this.ctx, this.note, 0.85);
    if (untilHit > 0) {
      const approachRadius = this.radius + 90 * (1 - progress);
      this.ctx.beginPath();
      this.ctx.arc(this.x, this.y, approachRadius, 0, Math.PI * 2);
      this.ctx.strokeStyle = `rgba(0, 230, 189, ${progress})`;
      this.ctx.lineWidth = 3;
      this.ctx.stroke();
    }

    this.ctx.beginPath();
    this.ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    this.ctx.fillStyle = 'rgba(20, 20, 25, 0.9)';
    this.ctx.strokeStyle = '#ff66aa';
    this.ctx.lineWidth = 4;
    this.ctx.fill();
    this.ctx.stroke();

    this.ctx.fillStyle = '#fff';
    this.ctx.font = '700 22px Arial';
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(getNoteLabel(this.note, this.comboNumber), this.x, this.y);
    return true;
  }
}
