import { open } from './lib.mjs';
const t = await open(''); const { page, frames, set } = t; const ok = (c, m) => console.log((c ? 'OK   ' : 'FAIL ') + m);
await page.evaluate(() => __game.hall.doors.forEach(d => { d.target = 1; d.t = 1; d.apply(); }));
// Balken in freiem Bereich
await set({ x: -2, z: 6, yaw: 0, pitch: -0.1 });
await page.evaluate(() => { const b = __game.equip.items.find(i => i.kind === 'beam'); b.body.position.set(-2, 0.7, 4.6); b.body.velocity.set(0,0,0); b.body.quaternion.set(0,0,0,1); __game.input.actionHeld = true; __game.inter.grab({ item: b, hit: { point: new __game.THREE.Vector3(-2, 0.78, 4.6), object: { userData: {} } }, dist: 1.0 }); window._beam = b; __game.input.keys.add('KeyW'); });
await frames(60);
const q = await page.evaluate(() => { const b = window._beam.body, up = b.quaternion.vmult(new __game.P.CANNON.Vec3(0,1,0)); return [up.y, b.position.z, __game.player.body.position.z]; });
ok(q[0] > 0.95 && q[2] < 5, `Balken aufrecht ${q[0].toFixed(2)}, Spieler z ${q[2].toFixed(1)} Balken z ${q[1].toFixed(1)}`);
await page.evaluate(() => { __game.input.keys.delete('KeyW'); __game.input.actionHeld = false; __game.inter.release(); });
// Tor: ein vs. zwei Träger – Distanz in gleicher Zeit
const run = (two) => page.evaluate(async (two) => {
  const G = __game, THREE = G.THREE; const g = G.equip.items.filter(i => i.kind === 'goal').pop(); if (g.mount) G.extras.unmount(g);
  const p = G.player.body; p.position.set(-4, p.position.y, 7); G.player.yaw = 0; G.player.pitch = -0.2;
  g.body.position.set(-4, 1.0, 5.5); g.body.velocity.set(0, 0, 0); g.body.angularVelocity.set(0,0,0); g.body.quaternion.set(0, 0, 0, 1);
  G.input.actionHeld = true; G.inter.grab({ item: g, hit: { point: new THREE.Vector3(-4.8, 0.9, 5.5), object: { userData: {} } }, dist: 1.0 });
  let second = null;
  if (two) {
    const { Interaction } = await import('/js/interaction.js');
    const cam = new THREE.PerspectiveCamera(78, 1.5, 0.05, 100); cam.position.set(-3.2, 1.65, 7); cam.lookAt(-3.2, 0.9, 5.5); cam.updateMatrixWorld(true);
    const inp = { actionHeld: true, aimHeld: false, isTouch: false, keys: new Set(), resetTouchGrab() {}, setContext() {}, rotatePressed: 0 };
    const dummy = { body: { position: { x: -3.2, y: 0, z: 7 }, velocity: { x: 0, y: 0, z: 0 } }, yaw: 0, pitch: 0, feetY: 0, grounded: true, busy: false, onSoft: false, speedScale: 1, extras: G.extras };
    second = new Interaction({ scene: new THREE.Scene(), camera: cam, world: G.world, equip: G.equip, hall: G.hall, player: dummy, sound: G.sound, input: inp, toast() {}, extras: G.extras });
    second._camera();
    second.grab({ item: g, hit: { point: new THREE.Vector3(-3.2, 0.9, 5.5), object: { userData: {} } }, dist: 1.0 });
    window._sec = [second, cam, dummy];
  }
  G.input.keys.add('KeyW'); const t0 = performance.now(), z0 = g.body.position.z;
  await new Promise(r => { let n = 0; const f = () => { if (second) { const [s, cam, d] = window._sec; cam.position.copy(new THREE.Vector3(p.position.x + 0.8, 1.65, p.position.z)); cam.lookAt(p.position.x + 0.8, 0.9, p.position.z - 1.5); cam.updateMatrixWorld(true); s.update(1 / 60); } if (++n > 150) r(); else requestAnimationFrame(f); }; f(); });
  const res = { dz: z0 - g.body.position.z, y: g.body.position.y, held: g.holders?.size };
  G.input.keys.delete('KeyW'); G.input.actionHeld = false; G.inter.release(); second?.release(); return res;
}, two);
const a = await run(false); console.log('1 Träger', a);
const b = await run(true); console.log('2 Träger', b);
ok(b.dz > a.dz * 1.15 || b.dz > 5, 'zu zweit schneller');
console.log(t.logs.join('\n') || 'keine Konsolenfehler'); await t.browser.close();
