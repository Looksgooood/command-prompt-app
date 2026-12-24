import { SONGS } from "./songs.js";

const SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "H"];
const FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "H"];
const INTL_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const INTL_FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

const state = {
  view: "chords",
  songId: null,
  mode: "notes",
  step: 0,
  chordStep: 0,
  transpose: 0,
  naming: "sv",
  octave: 0,
  playing: false,
  pickRoot: 0,
  pickQuality: "maj",
  songChords: [],
};

const audio = {
  ctx: null,
  master: null,
};

function midiFreq(midi) {
  return 440 * 2 ** ((midi - 69) / 12);
}

function ensureAudio() {
  if (audio.ctx) return audio.ctx;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  audio.ctx = new Ctx();
  audio.master = audio.ctx.createGain();
  audio.master.gain.value = 0.9;
  audio.master.connect(audio.ctx.destination);
  return audio.ctx;
}

async function unlockAudio() {
  const ctx = ensureAudio();
  if (ctx.state === "suspended") await ctx.resume();
}

function playTone(midi, duration = 0.7, when = null, gainValue = 0.22) {
  const ctx = ensureAudio();
  const t = when ?? ctx.currentTime;
  const osc = ctx.createOscillator();
  const overtone = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "triangle";
  overtone.type = "sine";
  osc.frequency.setValueAtTime(midiFreq(midi), t);
  overtone.frequency.setValueAtTime(midiFreq(midi) * 2, t);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(gainValue, t + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain);
  overtone.connect(gain);
  const overGain = ctx.createGain();
  overGain.gain.value = 0.18;
  overtone.disconnect();
  overtone.connect(overGain);
  overGain.connect(gain);
  gain.connect(audio.master);
  osc.start(t);
  overtone.start(t);
  osc.stop(t + duration + 0.03);
  overtone.stop(t + duration + 0.03);
}

function chordMidis(rootPc, quality, transpose) {
  const root = 48 + ((rootPc + transpose) % 12 + 12) % 12;
  if (quality === "7") return [root, root + 4, root + 7, root + 10];
  if (quality === "m7") return [root, root + 3, root + 7, root + 10];
  const third = quality === "min" || quality === "m" || quality === "dim" ? 3 : 4;
  const fifth = quality === "dim" ? 6 : 7;
  return [root, root + third, root + fifth, root + 12];
}

function playChord(rootPc, quality, transpose) {
  const ctx = ensureAudio();
  const notes = chordMidis(rootPc, quality, transpose);
  notes.forEach((midi, i) => {
    playTone(midi, 1.15, ctx.currentTime + i * 0.03, 0.16);
  });
}

function useFlats(song) {
  if (!song) return false;
  return /b|m$/.test(song.key) || song.key.includes("b");
}

