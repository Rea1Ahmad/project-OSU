import { drawDottedPath, sliderColor, sliderGeometry, sliderPosition, SLIDER_LEAD_MS } from './slider.js';
import { readMapNotes, saveResult } from './storage.js';

const HEAD_RADIUS = 42;
const FOLLOW_RADIUS = 40;
const MAX_CONNECTOR_GAP_MS = 1800;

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
    this.liveSliders = [];
    this.hitScores = [];
    this.activeSlider = null;
    this.pointerDown = false;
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
    requestAnimationFrame(() => this.animate());
  }

  scaleMap(map) {
    const savedWidth = Number(map.canvasWidth) || this.canvas.width;
    const savedHeight = Number(map.canvasHeight) || this.canvas.height;
    const scaleX = this.canvas.width / savedWidth;
    const scaleY = this.canvas.height / savedHeight;
    const viewportWidth = Number(map.viewportWidth) || this.canvas.width;
    const viewportHeight = Number(map.viewportHeight) || this.canvas.height;
    const scalePoint = (value, axis) => {
      const scale = axis === 'x' ? scaleX : scaleY;
      const stageStart = Number(axis === 'x' ? map.canvasLeft : map.canvasTop) || 0;
      const viewport = axis === 'x' ? viewportWidth : viewportHeight;
      const size = axis === 'x' ? this.canvas.width : this.canvas.height;
      const coordinate = Number(value);
      return map.coordinateSpace === 'stage'
        ? (stageStart + coordinate * scale) * size / viewport
        : coordinate * size / (axis === 'x' ? savedWidth : savedHeight);
    };

    return {
      ...map,
      hitObjects: readMapNotes(map)
        .map(note => ({
          ...note,
          x: scalePoint(note.x, 'x'),
          y: scalePoint(note.y, 'y'),
          ...(note.endX !== undefined ? { endX: scalePoint(note.endX, 'x') } : {}),
          ...(note.endY !== undefined ? { endY: scalePoint(note.endY, 'y') } : {})
        }))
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
      if (event.button !== 0 || this.state !== 'playing') return;
      this.pointerDown = true;
      this.attemptStartSlider();
    });
    window.addEventListener('mouseup', event => {
      if (event.button !== 0) return;
      this.pointerDown = false;
      if (this.activeSlider) this.missSlider(this.activeSlider, 'MISS');
    });
    window.addEventListener('blur', () => {
      this.pointerDown = false;
      if (this.activeSlider) this.missSlider(this.activeSlider, 'MISS');
    });
    document.getElementById('result-restart-btn').addEventListener('click', () => {
      this.start(this.originalMap);
    });
    document.getElementById('result-menu-btn').addEventListener('click', () => this.returnToMenu());
  }

  attemptStartSlider() {
    const songTime = this.songTime();
    const slider = this.liveSliders.find(candidate =>
      candidate.status === 'waiting' &&
      Math.abs(songTime - candidate.note.time) <= 150 &&
      Math.hypot(this.cursor.x - candidate.geometry.x, this.cursor.y - candidate.geometry.y) <= HEAD_RADIUS
    );
    if (!slider) return;
    slider.status = 'holding';
    this.activeSlider = slider;
  }

  missSlider(slider, text) {
    if (slider.status === 'missed' || slider.status === 'complete') return;
    slider.status = 'missed';
    if (this.activeSlider === slider) this.activeSlider = null;
    this.combo = 0;
    this.maxPossiblePoints += 300;
    const position = sliderPosition(
      slider.geometry,
      (this.songTime() - slider.note.time) / slider.geometry.durationMs
    );
    this.hitScores.push({
      text,
      color: '#ff5964',
      x: position.x,
      y: position.y,
      expires: performance.now() + 500
    });
    this.updateHud(-10);
  }

  completeSlider(slider) {
    slider.status = 'complete';
    this.activeSlider = null;
    this.combo++;
    this.score += 300 * this.combo;
    this.maxPossiblePoints += 300;
    this.earnedPoints += 300;
    this.hitScores.push({
      text: '300',
      color: sliderColor(slider.index),
      x: slider.geometry.endX,
      y: slider.geometry.endY,
      expires: performance.now() + 500
    });
    this.updateHud(5);
  }

  animate() {
    if (this.state !== 'playing') return;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const songTime = this.songTime();

    while (
      this.noteIndex < this.map.hitObjects.length &&
      songTime >= this.map.hitObjects[this.noteIndex].time - SLIDER_LEAD_MS
    ) {
      const note = this.map.hitObjects[this.noteIndex];
      this.liveSliders.push({
        note,
        geometry: sliderGeometry(note, this.canvas.width, this.canvas.height),
        index: this.noteIndex,
        status: 'waiting'
      });
      this.noteIndex++;
    }

    this.drawConnectors(songTime);
    this.liveSliders = this.liveSliders.filter(slider => {
      const { note, geometry } = slider;
      const endTime = note.time + geometry.durationMs;

      if (slider.status === 'waiting' && songTime > note.time + 150) {
        this.missSlider(slider, 'MISS');
      }
      if (slider.status === 'holding') {
        const progress = (songTime - note.time) / geometry.durationMs;
        const position = sliderPosition(geometry, progress);
        const onSlider = Math.hypot(this.cursor.x - position.x, this.cursor.y - position.y) <= FOLLOW_RADIUS;
        if (!this.pointerDown || !onSlider) {
          this.missSlider(slider, 'MISS');
        } else if (songTime >= endTime) {
          this.completeSlider(slider);
        }
      }

      if (slider.status === 'waiting' && songTime < note.time + 150) {
        this.drawSliderHead(slider, songTime);
      } else if (slider.status === 'holding') {
        this.drawActiveSlider(slider, songTime);
      } else if (slider.status === 'missed' && songTime < endTime) {
        this.drawDottedSlider(slider, 0.22);
      }
      return songTime < endTime && slider.status !== 'complete';
    });

    this.drawHitScores();
    this.drawCursor();

    if (
      this.noteIndex >= this.map.hitObjects.length &&
      this.liveSliders.length === 0
    ) {
      this.end(false);
      return;
    }
    requestAnimationFrame(() => this.animate());
  }

  drawConnectors(songTime) {
    const notes = this.map.hitObjects;
    for (let index = 1; index < notes.length; index++) {
      const previous = notes[index - 1];
      const next = notes[index];
      const gap = next.time - previous.time;
      if (
        gap > MAX_CONNECTOR_GAP_MS ||
        songTime < previous.time - SLIDER_LEAD_MS ||
        songTime >= next.time - SLIDER_LEAD_MS
      ) continue;

      const previousGeometry = sliderGeometry(previous, this.canvas.width, this.canvas.height);
      const nextGeometry = sliderGeometry(next, this.canvas.width, this.canvas.height);
      drawDottedPath(
        this.ctx,
        { x: previousGeometry.endX, y: previousGeometry.endY },
        { x: nextGeometry.x, y: nextGeometry.y },
        'rgba(255,255,255,0.28)',
        13,
        1.8
      );
    }
  }

  drawDottedSlider(slider, opacity) {
    const { geometry } = slider;
    drawDottedPath(
      this.ctx,
      { x: geometry.x, y: geometry.y },
      { x: geometry.endX, y: geometry.endY },
      `${sliderColor(slider.index)}${Math.round(opacity * 255).toString(16).padStart(2, '0')}`,
      13,
      2
    );
  }

  drawSliderHead(slider, songTime) {
    const { geometry, note, index } = slider;
    const untilStart = note.time - songTime;
    const approach = Math.max(0, Math.min(1, 1 - untilStart / SLIDER_LEAD_MS));
    const color = sliderColor(index);
    this.drawDottedSlider(slider, 0.52);

    if (untilStart > 0) {
      this.ctx.beginPath();
      this.ctx.arc(geometry.x, geometry.y, HEAD_RADIUS + 92 * (1 - approach), 0, Math.PI * 2);
      this.ctx.strokeStyle = `rgba(255,255,255,${0.18 + approach * 0.68})`;
      this.ctx.lineWidth = 2;
      this.ctx.stroke();
    }
    this.drawNoteHead(geometry.x, geometry.y, color, index + 1);
  }

  drawNoteHead(x, y, color, number) {
    this.ctx.beginPath();
    this.ctx.arc(x, y, HEAD_RADIUS, 0, Math.PI * 2);
    this.ctx.fillStyle = 'rgba(12,15,23,0.92)';
    this.ctx.fill();
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = 4;
    this.ctx.stroke();
    this.ctx.beginPath();
    this.ctx.arc(x, y, 4, 0, Math.PI * 2);
    this.ctx.fillStyle = '#fff';
    this.ctx.fill();
    this.ctx.fillStyle = '#fff';
    this.ctx.font = '700 20px "Segoe UI", sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(String(number), x, y);
  }

  drawActiveSlider(slider, songTime) {
    const { geometry } = slider;
    const progress = Math.max(0, Math.min(1, (songTime - slider.note.time) / geometry.durationMs));
    const position = sliderPosition(geometry, progress);
    this.drawDottedSlider(slider, 0.72);
    this.ctx.beginPath();
    this.ctx.arc(position.x, position.y, FOLLOW_RADIUS + 8, 0, Math.PI * 2);
    this.ctx.strokeStyle = 'rgba(255,255,255,0.94)';
    this.ctx.lineWidth = 3;
    this.ctx.stroke();
    this.ctx.beginPath();
    this.ctx.arc(position.x, position.y, 22, 0, Math.PI * 2);
    this.ctx.fillStyle = sliderColor(slider.index);
    this.ctx.fill();
    this.ctx.strokeStyle = '#fff';
    this.ctx.lineWidth = 2;
    this.ctx.stroke();
  }

  drawHitScores() {
    const now = performance.now();
    this.hitScores = this.hitScores.filter(hit => {
      if (now > hit.expires) return false;
      this.ctx.fillStyle = hit.color;
      this.ctx.font = '700 24px "Segoe UI", sans-serif';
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
      this.ctx.fillStyle = `rgba(255,255,255,${opacity * 0.55})`;
      const size = 8 * opacity;
      this.ctx.fillRect(point.x - size / 2, point.y - size / 2, size, size);
    }
    this.ctx.beginPath();
    this.ctx.arc(this.cursor.x, this.cursor.y, 6, 0, Math.PI * 2);
    this.ctx.fillStyle = '#fff';
    this.ctx.fill();
    this.ctx.beginPath();
    this.ctx.arc(this.cursor.x, this.cursor.y, 12, 0, Math.PI * 2);
    this.ctx.strokeStyle = sliderColor(this.combo);
    this.ctx.lineWidth = 2;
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
    title.style.color = isFail ? '#ff5964' : '#00e6bd';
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
