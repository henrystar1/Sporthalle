// Reine Physik-Definitionen (cannon-es) – ohne three.js, damit sie auch headless testbar sind.
import * as CANNON from 'cannon-es';
import { BALLS } from './config.js';

// LOW = flache, begehbare Objekte (Matten, Läufer): der Spieler kollidiert nicht mit ihnen, sondern steigt per Höhenabfrage auf
export const GROUP = { STATIC: 1, DYN: 1, PLAYER: 2, BALL: 4, LOW: 8 };
export const FIXED_DT = 1 / 90;

export function createWorld() {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
  world.allowSleep = false; // Schlafende Körper würden im Solver wie statische wirken (Matten klemmen den Wagen fest)
  world.solver.iterations = 20;
  world.solver.tolerance = 1e-4;
  world.defaultContactMaterial.friction = 0.4;
  world.defaultContactMaterial.restitution = 0.0;
  world.defaultContactMaterial.contactEquationStiffness = 5e7;
  world.defaultContactMaterial.contactEquationRelaxation = 4;

  const M = {
    floor: new CANNON.Material('floor'),
    soft: new CANNON.Material('soft'),     // Matten / Bodenläufer
    cart: new CANNON.Material('cart'),
    wood: new CANNON.Material('wood'),
    player: new CANNON.Material('player'),
    net: new CANNON.Material('net'),       // Volleyballnetz: Bälle prallen kaum ab
    rim: new CANNON.Material('rim'),       // Korbring
    ball: {},
  };
  for (const k of Object.keys(BALLS)) M.ball[k] = new CANNON.Material('ball_' + k);

  const cm = (a, b, friction, restitution = 0) =>
    world.addContactMaterial(new CANNON.ContactMaterial(a, b, {
      friction, restitution, contactEquationStiffness: 5e7, contactEquationRelaxation: 4,
    }));

  cm(M.floor, M.cart, 0.0); // Rollverhalten kommt aus applyCasters(); Coulomb-Reibung würde beladene Wagen festklemmen
  cm(M.floor, M.soft, 0.55);
  cm(M.floor, M.wood, 0.5);
  cm(M.soft, M.soft, 0.75);
  cm(M.soft, M.cart, 0.85);
  cm(M.soft, M.wood, 0.7);
  cm(M.wood, M.wood, 0.55);
  cm(M.wood, M.cart, 0.6);
  cm(M.cart, M.cart, 0.2);
  for (const o of [M.floor, M.soft, M.cart, M.wood, M.player, M.net, M.rim]) cm(M.player, o, 0.0);
  for (const [k, b] of Object.entries(BALLS)) {
    const m = M.ball[k];
    cm(m, M.floor, 0.35, b.rest);
    cm(m, M.soft, 0.7, b.rest * 0.18);
    cm(m, M.wood, 0.4, b.rest * 0.55);
    cm(m, M.cart, 0.4, b.rest * 0.45);
    cm(m, M.player, 0.3, b.rest * 0.3);
    cm(m, M.net, 0.8, b.rest * 0.08);
    cm(m, M.rim, 0.3, b.rest * 0.55);
    for (const k2 of Object.keys(BALLS)) cm(m, M.ball[k2], 0.3, 0.5);
  }
  world.M = M;
  return world;
}

export function addFloorAndWalls(world, L, W) {
  const floor = new CANNON.Body({ type: CANNON.Body.STATIC, material: world.M.floor });
  floor.addShape(new CANNON.Plane());
  floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  floor.userData = { surface: 'hard', isFloor: true };
  world.addBody(floor);
  return floor;
}

export function staticBox(world, cx, cy, cz, hx, hy, hz, material, userData = { surface: 'hard' }) {
  const b = new CANNON.Body({ type: CANNON.Body.STATIC, material: material || world.M.floor });
  b.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)));
  b.position.set(cx, cy, cz);
  b.userData = userData;
  world.addBody(b);
  return b;
}

function dyn(world, mass, material, pos, { linDamp = 0.04, angDamp = 0.25 } = {}) {
  const b = new CANNON.Body({ mass, material });
  b.position.set(pos.x, pos.y, pos.z);
  b.linearDamping = linDamp; b.angularDamping = angDamp;
  b.allowSleep = false;
  return b;
}

// ---- Weichbodenmatte 2,0 x 0,25 x 1,0 m, 18 kg (lange Achse = lokales z)
export const MAT = { hx: 0.5, hy: 0.125, hz: 1.0, mass: 18 };
export function matBody(world, pos, yaw = 0) {
  const b = dyn(world, MAT.mass, world.M.soft, pos, { linDamp: 0.05, angDamp: 0.4 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(MAT.hx, MAT.hy, MAT.hz)));
  b.quaternion.setFromEuler(0, yaw, 0);
  b.userData = { surface: 'soft', kind: 'mat', sfx: 'mat' };
  b.collisionFilterGroup = GROUP.LOW;
  world.addBody(b);
  return b;
}

