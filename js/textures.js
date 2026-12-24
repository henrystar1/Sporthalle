// Prozedurale Texturen (Canvas) für PBR-Materialien: Boden mit Spielfeldlinien, Wand, Stoffe, Holz, Bälle
import * as THREE from 'three';
import { HALL, LINE_COLORS } from './config.js';

let seed = 1337;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function toTex(c, { repeat, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/** Textur-Klon mit eigener Wiederholung (teilt das Bild) */
export function tiled(tex, rx, ry) {
  const t = tex.clone();
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- Spielfeldlinien
function arcPath(ctx, cx, cy, r, a0, a1, ccw) { ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1, ccw); ctx.stroke(); }
function seg(ctx, x0, y0, x1, y1) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
function rectLine(ctx, x0, y0, x1, y1) { ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); }

function drawHandball(ctx) {
  ctx.strokeStyle = ctx.fillStyle = LINE_COLORS.handball;
  ctx.lineWidth = 0.075;
  rectLine(ctx, -20, -10, 20, 10);
  seg(ctx, 0, -10, 0, 10);
  for (const s of [-1, 1]) {
    const gx = 20 * s;
    // 6-m-Torraumlinie: zwei Viertelkreise um die Pfosten + 3 m Gerade
    ctx.setLineDash([]);
    if (s === 1) {
      arcPath(ctx, gx, -1.5, 6, -Math.PI / 2, -Math.PI, true);
      arcPath(ctx, gx, 1.5, 6, Math.PI, Math.PI / 2, true);
    } else {
      arcPath(ctx, gx, -1.5, 6, -Math.PI / 2, 0, false);
      arcPath(ctx, gx, 1.5, 6, 0, Math.PI / 2, false);
    }
    seg(ctx, gx - 6 * s, -1.5, gx - 6 * s, 1.5);
    // 9-m-Freiwurflinie gestrichelt
    ctx.setLineDash([0.15, 0.15]);
    if (s === 1) {
      arcPath(ctx, gx, -1.5, 9, -Math.PI / 2, -Math.PI, true);
      arcPath(ctx, gx, 1.5, 9, Math.PI, Math.PI / 2, true);
    } else {
      arcPath(ctx, gx, -1.5, 9, -Math.PI / 2, 0, false);
      arcPath(ctx, gx, 1.5, 9, 0, Math.PI / 2, false);
    }
    seg(ctx, gx - 9 * s, -1.5, gx - 9 * s, 1.5);
    ctx.setLineDash([]);
    // 7-m-Marke, 4-m-Marke
    seg(ctx, gx - 7 * s, -0.5, gx - 7 * s, 0.5);
    seg(ctx, gx - 4 * s, -0.15, gx - 4 * s, 0.15);
    // Futsal-Strafstoßpunkte (6 m und 10 m)
    for (const d of [6, 10]) { ctx.beginPath(); ctx.arc(gx - d * s, 0, 0.09, 0, Math.PI * 2); ctx.fill(); }
  }
  // Auswechsellinien (4,5 m von der Mitte)
  for (const s of [-1, 1]) for (const z of [-10, 10]) seg(ctx, 4.5 * s, z - 0.15, 4.5 * s, z + 0.15);
}

function drawVolley(ctx) {
  ctx.strokeStyle = LINE_COLORS.volley;
  ctx.lineWidth = 0.06; ctx.setLineDash([]);
  for (const cz of [-5, 5]) {
    rectLine(ctx, -9, cz - 4.5, 9, cz + 4.5);
    seg(ctx, 0, cz - 4.5, 0, cz + 4.5);
    seg(ctx, -3, cz - 4.5, -3, cz + 4.5);
    seg(ctx, 3, cz - 4.5, 3, cz + 4.5);
  }
}

function drawBasket(ctx) {
  ctx.strokeStyle = LINE_COLORS.basket;
  ctx.lineWidth = 0.06; ctx.setLineDash([]);
  rectLine(ctx, -14, -7.5, 14, 7.5);
  seg(ctx, 0, -7.5, 0, 7.5);
  arcPath(ctx, 0, 0, 1.8, 0, Math.PI * 2);
  const a = Math.atan2(6.6, 1.415);
  for (const s of [-1, 1]) {
    const bx = 14 * s, ftx = (14 - 5.8) * s, hx = (14 - 1.575) * s;
    // Zone (Raum) 4,9 x 5,8
    seg(ctx, bx, -2.45, ftx, -2.45); seg(ctx, bx, 2.45, ftx, 2.45); seg(ctx, ftx, -2.45, ftx, 2.45);
    // Freiwurfkreis (vorne durchgezogen, hinten gestrichelt)
    if (s === 1) { arcPath(ctx, ftx, 0, 1.8, Math.PI / 2, Math.PI * 1.5, false); ctx.setLineDash([0.2, 0.2]); arcPath(ctx, ftx, 0, 1.8, -Math.PI / 2, Math.PI / 2, false); }
    else { arcPath(ctx, ftx, 0, 1.8, -Math.PI / 2, Math.PI / 2, false); ctx.setLineDash([0.2, 0.2]); arcPath(ctx, ftx, 0, 1.8, Math.PI / 2, Math.PI * 1.5, false); }
    ctx.setLineDash([]);
    // Dreierlinie
    seg(ctx, bx, -6.6, hx - 1.415 * s, -6.6); seg(ctx, bx, 6.6, hx - 1.415 * s, 6.6);
    if (s === 1) arcPath(ctx, hx, 0, 6.75, a, Math.PI * 2 - a, false);
    else arcPath(ctx, hx, 0, 6.75, -(Math.PI - a), Math.PI - a, false);
    // Halbkreis unter dem Korb (Restricted Area)
    if (s === 1) arcPath(ctx, hx, 0, 1.25, Math.PI / 2, Math.PI * 1.5, false);
    else arcPath(ctx, hx, 0, 1.25, -Math.PI / 2, Math.PI / 2, false);
    seg(ctx, hx, -1.25, bx, -1.25); seg(ctx, hx, 1.25, bx, 1.25);
  }
}

function drawBadminton(ctx) {
  ctx.strokeStyle = LINE_COLORS.badminton;
  ctx.lineWidth = 0.05; ctx.setLineDash([]);
  for (const cx of [-10.5, 10.5]) for (const cz of [-6.6, 0, 6.6]) {
    rectLine(ctx, cx - 6.7, cz - 3.05, cx + 6.7, cz + 3.05);          // Doppelfeld
    seg(ctx, cx - 6.7, cz - 2.59, cx + 6.7, cz - 2.59);                // Einzel-Seitenlinien
    seg(ctx, cx - 6.7, cz + 2.59, cx + 6.7, cz + 2.59);
    seg(ctx, cx - 1.98, cz - 3.05, cx - 1.98, cz + 3.05);              // kurze Aufschlaglinien
    seg(ctx, cx + 1.98, cz - 3.05, cx + 1.98, cz + 3.05);
    seg(ctx, cx - 5.94, cz - 3.05, cx - 5.94, cz + 3.05);              // lange Aufschlaglinie Doppel
    seg(ctx, cx + 5.94, cz - 3.05, cx + 5.94, cz + 3.05);
    seg(ctx, cx - 6.7, cz, cx - 1.98, cz);                              // Mittellinien
    seg(ctx, cx + 1.98, cz, cx + 6.7, cz);
  }
}

/** Hallenboden (Schwingboden aus Ahorn mit überlappenden Linien) + Bump/Roughness */
export function floorTextures() {
  const ppm = 93;                       // Pixel pro Meter
  const W = HALL.L * ppm, H = HALL.W * ppm;
  const c = canvas(W, H), b = canvas(W, H);
  const ctx = c.getContext('2d'), bx = b.getContext('2d');
  ctx.fillStyle = '#b98f58'; ctx.fillRect(0, 0, W, H);
  bx.fillStyle = '#9a9a9a'; bx.fillRect(0, 0, W, H);

  // Dielenmuster
  const pw = Math.round(0.115 * ppm);
  for (let y = 0; y < H; y += pw) {
    let x = -Math.floor(rnd() * 2 * ppm);
    while (x < W) {
      const len = (0.9 + rnd() * 1.4) * ppm;
      const v = (rnd() - 0.5) * 26;
      ctx.fillStyle = `rgb(${186 + v | 0},${146 + v * 0.9 | 0},${92 + v * 0.7 | 0})`;
      ctx.fillRect(x, y, len, pw);
      // feine Maserung
      ctx.globalAlpha = 0.06;
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = rnd() > 0.5 ? '#5a3c18' : '#fff2cf';
        ctx.fillRect(x, y + rnd() * pw, len, 1);
      }
      ctx.globalAlpha = 1;
      bx.fillStyle = '#4a4a4a';
      bx.fillRect(x, y, len, 1);            // Fuge längs
      bx.fillRect(x, y, 1, pw);             // Fuge quer
      x += len;
    }
  }
  // Farbflächen (Lasur, Holz scheint durch), danach Linien – alles in Meterkoordinaten
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(ppm, ppm);
  ctx.fillStyle = 'rgba(20,48,84,.86)'; ctx.beginPath(); ctx.rect(-HALL.L / 2, -HALL.W / 2, HALL.L, HALL.W); ctx.rect(-20, -10, 40, 20); ctx.fill('evenodd');   // Auslauf
  for (const s of [-1, 1]) {
    ctx.fillStyle = 'rgba(36,104,176,.62)'; ctx.beginPath(); ctx.moveTo(20 * s, -7.5);                                  // Torraum
    ctx.arc(20 * s, -1.5, 6, -Math.PI / 2, s > 0 ? -Math.PI : 0, s > 0); ctx.arc(20 * s, 1.5, 6, s > 0 ? Math.PI : 0, Math.PI / 2, s > 0); ctx.fill();
    ctx.fillStyle = 'rgba(176,66,38,.42)'; ctx.fillRect(s > 0 ? 8.2 : -14, -2.45, 5.8, 4.9);                            // Basketball-Zone
  }
  ctx.fillStyle = 'rgba(176,66,38,.42)'; ctx.beginPath(); ctx.arc(0, 0, 1.8, 0, 7); ctx.fill();
  ctx.lineCap = 'butt'; ctx.globalAlpha = 0.97;
  drawBasket(ctx); drawVolley(ctx); drawBadminton(ctx); drawHandball(ctx);
  ctx.restore();

  // leichter Glanz-/Abnutzungsverlauf
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.1, W / 2, H / 2, W * 0.6);
  g.addColorStop(0, 'rgba(255,255,255,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0.10)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  // weiche Abdunklung zu den Wänden hin
  for (const [x0, y0, x1, y1] of [[0, 0, 0, 1], [0, H, 0, H - 1], [0, 0, 1, 0], [W, 0, W - 1, 0]]) {
    const d = 0.9 * ppm, q = ctx.createLinearGradient(x0, y0, x0 + (x1 - x0) * d, y0 + (y1 - y0) * d); q.addColorStop(0, 'rgba(0,0,0,.42)'); q.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = q; ctx.fillRect(0, 0, W, H);
  }
  const map = toTex(c, { aniso: 16 });
  const bump = toTex(b, { srgb: false, aniso: 8 });
  return { map, bump };
}

