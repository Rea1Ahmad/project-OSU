import { readMap, readMapNotes, readStats, SLOTS } from './storage.js';

export class BeatmapLibrary {
  constructor(player) {
    this.player = player;
    this.container = document.getElementById('map-slots');
  }

  render() {
    this.loadStats();
    this.container.replaceChildren();

    SLOTS.forEach((slot, index) => {
      const map = readMap(slot);
      const notes = readMapNotes(map);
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
      playButton.addEventListener('click', () => this.player.start(map));

      if (typeof map?.bgCoverUrl === 'string' && map.bgCoverUrl) {
        card.style.backgroundImage =
          `linear-gradient(160deg, rgba(10,12,18,.45), rgba(10,12,18,.94)), url("${map.bgCoverUrl.replace(/["\\]/g, '')}")`;
      }

      actions.append(editLink, playButton);
      card.append(slotNumber, title, details, actions);
      this.container.append(card);
    });
  }

  loadStats() {
    const stats = readStats();
    document.getElementById('last-score-display').textContent = String(stats.last);
    document.getElementById('best-score-display').textContent = String(stats.best);
    document.getElementById('max-combo-display').textContent = `${stats.combo}x`;
  }
}