function pitchName(pc, flats, naming) {
  const table = naming === "sv" ? (flats ? FLAT : SHARP) : flats ? INTL_FLAT : INTL_SHARP;
  const name = table[((pc % 12) + 12) % 12];
  if (naming === "sv" && name === "Bb") return "B";
  if (naming === "sv" && name === "A#") return "B";
  return name;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function shiftKey(song) {
  const minor = song.key.endsWith("m");
  const raw = minor ? song.key.slice(0, -1) : song.key;
  const pcMap = { C: 0, "C#": 1, Db: 1, D: 2, Eb: 3, E: 4, F: 5, "F#": 6, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11, H: 11 };
  const pc = pcMap[raw] ?? 0;
  const flats = useFlats(song) || state.transpose < 0 || raw.includes("b");
  return pitchName(pc + state.transpose, flats, state.naming) + (minor ? "m" : "");
}

function noteLabel(midi, song) {
  const flats = useFlats(song) || state.transpose < 0;
  return pitchName(midi, flats, state.naming);
}

function displayKey(song) {
  return song.key.replace("Bb", "B♭").replace("Eb", "E♭");
}

function chordLabel(chord, song) {
  const shift = state.view === "song" ? state.transpose : 0;
  const pc = ((chord.root + shift) % 12 + 12) % 12;
  const flats = useFlats(song) || shift < 0;
  const root = state.naming === "sv" ? rootLabel(pc) : pitchName(pc, flats, state.naming);
  const quality =
    chord.quality === "m7"
      ? "m7"
      : chord.quality === "7"
        ? "7"
        : chord.quality === "min" || chord.quality === "m"
          ? "m"
          : chord.quality === "dim"
            ? "dim"
            : "";
  return root + quality;
}

function pickedChord() {
  return { root: state.pickRoot, quality: state.pickQuality };
}

function rememberChord(chord) {
  const last = state.songChords.at(-1);
  if (last && last.root === chord.root && last.quality === chord.quality) return;
  state.songChords.push({ root: chord.root, quality: chord.quality });
}

function currentSong() {
  return SONGS.find((song) => song.id === state.songId) || null;
}

function transposedNotes(song) {
  return song.notes.map((note) => ({
    ...note,
    midi: note.midi + state.transpose,
  }));
}

function lineAround(notes, index) {
  if (!notes.length) return { text: "", markStart: 0, markEnd: 0 };
  let start = index;
  while (start > 0 && !/[.!?]$/.test(notes[start - 1].lyric || "")) start -= 1;
  let end = index;
  while (end < notes.length - 1 && !/[.!?]$/.test(notes[end].lyric || "")) end += 1;
  const parts = [];
  let cursor = 0;
  let markStart = 0;
  let markEnd = 0;
  for (let i = start; i <= end; i += 1) {
    const piece = escapeHtml(notes[i].lyric || "");
    if (!piece) continue;
    if (parts.length) {
      parts.push(" ");
      cursor += 1;
    }
    if (i === index) markStart = cursor;
    parts.push(piece);
    cursor += piece.length;
    if (i === index) markEnd = cursor;
  }
  return { text: parts.join(""), markStart, markEnd };
}

function chordIndexAt(song, beat) {
  let idx = 0;
  song.chords.forEach((chord, i) => {
    if (chord.beat <= beat + 0.001) idx = i;
  });
  return idx;
}

let playTimer = 0;

function stopPlayback() {
  state.playing = false;
  if (playTimer) {
    window.clearTimeout(playTimer);
    playTimer = 0;
  }
}

function playSong(song) {
  stopPlayback();
  state.playing = true;
  const notes = transposedNotes(song);
  const beatSec = 60 / song.bpm;
  const ctx = ensureAudio();
  const startAt = ctx.currentTime + 0.06;
  notes.forEach((note) => {
    playTone(note.midi, Math.max(0.18, note.beats * beatSec * 0.92), startAt + note.beat * beatSec, 0.18);
  });
  song.chords.forEach((chord, i) => {
    const next = song.chords[i + 1];
    const endBeat = next ? next.beat : notes.at(-1).beat + notes.at(-1).beats;
    const when = startAt + Math.max(0, chord.beat) * beatSec;
    const dur = Math.max(0.4, (endBeat - Math.max(0, chord.beat)) * beatSec);
    chordMidis(chord.root, chord.quality, state.transpose).forEach((midi, n) => {
      playTone(midi - 12, dur, when + n * 0.02, 0.05);
    });
  });
  const totalMs = ((notes.at(-1).beat + notes.at(-1).beats) * beatSec + 0.3) * 1000;
  playTimer = window.setTimeout(() => {
    state.playing = false;
    render();
  }, totalMs);
}

function pianoRange(song) {
  if (!song) {
    const base = 48 + state.octave * 12;
    return { low: base, high: base + 24 };
  }
  const notes = transposedNotes(song);
  const midis = notes.map((n) => n.midi);
  let low = Math.min(...midis);
  let high = Math.max(...midis);
  low = Math.max(36, low - (((low % 12) + 12) % 12));
  const highPc = ((high % 12) + 12) % 12;
  high = highPc === 0 ? high : high + (12 - highPc);
  if (high - low < 12) high = low + 12;
  return { low, high };
}

function renderPiano(song, targetMidi) {
  const { low, high } = pianoRange(song);
  const showOctave = !song;
  const whites = [];
  const blacks = [];
  for (let midi = low; midi <= high; midi += 1) {
    const pc = midi % 12;
    const isBlack = [1, 3, 6, 8, 10].includes(pc);
    if (isBlack) blacks.push(midi);
    else whites.push(midi);
  }
  const whiteW = 42;
  const blackW = 26;
  const whiteButtons = whites
    .map((midi) => {
      const target = midi === targetMidi ? " is-target" : "";
      return `<button type="button" class="key white${target}" data-midi="${midi}" aria-label="Ton ${noteLabel(midi, song)}">${noteLabel(midi, song)}</button>`;
    })
    .join("");
  const blackButtons = blacks
    .map((midi) => {
      const whiteIndex = whites.filter((w) => w < midi).length;
      const left = whiteIndex * whiteW - blackW / 2;
      const target = midi === targetMidi ? " is-target" : "";
      return `<button type="button" class="key black${target}" data-midi="${midi}" style="left:${left}px;width:${blackW}px" aria-label="Ton ${noteLabel(midi, song)}"></button>`;
    })
    .join("");
  return `
    <div class="piano-wrap">
      ${
        showOctave
          ? `<div class="piano-tools">
        <button type="button" class="chip" data-act="oct-down">Lägre</button>
        <button type="button" class="chip" data-act="oct-up">Högre</button>
      </div>`
          : ""
      }
      <div class="piano" role="group" aria-label="Piano" style="width:${whites.length * whiteW}px">${whiteButtons}${blackButtons}</div>
    </div>
  `;
}

function bottomBar(active) {
  const tabs = [
    ["songs", "Sånger"],
    ["piano", "Piano"],
    ["chords", "Ackord"],
  ];
  return `<nav class="bar" aria-label="Huvudvy">${tabs
    .map(
      ([id, label]) =>
        `<button type="button" class="tab" data-view="${id}" ${active === id ? 'aria-current="page"' : ""}>${label}</button>`
    )
    .join("")}</nav>`;
}

function renderSongs() {
  return `
    <main class="screen with-bar">
      <div class="top">
        <div>
          <p class="brand">Julspel</p>
          <p class="lede">Tryck fram toner och ackord till julsångerna. Fungerar direkt i telefonen.</p>
        </div>
      </div>
      <ul class="song-list">
        ${SONGS.map(
          (song) => `
          <li>
            <button type="button" class="song-card" data-song="${song.id}">
              <strong>${song.title}</strong>
              <span>${displayKey(song)} · ${song.credit}</span>
            </button>
          </li>`
        ).join("")}
      </ul>
      <p class="credit">Melodierna följer <a href="https://frianoter.se/listor/julsanger/">Fria Noter</a>, CC BY 4.0. Bjällerklang är traditionell. Lägg sidan på hemskärmen om du vill öppna den som en app.</p>
    </main>
    ${bottomBar("songs")}
  `;
}

function renderSong() {
  const song = currentSong();
  const notes = transposedNotes(song);
  const note = notes[state.step] || notes[0];
  const chordIdx = state.mode === "chords" ? state.chordStep : chordIndexAt(song, note.beat);
  const chord = song.chords[chordIdx] || song.chords[0];
  const line = song.verse || lineAround(notes, state.step).text;
  const unique = [];
  song.chords.forEach((item) => {
    if (!unique.some((u) => u.name === item.name && u.root === item.root)) unique.push(item);
  });
  const noteMode = state.mode === "notes";
  return `
    <main class="screen">
      <div class="top">
        <button type="button" class="icon-btn" data-act="back" aria-label="Tillbaka till sångerna">←</button>
        <div class="row">
          <button type="button" class="chip" data-act="transpose-down" aria-label="Sänk tonarten">−</button>
          <span>${shiftKey(song)}</span>
          <button type="button" class="chip" data-act="transpose-up" aria-label="Höj tonarten">+</button>
        </div>
      </div>
      <header class="song-head">
        <h1>${song.title}</h1>
        <p class="meta">${shiftKey(song)}${state.transpose ? ` · ${state.transpose > 0 ? "+" : ""}${state.transpose} halvtoner` : ""} · ${state.step + 1}/${notes.length}</p>
      </header>
      <div class="modes" role="group" aria-label="Spelsätt">
        <button type="button" data-mode="notes" aria-pressed="${noteMode}">Toner</button>
        <button type="button" data-mode="chords" aria-pressed="${!noteMode}">Ackord</button>
      </div>
      <section class="now">
        <p class="kicker">${noteMode ? "Nästa ton" : "Nuvarande ackord"}</p>
        <p class="big">${noteMode ? noteLabel(note.midi, song) : chordLabel(chord, song)}</p>
        <p class="lyric">${escapeHtml(note.lyric || " ")}</p>
      </section>
      <p class="line">${escapeHtml(line)}</p>
      ${
        noteMode
          ? `${renderPiano(song, note.midi)}
             <p class="hint">Tryck på den markerade tangenten, eller på Spela tonen. Rätt ton går vidare i sången.</p>`
          : `<div class="pads">
              ${unique
                .map((item) => {
                  const isNow = item.name === chord.name;
                  return `<button type="button" class="pad${isNow ? " is-now" : ""}" data-chord-root="${item.root}" data-chord-quality="${item.quality}" data-chord-name="${item.name}">${chordLabel(item, song)}</button>`;
                })
                .join("")}
            </div>
            <p class="hint">Tryck på ackordet så hörs det. Nästa ackord i sången är markerat.</p>`
      }
      <div class="actions">
        <button type="button" class="chip primary" data-act="play-current">${noteMode ? "Spela tonen" : "Spela ackordet"}</button>
        <button type="button" class="chip" data-act="prev">Föregående</button>
        <button type="button" class="chip" data-act="next">Nästa</button>
        <button type="button" class="chip" data-act="restart">Från början</button>
        <button type="button" class="chip" data-act="listen">${state.playing ? "Stoppa" : "Lyssna"}</button>
        <button type="button" class="chip" data-act="naming">${state.naming === "sv" ? "Tonnamn: H" : "Tonnamn: B"}</button>
      </div>
    </main>
  `;
}

function renderFreePiano() {
  return `
    <main class="screen with-bar">
      <h1 class="free-title">Piano</h1>
      <p class="lede">Håll en tangent för att höra tonen. Byt oktav om det behövs.</p>
      ${renderPiano(null, null)}
      <div class="actions">
        <button type="button" class="chip" data-act="naming">${state.naming === "sv" ? "Tonnamn: H" : "Tonnamn: B"}</button>
      </div>
    </main>
    ${bottomBar("piano")}
  `;
}

const ROOTS = [0, 2, 4, 5, 7, 9, 11];
const ALTERED_ROOTS = [1, 3, 6, 8, 10];
const QUALITIES = [
  ["maj", "Dur"],
  ["min", "Moll"],
  ["7", "7"],
  ["m7", "m7"],
];

function rootLabel(pc) {
  if (state.naming === "sv") {
    const swedish = { 1: "Ciss", 3: "Ess", 6: "Fiss", 8: "Ass", 10: "B" };
    if (swedish[pc]) return swedish[pc];
  }
  return pitchName(pc, pc === 10 || pc === 3 || pc === 8 || pc === 1, state.naming);
}

function rootButton(pc) {
  const selected = state.pickRoot === pc ? " is-picked" : "";
  const label = rootLabel(pc);
  return `<button type="button" class="root${selected}" data-pick-root="${pc}" aria-pressed="${state.pickRoot === pc}">${label}</button>`;
}

function renderFreeChords() {
  const chord = pickedChord();
  const label = chordLabel(chord, { key: "C" });
  const history = state.songChords
    .map(
      (item, index) =>
        `<button type="button" class="pad song-chord" data-history="${index}">${chordLabel(item, { key: "C" })}</button>`
    )
    .join("");
  return `
    <main class="screen with-bar">
      <h1 class="free-title">Ackord</h1>
      <p class="lede">Välj ackordet som står i sångboken. Tryck på grundtonen, välj dur, moll eller 7, och spela.</p>
      <section class="now">
        <p class="kicker">Valt ackord</p>
        <p class="big">${label}</p>
      </section>
      <div class="quality" role="group" aria-label="Ackordtyp">
        ${QUALITIES.map(
          ([id, name]) =>
            `<button type="button" data-quality="${id}" aria-pressed="${state.pickQuality === id}">${name}</button>`
        ).join("")}
      </div>
      <div class="roots" role="group" aria-label="Grundtoner">
        ${ROOTS.map(rootButton).join("")}
      </div>
      <div class="roots altered" role="group" aria-label="Höjda och sänkta grundtoner">
        ${ALTERED_ROOTS.map(rootButton).join("")}
      </div>
      <div class="actions">
        <button type="button" class="chip primary" data-act="play-picked">Spela ${label}</button>
        <button type="button" class="chip" data-act="new-song">Ny sång</button>
        <button type="button" class="chip" data-act="naming">${state.naming === "sv" ? "Tonnamn: H" : "Tonnamn: B"}</button>
      </div>
      <h2 class="song-chords-title">Sångens ackord</h2>
      ${
        history
          ? `<div class="pads song-strip">${history}</div>`
          : `<p class="hint">När du spelar ett ackord läggs det här, så du kan trycka fram samma sång igen.</p>`
      }
    </main>
    ${bottomBar("chords")}
  `;
}

function render() {
  const app = document.getElementById("app");
  if (state.view === "song") app.innerHTML = renderSong();
  else if (state.view === "piano") app.innerHTML = renderFreePiano();
  else if (state.view === "chords") app.innerHTML = renderFreeChords();
  else app.innerHTML = renderSongs();
  bindPiano();
  const wrap = document.querySelector(".piano-wrap");
  const target = document.querySelector(".key.is-target");
  if (wrap && target) {
    wrap.scrollLeft = target.offsetLeft - wrap.clientWidth / 2 + target.clientWidth / 2;
  }
}

function advanceNote() {
  const song = currentSong();
  if (!song) return;
  if (state.step < song.notes.length - 1) state.step += 1;
  else state.step = 0;
}

function bindPiano() {
  const piano = document.querySelector(".piano");
  if (!piano) return;
  const held = new Map();

  const keyFromPoint = (x, y) => {
    const el = document.elementFromPoint(x, y);
    return el && el.closest(".key");
  };

  const press = (pointerId, key) => {
    if (!key) return;
    const midi = Number(key.dataset.midi);
    held.set(pointerId, midi);
    key.classList.add("is-down");
    unlockAudio().then(() => playTone(midi, 0.85, null, 0.24));
    if (state.view === "song" && state.mode === "notes") {
      const song = currentSong();
      const target = song.notes[state.step].midi + state.transpose;
      if (midi === target) {
        advanceNote();
        window.setTimeout(render, 90);
      }
    }
  };

  piano.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    piano.setPointerCapture(event.pointerId);
    press(event.pointerId, event.target.closest(".key"));
  });
  piano.addEventListener("pointerup", (event) => {
    held.delete(event.pointerId);
    piano.querySelectorAll(".is-down").forEach((key) => key.classList.remove("is-down"));
  });
  piano.addEventListener("pointercancel", (event) => {
    held.delete(event.pointerId);
  });
}

