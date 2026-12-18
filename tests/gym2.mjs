import { open } from './lib.mjs';
const only = process.argv[2];
const t = await open(); const ev = t.eval;
await ev(() => { const e = __game.equip; for (const [x, z, c] of [[0,0,'#2a5db8'],[1.04,0,'#b83a2a'],[-1.04,0,'#2c8a4a'],[0,-2.1,'#2a5db8'],[1.04,-2.1,'#b83a2a'],[-1.04,-2.1,'#2c8a4a'],[2.08,0,'#2a5db8'],[2.08,-2.1,'#2c8a4a']]) e.makeMat({ x, y: 0.15, z }, 0, c); });
await t.frames(40);
await t.set({ x: 0, z: 0.6, yaw: 0, pitch: -0.1 });
await t.keys(true, 'KeyW'); await t.frames(2); await t.keys(false, 'KeyW'); await t.frames(30);
console.log('auf Matte:', await ev(() => ({ feetY: +__game.player.feetY.toFixed(2), onSoft: __game.player.onSoft })));
if (!only || only === 'jump') {
  await t.set({ x: 0, z: 0.0 }); await t.frames(10);
  await t.press({ jumpPressed: true, jumpHeld: true }); let maxY = 0;
  for (let i = 0; i < 30; i++) { await t.frames(1); maxY = Math.max(maxY, await ev(() => __game.player.feetY)); if (i === 3) await t.press({ jumpHeld: false }); }
  console.log('Sprunghöhe auf Matte:', maxY.toFixed(2), 'm; Boden-Vergleich 0.99 m');
  await t.frames(30);
}
const defs = { roll: [8, 8, 8], cartwheel: [9, 9, 9], handstand: [10, 14, 8], salto: [8, 6, 6] };
for (const m of Object.keys(defs)) {
  if (only && only !== 'jump' && only !== m) continue; if (only === 'jump') break;
  await t.set({ x: m === 'cartwheel' ? -0.8 : 0, z: m === 'roll' || m === 'salto' ? 0.5 : 0.0, yaw: 0, pitch: -0.12 }); await t.frames(15);
  await t.press({ gymPressed: m }); await t.frames(2);
  console.log(m, 'gestartet:', await ev(() => !!__game.player.gym));
  let k = 0; for (const n of defs[m]) { await t.frames(n); await t.shot(`g_${m}_${k++}`); }
  let guard = 0; while (await ev(() => !!__game.player.gym) && guard++ < 150) await t.frames(2);
  console.log('  Ende:', await ev(() => { const p = __game.player; return { x: +p.body.position.x.toFixed(2), z: +p.body.position.z.toFixed(2), feetY: +p.feetY.toFixed(2), rx: +p.pivot.rotation.x.toFixed(2), rz: +p.pivot.rotation.z.toFixed(2), gym: !!p.gym }; }));
}
console.log(t.logs.join('\n') || 'keine Fehler');
await t.browser.close();
