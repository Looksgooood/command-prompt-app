import './style.css';

const playBtn = document.getElementById("playBtn");
const dancerWrap = document.getElementById("dancerWrap");
const snow = document.getElementById("snow");

const prefersReducedMotion = window.matchMedia(
  "(prefers-reduced-motion: reduce)"
).matches;

function spawnSnow() {
  if (prefersReducedMotion || !snow) return;
  const count = window.matchMedia("(max-width: 640px)").matches ? 28 : 46;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i += 1) {
    const flake = document.createElement("span");
    flake.className = "flake";
    const size = 2 + Math.random() * 5;
    flake.style.width = `${size}px`;
    flake.style.height = `${size}px`;
    flake.style.left = `${Math.random() * 100}%`;
    flake.style.setProperty("--drift", `${(Math.random() - 0.5) * 80}px`);
    flake.style.animationDuration = `${7 + Math.random() * 10}s`;
    flake.style.animationDelay = `${-Math.random() * 12}s`;
    flake.style.opacity = String(0.35 + Math.random() * 0.55);
    frag.appendChild(flake);
  }
  snow.appendChild(frag);
}

/** Original festive jingle synthesized with Web Audio (no external files). */
class PartyBand {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.timer = null;
    this.playing = false;
    this.step = 0;
    this.bpm = 118;
  }

  ensure() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.22;
    this.master.connect(this.ctx.destination);
  }

  tone(freq, start, dur, type = "triangle", gain = 0.18) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(gain, start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  kick(start) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(140, start);
    osc.frequency.exponentialRampToValueAtTime(45, start + 0.18);
    g.gain.setValueAtTime(0.35, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
    osc.connect(g);
    g.connect(this.master);
    osc.start(start);
    osc.stop(start + 0.25);
  }

  snare(start) {
    const bufferSize = this.ctx.sampleRate * 0.12;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 1200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);
    noise.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    noise.start(start);
  }

  scheduleBar(barStart) {
    // Melody: original holiday bounce in C major (not a copyrighted carol)
    const melody = [
      [523.25, 0, 0.22],
      [659.25, 0.25, 0.22],
      [783.99, 0.5, 0.22],
      [659.25, 0.75, 0.22],
      [698.46, 1.0, 0.22],
      [783.99, 1.25, 0.45],
      [880.0, 1.75, 0.22],
      [783.99, 2.0, 0.22],
      [698.46, 2.25, 0.22],
      [659.25, 2.5, 0.45],
      [523.25, 3.0, 0.22],
      [587.33, 3.25, 0.22],
      [659.25, 3.5, 0.45],
    ];

    const beat = 60 / this.bpm;
    for (const [freq, beatOffset, noteBeats] of melody) {
      const t = barStart + beatOffset * beat;
      this.tone(freq, t, noteBeats * beat * 0.9, "triangle", 0.14);
      this.tone(freq / 2, t, noteBeats * beat * 0.9, "sine", 0.06);
    }

    for (let i = 0; i < 8; i += 1) {
      const t = barStart + i * beat * 0.5;
      if (i % 2 === 0) this.kick(t);
      else this.snare(t);
      // soft sparkle
      this.tone(1046.5 + (i % 3) * 130, t + 0.05, 0.08, "sine", 0.035);
    }
  }

  async start() {
    this.ensure();
    if (this.ctx.state === "suspended") await this.ctx.resume();
    if (this.playing) return;
    this.playing = true;
    const beat = 60 / this.bpm;
    const barLen = beat * 4;
    let next = this.ctx.currentTime + 0.05;

    const tick = () => {
      if (!this.playing) return;
      const now = this.ctx.currentTime;
      while (next < now + 0.35) {
        this.scheduleBar(next);
        next += barLen;
      }
      this.timer = window.setTimeout(tick, 120);
    };
    tick();
  }

  stop() {
    this.playing = false;
    if (this.timer) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.master && this.ctx) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(this.master.gain.value, now);
      this.master.gain.linearRampToValueAtTime(0.0001, now + 0.15);
      window.setTimeout(() => {
        if (this.master) this.master.gain.setValueAtTime(0.22, this.ctx.currentTime);
      }, 180);
    }
  }
}

const band = new PartyBand();

async function toggleParty() {
  const on = playBtn.getAttribute("aria-pressed") === "true";
  if (on) {
    band.stop();
    dancerWrap.classList.remove("is-dancing");
    playBtn.setAttribute("aria-pressed", "false");
    playBtn.querySelector(".cta-icon").textContent = "▶";
    playBtn.querySelector(".cta-label").textContent = "Play music & dance";
    return;
  }

  await band.start();
  dancerWrap.classList.add("is-dancing");
  playBtn.setAttribute("aria-pressed", "true");
  playBtn.querySelector(".cta-icon").textContent = "■";
  playBtn.querySelector(".cta-label").textContent = "Stop the party";
}

playBtn.addEventListener("click", () => {
  toggleParty().catch(() => {
    playBtn.querySelector(".cta-label").textContent = "Audio blocked — try again";
  });
});

spawnSnow();
