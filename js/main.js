import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { HALL, QUALITY } from './config.js';
import { Extras } from './equipment2.js';
import './gear.js';
import * as P from './phys-defs.js';
import { buildHall } from './hall.js';
import { buildLook } from './look.js';
import { Equipment } from './equipment.js';
import { Player } from './player.js';
import { Avatar } from './avatar.js';
import { Interaction, makeHitMark } from './interaction.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { Net } from './net.js';
import { Game } from './minigame.js';
import { LobbyUI } from './lobby-ui.js';
import { Editor } from './editor.js';
import { Bots } from './bots.js';
import { initDress } from './dress.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const params = new URLSearchParams(location.search);
let qname = params.get('q') || (() => { try { return localStorage.getItem('sh_quality'); } catch (_) { return null; } })() || 'high';
if (!QUALITY[qname]) qname = 'high';
const Q = QUALITY[qname];

// ---------------------------------------------------------------- Renderer / Szene
const renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.aa, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, params.has('lowres') ? 1 : Q.pr));
renderer.shadowMap.enabled = Q.shadow > 0; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.autoUpdate = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x151a22);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = Q.env;
scene.fog = new THREE.Fog(0x1a2029, 38, 90);

const camera = new THREE.PerspectiveCamera(78, innerWidth / innerHeight, 0.05, 120);
scene.add(camera);

const toastEl = $('toast'); let toastT = 0;
const toast = (msg) => { toastEl.textContent = msg; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 2600); };

// ---------------------------------------------------------------- Welt aufbauen
const world = P.createWorld();
P.addFloorAndWalls(world, HALL.L, HALL.W);
const hall = buildHall(scene, world);
const look = buildLook(scene, hall, Q);
const sound = new Sound();
hall.daylight.visible = hall.daylight.castShadow = Q.day > 0;
if (Q.day) { hall.daylight.shadow.mapSize.set(Q.day, Q.day); hall.daylight.shadow.autoUpdate = false; hall.daylight.shadow.needsUpdate = true; }
{ // Umgebungslicht aus der Halle selbst: Lampen, Fenster und Holz spiegeln sich in Geräten und Bällen
  const old = scene.environment; look.deco.updateMatrixWorld(true); hall.group.updateMatrixWorld(true);
  scene.environment = pmrem.fromScene(scene, 0.03, 0.1, 100, { position: new THREE.Vector3(0, 2.5, 0) }).texture; old.dispose();
}
if (Q.shadow) { hall.sun.shadow.mapSize.set(Q.shadow, Q.shadow); hall.sun.shadow.map?.dispose(); hall.sun.shadow.map = null; }
hall.garageLights.forEach((l, i) => { l.visible = Q.lights || i % 2 === 0; if (!Q.shadow) l.castShadow = false; });
const equip = new Equipment(scene, world);
equip.stockGarages();
equip.onImpact = (item, v, other, contact) => {
  const p = item.body.position; sound.impact(item, v, other.body ?? other, { x: p.x, y: p.y, z: p.z });
};

const extras = new Extras({ equip, scene, world, hall, sound, toast, quality: { netCols: qname === 'low' ? 24 : 40 } });
extras.stock();
const input = new Input(canvas);
Avatar.shells = Q.hair;
const player = new Player({ scene, camera, world, sound, toast, extras });
const inter = new Interaction({ scene, camera, world, equip, hall, player, sound, input, toast, extras });