/** Einfarbiger heller Hallenboden für die Geräteräume (Polyurethan) */
export function garageFloorTexture() {
  const c = canvas(256, 256); const x = c.getContext('2d');
  x.fillStyle = '#8f9aa3'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) { x.fillStyle = `rgba(${rnd() > 0.5 ? 255 : 0},${rnd() > 0.5 ? 255 : 0},255,0.03)`; x.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
  return toTex(c, { repeat: [10, 4] });
}

// ---------------------------------------------------------------- Wände
export function slatTexture() { // Akustik-Holzlamellen
  const c = canvas(512, 512), x = c.getContext('2d');
  x.fillStyle = '#2b2118'; x.fillRect(0, 0, 512, 512);
  const n = 16, w = 512 / n;
  for (let i = 0; i < n; i++) {
    const v = (rnd() - 0.5) * 22;
    x.fillStyle = `rgb(${186 + v | 0},${140 + v | 0},${88 + v | 0})`;
    x.fillRect(i * w + 2, 0, w - 4, 512);
    x.globalAlpha = 0.08;
    for (let k = 0; k < 14; k++) { x.fillStyle = '#3a2410'; x.fillRect(i * w + 3 + rnd() * (w - 8), 0, 1, 512); }
    x.globalAlpha = 1;
  }
  return toTex(c);
}

