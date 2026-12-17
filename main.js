const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const circleLifetime = 1200;
const hitGracePeriod = 200;

function resizeCanvas() {
  canvas.width = Math.max(1, canvas.clientWidth);
  canvas.height = Math.max(1, canvas.clientHeight);
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

let mouseX = canvas.width / 2;
let mouseY = canvas.height / 2;
let cursorTrail = [];

class HitCircle {
  constructor(x, y, hitTime, comboNumber) {
    this.x = x;
    this.y = y;
    this.radius = 45;
    this.hitTime = hitTime;
    this.spawnTime = hitTime - circleLifetime;
    this.comboNumber = comboNumber || 1;
  }

  draw(songTimeMs) {
    const timeUntilHit = this.hitTime - songTimeMs;

    if (timeUntilHit < -hitGracePeriod) return false;
    if (timeUntilHit > circleLifetime) return true;

    const progress = 1 - (timeUntilHit / circleLifetime);
    const clampedProgress = Math.max(0, Math.min(1, progress));

    const approachRadius =
      this.radius + (this.radius * 2 * (1 - clampedProgress));

    if (timeUntilHit > 0) {
      ctx.beginPath();
      ctx.arc(this.x, this.y, approachRadius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(0, 255, 204, ${clampedProgress})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20, 20, 25, 0.9)';
    ctx.strokeStyle = '#ff66aa';
    ctx.lineWidth = 4;
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.comboNumber, this.x, this.y);

    return true;
  }

  drawInEditor(currentTimeMs, comboNumber) {
    const timeUntilHit = this.hitTime - currentTimeMs;

    if (timeUntilHit > circleLifetime || timeUntilHit < -1000) return;

    let opacity = 1;
    let color = 'rgba(20, 20, 25, 0.9)';

    if (timeUntilHit < 0) {
      opacity = 0.45;
      color = '#333';
    } else {
      opacity = 1 - (timeUntilHit / circleLifetime);
    }

    ctx.globalAlpha = Math.max(0.2, opacity);

    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.strokeStyle = '#ff66aa';
    ctx.lineWidth = 3;
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(comboNumber, this.x, this.y);

    if (timeUntilHit >= 0) {
      const p = 1 - (timeUntilHit / circleLifetime);
      const r = this.radius + (this.radius * 2 * (1 - p));

      ctx.beginPath();
      ctx.arc(this.x, this.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(0, 255, 204, ${p})`;
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
  }
}

// ==========================================
// 1. PLAYER ENGINE (main.html)
// ==========================================

if (document.getElementById('main-menu')) {

  const mainMenu = document.getElementById('main-menu');
  const gameHud = document.getElementById('game-hud');
  const resultOverlay = document.getElementById('result-overlay');
  const panicOverlay = document.getElementById('low-health-overlay');
  const healthFill = document.getElementById('health-fill');
  const liveScoreTxt = document.getElementById('live-score');
  const liveAccuracyTxt = document.getElementById('live-accuracy');
  const liveComboTxt = document.getElementById('live-combo');
  const audioNode = document.getElementById('game-audio-node');
  const slotsContainer = document.getElementById('map-slots');

  let gameState = 'menu';
  let score = 0;
  let combo = 0;
  let maxCombo = 0;
  let hp = 100;
  let earnedPoints = 0;
  let maxPossiblePoints = 0;

  let activeMap = null;
  let hasAudio = false;
  let hasBuiltinAudio = false;
  let gameStartTime = 0;
  let liveCircles = [];
  let noteIndex = 0;
  let hitScores = [];

  function loadMenuStats() {
    document.getElementById('last-score-display').textContent =
      localStorage.getItem('osu2_last_score') || '0';

    document.getElementById('best-score-display').textContent =
      localStorage.getItem('osu2_best_score') || '0';

    document.getElementById('max-combo-display').textContent =
      (localStorage.getItem('osu2_max_combo') || '0') + 'x';
  }

  loadMenuStats();

  document.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();

    mouseX = e.clientX - r.left;
    mouseY = e.clientY - r.top;

    if (gameState === 'playing') {
      cursorTrail.push({
        x: mouseX,
        y: mouseY,
        time: performance.now()
      });
    }
  });

  function readMap(slot) {
    try {
      const savedData = localStorage.getItem(`osu2_map_${slot}`);
      if (!savedData) return null;
      const map = JSON.parse(savedData);
      return map && typeof map === 'object' && !Array.isArray(map) ? map : null;
    } catch (error) {
      console.error(`Could not read beatmap in ${slot}.`, error);
      return null;
    }
  }

  function renderSlots() {
    slotsContainer.replaceChildren();

    ['slot_1', 'slot_2', 'slot_3'].forEach((slot, index) => {
      const map = readMap(slot);
      const notes = Array.isArray(map?.hitObjects)
        ? map.hitObjects.filter(note =>
          note &&
          Number.isFinite(Number(note.time)) &&
          Number.isFinite(Number(note.x)) &&
          Number.isFinite(Number(note.y))
        )
        : [];
      const card = document.createElement('article');
      const slotNumber = document.createElement('span');
      const title = document.createElement('h2');
      const details = document.createElement('p');
      const actions = document.createElement('div');
      const editLink = document.createElement('a');
      const playButton = document.createElement('button');

      card.className = 'map-item-card';
      slotNumber.className = 'slot-number';
      slotNumber.textContent = `SLOT 0${index + 1}`;
      title.textContent = map?.songTitle || 'Empty beatmap slot';
      details.textContent = map
        ? `${notes.length} notes · ${map.bpmSetting || 120} BPM`
        : 'Create a beatmap or load one into this slot.';
      actions.className = 'slot-actions';
      editLink.className = 'slot-edit';
      editLink.href = `editer.html?slot=${slot}`;
      editLink.textContent = map ? 'Edit' : 'Create';
      playButton.className = 'slot-play';
      playButton.type = 'button';
      playButton.textContent = 'Play';
      playButton.disabled = notes.length === 0;
      playButton.addEventListener('click', () => {
        const viewportWidth = Number(map.viewportWidth) || canvas.width;
        const viewportHeight = Number(map.viewportHeight) || canvas.height;
        const scaleX = canvas.width / (Number(map.canvasWidth) || canvas.width);
        const scaleY = canvas.height / (Number(map.canvasHeight) || canvas.height);
        activeMap = {
          ...map,
          hitObjects: notes.map(note => ({
            ...note,
            x: map.coordinateSpace === 'stage'
              ? (Number(map.canvasLeft || 0) + Number(note.x) * scaleX) * canvas.width / viewportWidth
              : Number(note.x) * canvas.width / (Number(map.canvasWidth) || canvas.width),
            y: map.coordinateSpace === 'stage'
              ? (Number(map.canvasTop || 0) + Number(note.y) * scaleY) * canvas.height / viewportHeight
              : Number(note.y) * canvas.height / (Number(map.canvasHeight) || canvas.height)
          }))
        };
        hasAudio = typeof activeMap.audioDataUrl === 'string' && Boolean(activeMap.audioDataUrl.trim());
        hasBuiltinAudio = Boolean(activeMap.audioPreset && window.BuiltinAudio?.presets[activeMap.audioPreset]);

        if (hasAudio) audioNode.src = activeMap.audioDataUrl;
        else audioNode.removeAttribute('src');

        startPlayMode();
      });

      if (typeof map?.bgCoverUrl === 'string' && map.bgCoverUrl) {
        card.style.backgroundImage =
          `linear-gradient(160deg, rgba(10,12,18,.45), rgba(10,12,18,.94)), url("${map.bgCoverUrl.replace(/["\\]/g, '')}")`;
      }

      actions.append(editLink, playButton);
      card.append(slotNumber, title, details, actions);
      slotsContainer.appendChild(card);
    });
  }

  renderSlots();

  function getSongTimeMs() {
    if (hasAudio && !audioNode.paused) {
      return audioNode.currentTime * 1000;
    }

    return performance.now() - gameStartTime;
  }

    function startPlayMode() {
    gameState = 'playing';

    document.body.classList.add('playing-mode');

    score = 0;
    combo = 0;
    maxCombo = 0;
    hp = 100;
    earnedPoints = 0;
    maxPossiblePoints = 0;

    liveCircles = [];
    noteIndex = 0;
    hitScores = [];
    cursorTrail = [];

    mainMenu.style.display = 'none';
    resultOverlay.style.display = 'none';
    gameHud.style.display = 'block';
    panicOverlay.className = '';

    updateHud(0);

    if (activeMap.bgCoverUrl) {
      document.body.style.backgroundImage =
        `linear-gradient(rgba(0,0,0,0.75), rgba(0,0,0,0.75)), url('${activeMap.bgCoverUrl}')`;

      document.body.style.backgroundSize = 'cover';
      document.body.style.backgroundPosition = 'center';
    }

    gameStartTime = performance.now();

    if (hasAudio) {
      audioNode.currentTime = 0;
      audioNode.play().catch(() => {
        hasAudio = false;
      });
    } else if (hasBuiltinAudio) {
      window.BuiltinAudio.start(
        activeMap.audioPreset,
        Number(activeMap.bpmSetting) || 120,
        0
      ).catch(error => console.error('Could not start built-in audio.', error));
    }

    requestAnimationFrame(animatePlay);
  }

  function updateHud(hpDelta) {
    hp = Math.max(0, Math.min(100, hp + hpDelta));

    if (combo > maxCombo) maxCombo = combo;

    liveScoreTxt.textContent = score.toString().padStart(6, '0');
    liveComboTxt.textContent = combo + 'x';

    const acc = maxPossiblePoints === 0
      ? 100
      : (earnedPoints / maxPossiblePoints) * 100;

    liveAccuracyTxt.textContent = acc.toFixed(2) + '%';
    healthFill.style.width = `${hp}%`;

    if (hp > 50) {
      healthFill.style.background = '#00ffcc';
      panicOverlay.className = '';
    } else if (hp > 20) {
      healthFill.style.background = '#ffaa00';
      panicOverlay.className = '';
    } else {
      healthFill.style.background = '#ff0000';
      panicOverlay.className = 'critical-state';
    }

    if (hp <= 0) {
      endGame(true);
    }
  }

  function endGame(isFail) {
    if (gameState === 'result') return;

    gameState = 'result';

    document.body.classList.remove('playing-mode');

    if (hasAudio) audioNode.pause();
    if (hasBuiltinAudio) window.BuiltinAudio.stop();

    gameHud.style.display = 'none';
    panicOverlay.className = '';
    resultOverlay.style.display = 'flex';

    localStorage.setItem('osu2_last_score', score);

    const prevBest = parseInt(
      localStorage.getItem('osu2_best_score') || '0',
      10
    );

    if (score > prevBest) {
      localStorage.setItem('osu2_best_score', score);
    }

    const prevCombo = parseInt(
      localStorage.getItem('osu2_max_combo') || '0',
      10
    );

    if (maxCombo > prevCombo) {
      localStorage.setItem('osu2_max_combo', maxCombo);
    }

    loadMenuStats();

    document.getElementById('result-title').textContent =
      isFail ? 'FAILED' : 'CLEARED';

    document.getElementById('result-title').style.color =
      isFail ? '#ff3333' : '#00ffcc';

    document.getElementById('result-score').textContent =
      `Final Score: ${score} | Max Combo: ${maxCombo}x`;
  }

  function drawCursor() {
    const now = performance.now();

    cursorTrail = cursorTrail.filter(p => now - p.time <= 150);

    for (const point of cursorTrail) {
      const opacity = 1 - ((now - point.time) / 150);
      const size = 10 * opacity;

      ctx.fillStyle = `rgba(255, 102, 170, ${opacity})`;

      ctx.fillRect(
        point.x - size / 2,
        point.y - size / 2,
        size,
        size
      );
    }

    ctx.beginPath();
    ctx.arc(mouseX, mouseY, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(mouseX, mouseY, 14, 0, Math.PI * 2);
    ctx.strokeStyle = '#ff66aa';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  function animatePlay() {
    if (gameState !== 'playing') return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const songTimeMs = getSongTimeMs();

    while (
      noteIndex < activeMap.hitObjects.length &&
      songTimeMs >= activeMap.hitObjects[noteIndex].time - circleLifetime
    ) {
      const t = activeMap.hitObjects[noteIndex];

      liveCircles.push(
        new HitCircle(t.x, t.y, t.time, noteIndex + 1)
      );

      noteIndex++;
    }

    liveCircles = liveCircles.filter(c => {
      const alive = c.draw(songTimeMs);

      if (!alive && gameState === 'playing') {
        combo = 0;
        maxPossiblePoints += 300;

        hitScores.push({
          t: 'MISS',
          c: '#ff3333',
          x: c.x,
          y: c.y,
          e: performance.now() + 500
        });

        updateHud(-10);
      }

      return alive;
    });

    const now = performance.now();

    hitScores = hitScores.filter(h => {
      if (now > h.e) return false;

      ctx.fillStyle = h.c;
      ctx.font = 'bold 24px Arial';
      ctx.textAlign = 'center';

      ctx.fillText(
        h.t,
        h.x,
        h.y - (500 - (h.e - now)) * 0.05
      );

      return true;
    });

    drawCursor();

    if (
      gameState === 'playing' &&
      noteIndex >= activeMap.hitObjects.length &&
      liveCircles.length === 0
    ) {
      endGame(false);
      return;
    }

    requestAnimationFrame(animatePlay);
  }

  function attemptHit() {
    if (gameState !== 'playing') return;

    const songTimeMs = getSongTimeMs();

    for (let i = 0; i < liveCircles.length; i++) {
      const c = liveCircles[i];

      const dist = Math.hypot(
        mouseX - c.x,
        mouseY - c.y
      );

      if (dist <= c.radius) {
        const diff = Math.abs(songTimeMs - c.hitTime);

        if (diff > 600) return;

        liveCircles.splice(i, 1);
        maxPossiblePoints += 300;

        if (diff <= 100) {
          combo++;
          score += 300 * combo;
          earnedPoints += 300;

          hitScores.push({
            t: '300',
            c: '#00ffcc',
            x: c.x,
            y: c.y,
            e: performance.now() + 500
          });

          updateHud(5);

        } else if (diff <= 220) {
          combo++;
          score += 100 * combo;
          earnedPoints += 100;

          hitScores.push({
            t: '100',
            c: '#ffaa00',
            x: c.x,
            y: c.y,
            e: performance.now() + 500
          });

          updateHud(2);

        } else {
          combo = 0;

          hitScores.push({
            t: 'MISS',
            c: '#ff3333',
            x: c.x,
            y: c.y,
            e: performance.now() + 500
          });

          updateHud(-8);
        }

        return;
      }
    }
  }

  canvas.addEventListener('mousedown', (e) => {
    if (e.button === 0) attemptHit();
  });

  window.addEventListener('keydown', (e) => {
    if (
      gameState === 'playing' &&
      !e.repeat &&
      (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'x')
    ) {
      attemptHit();
    }
  });

  document.getElementById('result-restart-btn').onclick =
    () => startPlayMode();

  document.getElementById('result-menu-btn').onclick = () => {
    gameState = 'menu';

    document.body.classList.remove('playing-mode');

    resultOverlay.style.display = 'none';
    mainMenu.style.display = '';

    document.body.style.backgroundImage = 'none';
    document.body.style.backgroundColor = '#0d0e12';
    renderSlots();
  };
}
// ==========================================
// 2. EDITOR ENGINE (editer.html)
// ==========================================

else if (document.getElementById('editor-interface')) {

  const mapNameInput = document.getElementById('editor-map-name');
  const saveSlotSelect = document.getElementById('editor-save-slot');
  const fileLoader = document.getElementById('audio-file-loader');
  const urlLoader = document.getElementById('audio-url-loader');
  const urlBtn = document.getElementById('audio-url-btn');
  const saveBtn = document.getElementById('editor-save-btn');
  const resetBtn = document.getElementById('editor-reset-btn');
  const audioNode = document.getElementById('editor-audio-node');
  const editorPlayToggle = document.getElementById('editor-play-toggle');
  const editorTimeline = document.getElementById('editor-timeline');
  const currentTimeTxt = document.getElementById('current-time-txt');
  const bpmInput = document.getElementById('editor-bpm-input');
  const snapSelect = document.getElementById('editor-snap-select');
  const coverUrlInput = document.getElementById('editor-cover-input');

  let editorMapData = [];
  let cachedAudioDataUrl = '';
  let trackDurationMs = 60000;
  let resetTimeout;

  function enablePlaybackControls(durationMs) {
    trackDurationMs = durationMs;
    editorTimeline.max = trackDurationMs;
    editorTimeline.disabled = false;
    editorPlayToggle.disabled = false;
  }

  function disablePlaybackControls() {
    editorPlayToggle.disabled = true;
    editorTimeline.disabled = true;
    editorPlayToggle.textContent = '▶ Play';
  }

  function updateEditorBackground(url) {
    if (url && url.trim() !== '') {
      document.body.style.backgroundImage =
        `linear-gradient(rgba(13, 14, 18, 0.85), rgba(13, 14, 18, 0.85)), url('${url}')`;

      document.body.style.backgroundSize = 'cover';
      document.body.style.backgroundPosition = 'center';

    } else {
      document.body.style.backgroundImage = 'none';
      document.body.style.backgroundColor = '#0d0e12';
    }
  }

  coverUrlInput.addEventListener('input', (e) => {
    updateEditorBackground(e.target.value);
  });

  function loadSlotData() {
    const slotKey = `osu2_map_${saveSlotSelect.value}`;
    const data = localStorage.getItem(slotKey);

    if (data) {
      const parsed = JSON.parse(data);

      mapNameInput.value = parsed.songTitle || 'Custom Beatmap';
      editorMapData = parsed.hitObjects || [];
      cachedAudioDataUrl = parsed.audioDataUrl || '';

      if (bpmInput) {
        bpmInput.value = parsed.bpmSetting || 120;
      }

      if (coverUrlInput) {
        coverUrlInput.value = parsed.bgCoverUrl || '';
        updateEditorBackground(parsed.bgCoverUrl);
      }

      if (cachedAudioDataUrl) {
        audioNode.src = cachedAudioDataUrl;
      } else {
        audioNode.removeAttribute('src');
        enablePlaybackControls(parsed.totalDurationMs || 60000);
      }

    } else {
      mapNameInput.value = 'My Custom Beatmap';
      editorMapData = [];
      cachedAudioDataUrl = '';

      if (coverUrlInput) {
        coverUrlInput.value = '';
        updateEditorBackground('');
      }

      audioNode.removeAttribute('src');

      enablePlaybackControls(60000);
      editorPlayToggle.disabled = true;
    }
  }

  saveSlotSelect.addEventListener('change', loadSlotData);
  loadSlotData();

  fileLoader.addEventListener('change', (e) => {
    const file = e.target.files[0];

    if (file) {
      const reader = new FileReader();

      reader.onload = function (event) {
        cachedAudioDataUrl = event.target.result;
        audioNode.src = cachedAudioDataUrl;
      };

      reader.readAsDataURL(file);
    }
  });

  urlBtn.addEventListener('click', () => {
    if (urlLoader.value.trim() !== '') {
      cachedAudioDataUrl = urlLoader.value.trim();
      audioNode.src = cachedAudioDataUrl;
    }
  });

  audioNode.addEventListener('loadedmetadata', () => {
    enablePlaybackControls(audioNode.duration * 1000);
  });

  function getEditorTimeMs() {
    if (cachedAudioDataUrl && audioNode.src) {
      return audioNode.currentTime * 1000;
    }

    return parseFloat(editorTimeline.value) || 0;
  }

  function getSnappedTime(currentTimeMs) {
    const bpm = parseFloat(bpmInput.value) || 120;
    const snapDivision = parseInt(snapSelect.value, 10) || 4;

    const beatDurationMs = (60 / bpm) * 1000;
    const tickDurationMs = beatDurationMs / (snapDivision / 4);

    return Math.round(currentTimeMs / tickDurationMs) * tickDurationMs;
  }

  function updateTimelineLabel(ms) {
    const totalSeconds = ms / 1000;
    const mins = Math.floor(totalSeconds / 60);
    const secs = Math.floor(totalSeconds % 60);
    const centiseconds = Math.floor((ms % 1000) / 10);

    currentTimeTxt.textContent =
      `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centiseconds).padStart(2, '0')}`;
  }

  function toggleEditorPlayback() {
    if (!cachedAudioDataUrl || !audioNode.src) return;

    if (audioNode.paused) {
      audioNode.play();
      editorPlayToggle.textContent = '⏸ Pause';
    } else {
      audioNode.pause();
      editorPlayToggle.textContent = '▶ Play';
    }
  }

  editorPlayToggle.addEventListener('click', toggleEditorPlayback);

  editorTimeline.addEventListener('input', (e) => {
    if (cachedAudioDataUrl && audioNode.src) {
      audioNode.currentTime = parseFloat(e.target.value) / 1000;
    }
  });

  resetBtn.addEventListener('click', () => {
    if (resetBtn.classList.contains('confirm-state')) {
      editorMapData = [];

      resetBtn.textContent = 'Remove All';
      resetBtn.classList.remove('confirm-state');

      clearTimeout(resetTimeout);

    } else {
      resetBtn.textContent = 'Are you sure?';
      resetBtn.classList.add('confirm-state');

      resetTimeout = setTimeout(() => {
        resetBtn.textContent = 'Remove All';
        resetBtn.classList.remove('confirm-state');
      }, 3000);
    }
  });

  canvas.addEventListener('contextmenu', e => e.preventDefault());

  canvas.addEventListener('mousedown', (e) => {
    const rect = canvas.getBoundingClientRect();

    const mx = Math.floor(e.clientX - rect.left);
    const my = Math.floor(e.clientY - rect.top);

    const currentTimeMs = getEditorTimeMs();

    if (e.button === 0) {
      const targetSnappedTimestamp = getSnappedTime(currentTimeMs);

      editorMapData.push({
        time: Math.floor(targetSnappedTimestamp),
        x: mx,
        y: my
      });

      editorMapData.sort((a, b) => a.time - b.time);

    } else if (e.button === 2) {
      const targetRadius = 45;

      for (let i = editorMapData.length - 1; i >= 0; i--) {
        const item = editorMapData[i];

        const timeUntilHit = item.time - currentTimeMs;

        if (timeUntilHit <= circleLifetime && timeUntilHit >= -1000) {
          const distance = Math.hypot(mx - item.x, my - item.y);

          if (distance <= targetRadius) {
            editorMapData.splice(i, 1);
            break;
          }
        }
      }
    }
  });

  saveBtn.addEventListener('click', () => {
    const slotKey = `osu2_map_${saveSlotSelect.value}`;

    const mapPackage = {
      songTitle: mapNameInput.value.trim() || 'Custom Beatmap',
      totalDurationMs: trackDurationMs,
      audioDataUrl: cachedAudioDataUrl,
      bgCoverUrl: coverUrlInput.value.trim() || '',
      bpmSetting: parseFloat(bpmInput.value) || 120,
      hitObjects: editorMapData
    };

    try {
      localStorage.setItem(slotKey, JSON.stringify(mapPackage));

      alert(
        `Level saved successfully into ${saveSlotSelect.value.replace('_', ' ')}!`
      );

    } catch (err) {
      alert(
        'Failed to save: Audio file is too large for browser localStorage (~5MB limit). Try a shorter/compressed MP3 or an Audio URL.'
      );
    }
  });

  window.addEventListener('keydown', (e) => {
    if (
      e.key === ' ' &&
      document.activeElement.tagName !== 'INPUT'
    ) {
      e.preventDefault();
      toggleEditorPlayback();
    }
  });

  function animateEditor() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const currentTimeMs = getEditorTimeMs();

    if (cachedAudioDataUrl && audioNode.src && !audioNode.paused) {
      editorTimeline.value = currentTimeMs;
    }

    updateTimelineLabel(currentTimeMs);

    if (
      cachedAudioDataUrl &&
      audioNode.src &&
      audioNode.currentTime >= audioNode.duration
    ) {
      audioNode.pause();
      editorPlayToggle.textContent = '▶ Play';
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.font = '16px monospace';
    ctx.textAlign = 'left';

    ctx.fillText(
      'Left-Click to Place. Right-Click to Delete.',
      30,
      canvas.height - 150
    );

    ctx.fillText(
      `Nodes: ${editorMapData.length}`,
      30,
      canvas.height - 120
    );

    const snappedPreviewTime = getSnappedTime(currentTimeMs);

    ctx.fillStyle = 'rgba(0, 255, 204, 0.4)';

    ctx.fillText(
      `Grid Snap: ${Math.round(snappedPreviewTime)} ms`,
      30,
      canvas.height - 90
    );

    editorMapData.forEach((item, index) => {
      const visualCircle = new HitCircle(
        item.x,
        item.y,
        item.time,
        index + 1
      );

      visualCircle.drawInEditor(currentTimeMs, index + 1);
    });

    requestAnimationFrame(animateEditor);
  }

  animateEditor();
}
