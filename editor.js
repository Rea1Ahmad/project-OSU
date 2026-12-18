import {
  drawPath,
  getNoteLabel,
  getVisibleLifetimeMs,
  positionAt
} from './notes/note-types.js';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const audioNode = document.getElementById('editor-audio-node');
const mapNameInput = document.getElementById('editor-map-name');
const saveSlotSelect = document.getElementById('editor-save-slot');
const fileLoader = document.getElementById('audio-file-loader');
const urlLoader = document.getElementById('audio-url-loader');
const audioSourceSelect = document.getElementById('audio-source-select');
const externalAudioControls = document.getElementById('external-audio-controls');
const audioFileName = document.getElementById('audio-file-name');
const saveBtn = document.getElementById('editor-save-btn');
const resetBtn = document.getElementById('editor-reset-btn');
const playToggle = document.getElementById('editor-play-toggle');
const timeline = document.getElementById('editor-timeline');
const timeLabel = document.getElementById('current-time-txt');
const timelineEnd = document.getElementById('timeline-end');
const bpmInput = document.getElementById('editor-bpm-input');
const snapSelect = document.getElementById('editor-snap-select');
const coverInput = document.getElementById('editor-cover-input');
const noteCount = document.getElementById('editor-note-count');
const status = document.getElementById('editor-status');
const editorStage = document.querySelector('.editor-stage');
const noteTypeSelect = document.getElementById('editor-note-type');
const noteKeySelect = document.getElementById('editor-note-key');
const noteSpeedInput = document.getElementById('editor-note-speed');
const stageHint = document.getElementById('editor-stage-hint');

const allowedSlots = ['slot_1', 'slot_2', 'slot_3'];
let mapNotes = [];
let cachedAudioData = '';
let audioSource = 'none';
let durationMs = 60000;
let playbackOffsetMs = 0;
let playbackStartedAt = 0;
let editorPlaying = false;
let dirty = false;
let confirmResetTimer;
let pendingPathStart = null;

function resizeCanvas() {
  canvas.width = Math.max(1, canvas.clientWidth);
  canvas.height = Math.max(1, canvas.clientHeight);
  mapNotes = mapNotes.map(note => ({
    ...note,
    ...clampToNoteBounds(note),
    ...(note.pathEnd ? { pathEnd: clampToNoteBounds(note.pathEnd) } : {})
  }));
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function setStatus(message, isError = false) {
  status.textContent = message;
  status.style.color = isError ? '#ff8a9b' : '';
}

function formatTime(ms) {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const centiseconds = Math.floor((ms % 1000) / 10);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centiseconds).padStart(2, '0')}`;
}

function refreshDuration(duration) {
  durationMs = Math.max(1000, Math.round(duration) || 60000);
  timeline.max = String(durationMs);
  timelineEnd.textContent = formatTime(durationMs).slice(0, 5);
}

function updateNoteCount() {
  noteCount.textContent = String(mapNotes.length);
}

function getNoteBounds() {
  const radius = 45;
  return {
    minX: radius,
    maxX: Math.max(radius, canvas.width - radius),
    minY: radius,
    maxY: Math.max(radius, canvas.height - radius)
  };
}

function clampToNoteBounds(point) {
  const bounds = getNoteBounds();
  return {
    x: Math.max(bounds.minX, Math.min(bounds.maxX, point.x)),
    y: Math.max(bounds.minY, Math.min(bounds.maxY, point.y))
  };
}

function updateNoteTools() {
  noteKeySelect.disabled = noteTypeSelect.value !== 'key';
  noteSpeedInput.disabled = noteTypeSelect.value !== 'path';
  stageHint.innerHTML = noteTypeSelect.value === 'path'
    ? '<span class="hint-dot"></span> Moving path: click start, then destination · Stay inside the barrier'
    : '<span class="hint-dot"></span> Click to place inside the barrier · Right-click to remove';
}

function updateCoverPreview(url) {
  const safeUrl = url.trim();
  if (!safeUrl) {
    editorStage.style.backgroundImage = '';
    return;
  }
  editorStage.style.backgroundImage =
    `linear-gradient(rgba(10,12,18,.72), rgba(10,12,18,.86)), url("${safeUrl.replace(/["\\]/g, '')}")`;
  editorStage.style.backgroundPosition = 'center';
  editorStage.style.backgroundSize = 'cover';
}

