import { HitCircle } from './hit-circle.js';
import { readMapNotes, saveResult } from './storage.js';
import { getVisibleLifetimeMs, positionAt } from '../notes/note-types.js';

export class RhythmPlayer {
  constructor(canvas, library) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.library = library;
    this.mainMenu = document.getElementById('main-menu');
    this.gameHud = document.getElementById('game-hud');
    this.resultOverlay = document.getElementById('result-overlay');
    this.panicOverlay = document.getElementById('low-health-overlay');
    this.healthFill = document.getElementById('health-fill');
    this.liveScore = document.getElementById('live-score');
    this.liveAccuracy = document.getElementById('live-accuracy');
    this.liveCombo = document.getElementById('live-combo');
    this.audio = document.getElementById('game-audio-node');
    this.state = 'menu';
    this.cursor = { x: canvas.width / 2, y: canvas.height / 2 };
    this.trail = [];
    this.reset();
    this.bindInput();
  }

  reset() {
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.hp = 100;
    this.earnedPoints = 0;
    this.maxPossiblePoints = 0;
    this.noteIndex = 0;
    this.liveCircles = [];
    this.hitScores = [];
  }

  resize() {
    this.canvas.width = Math.max(1, this.canvas.clientWidth);
    this.canvas.height = Math.max(1, this.canvas.clientHeight);
  }

  start(map) {
    this.reset();
    this.originalMap = map;
    this.map = this.scaleMap(map);
    this.hasAudio = Boolean(this.map.audioDataUrl?.trim());
    this.hasBuiltinAudio = Boolean(
      this.map.audioPreset && window.BuiltinAudio?.presets[this.map.audioPreset]
    );
    this.state = 'playing';
    this.trail = [];
    this.mainMenu.style.display = 'none';
    this.resultOverlay.style.display = 'none';
    this.gameHud.style.display = 'block';
    this.panicOverlay.className = '';
    document.body.classList.add('playing-mode');

    if (this.map.bgCoverUrl) {
      document.body.style.backgroundImage =
        `linear-gradient(rgba(0,0,0,.75), rgba(0,0,0,.75)), url("${this.map.bgCoverUrl.replace(/["\\]/g, '')}")`;
      document.body.style.backgroundSize = 'cover';
      document.body.style.backgroundPosition = 'center';
    }

    this.updateHud(0);
    this.gameStartTime = performance.now();

    if (this.hasAudio) {
      this.audio.src = this.map.audioDataUrl;
      this.audio.currentTime = 0;
      this.audio.play().catch(() => {
        this.hasAudio = false;
      });
    } else if (this.hasBuiltinAudio) {
      window.BuiltinAudio.start(
        this.map.audioPreset,
        Number(this.map.bpmSetting) || 120,
        0
      ).catch(error => console.error('Could not start built-in audio.', error));
    }
    requestAnimationFrame(timestamp => this.animate(timestamp));
  }

  scaleMap(map) {
    const savedWidth = Number(map.canvasWidth) || this.canvas.width;
    const savedHeight = Number(map.canvasHeight) || this.canvas.height;
    const scaleX = this.canvas.width / savedWidth;
    const scaleY = this.canvas.height / savedHeight;
    const viewportWidth = Number(map.viewportWidth) || this.canvas.width;
    const viewportHeight = Number(map.viewportHeight) || this.canvas.height;
    return {
      ...map,
      hitObjects: readMapNotes(map)
        .map(note => {
          const scalePoint = point => ({
            x: Math.max(45, Math.min(this.canvas.width - 45, map.coordinateSpace === 'stage'
              ? (Number(map.canvasLeft || 0) + Number(point.x) * scaleX) * this.canvas.width / viewportWidth
              : Number(point.x) * this.canvas.width / savedWidth)),
            y: Math.max(45, Math.min(this.canvas.height - 45, map.coordinateSpace === 'stage'
              ? (Number(map.canvasTop || 0) + Number(point.y) * scaleY) * this.canvas.height / viewportHeight
              : Number(point.y) * this.canvas.height / savedHeight))
          });
          return {
            ...note,
            ...scalePoint(note),
            type: note.type || 'click',
            ...(note.pathEnd ? { pathEnd: scalePoint(note.pathEnd) } : {})
          };
        })
        .sort((a, b) => a.time - b.time)
    };
  }

  songTime() {
    if (this.hasAudio && !this.audio.paused) return this.audio.currentTime * 1000;
    return performance.now() - this.gameStartTime;
  }

  updateHud(hpDelta) {
    this.hp = Math.max(0, Math.min(100, this.hp + hpDelta));
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.liveScore.textContent = String(this.score).padStart(6, '0');
    this.liveCombo.textContent = `${this.combo}x`;
    const accuracy = this.maxPossiblePoints === 0
      ? 100
      : (this.earnedPoints / this.maxPossiblePoints) * 100;
    this.liveAccuracy.textContent = `${accuracy.toFixed(2)}%`;
    this.healthFill.style.width = `${this.hp}%`;
    this.healthFill.style.background =
      this.hp > 50 ? '#00ffcc' : this.hp > 20 ? '#ffaa00' : '#ff0000';
    this.panicOverlay.className = this.hp <= 20 ? 'critical-state' : '';
    if (this.hp <= 0) this.end(true);
  }

  bindInput() {
    window.addEventListener('mousemove', event => {
      const rect = this.canvas.getBoundingClientRect();
      this.cursor.x = event.clientX - rect.left;
      this.cursor.y = event.clientY - rect.top;
      if (this.state === 'playing') {
        this.trail.push({ x: this.cursor.x, y: this.cursor.y, time: performance.now() });
      }
    });
    this.canvas.addEventListener('mousedown', event => {
      if (event.button === 0) this.attemptHit();
    });
    window.addEventListener('keydown', event => {
      if (
        this.state === 'playing' &&
        !event.repeat &&
        (event.key.toLowerCase() === 'z' || event.key.toLowerCase() === 'x' ||
          ['1', '2', '3'].includes(event.key))
      ) {
        if (['1', '2', '3'].includes(event.key)) this.attemptHit('key', Number(event.key));
        else this.attemptHit('pointer');
      }
    });
    document.getElementById('result-restart-btn').addEventListener('click', () => {
      this.start(this.originalMap);
    });
    document.getElementById('result-menu-btn').addEventListener('click', () => this.returnToMenu());
  }

  attemptHit(inputType = 'pointer', keyNumber = null) {
    if (this.state !== 'playing') return;
    const songTime = this.songTime();
    for (let i = 0; i < this.liveCircles.length; i++) {
      const circle = this.liveCircles[i];
      const position = positionAt(circle.note, songTime);
      circle.x = position.x;
      circle.y = position.y;
      if (circle.note.type === 'key') {
        if (inputType !== 'key' || Number(circle.note.keyNumber || 1) !== keyNumber) continue;
      } else {
        if (inputType !== 'pointer') continue;
        if (Math.hypot(this.cursor.x - circle.x, this.cursor.y - circle.y) > circle.radius) continue;
      }
      const diff = Math.abs(songTime - circle.hitTime);
      if (diff > 600) return;

      this.liveCircles.splice(i, 1);
      this.maxPossiblePoints += 300;
      if (diff <= 100) {
        this.combo++;
        this.score += 300 * this.combo;
        this.earnedPoints += 300;
        this.hitScores.push({ text: '300', color: '#00ffcc', x: circle.x, y: circle.y, expires: performance.now() + 500 });
        this.updateHud(5);
      } else if (diff <= 220) {
        this.combo++;
        this.score += 100 * this.combo;
        this.earnedPoints += 100;
        this.hitScores.push({ text: '100', color: '#ffaa00', x: circle.x, y: circle.y, expires: performance.now() + 500 });
        this.updateHud(2);
      } else {
        this.combo = 0;
        this.hitScores.push({ text: 'MISS', color: '#ff3333', x: circle.x, y: circle.y, expires: performance.now() + 500 });
        this.updateHud(-8);
      }
      return;
    }
  }

  animate() {
    if (this.state !== 'playing') return;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const songTime = this.songTime();

    while (
      this.noteIndex < this.map.hitObjects.length &&
      songTime >= this.map.hitObjects[this.noteIndex].time -
        getVisibleLifetimeMs(this.map.hitObjects[this.noteIndex])
    ) {
      const note = this.map.hitObjects[this.noteIndex];
      this.liveCircles.push(new HitCircle(this.ctx, note, this.noteIndex + 1));
      this.noteIndex++;
    }

    this.liveCircles = this.liveCircles.filter(circle => {
      const alive = circle.draw(songTime);
      if (!alive) {
        this.combo = 0;
        this.maxPossiblePoints += 300;
        this.hitScores.push({ text: 'MISS', color: '#ff3333', x: circle.x, y: circle.y, expires: performance.now() + 500 });
        this.updateHud(-10);
      }
      return alive;
    });

    this.drawHitScores();
    this.drawCursor();

    if (
      this.noteIndex >= this.map.hitObjects.length &&
      this.liveCircles.length === 0
    ) {
      this.end(false);
      return;
    }
    requestAnimationFrame(() => this.animate());
  }

  drawHitScores() {
    const now = performance.now();
    this.hitScores = this.hitScores.filter(hit => {
      if (now > hit.expires) return false;
      this.ctx.fillStyle = hit.color;
      this.ctx.font = '700 24px Arial';
      this.ctx.textAlign = 'center';
      this.ctx.fillText(hit.text, hit.x, hit.y - (500 - (hit.expires - now)) * 0.05);
      return true;
    });
  }

  drawCursor() {
    const now = performance.now();
    this.trail = this.trail.filter(point => now - point.time <= 150);
    for (const point of this.trail) {
      const opacity = 1 - (now - point.time) / 150;
      this.ctx.fillStyle = `rgba(255, 102, 170, ${opacity})`;
      const size = 10 * opacity;
      this.ctx.fillRect(point.x - size / 2, point.y - size / 2, size, size);
    }
    this.ctx.beginPath();
    this.ctx.arc(this.cursor.x, this.cursor.y, 8, 0, Math.PI * 2);
    this.ctx.fillStyle = '#fff';
    this.ctx.fill();
    this.ctx.beginPath();
    this.ctx.arc(this.cursor.x, this.cursor.y, 14, 0, Math.PI * 2);
    this.ctx.strokeStyle = '#ff66aa';
    this.ctx.lineWidth = 3;
    this.ctx.stroke();
  }

  end(isFail) {
    if (this.state === 'result') return;
    this.state = 'result';
    document.body.classList.remove('playing-mode');
    if (this.hasAudio) this.audio.pause();
    if (this.hasBuiltinAudio) window.BuiltinAudio.stop();
    this.gameHud.style.display = 'none';
    this.panicOverlay.className = '';
    this.resultOverlay.style.display = 'flex';
    saveResult(this.score, this.maxCombo);
    this.library.loadStats();

    const title = document.getElementById('result-title');
    title.textContent = isFail ? 'FAILED' : 'CLEARED';
    title.style.color = isFail ? '#ff3333' : '#00ffcc';
    document.getElementById('result-score').textContent =
      `Final Score: ${this.score} | Max Combo: ${this.maxCombo}x`;
  }

  returnToMenu() {
    this.state = 'menu';
    document.body.classList.remove('playing-mode');
    this.resultOverlay.style.display = 'none';
    this.mainMenu.style.display = '';
    document.body.style.backgroundImage = 'none';
    document.body.style.backgroundColor = '#0d0e12';
    this.library.render();
  }
}
