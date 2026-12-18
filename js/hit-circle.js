export class HitCircle {
  constructor(ctx, x, y, hitTime, comboNumber, radius = 45) {
    this.ctx = ctx;
    this.x = x;
    this.y = y;
    this.hitTime = hitTime;
    this.comboNumber = comboNumber;
    this.radius = radius;
  }

  draw(songTimeMs, lifetime = 1200) {
    const untilHit = this.hitTime - songTimeMs;
    if (untilHit < -200) return false;
    if (untilHit > lifetime) return true;

    const progress = Math.max(0, Math.min(1, 1 - untilHit / lifetime));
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
    this.ctx.fillText(String(this.comboNumber), this.x, this.y);
    return true;
  }
}
