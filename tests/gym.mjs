import { open } from './lib.mjs';
const t = await open(); const ev = t.eval;
// Matten-Landschaft: zwei Matten nebeneinander + Läufer
await ev(() => { const e = __game.equip; e.makeMat({ x: 0, y: 0.15, z: 0 }, 0, '#2a5db8'); e.makeMat({ x: 1.04, y: 0.15, z: 0 }, 0, '#b83a2a'); e.makeMat({ x: -1.04, y: 0.15, z: 0 }, 0, '#2c8a4a'); e.makeMat({ x: 0, y: 0.15, z: -2.1 }, 0, '#2a5db8'); e.makeMat({ x: 1.04, y: 0.15, z: -2.1 }, 0, '#b83a2a'); e.makeMat({ x: -1.04, y: 0.15, z: -2.1 }, 0, '#2c8a4a'); });
await t.set({ x: 0, z: 4, yaw: 0, pitch: -0.1 }); await t.frames(40);
// auf Matte steigen (W gedrückt)
await t.keys(true, 'KeyW'); await t.frames(45); await t.keys(false, 'KeyW'); await t.frames(30);
console.log('4a auf Matte:', await ev(() => { const p = __game.player; return { z: +p.body.position.z.toFixed(2), feetY: +p.feetY.toFixed(3), grounded: p.grounded, onSoft: p.onSoft }; }));
await t.set({ x: 0, z: 1.2, pitch: -0.15 }); await t.frames(10);
console.log('4b position:', await ev(() => { const p = __game.player; return { feetY: +p.feetY.toFixed(3), onSoft: p.onSoft }; }));
// Sprung auf Matte
await t.press({ jumpPressed: true, jumpHeld: true }); let maxY = 0;
for (let i = 0; i < 40; i++) { await t.frames(1); const y = await ev(() => __game.player.feetY); maxY = Math.max(maxY, y); }
await t.press({ jumpHeld: false });
console.log('4c Sprunghöhe auf Matte:', maxY.toFixed(2), 'm (normaler Boden ~', (4.4 * 4.4 / 19.64).toFixed(2), 'm)');
await t.frames(40);
const moves = ['roll', 'cartwheel', 'handstand', 'salto'];
for (const m of moves) {
  await t.set({ x: 0, z: 1.0, yaw: 0, pitch: -0.1 }); await t.frames(20);
  await t.press({ gymPressed: m }); await t.frames(2);
  const started = await ev(() => !!__game.player.gym);
  const dur = await ev(() => __game.player.gym?.dur);
  console.log('5 ' + m + ' gestartet:', started, 'Dauer', dur);
  const fr = { roll: [10, 14, 10], cartwheel: [12, 14, 10], handstand: [12, 22, 12], salto: [8, 8, 8] }[m];
  let k = 0;
  for (const n of fr) { await t.frames(n); await t.shot(`3${moves.indexOf(m)}_${m}_${k++}`); }
  let guard = 0; while (await ev(() => !!__game.player.gym) && guard++ < 120) await t.frames(2);
  console.log('   beendet nach Wartezeit, Position:', await ev(() => { const p = __game.player; return { x: +p.body.position.x.toFixed(2), z: +p.body.position.z.toFixed(2), feetY: +p.feetY.toFixed(2), rx: +p.pivot.rotation.x.toFixed(2), rz: +p.pivot.rotation.z.toFixed(2) }; }));
}
// nicht auf Matte
await t.set({ x: 10, z: 8 }); await t.frames(20); await t.press({ gymPressed: 'roll' }); await t.frames(3);
console.log('6 Turnen ohne Matte blockiert:', await ev(() => !__game.player.gym));
console.log(t.logs.join('\n') || 'keine Fehler');
await t.browser.close();
