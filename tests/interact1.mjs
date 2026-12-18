import { open } from './lib.mjs';
const t = await open(); const { eval: ev } = t;
await t.openDoors(); await t.frames(5);
// --- 1. Wagen am Griff greifen und herausziehen
await t.set({ x: -14.9, z: -12.55, yaw: 0, pitch: -0.55 }); await t.frames(5);
let info = await ev(() => { const g = __game; const h = g.inter.hover; return { hover: h && (h.item?.kind || 'door'), hint: g.inter.hint, cart: g.equip.items.find(i => i.kind === 'cart').body.position.toArray() }; });
console.log('1a Hover:', JSON.stringify(info));
await t.press({ actionDown: true, actionHeld: true }); await t.frames(3);
console.log('1b gegriffen:', await ev(() => __game.inter.held && __game.inter.held.item.kind + '/' + __game.inter.held.mode + ' horizontal=' + __game.inter.held.horizontal));
await t.shot('10_cart_grab');
await t.keys(true, 'KeyS'); await t.frames(70); await t.keys(false, 'KeyS');
const r = await ev(() => { const g = __game; const c = g.equip.items.find(i => i.kind === 'cart'); const mats = g.equip.items.filter(i => i.kind === 'mat' && i.body.position.x < -13.5 && i.body.position.y > 0.3); const top = mats.reduce((a, b) => a.body.position.y > b.body.position.y ? a : b); return { cart: c.body.position.toArray().map(v => +v.toFixed(2)), player: g.player.body.position.toArray().map(v => +v.toFixed(2)), topMatRel: [top.body.position.x - c.body.position.x, top.body.position.y - c.body.position.y, top.body.position.z - c.body.position.z].map(v => +v.toFixed(2)), matsOnCart: mats.length, speedScale: g.player.speedScale }; });
console.log('1c nach 70 Frames rückwärts ziehen:', JSON.stringify(r));
await t.shot('11_cart_pulled');
// Lenken: Blick nach links drehen und weiter ziehen
await t.set({ yaw: 0.9 }); await t.keys(true, 'KeyS'); await t.frames(60); await t.keys(false, 'KeyS');
await t.press({ actionHeld: false, actionUp: true }); await t.frames(3);
console.log('1d losgelassen:', await ev(() => __game.inter.held === null));
await t.shot('12_cart_steered');
console.log(t.logs.join('\n') || 'keine Fehler');
await t.browser.close();