const net = new Net({ scene, world, equip, extras, hall, player, inter, input, camera, toast, sound });
const game = new Game({ net, equip, extras, scene, player, camera, toast });
let ui = null;
extras.onBasket = (ball, i) => { look.flash(0x3dff8a); net._bc({ t: 'ev', k: 'hoop', i }); game.onBasket(ball, i); };
const editor = new Editor({ scene, camera, player, world, equip, extras, net, game, input, inter, toast });
const bots = new Bots({ net, equip, game, toast }); window.__bots = bots;
let bstage = 0; // 0 normal, 1 Editor (fliegen), 2 Baumodus (laufen, 90°-Raster)
const badge = $('buildbadge');
function setStage(s) {
  bstage = s; if (s === 1) editor.enter(); else editor.exit();
  inter.build = s === 2; player.noTp = s === 2; document.body.classList.toggle('build', s === 2);
  badge.textContent = s === 1 ? 'Editor · WASD fliegen · Leertaste hoch · Shift runter · Klick setzen · X löschen · B weiter' : 'Baumodus · R/T/V drehen 90° · B beenden';
  toast(s === 0 ? 'Baumodus aus' : s === 1 ? 'Bau-Editor' : 'Baumodus: Teile greifen & einrasten');
}

// Rollverhalten der Wagen (Lenkrollen) in jedem Physik-Substep
world.addEventListener('preStep', () => { if (net.isClient) return; for (const it of equip.items) if (it.kind === 'cart' || it.casters) { if (!it.fixed) P.applyCasters(it.body, it.effMass ? it.effMass() : null, !it.held); } });

// ---------------------------------------------------------------- Start / Eingabe
const goBtn = $('go'), bar = $('bar').firstElementChild;
const startOverlay = $('start');
let menuOpen = false;
function openMenu() { if (!input.started || ui?.open) return; window.__refreshMp?.(); menuOpen = true; input.keys.clear(); input.actionHeld = input.aimHeld = false; startOverlay.style.display = 'flex'; goBtn.textContent = 'Weiter'; document.exitPointerLock?.(); }
input.onMenuKey = () => { if (menuOpen) start(); else openMenu(); };
$('menu-btn').addEventListener('click', () => openMenu());
for (const el of document.querySelectorAll('#settings input[data-sens]')) {
  const k = el.dataset.sens, out = el.nextElementSibling; el.value = input.mul[k]; out.textContent = '×' + (+el.value).toFixed(1);
  el.addEventListener('input', () => { input.mul[k] = +el.value; out.textContent = '×' + (+el.value).toFixed(1); input.saveSens(); });
}
{ // Stärke der Bodenspiegelung (wirkt sofort, wird gespeichert)
  const el = $('refl'), out = el.nextElementSibling; let v = 40; try { const s = localStorage.getItem('sh_refl'); if (s !== null && s !== '') v = +s; } catch (_) {}
  const set = () => { out.textContent = !look.hasReflection ? 'aus' : el.value > 0 ? el.value + '%' : 'aus'; look.setReflection(el.value / 100); };
  el.value = v; if (!look.hasReflection) { el.disabled = true; el.title = 'Bei Grafik „Niedrig“ gibt es keine Spiegelung'; }
  set(); el.addEventListener('input', () => { set(); try { localStorage.setItem('sh_refl', el.value); } catch (_) {} });
}
function start() {
  menuOpen = false; sound.init(); input.started = true; document.body.classList.add('started'); startOverlay.style.display = 'none';
  if (!input.isTouch) canvas.requestPointerLock?.();
  canvas.focus();
}
input.onFirstGesture = () => sound.init();
goBtn.addEventListener('click', start);
input.onLockChange = (locked) => { if (!locked && !ui?.open && input.started && !input.isTouch) { startOverlay.style.display = 'flex'; goBtn.textContent = 'Weiter'; } };
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
renderer.setSize(innerWidth, innerHeight);

