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
const code = await A.evaluate(() => __game.net.hostLobby('Hanna'));
await B.evaluate((c) => __game.net.joinLobby(c, 'Ben'), code);
await frames(A, 20);
// Vorlage Völkerball
await A.evaluate(() => { __game.game.applyTemplate('voelker'); });
await frames(A, 20); await frames(B, 20);
const st = await B.evaluate(() => [__game.game.state.tpl, __game.game.state.zones.length, __game.game.state.rules.length]);
ok(st[0] === 'voelker' && st[1] === 4 && st[2] === 3, 'Vorlage beim Client: ' + st);
const nb = await B.evaluate(() => __game.equip.items.filter(i => i.kind === 'ball').length);
ok(nb >= 2, 'Bälle beim Client ' + nb);
// Teams
await B.evaluate(() => __game.net.requestTeam(1));
await A.evaluate(() => __game.game.requestTeam(0, 0));
await frames(A, 10); await frames(B, 10);
const tm = await B.evaluate(() => __game.net.list().map(p => p.name + ':' + p.team).join());
ok(/Hanna:0/.test(tm) && /Ben:1/.test(tm), 'Teams beim Client ' + tm);
// Start
await A.evaluate(() => __game.game.start());
await frames(A, 30); await frames(B, 30);
let ph = await B.evaluate(() => [__game.game.state.phase, __game.player.body.position.x]);
ok(ph[0] === 'play' && ph[1] > 0.5, 'Client im Spiel und in seinem Feld x=' + ph[1].toFixed(1));
// Zone: Client versucht ins Feld von Team 0 zu laufen
await B.evaluate(() => { __game.player.body.position.x = -5; __game.player.body.position.z = 0; });
await frames(B, 10);
const zx = await B.evaluate(() => __game.player.body.position.x);
ok(zx > -0.5, 'Fremdes Feld gesperrt, x=' + zx.toFixed(2));
// Echter Treffer: Host-Ball mit thrower=0 auf Client
const cp = await A.evaluate(() => { const r = __game.net.players.get(1).remote; return [r.proxy.position.x, r.proxy.position.y, r.proxy.position.z]; });
await A.evaluate((cp) => { const b = __game.equip.makeBall('volleyball', { x: cp[0] - 4, y: cp[1] + 0.9, z: cp[2] }); b.thrower = 0; b.live = true; b.body.velocity.set(10, 0.5, 0); window._b = b; }, cp);
await frames(A, 60); await frames(B, 20);
const out = await B.evaluate(() => __game.net.players.get(__game.net.myId).status);
const jail = await B.evaluate(() => __game.player.body.position.x);
ok(out === 'out', 'Treffer → Status ' + out);
ok(jail < -16, 'Gefängnis-Teleport x=' + jail.toFixed(1));
// Fangen: Host fängt Ball von Client (thrower=1) -> Client bleibt out, 
await A.evaluate(() => { const b = window._b; b.thrower = 1; b.live = true; __game.game.onCatch(b, 0); });
await frames(A, 10); await frames(B, 10);
const out2 = await A.evaluate(() => __game.net.players.get(1).status);
ok(out2 === 'out', 'Catch-Regel ausgeführt (Werfer bereits raus)');
// Befreien: Client (jailed) trifft Host -> frei
await A.evaluate(() => { __game.player.body.position.x = -5; __game.player.body.position.z = 0; __game.game.fire('hit', 0, 1); });
await frames(A, 10); await frames(B, 20);
const s3 = await A.evaluate(() => __game.net.list().map(p => p.name + ':' + p.status).join());
ok(/Ben:in/.test(s3) && /Hanna:out/.test(s3), 'Gefangener trifft → frei / Getroffener raus: ' + s3);
const ov = await A.evaluate(() => [__game.game.state.phase, __game.game.state.winner]);
console.log('Phase', ov);
console.log(logs.join('\n') || 'keine Konsolenfehler');
await browser.close();
