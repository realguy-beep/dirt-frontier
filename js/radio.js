'use strict';
// ---------- In-game radio ----------
// Synthesised stations (public-domain classical pieces, generated bass and lo-fi tracks)
// plus "My Music", which plays audio files the player picks from their own computer.

const NOTE_IDX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function noteMidi(name) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error('bad note ' + name);
  return 12 * (parseInt(m[3], 10) + 1) + NOTE_IDX[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
const midiFreq = m => 440 * Math.pow(2, (m - 69) / 12);

// "E5:1 D#5 C4+E4+G4:4 R:2 |" -> events {t, d, f, inst, v} in score units. Returns the voice length.
function parseVoice(str, inst, vel, out, opt = {}) {
  const off = opt.offset || 0, tr = opt.transpose || 0, hold = opt.hold || 1;
  let t = 0;
  for (const tok of str.trim().split(/\s+/)) {
    if (tok === '|' || !tok) continue;
    const [n, d] = tok.split(':');
    const dur = d ? parseFloat(d) : 1;
    if (n !== 'R') for (const nn of n.split('+')) out.push({ t: off + t, d: dur * hold, f: midiFreq(noteMidi(nn) + tr), inst, v: vel });
    t += dur;
  }
  return t;
}

// A written piece: build(out, loopIndex) fills events in units and returns the loop length in units.
function piece(def) {
  return {
    title: def.title, artist: def.artist,
    compile() {
      const ev = [];
      let start = 0;
      for (let L = 0; L < def.loops; L++) {
        const sec = def.unit * 60 / (def.bpm * Math.pow(def.accel || 1, L));
        const raw = [];
        const len = def.build(raw, L);
        for (const e of raw) ev.push({ ...e, t: start + e.t * sec, d: e.d * sec });
        start += len * sec;
      }
      ev.sort((a, b) => a.t - b.t);
      return { events: ev, length: start, reverb: def.reverb ?? 0.35 };
    },
  };
}

const CLASSICAL_TRACKS = [
  piece({
    title: 'Für Elise', artist: 'Ludwig van Beethoven', bpm: 84, unit: 0.25, loops: 5, reverb: 0.4,
    build(out) {
      parseVoice('E5 D#5 | E5 D#5 E5 B4 D5 C5 | A4:3 C4 E4 A4 | B4:3 E4 G#4 B4 | C5:3 E4 E5 D#5 | E5 D#5 E5 B4 D5 C5 | A4:3 C4 E4 A4 | B4:3 E4 C5 B4 | A4:4', 'piano', 0.42, out);
      return parseVoice('R:2 | R:6 | A2 E3 A3 R:3 | E2 E3 G#3 R:3 | A2 E3 A3 R:3 | R:6 | A2 E3 A3 R:3 | E2 E3 G#3 R:3 | A2 E3 A3 R:1', 'piano', 0.26, out, { hold: 4 });
    },
  }),
  piece({
    title: 'In the Hall of the Mountain King', artist: 'Edvard Grieg', bpm: 92, unit: 0.5, loops: 5, accel: 1.17, reverb: 0.3,
    build(out, L) {
      const mel = 'B3 C#4 D4 E4 F#4 D4 F#4:2 | F4 C#4 F4:2 E4 C4 E4:2 | B3 C#4 D4 E4 F#4 D4 F#4 B4 | A4 F#4 D4 F#4 A4:4';
      const bass = 'B2:2 F#2:2 B2:2 F#2:2 | F#2:2 C#3:2 F#2:2 C#3:2 | B2:2 F#2:2 B2:2 F#2:2 | D3:2 A2:2 D3:2 A2:2';
      const v = 0.22 + L * 0.05;
      parseVoice(mel, 'reed', v, out);
      parseVoice(mel, L >= 2 ? 'strings' : 'reed', v, out, { offset: 32, transpose: 12 });
      if (L >= 3) parseVoice(mel, 'strings', v * 0.7, out, { offset: 32 });
      parseVoice(bass, 'pizz', 0.4, out);
      parseVoice(bass, 'pizz', 0.4, out, { offset: 32 });
      if (L >= 2) for (let i = 0; i < 64; i += 4) out.push({ t: i, d: 1, f: 0, inst: 'kick', v: 0.25 + L * 0.06 });
      return 64;
    },
  }),
  piece({
    title: 'Ode to Joy', artist: 'Ludwig van Beethoven', bpm: 112, unit: 1, loops: 3, reverb: 0.35,
    build(out) {
      parseVoice('E5 E5 F5 G5 | G5 F5 E5 D5 | C5 C5 D5 E5 | E5:1.5 D5:0.5 D5:2 | E5 E5 F5 G5 | G5 F5 E5 D5 | C5 C5 D5 E5 | D5:1.5 C5:0.5 C5:2 |' +
        ' D5 D5 E5 C5 | D5 E5:0.5 F5:0.5 E5 C5 | D5 E5:0.5 F5:0.5 E5 D5 | C5 D5 G4:2 | E5 E5 F5 G5 | G5 F5 E5 D5 | C5 C5 D5 E5 | D5:1.5 C5:0.5 C5:2', 'piano', 0.4, out);
      const C = 'C3+E3+G3', G = 'B2+D3+G3';
      const ch = `${C}:4 ${G}:4 ${C}:4 ${G}:4 | ${C}:4 ${G}:4 ${C}:4 ${G}:2 ${C}:2 | ${G}:4 ${G}:2 ${C}:2 ${G}:2 ${C}:2 ${C}:2 ${G}:2 | ${C}:4 ${G}:4 ${C}:4 ${G}:2 ${C}:2`;
      parseVoice(ch, 'strings', 0.09, out);
      return parseVoice('C2:2 G2:2 G1:2 D2:2 C2:2 G2:2 G1:2 D2:2 | C2:2 G2:2 G1:2 D2:2 C2:2 G2:2 G1:2 C2:2 | G1:4 G1:2 C2:2 G1:2 C2:2 C2:2 G1:2 | C2:2 G2:2 G1:2 D2:2 C2:2 G2:2 G1:2 C2:2', 'pizz', 0.3, out);
    },
  }),
  piece({
    title: 'Canon in D', artist: 'Johann Pachelbel', bpm: 66, unit: 1, loops: 1, reverb: 0.5,
    build(out) {
      const bass = ['D3', 'A2', 'B2', 'F#2', 'G2', 'D2', 'G2', 'A2'];
      const chords = [['D4', 'F#4', 'A4'], ['C#4', 'E4', 'A4'], ['B3', 'D4', 'F#4'], ['C#4', 'F#4', 'A4'], ['B3', 'D4', 'G4'], ['D4', 'F#4', 'A4'], ['B3', 'D4', 'G4'], ['C#4', 'E4', 'A4']];
      const lines = [
        null,
        'F#5:2 E5:2 D5:2 C#5:2 B4:2 A4:2 B4:2 C#5:2',
        'D5:2 C#5:2 B4:2 A4:2 G4:2 F#4:2 G4:2 E4:2',
        'D5 F#5 A5 G5 F#5 D5 F#5 E5 D5 B4 D5 A5 G5 B5 A5 G5',
        null,
        'F#5:2 E5:2 D5:2 C#5:2 B4:2 A4:2 B4:2 C#5:2',
        'D5 F#5 A5 G5 F#5 D5 F#5 E5 D5 B4 D5 A5 G5 B5 A5 G5',
        'D5:2 C#5:2 B4:2 A4:2 G4:2 F#4:2 G4:2 D5:2',
      ];
      for (let c = 0; c < lines.length; c++) {
        const o = c * 16;
        bass.forEach((b, i) => parseVoice(b + ':2', 'strings', 0.13, out, { offset: o + i * 2 }));
        chords.forEach((ch, i) => parseVoice(ch.join('+') + ':2', 'pad', 0.035, out, { offset: o + i * 2 }));
        if (lines[c]) parseVoice(lines[c], 'strings', 0.12, out, { offset: o });
        if (c >= 4) chords.forEach((ch, i) => [0, 1, 2, 1].forEach((k, j) =>
          parseVoice(ch[k] + ':0.5', 'piano', 0.16, out, { offset: o + i * 2 + j * 0.5, transpose: 12, hold: 2 })));
      }
      return lines.length * 16 + 4;
    },
  }),
  piece({
    title: 'Minuet in G', artist: 'Christian Petzold', bpm: 116, unit: 0.5, loops: 2, reverb: 0.35,
    build(out) {
      parseVoice('D5:2 G4 A4 B4 C5 | D5:2 G4:2 G4:2 | E5:2 C5 D5 E5 F#5 | G5:2 G4:2 G4:2 | C5:2 D5 C5 B4 A4 | B4:2 C5 B4 A4 G4 | F#4:2 G4 A4 B4 G4 | A4:6 |' +
        ' D5:2 G4 A4 B4 C5 | D5:2 G4:2 G4:2 | E5:2 C5 D5 E5 F#5 | G5:2 G4:2 G4:2 | C5:2 D5 C5 B4 A4 | B4:2 C5 B4 A4 G4 | A4:2 B4 A4 G4 F#4 | G4:6', 'piano', 0.4, out);
      return parseVoice('G3+B3:4 A3:2 | B3:6 | C4:6 | B3:6 | A3:6 | G3:6 | D4:2 B3:2 G3:2 | D4:2 D3:2 C4:2 |' +
        ' B3:6 | B3:6 | C4:6 | B3:6 | A3:6 | G3:6 | D3:6 | G3:4 G2:2', 'piano', 0.24, out);
    },
  }),
  piece({
    title: 'Eine kleine Nachtmusik', artist: 'Wolfgang Amadeus Mozart', bpm: 132, unit: 0.5, loops: 6, reverb: 0.3,
    build(out, L) {
      const tr = L % 2 ? 12 : 0;
      parseVoice('G4:2 R D4 G4:2 R D4 | G4 D4 G4 B4 D5:4 | C5:2 R A4 C5:2 R A4 | C5 A4 F#4 A4 D4:4', 'strings', 0.16, out, { transpose: tr });
      parseVoice('G3+B3+D4:16 D3+F#3+C4:16', 'pad', 0.05, out);
      return parseVoice('G2 G2 G2 G2 G2 G2 G2 G2 | G2 G2 G2 G2 G2 G2 G2 G2 | D2 D2 D2 D2 D2 D2 D2 D2 | D2 D2 D2 D2 D2 D2 D2 D2', 'pizz', 0.28, out);
    },
  }),
];

// ---------- generated tracks ----------
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];
const scaleNote = (root, deg) => root + MINOR_SCALE[((deg % 7) + 7) % 7] + 12 * Math.floor(deg / 7);

