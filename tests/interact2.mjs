import { open } from './lib.mjs';
const t = await open(); const ev = t.eval;
await t.set({ x: 0, z: 6, yaw: 0, pitch: 0 });
// --- 2. Ball aufnehmen, zielen, werfen
await ev(() => { __game.tb = __game.equip.makeBall('basketball', { x: 0, y: 0.12, z: 4.6 }); });
await t.frames(30);
await t.set({ pitch: -Math.atan2(1.53, 1.4) }); await t.frames(4);
console.log('2a Hover:', await ev(() => { const h = __game.inter.hover; return h && (h.item?.kind + ':' + (h.item.ballType || '')) + ' d=' + h.dist.toFixed(2) + ' hint=' + __game.inter.hint; }));
await t.press({ actionDown: true, actionHeld: true }); await t.frames(2);
await t.press({ actionHeld: false, actionUp: true }); await t.frames(2);
console.log('2b gehalten:', await ev(() => __game.inter.held?.mode + ' ' + __game.inter.held?.item.ballType));
await t.set({ pitch: 0.28 }); await t.press({ aimHeld: true }); await t.frames(22);
console.log('2c Aufladung:', await ev(() => ({ charge: +__game.inter.held.charge.toFixed(2), preview: __game.inter.trail.visible, ring: __game.inter.ring.visible })));
await t.shot('20_aim');
await t.press({ aimHeld: false }); await t.frames(2);
const b0 = await ev(() => { const b = __game.tb.body; return { v: b.velocity.length().toFixed(1), w: b.angularVelocity.length().toFixed(1) }; });
console.log('2d geworfen:', JSON.stringify(b0));
await t.frames(20); await t.shot('21_flight');
let bounces = 0, last = 0;
for (let i = 0; i < 60; i++) { await t.frames(2); const vy = await ev(() => __game.tb.body.velocity.y); if (last < -1 && vy > 0.5) bounces++; last = vy; }
console.log('2e Aufpraller gezählt:', bounces, 'Endposition', await ev(() => __game.tb.body.position.toArray().map(v => +v.toFixed(1))));

// --- 3. Bodenläufer ausrollen
await ev(() => { __game.equip.makeRoll({ x: 3, y: 0.25, z: 3.5 }, 0); });
await t.set({ x: 3, z: 5.5, yaw: 0, pitch: -Math.atan2(1.4, 2.0) }); await t.frames(10);
console.log('3a Hover:', await ev(() => __game.inter.hint + ' ' + (__game.inter.hover?.item?.kind)));
await t.press({ unrollPressed: true }); await t.frames(10); await t.shot('22_unrolling');
await t.frames(45);
console.log('3b Läufer:', await ev(() => { const r = __game.equip.items.find(i => i.kind === 'runner'); return r && { pos: r.body.position.toArray().map(v => +v.toFixed(2)), len: r.len, anims: __game.inter.anims.length }; }));
await t.shot('23_runner');
console.log(t.logs.join('\n') || 'keine Fehler');
await t.browser.close();
