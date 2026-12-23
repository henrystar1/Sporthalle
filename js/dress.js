// Ankleidezimmer: Farben, Muster, Logos (verschieben/skalieren/einfärben), PNG-Vorlage speichern und importieren
import * as THREE from 'three';
import { Avatar } from './avatar.js';
import { REGIONS, LABELS, TARGETS, PATTERNS, DEFAULT_KIT, renderAtlas, kitForNet, saveKit, loadKit, warmKit, loadImage, cachedImage } from './kit.js';

export function initDress({ player, net, getName, toast = () => {} }) {
  const $ = (id) => document.getElementById(id);
  const root = $('dress'); let kit = loadKit() || DEFAULT_KIT();
  const atlas = document.createElement('canvas');           // Atlas des lokalen Spielers (1024²)
  const fullAtlas = () => renderAtlas(kit, { canvas: atlas });
  const colorsOf = () => ({ shirt: kit.shirt, pants: kit.pants, socks: kit.socks, shoes: kit.shoes, look: kit.look });
  const hasKit = () => JSON.stringify(kit) !== JSON.stringify(DEFAULT_KIT());

  // ---------------------------------------------------------------- Anwenden auf Spieler
  async function applyToPlayer() {
    await warmKit(kit); fullAtlas();
    if (hasKit()) { player.avatar.applyKit(colorsOf(), atlas); net.setMyKit(kitForNet(kit)); }
    else { player.avatar.applyKit(null, null); net.setMyKit(null); }
  }

  // ---------------------------------------------------------------- 3D-Vorschau
  let renderer, scene, cam, av, holder, raf = 0, rotY = 0.35, drag = null;
  function ensureStage() {
    if (renderer) return;
    const cv = $('dr-prev');
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); renderer.setPixelRatio(1); renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0); renderer.shadowMap.enabled = false;
    scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(30, 680 / 920, 0.1, 20); cam.position.set(0, 1.05, 4.1); cam.lookAt(0, 0.93, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x445066, 1.7)); const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(2, 4, 3); scene.add(d);
    const d2 = new THREE.DirectionalLight(0xbcd0ff, 0.8); d2.position.set(-3, 2, -3); scene.add(d2);
    av = new Avatar(); av.setThirdPerson(true); holder = new THREE.Group(); holder.add(av.root); scene.add(holder);
    cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, r: rotY }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => { if (drag) rotY = drag.r + (e.clientX - drag.x) * 0.012; });
    cv.addEventListener('pointerup', () => { drag = null; }); cv.addEventListener('pointercancel', () => { drag = null; });
  }
  function loop() {
    if (!root.classList.contains('open')) { raf = 0; return; }
    if (!drag) rotY += 0.004;
    holder.rotation.y = rotY; av.update(1 / 60, { speed: 0, moveDir: new THREE.Vector3(0, 0, -1), hands: {}, lookPitch: 0 });
    renderer.render(scene, cam); raf = requestAnimationFrame(loop);
  }
  let dirty = false;
  function refresh() {
    if (dirty) return; dirty = true;
    requestAnimationFrame(async () => {
      dirty = false; await warmKit(kit); fullAtlas(); drawEditor();
      if (av) { av.setLook(getName()); av.applyKit(colorsOf(), atlas); if (av._kitTex) av._kitTex.needsUpdate = true; }
    });
  }

  // ---------------------------------------------------------------- Logo-Editor (2D-Fläche)
  const ed = $('dr-ed'), eg = ed.getContext('2d'); let target = 'front';
  const logo = () => kit.logos[target];
  function drawEditor() {
    const r = REGIONS[target], k = 320 / Math.max(r[2], r[3]); ed.width = Math.round(r[2] * k); ed.height = Math.round(r[3] * k);
    eg.fillStyle = '#444'; eg.fillRect(0, 0, ed.width, ed.height);
    eg.drawImage(atlas, r[0], r[1], r[2], r[3], 0, 0, ed.width, ed.height);
    eg.strokeStyle = 'rgba(255,255,255,.6)'; eg.setLineDash([6, 5]); eg.strokeRect(1, 1, ed.width - 2, ed.height - 2); eg.setLineDash([]);
    eg.fillStyle = 'rgba(255,255,255,.7)'; eg.font = '700 13px system-ui'; eg.fillText(LABELS[target] + '  ↑ oben', 8, 18);
    const l = logo(); if (l) {
      const im = loadedSize(l); if (im) { const w = l.s * ed.width, h = w * im.h / im.w; eg.save(); eg.translate(l.x * ed.width, l.y * ed.height); eg.rotate((l.rot || 0) * Math.PI / 180); eg.strokeStyle = '#ffd400'; eg.lineWidth = 2; eg.strokeRect(-w / 2, -h / 2, w, h); eg.restore(); }
    }
  }
  const sizes = new Map(); const loadedSize = (l) => { const im = cachedImage(l.src); return im && { w: im.width, h: im.height }; };
  function syncControls() {
    $('dr-shirt').value = kit.shirt; $('dr-pants').value = kit.pants; $('dr-socks').value = kit.socks; $('dr-shoes').value = kit.shoes;
    for (const k of ['body', 'style', 'hair', 'skin']) $('dr-' + k).value = kit.look[k];
    $('dr-pattern').value = kit.pattern; $('dr-color2').value = kit.color2;
    const l = logo(); $('dr-s').value = l ? Math.round(l.s * 100) : 40; $('dr-rot').value = l ? (l.rot || 0) : 0;
    $('dr-key').checked = !!l?.keyWhite; $('dr-tint').checked = !!l?.tint; if (l?.tint) $('dr-tintc').value = l.tint;
    for (const id of ['dr-s', 'dr-rot', 'dr-key', 'dr-tint', 'dr-tintc', 'dr-logo-del']) $(id).disabled = !l;
  }
  const commit = () => { refresh(); };
  const setLogoFromFile = async (file) => {
    const src = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(file); });
    const im = await loadImage(src); sizes.set(src, { w: im.width, h: im.height });
    // verkleinern, damit Speicherplatz und Netz nicht überlaufen
    const m = Math.min(1, 640 / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * m); c.height = Math.round(im.height * m);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); let small = c.toDataURL('image/png'); if (small.length > 600000) small = c.toDataURL('image/webp', 0.85);
    const im2 = await loadImage(small); sizes.set(small, { w: im2.width, h: im2.height });
    // Hat das Bild keine Transparenz (Foto/JPG)? Dann Hintergrund-Entfernen vorschlagen
    const t = document.createElement('canvas'); t.width = Math.min(64, im2.width); t.height = Math.min(64, im2.height); const tg = t.getContext('2d'); tg.drawImage(im2, 0, 0, t.width, t.height);
    const d = tg.getImageData(0, 0, t.width, t.height).data; let alpha = false; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { alpha = true; break; }
    kit.logos[target] = { src: small, x: 0.5, y: target === 'front' ? 0.38 : 0.5, s: 0.4, rot: 0, keyWhite: !alpha, tint: null };
    kit.imported = null; syncControls(); commit();
  };
  // Verschieben / Skalieren per Maus, Touch, Mausrad und Zwei-Finger-Zoom
  const ptrs = new Map(); let pinch = 0;
  ed.addEventListener('pointerdown', (e) => { ed.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } moveTo(e); });
  ed.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2 && logo()) { const [a, b] = [...ptrs.values()]; const dd = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) { logo().s = Math.min(1, Math.max(0.05, logo().s * dd / pinch)); syncControls(); commit(); } pinch = dd; }
    else if (ptrs.size === 1) moveTo(e);
  });
  const up = (e) => { ptrs.delete(e.pointerId); pinch = 0; }; ed.addEventListener('pointerup', up); ed.addEventListener('pointercancel', up);
  function moveTo(e) { const l = logo(); if (!l) return; const b = ed.getBoundingClientRect(); l.x = Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)); l.y = Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)); commit(); }
  ed.addEventListener('wheel', (e) => { const l = logo(); if (!l) return; e.preventDefault(); l.s = Math.min(1, Math.max(0.05, l.s * (e.deltaY < 0 ? 1.08 : 0.92))); syncControls(); commit(); }, { passive: false });

  // ---------------------------------------------------------------- Controls verdrahten
  $('dr-pattern').innerHTML = PATTERNS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
  $('dr-target').innerHTML = TARGETS.map(k => `<option value="${k}">${LABELS[k].replace('HOSE VORNE', 'Hose vorne').replace('HOSE HINTEN', 'Hose hinten').replace('BAUCH', 'Bauch').replace('RÜCKEN', 'Rücken').replace('ÄRMEL LINKS', 'Ärmel links').replace('ÄRMEL RECHTS', 'Ärmel rechts')}</option>`).join('');
  const LOOKS = { body: ['Körper: automatisch', 'Männlich', 'Weiblich'], style: ['Frisur: automatisch', 'Kurz', 'Sehr kurz', 'Bob', 'Tolle', 'Pferdeschwanz'], hair: ['Haarfarbe: automatisch', 'Schwarz', 'Dunkelbraun', 'Braun', 'Hellbraun', 'Dunkelblond', 'Blond', 'Rot', 'Grau'], skin: ['Hautton: automatisch', 'Sehr hell', 'Hell', 'Mittel', 'Gebräunt', 'Dunkel', 'Sehr dunkel'] };
  for (const [k, names] of Object.entries(LOOKS)) { $('dr-' + k).innerHTML = names.map((n, i) => `<option value="${i - 1}">${n}</option>`).join(''); $('dr-' + k).addEventListener('change', (e) => { kit.look = { ...kit.look, [k]: +e.target.value }; commit(); }); }
  const bindColor = (id, key) => $(id).addEventListener('input', (e) => { kit[key] = e.target.value; kit.imported = null; commit(); });
  bindColor('dr-shirt', 'shirt'); bindColor('dr-pants', 'pants'); bindColor('dr-socks', 'socks'); bindColor('dr-shoes', 'shoes'); bindColor('dr-color2', 'color2');
  $('dr-pattern').addEventListener('change', (e) => { kit.pattern = e.target.value; kit.imported = null; commit(); });
  $('dr-target').addEventListener('change', (e) => { target = e.target.value; syncControls(); commit(); });
  $('dr-logo-btn').addEventListener('click', () => $('dr-logo-file').click());
  $('dr-logo-file').addEventListener('change', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) { try { await setLogoFromFile(f); } catch (_) { toast('Bild konnte nicht geladen werden'); } } });
  $('dr-logo-del').addEventListener('click', () => { delete kit.logos[target]; syncControls(); commit(); });
  $('dr-s').addEventListener('input', (e) => { if (logo()) { logo().s = e.target.value / 100; commit(); } });
  $('dr-rot').addEventListener('input', (e) => { if (logo()) { logo().rot = +e.target.value; commit(); } });
  $('dr-key').addEventListener('change', (e) => { if (logo()) { logo().keyWhite = e.target.checked; commit(); } });
  $('dr-tint').addEventListener('change', (e) => { if (logo()) { logo().tint = e.target.checked ? $('dr-tintc').value : null; commit(); } });
  $('dr-tintc').addEventListener('input', (e) => { if (logo() && $('dr-tint').checked) { logo().tint = e.target.value; commit(); } });
  const download = (canvas, name) => canvas.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }, 'image/png');
  $('dr-tpl').addEventListener('click', async () => { await warmKit(kit); download(renderAtlas(kit, { labels: true }), 'Sporthalle-Vorlage-beschriftet.png'); });
  $('dr-save').addEventListener('click', async () => { await warmKit(kit); download(renderAtlas(kit), 'Sporthalle-Mein-Outfit.png'); });
  $('dr-imp').addEventListener('click', () => $('dr-imp-file').click());
  $('dr-imp-file').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const src = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(f); });
      const im = await loadImage(src); const c = document.createElement('canvas'); c.width = c.height = 1024; c.getContext('2d').drawImage(im, 0, 0, 1024, 1024);
      const png = c.toDataURL('image/png'); await loadImage(png); kit.imported = png.length < 3.5e6 ? png : c.toDataURL('image/webp', 0.9); await loadImage(kit.imported); kit.logos = {}; syncControls(); commit();
      toast('PNG importiert');
    } catch (_) { toast('PNG konnte nicht geladen werden'); }
  });
  $('dr-imp-del').addEventListener('click', () => { kit.imported = null; commit(); });
  $('dr-reset').addEventListener('click', () => { kit = DEFAULT_KIT(); syncControls(); commit(); });
  $('dr-done').addEventListener('click', async () => { saveKit(kit); await applyToPlayer(); close(); toast('Outfit gespeichert'); });

  function open() {
    ensureStage(); root.classList.add('open'); syncControls(); refresh();
    if (!raf) raf = requestAnimationFrame(loop);
    if (document.pointerLockElement) document.exitPointerLock?.();
  }
  function close() { root.classList.remove('open'); }
  $('dress-btn').addEventListener('click', open);
  window.__openDress = open;
  applyToPlayer();
  return { open, close, kit: () => kit, apply: applyToPlayer };
}