function genBass(seed) {
  const r = mulberry32(seed * 7919 + 13);
  const pick = a => a[Math.floor(r() * a.length)];
  const bpm = 124 + Math.floor(r() * 14), root = 33 + Math.floor(r() * 8);
  const prog = pick([[0, 5, 3, 6], [0, 3, 4, 4], [0, 6, 5, 4], [0, 5, 2, 6], [0, 2, 5, 4]]);
  const bassPat = pick([[2, 6, 10, 14], [0, 3, 6, 8, 11, 14], [1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15], [0, 2, 4, 6, 8, 10, 12, 14]]);
  const mask = []; for (let i = 0; i < 16; i++) mask.push(i % 4 === 0 || r() < 0.5);
  const arp = pick([[0, 2, 4, 2, 7, 4, 2, 4], [0, 4, 7, 4, 9, 7, 4, 2], [7, 4, 2, 0, 2, 4, 7, 9]]);
  const s16 = 60 / bpm / 4, ev = [];
  const add = (u, d, inst, f, v) => ev.push({ t: u * s16, d: d * s16, inst, f, v });
  const sections = [].concat(Array(4).fill('intro'), Array(4).fill('build'), Array(12).fill('drop'), Array(4).fill('break'), Array(12).fill('drop'), Array(4).fill('outro'));
  sections.forEach((s, b) => {
    const u0 = b * 16, deg = prog[b % 4], drop = s === 'drop';
    if (s === 'intro' || s === 'break') for (const k of [0, 2, 4]) add(u0, 16, 'pad', midiFreq(scaleNote(root + 24, deg + k)), 0.06);
    if (s !== 'intro' && s !== 'break') for (let i = 0; i < 16; i += 4) add(u0 + i, 1, 'kick', 0, 0.9);
    if (s === 'build') for (let i = 0; i < 16; i += (b % 4 === 3 ? 1 : 2)) add(u0 + i, 1, 'clap', 0, 0.06 + 0.2 * (i / 16));
    if (drop || s === 'outro' || s === 'intro') for (let i = 2; i < 16; i += 4) add(u0 + i, 1, 'hat', 0, 0.2);
    if (drop) { add(u0 + 4, 1, 'clap', 0, 0.4); add(u0 + 12, 1, 'clap', 0, 0.4); for (let i = 1; i < 16; i += 2) add(u0 + i, 1, 'hat', 0, 0.07); }
    if (drop || s === 'build') for (const p of bassPat) add(u0 + p, 1.6, 'sawbass', midiFreq(scaleNote(root, deg)), drop ? 0.42 : 0.26);
    if (drop || s === 'break') for (let i = 0; i < 16; i++) {
      if (!mask[i] || (!drop && i % 4)) continue;
      add(u0 + i, drop ? 1 : 3, 'lead', midiFreq(scaleNote(root + 36, deg + arp[i % arp.length])), 0.1);
    }
  });
  return { events: ev, length: sections.length * 16 * s16, reverb: 0.2, gain: 2.4 };
}