// ---- Ausgerollter Bodenläufer: flach, begehbar
export const RUNNER = { hx: 0.75, hy: 0.0175, hz: 3.0, mass: 18 };
export function runnerBody(world, pos, yaw, len = 6) {
  const b = dyn(world, RUNNER.mass * len / 6, world.M.soft, pos, { linDamp: 0.08, angDamp: 0.8 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(RUNNER.hx, RUNNER.hy, len / 2)));
  b.quaternion.setFromEuler(0, yaw, 0);
  b.userData = { surface: 'soft', kind: 'runner', sfx: 'mat' };
  b.collisionFilterGroup = GROUP.LOW;
  world.addBody(b);
  return b;
}

// ---- Wagen (Mattenwagen / Ballwagen): lange Achse = z, Griff am +z-Ende
export const CART = {
  deckHalf: { x: 0.55, y: 0.06, z: 1.05 },
  wheelR: 0.08, deckY: 0.22,           // Höhe der Deck-Mitte über dem Boden
  handleZ: 1.14, handleTopY: 0.82,     // lokal
};
export function cartBody(world, pos, yaw, { mass = 45, deck = CART.deckHalf, extra = null, handleZ = CART.handleZ } = {}) {
  const b = dyn(world, mass, world.M.cart, pos, { linDamp: 0.01, angDamp: 0.6 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(deck.x, deck.y, deck.z)));
  const wy = -(deck.y + CART.wheelR) + 0.0;
  b.wheels = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const p = new CANNON.Vec3(sx * (deck.x - 0.1), wy, sz * (deck.z - 0.15));
    b.addShape(new CANNON.Sphere(CART.wheelR), p);
    b.wheels.push({ p, fixed: sz < 0 });   // hintere Räder starr, vordere (Griffseite) Lenkrollen
  }
  // Griffholme + Griffstange
  for (const sx of [-1, 1]) b.addShape(new CANNON.Box(new CANNON.Vec3(0.022, 0.38, 0.022)), new CANNON.Vec3(sx * (deck.x - 0.05), deck.y + 0.38, handleZ));
  b.addShape(new CANNON.Box(new CANNON.Vec3(deck.x - 0.05, 0.022, 0.022)), new CANNON.Vec3(0, deck.y + 0.76, handleZ));
  if (extra) extra(b);
  b.quaternion.setFromEuler(0, yaw, 0);
  b.userData = { surface: 'hard', kind: 'cart', sfx: 'cart' };
  world.addBody(b);
  return b;
}

const _v = new CANNON.Vec3(), _r = new CANNON.Vec3(), _a = new CANNON.Vec3(), _f = new CANNON.Vec3(), _w = new CANNON.Vec3();
/** Lenkrollen-Modell: Querkräfte an den Rädern (starre Räder hinten, schwach vorne) + Rollwiderstand */
export function applyCasters(body, effMass = null, brake = false) {
  const m = effMass || body.mass * 2.6;
  body.quaternion.vmult(_a.set(1, 0, 0), _a);                // seitliche Achse in Weltkoordinaten
  const fw = new CANNON.Vec3(); body.quaternion.vmult(new CANNON.Vec3(0, 0, 1), fw);
  for (const w of body.wheels) {
    body.quaternion.vmult(w.p, _r);                            // relativ zum Schwerpunkt (Welt)
    body.velocity.vadd(body.angularVelocity.cross(_r, _w), _v);// Geschwindigkeit am Radpunkt
    const vlat = _v.dot(_a), vfw = _v.dot(fw);
    const gain = w.fixed ? 55 : 6;
    // Dämpfung pro Rad begrenzen, sonst schwingt ein leichter Wagen bei fester Schrittweite numerisch auf
    const k = Math.min(gain * m / 4, 0.22 * body.mass / FIXED_DT);
    _f.copy(_a).scale(-vlat * k, _f);
    _f.vadd(fw.scale(-vfw * 1.2 * m / 4, new CANNON.Vec3()), _f);   // Rollwiderstand
    body.applyForce(_f, _r);
  }
  // Standbremse: ein abgestellter Wagen bleibt bei kleinen Zugkräften stehen (z. B. beim Abziehen einer Matte)
  const sp = Math.hypot(body.velocity.x, body.velocity.z);
  if (brake && sp < 0.8) {
    const k = body.mass * 4 * 3 * (1 - sp / 0.8);
    body.applyForce(new CANNON.Vec3(-body.velocity.x * k, 0, -body.velocity.z * k), new CANNON.Vec3(0, 0, 0));
  }
}