// Flugbahn-Vorschau auf Clients (die Interaktion läuft beim Host)
const trailLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 30 }, () => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthTest: false }));
const trailRing = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.22, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthTest: false }));
trailRing.rotation.x = -Math.PI / 2; trailLine.visible = trailRing.visible = false; trailLine.frustumCulled = false; trailLine.renderOrder = trailRing.renderOrder = 6; scene.add(trailLine, trailRing);
const trailMark = makeHitMark(); scene.add(trailMark);
function drawTrail(tr) {
  const on = !!tr?.pts; trailLine.visible = trailRing.visible = on; trailMark.visible = on && !!tr.mk; if (!on) return;
  if (tr.mk) { trailMark.position.set(tr.mk[0] + tr.mk[3] * 0.01, tr.mk[1] + tr.mk[4] * 0.01, tr.mk[2] + tr.mk[5] * 0.01); trailMark.lookAt(tr.mk[0] + tr.mk[3], tr.mk[1] + tr.mk[4], tr.mk[2] + tr.mk[5]); }
  if (tr.sc >= 0) extras.hoopAim(tr.sc);
  trailLine.material.color.set(tr.as ? 0x7dffa0 : 0xffffff);
  const a = trailLine.geometry.attributes.position; for (let i = 0; i < 30; i++) a.setXYZ(i, tr.pts[i * 3] ?? 0, tr.pts[i * 3 + 1] ?? 0, tr.pts[i * 3 + 2] ?? 0); a.needsUpdate = true;
  trailRing.position.set(tr.ring[0], tr.ring[1] + 0.02, tr.ring[2]);
}

// ---------------------------------------------------------------- Hauptschleife
let _last = performance.now();
const crosshair = $('crosshair'), chargeEl = $('charge'), chargeBar = chargeEl.firstElementChild;
const _fwd = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _p = new THREE.Vector3();
let frames = 0, acc = 0;
const stats = { fps: 0 };

// Bälle, die im laufenden Spiel aus dem Spielfeld (bzw. Feldzonen) rollen, kommen zurück
function ballReturn(dt) {
  // Sicherheitsnetz: Bälle, die aus der Welt fliegen, kommen in die Hallenmitte zurück
  for (const it of equip.items) {
    if (it.kind !== 'ball' || it.held) continue; const b = it.body, p = b.position, v = b.velocity;
    if (Math.abs(p.x) > HALL.L / 2 + 1 || p.z > HALL.W / 2 + 1 || p.z < -(12.4 + HALL.garageDepth + 1) || p.y > HALL.H + 1 || p.y < -2 || Math.hypot(v.x, v.y, v.z) > 45) { b.position.set((Math.random() - 0.5) * 2, 1.2, (Math.random() - 0.5) * 2); b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); it.live = false; }
  }
  const s = game.state; if (s.phase !== 'play' || s.sport?.kind === 'volley') return;
  const fz = s.zones.filter(z => z.type === 'team' || z.type === 'pen' || z.type === 'jail' || z.type === 'free');
  const rects = fz.length ? fz.map(z => [z.x0, z.x1, z.z0, z.z1]) : [[-HALL.L / 2, HALL.L / 2, -HALL.W / 2, HALL.W / 2]];
  const M = 0.35;
  for (const it of equip.items) {
    if (it.kind !== 'ball' || it.held || it.live) continue;
    const b = it.body, px = b.position.x, pz = b.position.z; if (b.position.y > 0.9) continue;
    let best = null, bd = 1e9, inside = false;
    for (const r of rects) {
      const ex = Math.min(Math.max(px, r[0]), r[1]), ez = Math.min(Math.max(pz, r[2]), r[3]);
      if (Math.hypot(ex - px, ez - pz) < 1.3) { inside = true; break; }   // knapp außerhalb (z. B. Mittellinie) zählt noch als Feld
      const cx = Math.min(Math.max(px, r[0] + M), r[1] - M), cz = Math.min(Math.max(pz, r[2] + M), r[3] - M);
      const d = Math.hypot(cx - px, cz - pz); if (d < bd) { bd = d; best = [cx, cz]; }
    }
    if (inside || !best) continue;
    const k = Math.min(1, bd / 0.8) * 2.6 + 0.6, dx = (best[0] - px) / bd, dz = (best[1] - pz) / bd;
    b.wakeUp?.(); b.velocity.x += (dx * k - b.velocity.x) * Math.min(1, dt * 3); b.velocity.z += (dz * k - b.velocity.z) * Math.min(1, dt * 3);
  }
}

