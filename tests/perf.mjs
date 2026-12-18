import { open } from './lib.mjs';
const t = await open('');
await t.openDoors(); await t.frames(20);
const r = await t.eval(() => {
  const g = __game, w = g.world; const N = 300; const t0 = performance.now();
  for (let i = 0; i < N; i++) w.step(g.P.FIXED_DT);
  const ms = (performance.now() - t0) / N;
  return { bodies: w.bodies.length, msPerStep: +ms.toFixed(3), stepsPerFrame60: 2, msPerFrame60: +(ms * 2).toFixed(2) };
});
console.log(JSON.stringify(r));
console.log(t.logs.join('\n') || 'keine Fehler'); await t.browser.close();