function genChill(seed) {
  const r = mulberry32(seed * 104729 + 7);
  const bpm = 76 + Math.floor(r() * 12), root = 45 + Math.floor(r() * 7);
  const prog = [[0, 3, 6, 2], [0, 5, 3, 4], [0, 4, 5, 3], [0, 6, 5, 6]][Math.floor(r() * 4)];
  const penta = [0, 3, 5, 7, 10];
  const s16 = 60 / bpm / 4, ev = [];
  const add = (u, d, inst, f, v) => ev.push({ t: u * s16, d: d * s16, inst, f, v });
  const BARS = 32;
  for (let b = 0; b < BARS; b++) {
    const u0 = b * 16, deg = prog[b % 4], drums = b >= 4 && b < BARS - 2;
    for (const k of [0, 2, 4, 6]) {
      const f = midiFreq(scaleNote(root + 12, deg + k));
      add(u0, 10, 'rhodes', f, 0.07);
      if (r() < 0.5) add(u0 + 10, 6, 'rhodes', f, 0.05);
    }
    add(u0, 6, 'sub', midiFreq(scaleNote(root - 12, deg)), 0.32);
    add(u0 + 10, 4, 'sub', midiFreq(scaleNote(root - 12, deg)), 0.26);
    if (drums) {
      add(u0, 1, 'kick', 0, 0.55); add(u0 + 10, 1, 'kick', 0, 0.45);
      add(u0 + 4, 1, 'clap', 0, 0.14); add(u0 + 12, 1, 'clap', 0, 0.14);
      for (let i = 0; i < 16; i += 2) add(u0 + i + (i % 4 === 2 ? 0.33 : 0), 1, 'hat', 0, 0.05 + r() * 0.05);
    }
    if (b >= 8 && b < 24) for (let i = 0; i < 16; i += 2) {
      if (r() > 0.28) continue;
      const p = penta[Math.floor(r() * 5)] + (r() < 0.3 ? 12 : 0);
      add(u0 + i, 2 + Math.floor(r() * 3), 'piano', midiFreq(root + 24 + p), 0.13);
    }
  }
  return { events: ev, length: BARS * 16 * s16, reverb: 0.35, gain: 1.6 };
}

