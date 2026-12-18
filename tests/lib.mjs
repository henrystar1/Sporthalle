import { chromium } from 'playwright';
export async function open(extra = '') {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 760, height: 428 } });
  const logs = []; page.on('console', m => { if (m.type() === 'error') logs.push(m.text()); }); page.on('pageerror', e => logs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 5).join('\n')));
  await page.goto('http://localhost:8765/index.html?auto&free&lowres' + extra);
  await page.waitForFunction(() => window.__game);
  const api = {
    browser, page, logs,
    frames: (n) => page.evaluate(n => new Promise(r => { let c = 0; const f = () => (++c >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n),
    set: (o) => page.evaluate((o) => { const p = __game.player; if (o.x !== undefined) { p.body.position.x = o.x; p.body.position.z = o.z; } if (o.yaw !== undefined) p.yaw = o.yaw; if (o.pitch !== undefined) p.pitch = o.pitch; if (o.feetY !== undefined) { p.feetY = o.feetY; } }, o),
    shot: async (n) => { await page.screenshot({ path: `shots/${n}.png` }); },
    keys: (down, ...k) => page.evaluate(([d, k]) => { k.forEach(c => d ? __game.input.keys.add(c) : __game.input.keys.delete(c)); }, [down, k]),
    press: (flags) => page.evaluate((f) => { Object.assign(__game.input, f); }, flags),
    eval: (fn, arg) => page.evaluate(fn, arg),
    openDoors: () => page.evaluate(() => __game.hall.doors.forEach(d => { d.target = 1; d.t = 1; d.apply(); })),
  };
  return api;
}