export function plasterTexture() {
  const c = canvas(512, 512), x = c.getContext('2d');
  x.fillStyle = '#e6e3dc'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) { const v = rnd() > 0.5 ? 0 : 255; x.fillStyle = `rgba(${v},${v},${v},0.035)`; x.fillRect(rnd() * 512, rnd() * 512, 2 + rnd() * 3, 2 + rnd() * 3); }
  return toTex(c);
}

export function concreteTexture() {
  const c = canvas(512, 512), x = c.getContext('2d');
  x.fillStyle = '#9a9c9e'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12000; i++) { const v = rnd() > 0.5 ? 0 : 255; x.fillStyle = `rgba(${v},${v},${v},0.05)`; x.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 3, 1 + rnd() * 3); }
  return toTex(c);
}

export function feltTexture() { // Akustikpaneel (Filz mit Rahmen)
  const c = canvas(256, 256), x = c.getContext('2d');
  x.fillStyle = '#3d4a56'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6000; i++) { x.fillStyle = `rgba(${rnd() > 0.5 ? 255 : 0},${rnd() > 0.5 ? 255 : 0},${rnd() > 0.5 ? 255 : 0},0.06)`; x.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
  x.strokeStyle = '#1f2830'; x.lineWidth = 6; x.strokeRect(3, 3, 250, 250);
  return toTex(c);
}