// ---- Bodenläufer-Rolle (Zylinderachse = lokales y)
export const ROLL = { r: 0.236, len: 1.5, mass: 14 };
export function rollBody(world, pos, quat) {
  const b = dyn(world, ROLL.mass, world.M.soft, pos, { linDamp: 0.05, angDamp: 0.35 });
  b.addShape(new CANNON.Cylinder(ROLL.r, ROLL.r, ROLL.len, 14));
  if (quat) b.quaternion.copy(quat);
  b.userData = { surface: 'soft', kind: 'roll', sfx: 'mat' };
  world.addBody(b);
  return b;
}

// ---- Sprungkasten-Segment
export function boxPartBody(world, pos, hx, hy, hz, mass, yaw = 0) {
  const b = dyn(world, mass, world.M.wood, pos, { linDamp: 0.05, angDamp: 0.4 });
  b.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)));
  b.quaternion.setFromEuler(0, yaw, 0);
  b.userData = { surface: 'hard', kind: 'box', sfx: 'wood' };
  world.addBody(b);
  return b;
}

// ---- Handballtor (Ursprung = Bodenmitte der Torlinie, Netz zeigt nach -z)
export const GOAL = { w: 3.0, h: 2.0, d: 1.0, mass: 85 };
export function goalBody(world, pos, yaw) {
  const b = dyn(world, GOAL.mass, world.M.wood, pos, { linDamp: 0.05, angDamp: 0.6 });
  const hw = GOAL.w / 2 + 0.04, t = 0.04, V = (x, y, z) => new CANNON.Vec3(x, y, z);
  for (const s of [-1, 1]) {
    b.addShape(new CANNON.Box(V(t, GOAL.h / 2, t)), V(s * hw, GOAL.h / 2, 0));                // Pfosten
    b.addShape(new CANNON.Box(V(t, t, GOAL.d / 2)), V(s * hw, t, -GOAL.d / 2));              // Bodenholm seitlich
    b.addShape(new CANNON.Box(V(0.015, GOAL.h / 2 * 0.45, GOAL.d / 2)), V(s * hw, GOAL.h * 0.55, -GOAL.d / 2)); // Seitennetz (Auffang)
  }
  b.addShape(new CANNON.Box(V(hw, t, t)), V(0, GOAL.h + t, 0));                              // Latte
  b.addShape(new CANNON.Box(V(hw, t, t)), V(0, t, -GOAL.d));                                  // Bodenholm hinten
  b.addShape(new CANNON.Box(V(hw, GOAL.h / 2, 0.015)), V(0, GOAL.h / 2, -GOAL.d));            // Netz hinten
  b.quaternion.setFromEuler(0, yaw, 0);
  b.userData = { surface: 'hard', kind: 'goal', sfx: 'metal' };
  world.addBody(b);
  return b;
}

// ---- Ball
export function ballBody(world, type, pos) {
  const d = BALLS[type];
  const b = new CANNON.Body({ mass: d.m, material: world.M.ball[type] });
  b.addShape(new CANNON.Sphere(d.r));
  b.position.set(pos.x, pos.y, pos.z);
  b.linearDamping = 0.02; b.angularDamping = 0.35;
  b.allowSleep = false;
  b.collisionFilterGroup = GROUP.BALL;
  b.userData = { surface: 'ball', kind: 'ball', ballType: type, sfx: 'ball:' + type };
  world.addBody(b);
  return b;
}

// ---- Spieler: zwei übereinander liegende Kugeln + eine für den Oberkörper
export function playerBody(world, pos) {
  const b = new CANNON.Body({ mass: 75, material: world.M.player, fixedRotation: true });
  b.addShape(new CANNON.Sphere(0.27), new CANNON.Vec3(0, 0.27, 0));
  b.addShape(new CANNON.Sphere(0.27), new CANNON.Vec3(0, 0.78, 0));
  b.addShape(new CANNON.Sphere(0.25), new CANNON.Vec3(0, 1.38, 0));
  b.position.set(pos.x, pos.y, pos.z);
  b.linearDamping = 0.0;
  b.allowSleep = false;
  b.collisionFilterGroup = GROUP.PLAYER;
  b.collisionFilterMask = ~GROUP.LOW;   // Matten/Läufer blockieren nicht
  b.updateMassProperties();
  b.userData = { kind: 'player' };
  world.addBody(b);
  return b;
}

/** Strahl nach unten gegen Körper einer Gruppe (Standard: begehbare LOW-Objekte) -> {y, body} oder null */
const _res = new CANNON.RaycastResult();
export function raycastDown(world, x, yFrom, z, yTo, mask = GROUP.LOW) {
  _res.reset();
  const ray = new CANNON.Ray(new CANNON.Vec3(x, yFrom, z), new CANNON.Vec3(x, yTo, z));
  ray.intersectWorld(world, { mode: CANNON.Ray.CLOSEST, skipBackfaces: true, collisionFilterMask: mask, result: _res });
  if (!_res.hasHit) return null;
  return { y: _res.hitPointWorld.y, body: _res.body };
}

export { CANNON };
