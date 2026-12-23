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

export function ballTexture(type) {
  const c = canvas(512, 256), x = c.getContext('2d');
  const W = 512, H = 256;
  const line = (pts, col, w) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.stroke(); };
  if (type === 'basketball') {
    x.fillStyle = '#d8662a'; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(0,0,0,${rnd() * 0.12})`; x.fillRect(rnd() * W, rnd() * H, 1, 1); }
    line([[0, H / 2], [W, H / 2]], '#1b1008', 5);
    for (const u of [0, 0.5, 1]) line([[u * W, 0], [u * W, H]], '#1b1008', 5);
    for (const u of [0.25, 0.75]) { x.strokeStyle = '#1b1008'; x.lineWidth = 5; x.beginPath(); x.ellipse(u * W, H / 2, 70, H / 2, 0, 0, 7); x.stroke(); }
  } else if (type === 'volleyball') {
    const cols = ['#f4d24a', '#2f63c9', '#f4d24a', '#2f63c9', '#f4d24a', '#2f63c9'];
    for (let i = 0; i < 6; i++) { x.fillStyle = cols[i]; x.fillRect(i * W / 6, 0, W / 6, H); }
    for (let i = 0; i < 6; i++) line([[i * W / 6, 0], [i * W / 6, H]], 'rgba(0,0,0,0.5)', 3);
    line([[0, H * 0.33], [W, H * 0.33]], 'rgba(0,0,0,0.35)', 2); line([[0, H * 0.66], [W, H * 0.66]], 'rgba(0,0,0,0.35)', 2);
  } else if (type === 'football') {
    x.fillStyle = '#f2f2f2'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#16161a';
    for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
      const cx = (i + (j % 2) * 0.5) * W / 6 + 40, cy = (j + 0.5) * H / 3;
      x.beginPath(); for (let k = 0; k < 5; k++) { const a = k * Math.PI * 2 / 5 - Math.PI / 2; x.lineTo(cx + Math.cos(a) * 24, cy + Math.sin(a) * 24); } x.fill();
    }
    x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 2;
    for (let i = 0; i < 12; i++) { x.beginPath(); x.moveTo(i * W / 12, 0); x.lineTo(i * W / 12 + 20, H); x.stroke(); }
  } else { // Handball: Harz-Beige mit blauen Feldern
    x.fillStyle = '#d6b27c'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#2459b8';
    for (let i = 0; i < 4; i++) { x.beginPath(); x.ellipse((i + 0.5) * W / 4, H / 2, W / 12, H * 0.38, 0, 0, 7); x.fill(); }
    for (let i = 0; i < 4; i++) line([[i * W / 4, 0], [i * W / 4, H]], 'rgba(0,0,0,0.5)', 3);
    for (let i = 0; i < 6000; i++) { x.fillStyle = `rgba(0,0,0,${rnd() * 0.08})`; x.fillRect(rnd() * W, rnd() * H, 1, 1); }
  }
  return toTex(c, { aniso: 4 });
}

export function noiseBump() {
  const c = canvas(256, 256), x = c.getContext('2d');
  for (let i = 0; i < 256 * 256 / 2; i++) { const v = 100 + rnd() * 60 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
  return toTex(c, { srgb: false, repeat: [4, 4] });
}
