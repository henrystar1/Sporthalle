// Spieler-Kleidung: Atlas-Textur (1024×1024) für Trikot und Hose, wird vom Avatar auf Bauch/Rücken/Ärmel/Hose gelegt.
// Der Atlas ist zugleich das PNG-Format zum Speichern/Importieren (siehe Vorlage mit Beschriftung).
export const SIZE = 1024;
// Bereiche [x, y, Breite, Höhe] im Atlas
export const REGIONS = {
  front: [0, 0, 384, 512], back: [384, 0, 384, 512], armL: [768, 0, 256, 256], armR: [768, 256, 256, 256],
  pantsF: [0, 512, 384, 256], pantsB: [384, 512, 384, 256], legL: [768, 512, 256, 256], legR: [768, 768, 256, 256],
};
export const LABELS = {
  front: 'BAUCH', back: 'RÜCKEN', armL: 'ÄRMEL LINKS', armR: 'ÄRMEL RECHTS',
  pantsF: 'HOSE VORNE', pantsB: 'HOSE HINTEN', legL: 'HOSE BEIN LINKS', legR: 'HOSE BEIN RECHTS',
};
export const TARGETS = ['front', 'back', 'armL', 'armR', 'pantsF', 'pantsB'];
export const PATTERNS = [['none', 'Einfarbig'], ['hstripes', 'Querstreifen'], ['vstripes', 'Längsstreifen'], ['band', 'Brustband'], ['half', 'Zweigeteilt'], ['yoke', 'Schulterpartie'], ['sleeves', 'Andere Ärmel'], ['sash', 'Schärpe'], ['gradient', 'Verlauf']];
export const DEFAULT_KIT = () => ({ shirt: '#1e5aa8', pants: '#1b1f27', socks: '#f2f2f2', shoes: '#f5f5f7', pattern: 'none', color2: '#ffffff', logos: {}, imported: null, look: { body: -1, style: -1, hair: -1, skin: -1 } });   // look: -1 = aus dem Namen

const isShirt = (k) => k === 'front' || k === 'back' || k === 'armL' || k === 'armR';
const imgCache = new Map();
export function loadImage(src) {
  if (imgCache.has(src)) return Promise.resolve(imgCache.get(src));
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => { imgCache.set(src, im); res(im); }; im.onerror = rej; im.src = src; });
}
export const cachedImage = (src) => imgCache.get(src);

// Logo vorbereiten: Weiß/Hintergrund transparent machen, optional einfärben (Form des Logos bleibt, Farbe frei wählbar)
const prepCache = new Map();
function prepLogo(im, logo) {
  const key = logo.src.length + ':' + logo.src.slice(-40) + '|' + !!logo.keyWhite + '|' + (logo.tint || '');
  if (prepCache.has(key)) return prepCache.get(key);
  const m = Math.min(1, 512 / Math.max(im.width, im.height)), w = Math.max(1, Math.round(im.width * m)), h = Math.max(1, Math.round(im.height * m));
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(im, 0, 0, w, h);
  if (logo.keyWhite || logo.tint) {
    const d = g.getImageData(0, 0, w, h), a = d.data;
    for (let i = 0; i < a.length; i += 4) {
      if (logo.keyWhite) { const lum = (a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11) / 255; a[i + 3] = a[i + 3] * Math.max(0, Math.min(1, (1 - lum) * 2.2)); }
    }
    g.putImageData(d, 0, 0);
    if (logo.tint) { g.globalCompositeOperation = 'source-in'; g.fillStyle = logo.tint; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; }
  }
  if (prepCache.size > 30) prepCache.clear();
  prepCache.set(key, c); return c;
}

function paintShirt(g, kit, kind, r) {
  const [x, y, w, h] = r, p = kit.pattern, arm = kind === 'armL' || kind === 'armR';
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = kit.shirt; g.fillRect(x, y, w, h); g.fillStyle = kit.color2;
  if (p === 'hstripes') for (let yy = y + h * 0.1; yy < y + h; yy += h * 0.2) g.fillRect(x, yy, w, h * 0.1);
  else if (p === 'vstripes') for (let xx = x + w * 0.1; xx < x + w; xx += w * 0.2) g.fillRect(xx, y, w * 0.1, h);
  else if (p === 'band') g.fillRect(x, y + h * (arm ? 0.55 : 0.34), w, h * (arm ? 0.14 : 0.16));
  else if (p === 'half') { if (!arm) g.fillRect(kind === 'front' ? x + w / 2 : x, y, w / 2, h); else if (kind === 'armR') g.fillRect(x, y, w, h); }
  else if (p === 'yoke') { if (!arm) g.fillRect(x, y, w, h * 0.2); else g.fillRect(x, y, w, h * 0.2); }
  else if (p === 'sleeves') { if (arm) g.fillRect(x, y, w, h); }
  else if (p === 'sash') { if (!arm) { g.beginPath(); if (kind === 'front') { g.moveTo(x, y + h * 0.15); g.lineTo(x + w * 0.3, y); g.lineTo(x + w, y + h * 0.7); g.lineTo(x + w, y + h * 0.95); g.closePath(); } else { g.moveTo(x + w, y + h * 0.15); g.lineTo(x + w * 0.7, y); g.lineTo(x, y + h * 0.7); g.lineTo(x, y + h * 0.95); g.closePath(); } g.fill(); } }
  else if (p === 'gradient') { const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, kit.shirt); gr.addColorStop(1, kit.color2); g.fillStyle = gr; g.fillRect(x, y, w, h); }
  g.restore();
}