function frame() {
  const _now = performance.now(); const dt = Math.min((_now - _last) / 1000, 0.05); _last = _now;
  const active = input.started && !menuOpen && !ui?.open && (input.locked || input.isTouch || params.has('free'));
  if (active) input.keyLook(dt);
  if (input.camPressed) { input.camPressed = false; if (active) { const on = player.toggleThird(); toast(on ? 'Third Person (C: zurück)' : 'Ego-Ansicht'); } }
  if (active && input.buildPressed) { input.buildPressed = false; if (net.isClient) toast('Nur der Host kann bauen'); else setStage((bstage + 1) % 3); }
  if (editor.active && !(active || params.has('free'))) { editor.exit(); bstage = 0; document.body.classList.remove('build'); }
  if (editor.active) {
    world.step(P.FIXED_DT, dt, 4); editor.update(dt);
    crosshair.dataset.hint = ''; input.setContext({});
  } else if (active || params.has('free')) {
    player.pre(dt, input);
    world.step(P.FIXED_DT, dt, 4);
    player.post(dt, input, net.isClient ? (inter.netHands || {}) : inter.hands);
    const res = inter.update(dt);
    // HUD
    crosshair.dataset.hint = res.hint;
    input.setContext(res.context);
    if (net.isClient) { const tr = net.remoteTrail, on = !!tr?.pts; chargeEl.style.opacity = on ? 1 : 0; chargeBar.style.width = (net.myCharge || 0) * 100 + '%'; drawTrail(tr); }
    else { chargeEl.style.opacity = inter.aiming ? 1 : 0; chargeBar.style.width = (inter.held?.charge || 0) * 100 + '%'; }
  } else {
    world.step(P.FIXED_DT, dt, 4);
    player.post(dt, input, {});
  }
  if (!net.isClient) ballReturn(dt);
  bots.update(dt); net.update(dt); if (!net.online && !net.hasBots) game.update(dt); ui?.tick(dt);
  extras.update(dt); equip.update(); hall.update(dt);

  if (!net.isClient) { const ppl = [player.body.position]; for (const p of net.players.values()) if (p.remote?.proxy) ppl.push(p.remote.proxy.position); if (editor.active) ppl.push(camera.position); extras.restGarages(hall.doors, ppl); }

  // Sonne/Schatten folgt dem Spieler
  const px = player.body.position.x, pz = player.body.position.z;
  hall.sun.position.set(px + 3, 22, pz + 2.4); hall.sun.target.position.set(px, 0, pz);

  // Audio: Listener + Dauergeräusche
  camera.getWorldDirection(_fwd); camera.getWorldPosition(_p);
  sound.setListener(_p, _fwd, _up);
  let cartV = 0, cartPos = null, drag = 0, dragPos = null;
  for (const it of equip.items) {
    if (it.kind === 'cart' || it.casters) { const s = Math.hypot(it.body.velocity.x, it.body.velocity.z); if (s > cartV) { cartV = s; cartPos = it.body.position; } }
    else if ((it.kind === 'mat' || it.kind === 'bigmat' || it.kind === 'runner') && it.body.position.y < 0.3) { const s = Math.hypot(it.body.velocity.x, it.body.velocity.z); if (s > drag) { drag = s; dragPos = it.body.position; } }
  }
  sound.setCartRoll(cartV > 0.15 ? cartV : 0, cartPos); sound.setDrag(drag > 0.2 && inter.held ? drag : 0, dragPos);

  net.collectInput(input);
  input.endFrame();
  look.update(dt, game); look.contact(equip.items, player, net.players); look.render(renderer, camera, equip.items);

  frames++; acc += dt; if (acc > 1) { stats.fps = Math.round(frames / acc); frames = 0; acc = 0; }
  requestAnimationFrame(frame);
}