function stopPlayback() {
  if (!editorPlaying) return;
  playbackOffsetMs = getEditorTimeMs();
  editorPlaying = false;
  audioNode.pause();
  window.BuiltinAudio.stop();
  playToggle.textContent = '▶ Preview';
}

function getEditorTimeMs() {
  if (editorPlaying && audioSource === 'external' && !audioNode.paused) {
    return audioNode.currentTime * 1000;
  }
  if (editorPlaying) {
    return Math.min(durationMs, playbackOffsetMs + performance.now() - playbackStartedAt);
  }
  if (audioSource === 'external' && cachedAudioData && !audioNode.paused) {
    return audioNode.currentTime * 1000;
  }
  return Number(timeline.value) || 0;
}

async function startPlayback(offsetMs) {
  playbackOffsetMs = Math.max(0, Math.min(durationMs, offsetMs));
  playbackStartedAt = performance.now();
  editorPlaying = true;
  playToggle.textContent = 'Ⅱ Pause';
  setStatus('');

  if (audioSource === 'external' && cachedAudioData) {
    audioNode.currentTime = playbackOffsetMs / 1000;
    try {
      await audioNode.play();
    } catch (error) {
      editorPlaying = false;
      playToggle.textContent = '▶ Preview';
      setStatus('Could not play this audio source.', true);
      console.error('Could not play selected audio.', error);
    }
  } else if (audioSource !== 'none') {
    try {
      await window.BuiltinAudio.start(audioSource, Number(bpmInput.value) || 120, playbackOffsetMs);
    } catch (error) {
      editorPlaying = false;
      playToggle.textContent = '▶ Preview';
      setStatus(error.message, true);
      console.error('Could not start built-in preview.', error);
    }
  }
}

function setAudioSource(source) {
  stopPlayback();
  audioSource = source;
  externalAudioControls.hidden = source !== 'external';

  if (source === 'external' && cachedAudioData) {
    audioNode.src = cachedAudioData;
  } else {
    audioNode.pause();
    audioNode.removeAttribute('src');
    audioNode.load();
  }

  if (source === 'none') setStatus('Audio is optional; silent preview follows your BPM grid.');
  else setStatus('');
  dirty = true;
}