/** Zeichnet den Atlas. labels=true: Vorlage mit Beschriftung und Rahmen (zum Bearbeiten in einem Bildprogramm). */
export function renderAtlas(kit, { labels = false, canvas = null, size = SIZE } = {}) {
  const c = canvas || document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
  const sc = size / SIZE; g.setTransform(sc, 0, 0, sc, 0, 0); g.clearRect(0, 0, SIZE, SIZE);
  if (kit.imported) {
    const im = cachedImage(kit.imported);
    if (im) g.drawImage(im, 0, 0, SIZE, SIZE);
  } else {
    g.fillStyle = kit.pants; g.fillRect(0, 0, SIZE, SIZE);
    for (const [k, r] of Object.entries(REGIONS)) {
      if (isShirt(k)) paintShirt(g, kit, k, r); else { g.fillStyle = kit.pants; g.fillRect(r[0], r[1], r[2], r[3]); }
    }
    for (const [k, lg] of Object.entries(kit.logos || {})) {
      const im = lg && cachedImage(lg.src), r = REGIONS[k]; if (!im || !r) continue;
      const pc = prepLogo(im, lg), w = lg.s * r[2], h = w * pc.height / pc.width;
      g.save(); g.beginPath(); g.rect(r[0], r[1], r[2], r[3]); g.clip();
      g.translate(r[0] + lg.x * r[2], r[1] + lg.y * r[3]); g.rotate((lg.rot || 0) * Math.PI / 180); g.drawImage(pc, -w / 2, -h / 2, w, h); g.restore();
    }
  }
  if (labels) {
    g.save(); g.lineJoin = 'round'; g.miterLimit = 2;
    for (const [k, r] of Object.entries(REGIONS)) {
      g.strokeStyle = 'rgba(255,0,200,.95)'; g.lineWidth = 4; g.setLineDash([14, 8]); g.strokeRect(r[0] + 2, r[1] + 2, r[2] - 4, r[3] - 4); g.setLineDash([]);
      g.textAlign = 'center'; g.textBaseline = 'middle'; const big = r[2] > 300 ? 54 : 30; g.font = `800 ${big}px system-ui, sans-serif`;
      const lines = LABELS[k].split(' '); const cx = r[0] + r[2] / 2, cy = r[1] + r[3] / 2;
      lines.forEach((t, i) => { const y = cy + (i - (lines.length - 1) / 2) * big * 1.1; g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(t, cx, y); g.fillStyle = '#fff'; g.fillText(t, cx, y); });
      g.font = '700 22px system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,.95)'; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 5; g.strokeText('↑ oben', cx, r[1] + 22); g.fillText('↑ oben', cx, r[1] + 22);
    }
    g.fillStyle = 'rgba(255,255,255,.95)'; g.font = '600 24px system-ui, sans-serif'; g.textAlign = 'left';
    const tip = ['Kleidungs-Vorlage (1024 × 1024 px)', 'Beschriftung + gestrichelte Rahmen vor dem', 'Import löschen. BAUCH/RÜCKEN = Trikot,', 'ÄRMEL = Ärmel, HOSE = Shorts. „oben“ = Schulter/Bund.'];
    tip.forEach((t, i) => { g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(t, 20, 800 + i * 40); g.fillText(t, 20, 800 + i * 40); });
    g.restore();
  }
  return c;
}

/** Kit für das Netz: nur Farben + verkleinerter Atlas (JPEG), damit die anderen Spieler sie sehen */
export function kitForNet(kit) {
  if (!kit) return null;
  const c = renderAtlas(kit, { size: 512 });
  return { colors: { shirt: kit.shirt, pants: kit.pants, socks: kit.socks, shoes: kit.shoes, look: kit.look }, atlas: c.toDataURL('image/jpeg', 0.88) };
}
export function saveKit(kit) { try { localStorage.setItem('sh_kit', JSON.stringify(kit)); } catch (_) {} }
export function loadKit() { try { const k = JSON.parse(localStorage.getItem('sh_kit') || 'null'); return k ? Object.assign(DEFAULT_KIT(), k) : null; } catch (_) { return null; } }
export async function warmKit(kit) {
  const srcs = [kit.imported, ...Object.values(kit.logos || {}).map(l => l?.src)].filter(Boolean);
  await Promise.all(srcs.map(s => loadImage(s).catch(() => null)));
}