// Ladebalken (Texturen sind prozedural – es gibt nur kurze Wartezeit)
bar.style.width = '100%'; goBtn.disabled = false; goBtn.textContent = 'Einzelspiel / Aufbauen';
ui = new LobbyUI({ game, net, input, canvas, startGame: start, editor, bots });
{
  const nameEl = $('mp-name'), codeEl = $('mp-code'), hostB = $('mp-host'), joinB = $('mp-join'), msg = $('mp-msg');
  try { nameEl.value = localStorage.getItem('sh_name') || ''; if (nameEl.value) player.avatar.setLook(nameEl.value); } catch (_) {}
  const jc = params.get('join'); if (jc) { codeEl.value = jc.toUpperCase(); }
  hostB.disabled = joinB.disabled = false;
  initDress({ player, net, getName: () => nameEl.value.trim() || 'Spieler', toast });
  const nm = () => { const n = nameEl.value.trim() || 'Spieler'; try { localStorage.setItem('sh_name', n); } catch (_) {} net.myName = n; net.players.get(0).name = n; try { player.avatar.setLook(n); } catch (_) {} return n; };
  const run = async (b, fn) => { msg.textContent = ''; hostB.disabled = joinB.disabled = true; try { await fn(); start(); ui.toggle(true); } catch (e) { msg.textContent = e.message || String(e); } hostB.disabled = joinB.disabled = false; };
  goBtn.addEventListener('click', () => nm());
  const pubEl = $('mp-public'), listEl = $('mp-list'), mpEl = $('mp'), stEl = $('mp-status');
  const refreshMp = window.__refreshMp = () => {   // Menü: in einer Lobby keine neuen Lobbys erstellen/beitreten
    const inL = net.mode !== 'solo'; mpEl.style.display = inL ? 'none' : ''; listEl.style.display = inL ? 'none' : ''; stEl.style.display = inL ? 'flex' : 'none';
    $('mp-stext').textContent = inL ? `In Lobby ${net.code}${net.isHost ? ' (du bist Host)' : ''}` : '';
  };
  const loadList = async () => {
    if (net.mode !== 'solo' || startOverlay.style.display === 'none') return;
    const box = $('mp-lobbies'); const list = (await net.listLobbies()).filter(l => l.code !== net.code);
    box.innerHTML = ''; if (!list.length) { box.textContent = 'Keine offenen Lobbys gefunden.'; return; }
    for (const l of list) { const b = document.createElement('button'); b.disabled = l.n >= l.max; b.textContent = `${l.name}s Lobby · ${l.n}/${l.max}${l.tpl ? ' · ' + l.tpl : ''}${l.phase === 'play' ? ' · läuft' : ''}`; b.addEventListener('click', () => run(b, () => net.joinLobby(l.code, nm()))); box.append(b); }
  };
  $('mp-refresh').addEventListener('click', loadList); $('mp-leave').addEventListener('click', () => net.leave());
  net.onStatus = ((old) => (...a) => { old?.(...a); refreshMp(); })(net.onStatus);
  setInterval(() => { refreshMp(); if (net.mode === 'solo') loadList(); }, 6000); refreshMp(); loadList();
  hostB.addEventListener('click', () => run(hostB, async () => { await net.hostLobby(nm()); net.setPublic(pubEl.checked); }));
  joinB.addEventListener('click', () => { if (!codeEl.value.trim()) { msg.textContent = 'Bitte Code eingeben'; return; } run(joinB, () => net.joinLobby(codeEl.value, nm())); });
  if (jc) { joinB.focus(); msg.textContent = 'Lobby ' + jc.toUpperCase() + ' – Namen eingeben und beitreten'; }
}
// Grafikstufen-Auswahl (Neustart nötig, da Antialiasing/Schattenkarte beim Start gesetzt werden)
for (const b of document.querySelectorAll('#quality [data-q]')) {
  b.classList.toggle('on', b.dataset.q === qname);
  b.addEventListener('click', () => { try { localStorage.setItem('sh_quality', b.dataset.q); } catch (_) {} const u = new URL(location.href); u.searchParams.delete('q'); location.href = u.toString(); });
}
window.__game = { editor, bots, net, game, ui, extras, qname, scene, camera, world, player, equip, hall, inter, input, sound, renderer, stats, P, THREE, toast };
requestAnimationFrame(frame);
if (params.has('auto')) { input.started = true; document.body.classList.add('started'); startOverlay.style.display = 'none'; }