// ---------- Highway Dhaba FM: original desi truck-route music (dhol, tumbi, harmonium, bansuri, tabla) ----------
const RAAGS = {
  kafi: [0, 2, 3, 5, 7, 9, 10], bhairav: [0, 1, 4, 5, 7, 8, 11], khamaj: [0, 2, 4, 5, 7, 9, 10], yaman: [0, 2, 4, 6, 7, 9, 11],
};
const raagNote = (sc, root, deg) => root + sc[((deg % 7) + 7) % 7] + 12 * Math.floor(deg / 7);

// a 2-bar melodic phrase (8 notes) walking mostly stepwise through the scale
function makePhrase(r, len = 8) {
  const ph = []; let d = Math.floor(r() * 5);
  for (let i = 0; i < len; i++) {
    d += [-2, -1, -1, 0, 1, 1, 2, 3][Math.floor(r() * 8)];
    d = clamp(d, -2, 9);
    ph.push(d);
  }
  ph[len - 1] = r() < 0.5 ? 0 : 4; // land on Sa or Pa
  return ph;
}

function genDhaba(seed, kind) {
  const r = mulberry32(seed * 3571 + 11);
  const pick = a => a[Math.floor(r() * a.length)];
  const sc = RAAGS[pick(kind === 'bhangra' ? ['kafi', 'khamaj', 'kafi'] : ['bhairav', 'yaman', 'kafi', 'khamaj'])];
  const root = 50 + Math.floor(r() * 6); // Sa around D3..G3
  const ev = [];
  if (kind === 'bhangra') {
    const bpm = 96 + Math.floor(r() * 12), s16 = 60 / bpm / 4;
    const add = (u, d, inst, f, v) => ev.push({ t: u * s16, d: d * s16, inst, f, v });
    const dagga = pick([[0, 3, 6, 8, 11, 14], [0, 6, 8, 10, 14], [0, 3, 8, 11, 12]]);
    const tilli = pick([[2, 5, 10, 13], [2, 4, 7, 10, 12, 15], [3, 6, 9, 12, 15]]);
    const riff = [0, 0, 4, 0, 5, 4, 2, 0].map(x => x + (r() < 0.3 ? 1 : 0));
    const A = makePhrase(r), B = makePhrase(r);
    const sections = [].concat(Array(4).fill('intro'), Array(8).fill('groove'), Array(16).fill('song'), Array(4).fill('break'), Array(16).fill('song'), Array(4).fill('outro'));
    sections.forEach((s, b) => {
      const u0 = b * 16;
      if (s === 'intro' || s === 'break') {
        if (b % 4 === 0) { add(u0, 64, 'harmonium', midiFreq(root - 12), 0.07); add(u0, 64, 'harmonium', midiFreq(root - 5), 0.05); }
        // free flute line over the drone
        if (b % 2 === 0) A.forEach((d, i) => add(u0 + i * 4, 4, 'bansuri', midiFreq(raagNote(sc, root + 12, d)), 0.12));
      }
      const drums = s !== 'intro';
      if (drums) {
        for (const p of dagga) add(u0 + p, 1, 'dhol', 0, s === 'break' ? 0.4 : 0.75);
        if (s !== 'break') for (const p of tilli) add(u0 + p, 1, 'tilli', 0, 0.35);
        if (b % 8 === 7 && s !== 'break') for (let i = 8; i < 16; i++) add(u0 + i, 1, 'tilli', 0, 0.2 + i * 0.015); // fill
      }
      if (s === 'groove' || s === 'song' || s === 'outro') {
        riff.forEach((d, i) => add(u0 + i * 2, 1, 'tumbi', midiFreq(raagNote(sc, root + 24, d)), 0.16));
        add(u0, 3, 'sub', midiFreq(root - 12), 0.32); add(u0 + 8, 3, 'sub', midiFreq(root - 12 + (b % 2 ? 7 : 5)), 0.28);
      }
      if (s === 'song') {
        const ph = (Math.floor(b / 2) % 4 === 2) ? B : A, half = b % 2;
        for (let i = 0; i < 4; i++) add(u0 + i * 4, 3.6, 'shehnai', midiFreq(raagNote(sc, root + 12, ph[half * 4 + i])), 0.13);
      }
    });
    return { events: ev, length: sections.length * 16 * s16, reverb: 0.25, gain: 1.0 };
  }
  // slow highway song: keherwa on tabla, harmonium chords, bansuri melody
  const bpm = 70 + Math.floor(r() * 14), s8 = 60 / bpm / 2;
  const add = (u, d, inst, f, v) => ev.push({ t: u * s8, d: d * s8, inst, f, v });
  const theka = [['dha', 0.6], ['ge', 0.35], ['na', 0.35], ['ti', 0.3], ['na', 0.4], ['ka', 0.25], ['dhi', 0.5], ['na', 0.35]];
  const degs = pick([[0, 3, 4, 0], [0, 5, 3, 4], [0, 4, 3, 0]]);
  const A = makePhrase(r), B = makePhrase(r);
  const BARS = 32;
  for (let b = 0; b < BARS; b++) {
    const u0 = b * 8, deg = degs[b % 4];
    for (const k of [0, 2, 4]) add(u0, 8, 'harmonium', midiFreq(raagNote(sc, root, deg + k)), 0.045);
    add(u0, 4, 'sub', midiFreq(raagNote(sc, root - 12, deg)), 0.3);
    if (b >= 2 && b < BARS - 1) theka.forEach(([bol, v], i) => {
      if (bol === 'dha' || bol === 'ge' || bol === 'dhi') add(u0 + i, 1, 'tablaGe', 0, v);
      if (bol !== 'ge') add(u0 + i + (i % 2 ? 0.12 : 0), 1, 'tablaNa', midiFreq(root + 24 + (bol === 'ti' || bol === 'ka' ? 2 : 0)), v * 0.8);
    });
    if (b >= 6 && b < 26 && b % 4 < 3) {
      const ph = b % 8 < 4 ? A : B;
      for (let i = 0; i < 4; i++) if (r() < 0.8) add(u0 + i * 2, 2.2, 'bansuri', midiFreq(raagNote(sc, root + 12, ph[(b % 2) * 4 + i])), 0.14);
    }
  }
  return { events: ev, length: BARS * 8 * s8, reverb: 0.45, gain: 0.9 };
}