function readSlot(slot) {
  const raw = localStorage.getItem(`osu2_map_${slot}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (error) {
    console.error(`Could not parse saved map in ${slot}.`, error);
    setStatus('This slot has invalid saved data and could not be loaded.', true);
    return null;
  }
}

function loadSlot(slot) {
  stopPlayback();
  const map = readSlot(slot);
  const rect = canvas.getBoundingClientRect();
  const savedWidth = Number(map?.canvasWidth) || window.innerWidth;
  const savedHeight = Number(map?.canvasHeight) || window.innerHeight;
  const isStageMap = map?.coordinateSpace === 'stage';
  const scaleX = isStageMap ? canvas.width / savedWidth : window.innerWidth / savedWidth;
  const scaleY = isStageMap ? canvas.height / savedHeight : window.innerHeight / savedHeight;
  mapNotes = Array.isArray(map?.hitObjects)
    ? map.hitObjects.filter(note =>
      Number.isFinite(Number(note.time)) &&
      Number.isFinite(Number(note.x)) &&
      Number.isFinite(Number(note.y))
    ).map(note => {
      const scalePoint = point => clampToNoteBounds({
        x: Number(point.x) * scaleX - (isStageMap ? 0 : rect.left),
        y: Number(point.y) * scaleY - (isStageMap ? 0 : rect.top)
      });
      return {
        ...note,
        ...scalePoint(note),
        time: Number(note.time),
        type: note.type || 'click',
        ...(note.pathEnd ? { pathEnd: scalePoint(note.pathEnd) } : {})
      };
    })
    : [];
  cachedAudioData = typeof map?.audioDataUrl === 'string' ? map.audioDataUrl : '';
  mapNameInput.value = map?.songTitle || 'My Custom Beatmap';
  bpmInput.value = String(Math.min(300, Math.max(40, Number(map?.bpmSetting) || 120)));
  coverInput.value = typeof map?.bgCoverUrl === 'string' ? map.bgCoverUrl : '';
  updateCoverPreview(coverInput.value);
  refreshDuration(Number(map?.totalDurationMs) || 60000);
  playbackOffsetMs = 0;
  pendingPathStart = null;
  timeline.value = '0';
  urlLoader.value = typeof map?.audioUrl === 'string' ? map.audioUrl : '';

  audioSource = map?.audioPreset && window.BuiltinAudio.presets[map.audioPreset]
    ? map.audioPreset
    : (cachedAudioData ? 'external' : 'none');
  if (map?.audioSource === 'none') audioSource = 'none';
  audioSourceSelect.value = audioSource;
  externalAudioControls.hidden = audioSource !== 'external';
  audioFileName.textContent = cachedAudioData
    ? (map?.audioFileName || 'Custom audio loaded')
    : 'No custom track loaded';

  audioNode.pause();
  if (audioSource === 'external' && cachedAudioData) {
    audioNode.src = cachedAudioData;
  } else {
    audioNode.removeAttribute('src');
    audioNode.load();
  }

  updateNoteCount();
  dirty = false;
  setStatus(map ? 'Beatmap loaded.' : 'New slot ready.');
}

const initialSlot = new URLSearchParams(location.search).get('slot');
saveSlotSelect.value = allowedSlots.includes(initialSlot) ? initialSlot : 'slot_1';
loadSlot(saveSlotSelect.value);

saveSlotSelect.addEventListener('change', () => {
  if (dirty && !window.confirm('Discard unsaved changes and switch slots?')) {
    saveSlotSelect.value = saveSlotSelect.dataset.current || 'slot_1';
    return;
  }
  saveSlotSelect.dataset.current = saveSlotSelect.value;
  loadSlot(saveSlotSelect.value);
});
saveSlotSelect.dataset.current = saveSlotSelect.value;

audioSourceSelect.addEventListener('change', () => setAudioSource(audioSourceSelect.value));

fileLoader.addEventListener('change', event => {
  const file = event.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result !== 'string') {
      setStatus('The selected audio could not be read.', true);
      return;
    }
    cachedAudioData = reader.result;
    audioFileName.textContent = file.name;
    audioSourceSelect.value = 'external';
    setAudioSource('external');
    audioNode.src = cachedAudioData;
    dirty = true;
  };
  reader.onerror = () => setStatus('The selected audio could not be read.', true);
  reader.readAsDataURL(file);
});

document.getElementById('audio-url-btn').addEventListener('click', () => {
  const url = urlLoader.value.trim();
  if (!url) {
    setStatus('Paste an audio URL first.', true);
    return;
  }
  cachedAudioData = url;
  audioFileName.textContent = url;
  audioSourceSelect.value = 'external';
  setAudioSource('external');
  audioNode.src = url;
  dirty = true;
});

audioNode.addEventListener('error', () => {
  if (audioSource === 'external') setStatus('Could not load this audio. Check the URL or choose another file.', true);
});
audioNode.addEventListener('ended', () => {
  editorPlaying = false;
  playbackOffsetMs = durationMs;
  timeline.value = String(durationMs);
  playToggle.textContent = '▶ Preview';
});

function getSnappedTime(currentTimeMs) {
  const bpm = Math.min(300, Math.max(40, Number(bpmInput.value) || 120));
  const division = Number(snapSelect.value) || 4;
  const stepMs = (60000 / bpm) / (division / 4);
  return Math.round(currentTimeMs / stepMs) * stepMs;
}

playToggle.addEventListener('click', () => {
  if (editorPlaying) {
    stopPlayback();
    return;
  }
  const offset = Number(timeline.value) || 0;
  startPlayback(offset);
});

timeline.addEventListener('input', () => {
  if (editorPlaying) {
    stopPlayback();
  }
  playbackOffsetMs = Number(timeline.value) || 0;
  if (audioSource === 'external' && cachedAudioData) {
    audioNode.currentTime = playbackOffsetMs / 1000;
  }
});

audioNode.addEventListener('loadedmetadata', () => {
  if (Number.isFinite(audioNode.duration)) {
    refreshDuration(audioNode.duration * 1000);
    timeline.value = String(Math.min(Number(timeline.value), durationMs));
  }
});

for (const input of [
  mapNameInput,
  bpmInput,
  snapSelect,
  coverInput,
  noteTypeSelect,
  noteKeySelect,
  noteSpeedInput
]) {
  input.addEventListener('input', () => { dirty = true; });
  input.addEventListener('change', () => { dirty = true; });
}
coverInput.addEventListener('input', () => updateCoverPreview(coverInput.value));
noteTypeSelect.addEventListener('change', () => {
  pendingPathStart = null;
  updateNoteTools();
});
updateNoteTools();

canvas.addEventListener('contextmenu', event => event.preventDefault());
canvas.addEventListener('mousedown', event => {
  const rect = canvas.getBoundingClientRect();
  const point = clampToNoteBounds({
    x: event.clientX - rect.left,
    y: event.clientY - rect.top
  });
  const x = Math.floor(point.x);
  const y = Math.floor(point.y);
  const time = getSnappedTime(getEditorTimeMs());

  if (event.button === 0) {
    if (noteTypeSelect.value === 'path') {
      if (!pendingPathStart) {
        pendingPathStart = { time: Math.floor(time), x, y };
        dirty = true;
      } else {
        mapNotes.push({
          ...pendingPathStart,
          type: 'path',
          pathEnd: { x, y },
          speed: Math.max(30, Math.min(1200, Number(noteSpeedInput.value) || 180))
        });
        pendingPathStart = null;
        mapNotes.sort((a, b) => a.time - b.time);
      }
    } else {
      const note = {
        time: Math.floor(time),
        x,
        y,
        type: noteTypeSelect.value
      };
      if (note.type === 'key') note.keyNumber = Number(noteKeySelect.value);
      mapNotes.push(note);
      mapNotes.sort((a, b) => a.time - b.time);
    }
    dirty = true;
    updateNoteCount();
  } else if (event.button === 2) {
    for (let i = mapNotes.length - 1; i >= 0; i--) {
      const note = mapNotes[i];
      const startDistance = Math.hypot(x - note.x, y - note.y);
      const endDistance = note.pathEnd
        ? Math.hypot(x - note.pathEnd.x, y - note.pathEnd.y)
        : Infinity;
      const currentPosition = positionAt(note, getEditorTimeMs());
      const currentDistance = Math.hypot(x - currentPosition.x, y - currentPosition.y);
      if (
        Math.abs(note.time - getEditorTimeMs()) <= Math.max(1500, getVisibleLifetimeMs(note)) &&
        Math.min(startDistance, endDistance, currentDistance) <= 48
      ) {
        mapNotes.splice(i, 1);
        dirty = true;
        updateNoteCount();
        break;
      }
    }
  }
});

resetBtn.addEventListener('click', () => {
  if (!resetBtn.classList.contains('confirm-state')) {
    resetBtn.classList.add('confirm-state');
    resetBtn.textContent = 'Confirm clear?';
    window.clearTimeout(confirmResetTimer);
    confirmResetTimer = window.setTimeout(() => {
      resetBtn.classList.remove('confirm-state');
      resetBtn.textContent = 'Clear notes';
    }, 3000);
    return;
  }

  mapNotes = [];
  pendingPathStart = null;
  dirty = true;
  updateNoteCount();
  resetBtn.classList.remove('confirm-state');
  resetBtn.textContent = 'Clear notes';
  window.clearTimeout(confirmResetTimer);
  setStatus('All notes cleared.');
});

saveBtn.addEventListener('click', () => {
  const preset = window.BuiltinAudio.presets[audioSource] ? audioSource : '';
  const packageData = {
    songTitle: mapNameInput.value.trim() || 'Untitled Beatmap',
    totalDurationMs: durationMs,
    audioDataUrl: audioSource === 'external' ? cachedAudioData : '',
    audioUrl: audioSource === 'external' && !cachedAudioData.startsWith('data:')
      ? cachedAudioData
      : '',
    audioFileName: audioSource === 'external' ? audioFileName.textContent : '',
    audioPreset: preset,
    audioSource,
    bgCoverUrl: coverInput.value.trim(),
    bpmSetting: Math.min(300, Math.max(40, Number(bpmInput.value) || 120)),
    coordinateSpace: 'stage',
    canvasWidth: canvas.width,
    canvasHeight: canvas.height,
    canvasLeft: canvas.getBoundingClientRect().left,
    canvasTop: canvas.getBoundingClientRect().top,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    hitObjects: mapNotes
  };

  try {
    localStorage.setItem(`osu2_map_${saveSlotSelect.value}`, JSON.stringify(packageData));
    dirty = false;
    setStatus('Beatmap saved.');
  } catch (error) {
    setStatus('Could not save. This audio file may exceed browser storage; use a smaller file or a built-in track.', true);
    console.error('Could not save beatmap.', error);
  }
});

window.addEventListener('keydown', event => {
  if (event.code === 'Space' && !['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(document.activeElement.tagName)) {
    event.preventDefault();
    playToggle.click();
  }
});

function drawEditorNote(note, index, currentTime) {
  const untilHit = note.time - currentTime;
  const lifetime = getVisibleLifetimeMs(note);
  if (untilHit > lifetime || untilHit < -1000) return;
  const progress = Math.max(0, Math.min(1, 1 - untilHit / lifetime));
  const { x, y } = positionAt(note, currentTime);

  drawPath(ctx, note, 0.85);
  ctx.globalAlpha = untilHit < 0 ? 0.38 : Math.max(0.25, progress);
  ctx.beginPath();
  ctx.arc(x, y, 45, 0, Math.PI * 2);
  ctx.fillStyle = '#171a22';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ff66aa';
  ctx.stroke();
  if (untilHit >= 0) {
    ctx.beginPath();
    ctx.arc(x, y, 45 + 90 * (1 - progress), 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgba(0,230,189,${progress})`;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff';
  ctx.font = '700 18px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(getNoteLabel(note, index + 1), x, y);
}

function animateEditor() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  let currentTime = getEditorTimeMs();

  if (editorPlaying) {
    if (currentTime >= durationMs) {
      stopPlayback();
      currentTime = durationMs;
      timeline.value = String(durationMs);
    } else {
      timeline.value = String(currentTime);
    }
  }

  timeLabel.textContent = formatTime(currentTime);
  const bounds = getNoteBounds();
  ctx.save();
  ctx.strokeStyle = 'rgba(0,230,189,.8)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 7]);
  ctx.strokeRect(
    bounds.minX,
    bounds.minY,
    Math.max(0, bounds.maxX - bounds.minX),
    Math.max(0, bounds.maxY - bounds.minY)
  );
  ctx.restore();
  mapNotes.forEach((note, index) => drawEditorNote(note, index, currentTime));
  if (pendingPathStart) {
    ctx.beginPath();
    ctx.arc(pendingPathStart.x, pendingPathStart.y, 45, 0, Math.PI * 2);
    ctx.strokeStyle = '#00e6bd';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  requestAnimationFrame(animateEditor);
}

animateEditor();

window.addEventListener('beforeunload', event => {
  if (!dirty) return;
  event.preventDefault();
  event.returnValue = '';
});
