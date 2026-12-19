import { open } from './lib.mjs';
const t = await open('');
const { page, frames, set } = t; const ok = (c, m) => console.log((c ? 'OK   ' : 'FAIL ') + m);
await page.evaluate(() => __game.hall.doors.forEach(d => { d.target = 1; d.t = 1; d.apply(); }));
// 1) Ball antippen (Touch): Ball 2 m vor Spieler, Kamera schaut leicht nach unten
await set({ x: 0, z: 0, yaw: 0, pitch: -0.5 });
await page.evaluate(() => { const b = __game.equip.makeBall('volleyball', { x: 0.3, y: 0.11, z: -1.6 }); window._b = b; });
await frames(30);
await page.evaluate(() => { __game.input.tapN = { x: 0.0, y: -0.2 }; }); await frames(3);
let r = await page.evaluate(() => [!!window._b.held, __game.inter.held?.mode]);
ok(r[0] && r[1] === 'ball', 'Tippen greift Ball ' + r);
// 2) Fliegenden Ball antippen = Fangen
await page.evaluate(() => { __game.inter.release(); const b = window._b; b.body.position.set(0, 1.4, -1.8); b.body.velocity.set(0, 0, 1); b.thrower = 5; b.live = true; window._caught = 0; __game.inter.onCatch = () => window._caught++; });
await set({ x: 0, z: 0, yaw: 0, pitch: 0 }); await page.evaluate(() => { __game.input.tapN = { x: 0, y: 0 }; });
await frames(2); r = await page.evaluate(() => [window._caught, !!window._b.held]);
ok(r[0] === 1 && r[1], 'Tippen fängt fliegenden Ball ' + r);
await page.evaluate(() => __game.inter.release());
// 3) Reckstange hoch halten
await set({ x: -6, z: 4, yaw: 0, pitch: 0.7 });
const bar = await page.evaluate(() => { const b = __game.equip.items.find(i => i.kind === 'bar'); b.body.position.set(-6, 1.0, 2.9); b.body.velocity.set(0,0,0); __game.input.actionHeld = true; __game.inter.grab({ item: b, hit: { point: new __game.THREE.Vector3(-6, 1.0, 2.9), object: { userData: {} } }, dist: 1.0 }); return 1; });
await frames(120);
const y = await page.evaluate(() => __game.equip.items.find(i => i.kind === 'bar').body.position.y);
ok(y > 1.9, 'Reckstange hoch gehalten y=' + y.toFixed(2));
await page.evaluate(() => { __game.input.actionHeld = false; __game.inter.release(); });
// 4) Schwebebalken tragen: bleibt waagerecht und kommt voran
await set({ x: 8, z: -4, yaw: 0, pitch: -0.1 });
const bm = await page.evaluate(() => { const b = __game.equip.items.find(i => i.kind === 'beam'); b.body.position.set(8, 0.7, -5.4); b.body.velocity.set(0,0,0); b.body.quaternion.set(0,0,0,1); __game.input.actionHeld = true; __game.inter.grab({ item: b, hit: { point: new __game.THREE.Vector3(8, 0.78, -5.4), object: { userData: {} } }, dist: 1.0 }); window._beam = b; return 1; });
await page.evaluate(() => { __game.input.keys.add('KeyW'); });
await frames(150);
const q = await page.evaluate(() => { const b = window._beam.body, up = b.quaternion.vmult(new __game.P.CANNON.Vec3(0,1,0)); return [up.y, b.position.x, b.position.z, __game.player.body.position.z]; });
ok(q[0] > 0.95, 'Balken bleibt aufrecht up.y=' + q[0].toFixed(2));
ok(Math.abs(q[2] - q[3]) < 2.5, `Balken folgt dem Spieler (z ${q[2].toFixed(1)} / Spieler ${q[3].toFixed(1)})`);
await page.evaluate(() => { __game.input.keys.delete('KeyW'); __game.input.actionHeld = false; __game.inter.release(); });
// 5) Tor: Zeit für 6 m mit einem Träger
const run = async () => { await set({ x: 0, z: 5, yaw: 0, pitch: -0.2 });
  await page.evaluate(() => { const g = __game.equip.items.find(i => i.kind === 'goal' && !i.mount) || __game.equip.items.filter(i => i.kind === 'goal')[0]; if (g.mount) __game.extras.unmount(g); g.body.position.set(0, 1.0, 3.5); g.body.velocity.set(0,0,0); g.body.quaternion.set(0,0,0,1); window._goal = g; __game.input.actionHeld = true; __game.inter.grab({ item: g, hit: { point: new __game.THREE.Vector3(0, 0.9, 3.5), object: { userData: {} } }, dist: 1.0 }); __game.input.keys.add('KeyW'); window._t0 = performance.now(); });
  await frames(120); const z = await page.evaluate(() => [window._goal.body.position.z, __game.player.body.position.z]);
  await page.evaluate(() => { __game.input.keys.delete('KeyW'); __game.input.actionHeld = false; __game.inter.release(); }); return z; };
const z1 = await run();
console.log('Tor 1 Träger: Tor z', z1[0].toFixed(2), 'Spieler z', z1[1].toFixed(2));
console.log(t.logs.join('\n') || 'keine Konsolenfehler');
await t.browser.close();