// ---------------------------------------------------------------- Geräte
export function fabricTexture(color) { // Weichbodenmatte: Kunstleder mit Narbung, Steppnaht und Kederkante
  const c = canvas(512, 256), x = c.getContext('2d');
  x.fillStyle = color; x.fillRect(0, 0, 512, 256);
  // Lederkörnung (feine Narben)
  for (let i = 0; i < 7000; i++) { const px = rnd() * 512, py = rnd() * 256, r = 0.8 + rnd() * 1.6; x.fillStyle = `rgba(0,0,0,${0.03 + rnd() * 0.06})`; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); x.fillStyle = `rgba(255,255,255,${0.02 + rnd() * 0.04})`; x.beginPath(); x.arc(px - 0.6, py - 0.6, r * 0.7, 0, 7); x.fill(); }
  // leichter Glanzverlauf und dunklere Ränder (Wölbung)
  const gr = x.createRadialGradient(256, 128, 40, 256, 128, 300); gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(1, 'rgba(0,0,0,0.20)'); x.fillStyle = gr; x.fillRect(0, 0, 512, 256);
  // Kederrand: dunkle Rinne + Doppelnaht
  x.strokeStyle = 'rgba(0,0,0,0.45)'; x.lineWidth = 3; x.setLineDash([]); x.strokeRect(5, 5, 502, 246);
  x.strokeStyle = 'rgba(255,255,255,0.55)'; x.lineWidth = 1.6; x.setLineDash([7, 4]); x.strokeRect(12, 12, 488, 232); x.strokeRect(17, 17, 478, 222);
  // Steppnähte quer (Polsterabschnitte)
  x.setLineDash([]); x.strokeStyle = 'rgba(0,0,0,0.30)'; x.lineWidth = 2;
  for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(17, i * 64); x.lineTo(495, i * 64); x.stroke(); }
  x.strokeStyle = 'rgba(255,255,255,0.35)'; x.lineWidth = 1.2; x.setLineDash([6, 4]);
  for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(17, i * 64 + 4); x.lineTo(495, i * 64 + 4); x.stroke(); }
  // kleine Lüftungsösen
  x.setLineDash([]); for (const [px, py] of [[40, 40], [472, 40], [40, 216], [472, 216]]) { x.fillStyle = 'rgba(0,0,0,0.5)'; x.beginPath(); x.arc(px, py, 5, 0, 7); x.fill(); x.strokeStyle = 'rgba(255,255,255,0.5)'; x.lineWidth = 1.5; x.stroke(); }
  return toTex(c);
}

export function woodTexture(base = '#b98b52') {
  const c = canvas(512, 256), x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 90; i++) {
    x.globalAlpha = 0.10 + rnd() * 0.1;
    x.strokeStyle = rnd() > 0.5 ? '#4a2f12' : '#f5deb0';
    x.lineWidth = 1 + rnd() * 2;
    x.beginPath(); const y0 = rnd() * 256; x.moveTo(0, y0);
    x.bezierCurveTo(170, y0 + rnd() * 14 - 7, 340, y0 + rnd() * 14 - 7, 512, y0 + rnd() * 10 - 5);
    x.stroke();
  }
  x.globalAlpha = 1;
  return toTex(c);
}

