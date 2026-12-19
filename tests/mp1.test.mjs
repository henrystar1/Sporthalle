import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-features=WebRtcHideLocalIpsWithMdns'] });
const logs = [];
async function mk(name) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.on('console', m => { if (m.type() === 'error') logs.push(name + ': ' + m.text()); });
  page.on('pageerror', e => logs.push(name + ' PAGEERROR: ' + e.message + (e.stack||'').split('\n').slice(0,4).join('|')));
  await page.goto('http://localhost:8765/index.html?auto&free&lowres&q=low&peerhost=localhost&peerport=9000&peersecure=0');
  await page.waitForFunction(() => window.__game);
  return page;
}
const frames = (p, n) => p.evaluate(n => new Promise(r => { let c = 0; const f = () => (++c >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const A = await mk('host'), B = await mk('client');
const ok = (c, m) => console.log((c ? 'OK   ' : 'FAIL ') + m);
// Host baut vorher etwas (Mat) auf
await A.evaluate(() => { __game.equip.makeMat({ x: 3, y: 0.2, z: 3 }, 0, '#ff00aa'); });
const nA = await A.evaluate(() => __game.equip.items.length);
const code = await A.evaluate(() => __game.net.hostLobby('Hanna'));
ok(/^[A-Z0-9]{5}$/.test(code), 'Lobby-Code ' + code);
const id = await B.evaluate((c) => __game.net.joinLobby(c, 'Ben'), code).catch(e => 'ERR ' + e.message);
ok(id === 1, 'Beitritt id=' + id);
await frames(A, 30); await frames(B, 30);
const nB = await B.evaluate(() => __game.equip.items.length);
ok(nA === nB, `Items gespiegelt ${nA}/${nB}`);
const pl = await A.evaluate(() => __game.net.list().map(p => p.name));
ok(pl.length === 2, 'Spielerliste Host: ' + pl);
// Client bewegt sich -> Avatar beim Host
await B.evaluate(() => { const p = __game.player; p.body.position.x = -5; p.body.position.z = 2; });
await frames(B, 40); await frames(A, 20);
const av = await A.evaluate(() => { const a = __game.net.avatars.get(1); return a && [a.rig.position.x, a.rig.position.z]; });
ok(av && Math.abs(av[0] + 5) < 0.5, 'Avatar Client beim Host ' + av);
const avh = await B.evaluate(() => { const a = __game.net.avatars.get(0); return !!a; });
ok(avh, 'Host-Avatar beim Client');
// Ball: Host wirft Ball, Client sieht ihn
const nid = await A.evaluate(() => { const b = __game.equip.makeBall('volleyball', { x: 2, y: 1, z: 0 }); b.body.velocity.set(3, 2, 0); return b.nid; });
await frames(A, 40); await frames(B, 20);
const pa = await A.evaluate((n) => __game.net.byNid.get(n).body.position.x, nid), pb = await B.evaluate((n) => __game.net.byNid.get(n)?.body.position.x, nid);
ok(pb !== undefined && Math.abs(pa - pb) < 0.5, `Ball sync ${pa?.toFixed(2)} / ${pb?.toFixed(2)}`);
console.log(logs.join('\n') || 'keine Konsolenfehler');
await browser.close();