const DHABA_SONGS = [
  ['NH-44 Express', 'bhangra'], ['Dhaba Nights', 'slow'], ['Highway Raja', 'bhangra'], ['Raat Ka Safar', 'slow'],
  ['Diesel Dhol', 'bhangra'], ['Ghat Ki Chadhai', 'slow'], ['Sadak Ki Rani', 'bhangra'], ['Chai Break', 'slow'],
];
const DHABA_ARTISTS = ['NH Dhol Party', 'Ustad Overload', 'Dhaba Junction Band', 'Lambi Sadak Ensemble'];
const DHABA_TRACKS = DHABA_SONGS.map(([title, kind], i) => ({ title, artist: DHABA_ARTISTS[i % DHABA_ARTISTS.length], compile: () => genDhaba(i + 1, kind) }));

// ---------- saved "My Music" songs (kept in the browser's IndexedDB) ----------
const MusicDB = {
  open() {
    if (!this._p) this._p = new Promise((res, rej) => {
      const q = indexedDB.open('dirtfrontier_music', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('songs', { keyPath: 'id', autoIncrement: true });
      q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
    });
    return this._p;
  },
  async run(mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => { const q = fn(db.transaction('songs', mode).objectStore('songs')); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  },
  all() { return this.run('readonly', s => s.getAll()); },
  add(rec) { return this.run('readwrite', s => s.add(rec)); },
  remove(id) { return this.run('readwrite', s => s.delete(id)); },
};

const BASS_NAMES = ['Mud Pressure', 'Sub Rally', 'Gravel Drop', 'Night Haul', 'Diesel Heart', 'Ridge Runner', 'Torque Bomb', 'Low Range'];
const BASS_ARTISTS = ['DJ Low Gear', 'Axle & Dust', 'Subframe', 'Diff Lock'];
const CHILL_NAMES = ['Campfire Static', 'Slow Valley', 'Dusty Tape', 'Pine Rain', 'Sunset Idle', 'Tailgate Coffee'];
const CHILL_ARTISTS = ['Lo-Fi Ranger', 'Quiet Axle', 'Mellow Mud'];
const BASS_TRACKS = BASS_NAMES.map((title, i) => ({ title, artist: BASS_ARTISTS[i % BASS_ARTISTS.length], compile: () => genBass(i + 1) }));
const CHILL_TRACKS = CHILL_NAMES.map((title, i) => ({ title, artist: CHILL_ARTISTS[i % CHILL_ARTISTS.length], compile: () => genChill(i + 1) }));

class Radio {
  constructor(audio) {
    this.audio = audio;
    this.volume = 0.6;
    this.stationIdx = 0; this.trackIdx = 0;
    this.myTracks = [];
    this.cur = null; this.el = null; this.elSource = null;
    this.onChange = null;
    this.stations = [
      { id: 'off', name: 'Radio Off', genre: '', tracks: [] },
      { id: 'classical', name: 'Maestro FM', genre: 'Classical', tracks: CLASSICAL_TRACKS },
      { id: 'dhaba', name: 'Highway Dhaba FM', genre: 'Desi truck beats', tracks: DHABA_TRACKS },
      { id: 'bass', name: 'Bassline 101', genre: 'Bass · EDM', tracks: BASS_TRACKS },
      { id: 'chill', name: 'Trailside Lo-Fi', genre: 'Chill beats', tracks: CHILL_TRACKS },
      { id: 'mine', name: 'My Music', genre: 'Your own songs', tracks: this.myTracks },
    ];
  }

  get station() { return this.stations[this.stationIdx]; }
  get track() { return this.station.tracks[this.trackIdx] || null; }

  // needs the AudioContext, which only exists after a user gesture
  ensure() {
    const ctx = this.audio.ctx;
    if (!ctx) return false;
    if (this.out) return true;
    this.out = ctx.createGain(); this.out.gain.value = this.volume;
    this.out.connect(this.audio.master);
    // short generated reverb
    const len = Math.floor(ctx.sampleRate * 2.2), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    this.reverb = ctx.createConvolver(); this.reverb.buffer = ir; this.reverb.connect(this.out);
    setInterval(() => this.tick(), 50);
    return true;
  }

  setVolume(v) {
    this.volume = v;
    if (this.out) this.out.gain.setTargetAtTime(v, this.audio.ctx.currentTime, 0.05);
  }

  setStation(i, randomTrack = true) {
    this.stationIdx = (i + this.stations.length) % this.stations.length;
    const n = this.station.tracks.length;
    this.trackIdx = randomTrack && n ? Math.floor(Math.random() * n) : 0;
    this.start();
  }
  nextStation(d = 1) { this.setStation(this.stationIdx + d); }

  setStationById(id) { const i = this.stations.findIndex(s => s.id === id); if (i >= 0) this.setStation(i); }

  playTrack(i) { this.trackIdx = i; this.start(); }
  nextTrack(d = 1) {
    const n = this.station.tracks.length;
    if (!n) return;
    if (this.shuffle && n > 2 && d > 0) { let k; do k = Math.floor(Math.random() * n); while (k === this.trackIdx); this.trackIdx = k; }
    else this.trackIdx = (this.trackIdx + d + n) % n;
    this.start();
  }

  // load songs saved in earlier sessions
  async loadSaved() {
    try {
      const recs = await MusicDB.all();
      for (const r of recs) this.myTracks.push({ title: r.name, artist: 'Your file', url: URL.createObjectURL(r.blob), file: true, dbId: r.id });
    } catch (e) { this.dbBroken = true; }
    if (this.onChange) this.onChange();
  }

  async addFiles(files) {
    const list = [...files].filter(f => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac|opus|webm)$/i.test(f.name));
    list.sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name));
    for (const f of list) {
      const t = { title: f.name.replace(/\.[^.]+$/, ''), artist: 'Your file', url: URL.createObjectURL(f), file: true, dbId: null };
      this.myTracks.push(t);
      try { t.dbId = await MusicDB.add({ name: t.title, blob: f, added: Date.now() }); } catch (e) { this.dbBroken = true; }
    }
    return list.length;
  }

  removeTrack(i) {
    const t = this.myTracks[i];
    if (!t) return;
    const playing = this.station.id === 'mine' && this.trackIdx === i;
    if (playing) this.stop();
    URL.revokeObjectURL(t.url);
    if (t.dbId != null) MusicDB.remove(t.dbId).catch(() => {});
    this.myTracks.splice(i, 1);
    if (this.station.id === 'mine' && this.trackIdx > i) this.trackIdx--;
    if (playing && this.myTracks.length) { this.trackIdx = Math.min(i, this.myTracks.length - 1); this.start(); }
    else if (this.onChange) this.onChange();
  }

  stop() {
    if (this.cur) {
      const bus = this.cur.bus, ctx = this.audio.ctx;
      bus.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
      setTimeout(() => bus.disconnect(), 600);
      this.cur = null;
    }
    if (this.el) this.el.pause();
  }

  start() {
    this.stop();
    const tr = this.track;
    if (tr && this.ensure()) {
      const ctx = this.audio.ctx;
      if (tr.file) {
        if (!this.el) {
          this.el = new Audio();
          this.el.addEventListener('ended', () => this.nextTrack(1));
          this.elSource = ctx.createMediaElementSource(this.el);
          this.elSource.connect(this.out);
        }
        this.el.src = tr.url;
        this.el.play().catch(() => {});
      } else {
        const c = tr._c || (tr._c = tr.compile());
        const bus = ctx.createGain(); bus.gain.value = c.gain || 1; bus.connect(this.out);
        const send = ctx.createGain(); send.gain.value = c.reverb; bus.connect(send); send.connect(this.reverb);
        this.cur = { c, bus, start: ctx.currentTime + 0.12, idx: 0 };
      }
    }
    if (this.onChange) this.onChange();
  }

  tick() {
    const cur = this.cur, ctx = this.audio.ctx;
    if (!cur || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime, ev = cur.c.events;
    // after a long stall (hidden tab), skip ahead instead of firing a burst of old notes
    while (cur.idx < ev.length && cur.start + ev[cur.idx].t < now - 0.05) cur.idx++;
    while (cur.idx < ev.length && cur.start + ev[cur.idx].t < now + 0.3) {
      const e = ev[cur.idx++];
      this.note(e, cur.start + e.t, cur.bus);
    }
    if (cur.idx >= ev.length && now > cur.start + cur.c.length + 0.6) this.nextTrack(1);
  }

  // ---------- instruments ----------
  note(e, t, dest) {
    const ctx = this.audio.ctx, f = e.f, v = e.v, d = Math.max(0.03, e.d);
    const env = ctx.createGain(); env.gain.value = 0; env.connect(dest);
    const g = env.gain;
    const nodes = [];
    const osc = (type, freq, gain, det, to) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; if (det) o.detune.value = det;
      const gg = ctx.createGain(); gg.gain.value = gain; o.connect(gg); gg.connect(to || env);
      nodes.push(o); return o;
    };
    const noise = (to) => { const s = ctx.createBufferSource(); s.buffer = this.audio.noiseBuf; s.connect(to); nodes.push(s); return s; };
    const filter = (type, freq, q) => { const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = freq; fl.Q.value = q || 0.7; fl.connect(env); return fl; };
    let end;
    switch (e.inst) {
      case 'piano':
        osc('triangle', f, 1); osc('sine', f * 2, 0.25); osc('sine', f * 3, 0.06);
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(v, t + 0.005);
        g.setTargetAtTime(v * 0.3, t + 0.005, 0.3); g.setTargetAtTime(0, t + d, 0.15);
        end = t + d + 0.8; break;
      case 'strings': {
        const fl = filter('lowpass', 2200, 0.5);
        osc('sawtooth', f, 0.5, -7, fl); osc('sawtooth', f, 0.5, 7, fl);
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(v, t + 0.1); g.setTargetAtTime(0, t + d, 0.15);
        end = t + d + 0.9; break;
      }
      case 'pad': {
        const fl = filter('lowpass', 900, 0.5);
        osc('sawtooth', f, 0.33, -10, fl); osc('sawtooth', f, 0.33, 0, fl); osc('sawtooth', f, 0.33, 10, fl);
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(v, t + Math.min(0.6, d * 0.4)); g.setTargetAtTime(0, t + d, 0.3);
        end = t + d + 1.6; break;
      }
      case 'pizz':
        osc('triangle', f, 1); osc('sine', f * 2, 0.3);
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(v, t + 0.004); g.setTargetAtTime(0, t + 0.004, 0.1);
        end = t + 0.7; break;
      case 'reed': {
        const fl = filter('lowpass', f * 4, 1);
        osc('square', f, 0.7, 0, fl); osc('sawtooth', f, 0.3, 4, fl);
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(v, t + 0.02); g.setTargetAtTime(0, t + d * 0.9, 0.05);
        end = t + d + 0.5; break;
      }
      case 'rhodes':
        osc('sine', f, 1); osc('sine', f * 2, 0.18); osc('sine', f * 4, 0.04);
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(v, t + 0.008);
        g.setTargetAtTime(v * 0.4, t + 0.01, 0.6); g.setTargetAtTime(0, t + d, 0.3);
        end = t + d + 1.6; break;
      case 'sub':
        osc('sine', f, 1); osc('triangle', f * 2, 0.15);
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(v, t + 0.01); g.setTargetAtTime(0, t + d, 0.05);
        end = t + d + 0.4; break;
      case 'sawbass': {
        const fl = filter('lowpass', 2400, 6);
        fl.frequency.setValueAtTime(2400, t); fl.frequency.setTargetAtTime(240, t, 0.07);
        osc('sawtooth', f, 0.6, 0, fl); osc('sine', f / 2, 0.8, 0, fl);
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(v, t + 0.004); g.setTargetAtTime(0, t + d, 0.03);
        end = t + d + 0.3; break;
      }
      case 'lead': {
        const fl = filter('lowpass', 3500, 1);
        osc('sawtooth', f, 0.5, -8, fl); osc('square', f, 0.4, 8, fl);
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(v, t + 0.005);
        g.setTargetAtTime(v * 0.5, t + 0.006, 0.08); g.setTargetAtTime(0, t + d, 0.05);
        end = t + d + 0.4; break;
      }
      case 'kick': {
        const o = osc('sine', 140, 1);
        o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
        g.setValueAtTime(v, t); g.setTargetAtTime(0, t + 0.01, 0.1);
        end = t + 0.6; break;
      }
      case 'hat': {
        noise(filter('highpass', 7500, 0.7)).start(t, Math.random());
        g.setValueAtTime(v, t); g.setTargetAtTime(0, t + 0.002, 0.025);
        end = t + 0.2; break;
      }
      case 'clap': {
        noise(filter('bandpass', 1600, 0.8)).start(t, Math.random());
        g.setValueAtTime(v, t); g.setTargetAtTime(0, t + 0.004, 0.07);
        end = t + 0.45; break;
      }
      case 'dhol': { // bass side of the dhol (dagga)
        const o = osc('sine', 110, 1);
        o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(62, t + 0.09);
        osc('triangle', 180, 0.25).frequency.setValueAtTime(180, t);
        noise(filter('lowpass', 600, 0.7)).start(t, Math.random());
        g.setValueAtTime(v, t); g.setTargetAtTime(0, t + 0.01, 0.12);
        end = t + 0.7; break;
      }
      case 'tilli': { // thin stick side: a sharp crack
        noise(filter('highpass', 2500, 0.8)).start(t, Math.random());
        osc('triangle', 820, 0.35);
        g.setValueAtTime(v, t); g.setTargetAtTime(0, t + 0.002, 0.035);
        end = t + 0.25; break;
      }
      case 'tablaNa': { // dayan: ringing, pitched
        osc('sine', f, 1); osc('sine', f * 2.76, 0.25); osc('sine', f * 4.1, 0.08);
        g.setValueAtTime(v, t); g.setTargetAtTime(0, t + 0.003, 0.09);
        end = t + 0.6; break;
      }
      case 'tablaGe': { // bayan: deep with a pitch swoop
        const o = osc('sine', 75, 1);
        o.frequency.setValueAtTime(75, t); o.frequency.linearRampToValueAtTime(105, t + 0.08); o.frequency.setTargetAtTime(88, t + 0.08, 0.15);
        g.setValueAtTime(v, t); g.setTargetAtTime(0, t + 0.01, 0.16);
        end = t + 0.9; break;
      }
      case 'tumbi': { // twangy single-string pluck
        const fl = filter('bandpass', f * 2.5, 1.2);
        const o = osc('sawtooth', f * 1.03, 1, 0, fl);
        o.frequency.setValueAtTime(f * 1.03, t); o.frequency.setTargetAtTime(f, t, 0.015);
        osc('square', f * 2, 0.2, 0, fl);
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(v, t + 0.003); g.setTargetAtTime(0, t + 0.004, 0.08);
        end = t + 0.6; break;
      }
      case 'harmonium': {
        const fl = filter('lowpass', 1800, 0.7);
        osc('sawtooth', f, 0.45, -5, fl); osc('square', f, 0.35, 5, fl); osc('sawtooth', f * 2, 0.15, 0, fl);
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(v, t + 0.12); g.setTargetAtTime(0, t + d, 0.2);
        end = t + d + 1.2; break;
      }
      case 'bansuri': case 'shehnai': { // flute / reed with a meend (slide) into the note and vibrato
        const reed = e.inst === 'shehnai';
        const fl = filter('lowpass', reed ? f * 5 : f * 3, reed ? 2 : 0.7);
        const o1 = osc(reed ? 'sawtooth' : 'sine', f, reed ? 0.5 : 1, 0, fl);
        const o2 = osc(reed ? 'square' : 'triangle', f, reed ? 0.3 : 0.25, 0, fl);
        const lfo = ctx.createOscillator(); lfo.frequency.value = 5.5;
        const lg = ctx.createGain(); lg.gain.value = 18; lfo.connect(lg);
        for (const o of [o1, o2]) {
          o.detune.setValueAtTime(-70, t); o.detune.linearRampToValueAtTime(0, t + 0.07);
          lg.connect(o.detune);
        }
        nodes.push(lfo);
        if (!reed) { const br = ctx.createGain(); br.gain.value = 0.06; noise(br); br.connect(filter('bandpass', f * 2, 1)); nodes[nodes.length - 1].start(t, Math.random()); }
        g.setValueAtTime(0, t); g.linearRampToValueAtTime(v, t + 0.06); g.setTargetAtTime(v * 0.8, t + 0.06, 0.3); g.setTargetAtTime(0, t + d, 0.09);
        end = t + d + 0.6; break;
      }
      default: return;
    }
    for (const n of nodes) { if (n instanceof OscillatorNode) n.start(t); n.stop(end); }
    nodes[nodes.length - 1].onended = () => env.disconnect();
  }
}
