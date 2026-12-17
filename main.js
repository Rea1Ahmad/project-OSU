import { BeatmapLibrary } from './js/library.js';
import { RhythmPlayer } from './js/player.js';

const canvas = document.getElementById('gameCanvas');

function resizeCanvas() {
  canvas.width = Math.max(1, canvas.clientWidth);
  canvas.height = Math.max(1, canvas.clientHeight);
}

const library = new BeatmapLibrary(null);
const player = new RhythmPlayer(canvas, library);
library.player = player;
library.render();

resizeCanvas();
window.addEventListener('resize', () => {
  resizeCanvas();
  player.resize();
});