document.getElementById("app").addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.classList.contains("key")) return;

  if (button.dataset.view) {
    stopPlayback();
    state.view = button.dataset.view;
    state.songId = null;
    render();
    return;
  }

  if (button.dataset.song) {
    stopPlayback();
    state.songId = button.dataset.song;
    state.view = "song";
    state.step = 0;
    state.chordStep = 0;
    state.transpose = 0;
    state.mode = "notes";
    render();
    return;
  }

  if (button.dataset.mode) {
    state.mode = button.dataset.mode;
    render();
    return;
  }

  if (button.dataset.pickRoot) {
    state.pickRoot = Number(button.dataset.pickRoot);
    await unlockAudio();
    const chord = pickedChord();
    playChord(chord.root, chord.quality, 0);
    rememberChord(chord);
    render();
    return;
  }

  if (button.dataset.quality) {
    state.pickQuality = button.dataset.quality;
    await unlockAudio();
    const chord = pickedChord();
    playChord(chord.root, chord.quality, 0);
    const last = state.songChords.at(-1);
    if (last && last.root === chord.root) last.quality = chord.quality;
    else rememberChord(chord);
    render();
    return;
  }

  if (button.dataset.history) {
    const chord = state.songChords[Number(button.dataset.history)];
    if (!chord) return;
    state.pickRoot = chord.root;
    state.pickQuality = chord.quality;
    await unlockAudio();
    playChord(chord.root, chord.quality, 0);
    render();
    return;
  }

  if (button.dataset.chordRoot) {
    await unlockAudio();
    playChord(Number(button.dataset.chordRoot), button.dataset.chordQuality, state.view === "song" ? state.transpose : 0);
    if (state.view === "song" && state.mode === "chords") {
      const song = currentSong();
      const current = song.chords[state.chordStep];
      if (current && current.name === button.dataset.chordName) {
        state.chordStep = (state.chordStep + 1) % song.chords.length;
        const next = song.chords[state.chordStep];
        const noteIdx = song.notes.findIndex((note) => note.beat >= next.beat - 0.001);
        state.step = noteIdx === -1 ? 0 : noteIdx;
        render();
      }
    }
    return;
  }

  const act = button.dataset.act;
  if (!act) return;
  const song = currentSong();

  if (act === "back") {
    stopPlayback();
    state.view = "songs";
    state.songId = null;
    render();
    return;
  }
  if (act === "naming") {
    state.naming = state.naming === "sv" ? "intl" : "sv";
    render();
    return;
  }
  if (act === "play-picked") {
    await unlockAudio();
    const chord = pickedChord();
    playChord(chord.root, chord.quality, 0);
    rememberChord(chord);
    render();
    return;
  }
  if (act === "new-song") {
    state.songChords = [];
    render();
    return;
  }
  if (act === "oct-down") {
    state.octave = Math.max(-1, state.octave - 1);
    render();
    return;
  }
  if (act === "oct-up") {
    state.octave = Math.min(1, state.octave + 1);
    render();
    return;
  }
  if (!song) return;
  if (act === "transpose-down") {
    state.transpose = Math.max(-5, state.transpose - 1);
    render();
    return;
  }
  if (act === "transpose-up") {
    state.transpose = Math.min(6, state.transpose + 1);
    render();
    return;
  }
  if (act === "restart") {
    stopPlayback();
    state.step = 0;
    state.chordStep = 0;
    render();
    return;
  }
  if (act === "prev") {
    if (state.mode === "chords") state.chordStep = Math.max(0, state.chordStep - 1);
    else state.step = Math.max(0, state.step - 1);
    render();
    return;
  }
  if (act === "next") {
    if (state.mode === "chords") state.chordStep = (state.chordStep + 1) % song.chords.length;
    else advanceNote();
    render();
    return;
  }
  if (act === "play-current") {
    await unlockAudio();
    if (state.mode === "chords") {
      const chord = song.chords[state.chordStep];
      playChord(chord.root, chord.quality, state.transpose);
      state.chordStep = (state.chordStep + 1) % song.chords.length;
    } else {
      playTone(song.notes[state.step].midi + state.transpose, 0.7);
      advanceNote();
    }
    render();
    return;
  }
  if (act === "listen") {
    await unlockAudio();
    if (state.playing) stopPlayback();
    else playSong(song);
    render();
  }
});

render();