export function leatherTexture(color = '#6b3a22') {
  const c = canvas(256, 256), x = c.getContext('2d');
  x.fillStyle = color; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(0,0,0,${rnd() * 0.12})`; x.beginPath(); x.arc(rnd() * 256, rnd() * 256, 0.8 + rnd(), 0, 7); x.fill(); }
  return toTex(c);
}

export function runnerTexture() { // Turn-Bodenläufer
  const c = canvas(256, 256), x = c.getContext('2d');
  x.fillStyle = '#1d3f8f'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6000; i++) { x.fillStyle = `rgba(255,255,255,${rnd() * 0.05})`; x.fillRect(rnd() * 256, rnd() * 256, 1, 1); }
  x.fillStyle = '#e6c21a'; x.fillRect(0, 0, 12, 256); x.fillRect(244, 0, 12, 256);
  x.fillStyle = 'rgba(255,255,255,0.15)';
  for (let i = 0; i < 8; i++) x.fillRect(0, i * 32, 256, 2);
  return toTex(c);
}

export function rollEndTexture() {
  const c = canvas(256, 256), x = c.getContext('2d');
  x.fillStyle = '#12285e'; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = '#1d3f8f'; x.lineWidth = 3;
  for (let r = 6; r < 126; r += 6) { x.beginPath(); x.arc(128, 128, r, 0, 7); x.stroke(); }
  x.fillStyle = '#c9b48a'; x.beginPath(); x.arc(128, 128, 18, 0, 7); x.fill();
  return toTex(c);
}

/** Bälle: jedes Pixel wird auf der Kugel berechnet, damit Felder und Nähte überall stimmen. Liefert Farbe + Höhe (Nähte vertieft) */
export function ballTexture(type) {
  const W = 1024, H = 512, c = canvas(W, H), b = canvas(W, H), x = c.getContext('2d'), y = b.getContext('2d'), im = x.createImageData(W, H), bm = y.createImageData(W, H);
  const n3 = (v) => { const l = Math.hypot(...v); return v.map(k => k / l); }, dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], hex = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), sm = (v, lo, hi) => { v = Math.min(1, Math.max(0, (v - lo) / (hi - lo))); return v * v * (3 - 2 * v); };
  // Ikosaeder: 12 Ecken (Fünfecke) und 20 Flächenmitten (Sechsecke) = klassischer 32-Felder-Ball
  const g = (1 + Math.sqrt(5)) / 2, P5 = []; for (const s of [-1, 1]) for (const t of [-1, 1]) P5.push(n3([0, s, t * g]), n3([s, t * g, 0]), n3([t * g, 0, s]));
  const P6 = []; for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) if (dot(P5[i], P5[j]) > 0.4 && dot(P5[j], P5[k]) > 0.4 && dot(P5[i], P5[k]) > 0.4) P6.push(n3([0, 1, 2].map(q => P5[i][q] + P5[j][q] + P5[k][q])));
  const soccer = (d) => { // [Fünfeck?, Abstand zur Naht]
    let m1 = -9, m2 = -9, pent = false; for (const q of P5) { const v = dot(d, q) + 0.0215; if (v > m1) { m2 = m1; m1 = v; pent = true; } else if (v > m2) m2 = v; } for (const q of P6) { const v = dot(d, q); if (v > m1) { m2 = m1; m1 = v; pent = false; } else if (v > m2) m2 = v; } return [pent, (m1 - m2) * 1.3]; };
  const col = { basketball: ['#c8591f', '#17100b'], football: ['#f4f4f2', '#17181c'], handball: ['#e8e3d6', '#1f56b5', '#d8352b'], volleyball: ['#f6cf3a', '#2458bd', '#f3f3ef'], medizinball: ['#7a4526', '#e8dcc2'], gymnastikball: ['#2f7fd0'] }[type].map(hex);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const th = (j + 0.5) / H * Math.PI, ph = (i + 0.5) / W * Math.PI * 2, d = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)], k = (j * W + i) * 4;
    let C, seam = 1, grain = rnd(), hgt = 0;
    if (type === 'basketball') { // zwei Großkreise + zwei gebogene Nähte
      const e = Math.min(Math.abs(d[1]), Math.abs(d[0]), Math.abs(Math.abs(d[2]) - (0.60 + 0.42 * d[0] * d[0]) * 1.0)); seam = sm(e, 0.012, 0.024); C = col[0].map((v, q) => v + (col[1][q] - v) * (1 - seam)); hgt = (grain > 0.55 ? 0.35 : 0) * seam; C = C.map(v => v * (0.93 + grain * 0.1));
    } else if (type === 'football') { const [p, e] = soccer(d); seam = sm(e, 0.0, 0.022); C = (p ? col[1] : col[0]).map(v => v * (0.72 + 0.28 * seam)); hgt = grain * 0.05; }
    else if (type === 'handball') { const [p, e] = soccer(d); seam = sm(e, 0.0, 0.026); C = (p ? col[2] : Math.abs(d[1]) < 0.45 ? col[1] : col[0]).map(v => v * (0.7 + 0.3 * seam) * (0.95 + grain * 0.07)); hgt = grain * 0.25; }
    else if (type === 'medizinball') { const s = Math.abs(Math.sin(ph * 4)) * Math.sin(th), e = Math.min(s, Math.max(0, Math.abs(d[1]) < 0.94 ? 1 : (Math.abs(d[1]) - 0.94) * 14)); seam = sm(e, 0.0, 0.06); C = (Math.abs(d[1]) > 0.94 ? col[1] : col[0]).map(v => v * (0.6 + 0.4 * seam) * (0.88 + grain * 0.16)); hgt = grain * 0.35; }
    else if (type === 'gymnastikball') { const r = Math.abs(((Math.acos(d[1]) / Math.PI * 22) % 1) - 0.5); seam = Math.abs(d[1]) < 0.86 ? sm(r, 0.05, 0.16) : 1; C = col[0].map(v => v * (0.9 + 0.1 * seam)); }
    else { // Volleyball: sechs Seiten mit je drei Bahnen, abwechselnd gedreht
      const a = d.map(Math.abs), f = a[0] > a[1] && a[0] > a[2] ? 0 : a[1] > a[2] ? 1 : 2, u = Math.atan(d[(f + 1) % 3] / a[f]) / (Math.PI / 4), v = Math.atan(d[(f + 2) % 3] / a[f]) / (Math.PI / 4), q = u * 1.5 + 1.5, band = Math.min(2, Math.floor(q)); 
      const e = Math.min(Math.abs(q - 1), Math.abs(q - 2), (1 - Math.abs(u)) * 1.5, (1 - Math.abs(v)) * 1.5); seam = sm(e, 0.0, 0.06); C = (band === 1 ? col[2] : (band === 0) === (d[f] > 0) ? col[0] : col[1]).map(k2 => k2 * (0.74 + 0.26 * seam)); hgt = ((i + j) % 6 < 1 ? 0 : 0.08) + grain * 0.05;
    }
    for (let q = 0; q < 3; q++) im.data[k + q] = C[q]; im.data[k + 3] = 255; const hv = 90 * seam + 120 * hgt + 40; bm.data[k] = bm.data[k + 1] = bm.data[k + 2] = hv; bm.data[k + 3] = 255;
  }
  x.putImageData(im, 0, 0); y.putImageData(bm, 0, 0);
  return { map: toTex(c, { aniso: 4 }), bump: toTex(b, { srgb: false, aniso: 2 }) };
}

/** Geknüpftes Netz (weiche Kanten, bleibt auch aus der Ferne sichtbar). diamond = Rautenmuster wie am Korb */
export function netTexture({ diamond = false, w = 5, color = '#f4f4f2' } = {}) {
  const c = canvas(64, 64), x = c.getContext('2d'); x.strokeStyle = color; x.fillStyle = color; x.lineWidth = w; x.lineCap = 'round';
  const l = (a, b, d, e) => { x.beginPath(); x.moveTo(a, b); x.lineTo(d, e); x.stroke(); };
  if (diamond) { l(-4, 28, 36, 68); l(28, -4, 68, 36); l(-4, 36, 36, -4); l(28, 68, 68, 28); for (const [a, b] of [[32, 0], [32, 64], [0, 32], [64, 32]]) { x.beginPath(); x.arc(a, b, w * 0.9, 0, 7); x.fill(); } }
  else { l(0, 0, 64, 0); l(0, 64, 64, 64); l(0, 0, 0, 64); l(64, 0, 64, 64); for (const [a, b] of [[0, 0], [64, 0], [0, 64], [64, 64]]) { x.beginPath(); x.arc(a, b, w * 1.1, 0, 7); x.fill(); } }
  return toTex(c, { aniso: 16 });
}

export function noiseBump() {
  const c = canvas(256, 256), x = c.getContext('2d');
  for (let i = 0; i < 256 * 256 / 2; i++) { const v = 100 + rnd() * 60 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
  return toTex(c, { srgb: false, repeat: [4, 4] });
}
