#!/usr/bin/env node
// Boot a game the way a phone does and measure the first screen.
//   node boot_check.mjs <url | distDir> [--hook=__mygame] [--out=boot-out] [--throttle=4]
//                       [--compare=<local distDir>] [--marker="text in the new build"]
// Run it from a folder where `playwright` is installed (or set PLAYWRIGHT_FROM=<folder that has it>).
// Works on a local build folder (served on 127.0.0.1) and on a RUN share URL (the live build).
// Reports: page errors, failed requests, time to a ready game, bytes loaded before ready, frame rate at
// full speed and with the CPU slowed, sideways overflow at two phone sizes, canvas memory.
// On a live URL, --compare=<distDir> says if the live bundle files are the ones in your local build (is the
// deploy the build you made?). --marker does the same by looking for a text in the live bundle.
// The hook is often in dev builds only. If it is not found the check falls back to "a canvas is on screen".
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';

const args = process.argv.slice(2);
const flag = (n, d) => { const a = args.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
const target = args.find((a) => !a.startsWith('--'));
if (!target) { console.log('usage: node boot_check.mjs <url | distDir> [--hook=__name] [--out=dir] [--throttle=4] [--marker=text]'); process.exit(2); }
const hook = flag('hook', ''), out = path.resolve(flag('out', 'boot-out')), rate = +flag('throttle', 4), marker = flag('marker', ''), compare = flag('compare', '');
fs.mkdirSync(out, { recursive: true });

let chromium;
for (const base of [process.env.PLAYWRIGHT_FROM, process.cwd()].filter(Boolean)) {
    try { chromium = createRequire(path.join(path.resolve(base), 'x.js'))('playwright').chromium; if (chromium) break; } catch { /* try the next place */ }
}
if (!chromium) { console.log('playwright not found. Run from a project that has it (npm i -D playwright) or set PLAYWRIGHT_FROM.'); process.exit(2); }

// ---- serve a local build folder
let url = target, server = null;
if (!/^https?:/.test(target)) {
    const dir = fs.realpathSync(path.resolve(target));
    const types = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', woff: 'font/woff', woff2: 'font/woff2', mp3: 'audio/mpeg', ogg: 'audio/ogg', wasm: 'application/wasm' };
    server = http.createServer((q, r) => {
        try {
            let p = fs.realpathSync(path.join(dir, decodeURIComponent(q.url.split('?')[0])));
            if (fs.statSync(p).isDirectory()) p = fs.realpathSync(path.join(p, 'index.html'));
            const st = fs.statSync(p);
            if (!p.startsWith(dir + path.sep) || !st.isFile()) { r.writeHead(403).end(); return; }
            r.writeHead(200, { 'content-type': types[path.extname(p).slice(1)] || 'application/octet-stream', 'content-length': st.size }); fs.createReadStream(p).on('error', () => r.destroy()).pipe(r);
        } catch { r.writeHead(404).end(); }
    });
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    url = `http://127.0.0.1:${server.address().port}/`;
}

let browser;
try { browser = await chromium.launch({ channel: 'chrome', headless: true }); } catch { browser = await chromium.launch({ headless: true }); }
const ctx = await browser.newContext({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
const page = await ctx.newPage();
const errors = [], consoleErrors = [], failed = []; let bytes = 0, requests = 0, counting = true;
page.on('pageerror', (e) => errors.push(String(e).slice(0, 240)));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) consoleErrors.push(m.text().slice(0, 200)); });
page.on('response', async (r) => {
    if (r.status() >= 400) failed.push(`${r.status()} ${r.url().slice(0, 120)}`);
    if (counting) { requests++; const n = +(r.headers()['content-length'] || 0); bytes += n; }
});
page.on('requestfailed', (r) => failed.push(`failed ${r.url().slice(0, 120)}`));

// A frame is "ready" when the test hook exists, or a canvas of real size is on screen, or there is game text.
const probe = (h) => { if (h && window[h]) return 'hook'; const c = [...document.querySelectorAll('canvas')].find((c) => c.width > 100 && c.height > 100 && c.getBoundingClientRect().width > 100); if (c) return 'canvas'; return ''; };
const t0 = Date.now();
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => errors.push('goto: ' + String(e).slice(0, 160)));
let game = null, how = '', readyMs = null, canvasFrame = null, canvasMs = null;
while (Date.now() - t0 < 45000 && !game) {
    for (const f of page.frames()) {
        try {
            const r = await f.evaluate(probe, hook);
            if (r && (!hook || r === 'hook')) { game = f; how = r; break; }
            if (r && !canvasFrame) { canvasFrame = f; canvasMs = Date.now() - t0; }
        } catch { /* frame not ready */ }
    }
    if (!game && canvasFrame && Date.now() - t0 - canvasMs > 6000) break; // canvas is up, the hook is not coming
    if (!game) await page.waitForTimeout(100);
}
if (game) readyMs = Date.now() - t0;
const hookMissing = !game && !!canvasFrame;
if (hookMissing) { game = canvasFrame; how = 'canvas (hook not found)'; readyMs = canvasMs; }
counting = false;
const res = { url, ready_ms: readyMs, ready_by: how, requests_before_ready: requests, known_mb_before_ready: +(bytes / 1048576).toFixed(2) };
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(out, 'first-screen-412.png') });

const fpsOf = (f) => f.evaluate(() => new Promise((ok) => { let n = 0; const s = performance.now(); const tick = () => { n++; if (performance.now() - s < 3000) requestAnimationFrame(tick); else ok(Math.round(n / ((performance.now() - s) / 1000))); }; requestAnimationFrame(tick); }));
if (game) {
    const sameProcess = game === page.mainFrame() || new URL(game.url()).origin === new URL(page.url()).origin;
    res.fps = await fpsOf(game).catch(() => null);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    await page.waitForTimeout(500);
    res[`fps_cpu_${rate}x_slower`] = await fpsOf(game).catch(() => null);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    if (!sameProcess) res.fps_note = 'The game runs in a frame from another site; the CPU slow-down may not reach it. Trust the slowed number only on a local build.';
    Object.assign(res, await game.evaluate(() => {
        const cs = [...document.querySelectorAll('canvas')];
        return { canvases: cs.length, canvas_mb: +(cs.reduce((a, c) => a + c.width * c.height * 4, 0) / 1048576).toFixed(1), dom_nodes: document.querySelectorAll('*').length, text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 140) };
    }).catch(() => ({})));
    if (marker) res.marker_in_live_bundle = await game.evaluate(async (m) => { let hit = document.documentElement.outerHTML.includes(m); for (const u of [...document.scripts].map((s) => s.src).filter(Boolean)) { try { if ((await (await fetch(u)).text()).includes(m)) hit = true; } catch { /* skip */ } } return hit; }, marker).catch(() => null);
    res.bundle_files = await game.evaluate(() => [...document.scripts].map((s) => s.src.split('/').slice(-2).join('/')).filter(Boolean).slice(0, 6)).catch(() => []);
    if (compare) {
        const local = new Set(); const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) walk(path.join(d, e.name)); else local.add(e.name); } };
        try { walk(path.resolve(compare)); } catch { /* no such folder */ }
        const hashed = res.bundle_files.map((f) => f.split('/').pop()).filter((f) => /[-.][A-Za-z0-9_]{6,}\.m?js$/.test(f) && !/^_rundot/.test(f));
        res.live_files_missing_from_local_build = hashed.filter((f) => !local.has(f));
        res.live_is_local_build = hashed.length ? res.live_files_missing_from_local_build.length === 0 : null;
    }
    // sideways overflow at two phone sizes
    res.overflow = {};
    for (const [w, h] of [[360, 640], [412, 860]]) {
        await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(900);
        const o = await game.evaluate(() => { const vw = window.innerWidth; const bad = [...document.querySelectorAll('button, [role=button], a, input')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > vw + 2 || r.left < -2); }).length; return { scroll_px: document.documentElement.scrollWidth - vw, controls_off_screen: bad }; }).catch(() => null);
        res.overflow[`${w}x${h}`] = o; await page.screenshot({ path: path.join(out, `layout-${w}.png`) });
    }
}
const gameOrigin = game ? new URL(game.url()).origin : new URL(url).origin;
res.uncaught_errors = [...new Set(errors)].slice(0, 12); res.console_errors = [...new Set(consoleErrors)].slice(0, 12);
res.failed_game_requests = [...new Set(failed)].filter((f) => f.includes(gameOrigin)).slice(0, 12);
res.failed_other_requests = [...new Set(failed)].filter((f) => !f.includes(gameOrigin)).slice(0, 6);

// ---- verdicts (rules of thumb)
const v = [];
if (!game) v.push('FAIL  The game never became ready in 45 s (no hook, no canvas). See first-screen-412.png.');
if (res.uncaught_errors.length) v.push(`FAIL  ${res.uncaught_errors.length} uncaught error(s) on boot. A new player can get a broken or blank game.`);
if (res.failed_game_requests.length) v.push(`FAIL  ${res.failed_game_requests.length} game file request(s) failed.`);
if (res.console_errors.length) v.push(`NOTE  ${res.console_errors.length} console error line(s). On a share URL some come from the host page (sign-in, app check), not the game. Read them.`);
if (readyMs > 5000) v.push(`WARN  Ready after ${(readyMs / 1000).toFixed(1)} s on a desktop CPU and a fast line. A phone on mobile data is several times slower.`);
if (res.fps != null && res.fps < 55) v.push(`WARN  ${res.fps} fps on the first screen at full desktop speed.`);
const slow = res[`fps_cpu_${rate}x_slower`];
if (slow != null && slow < 30 && !res.fps_note) v.push(`WARN  ${slow} fps with the CPU ${rate}x slower (a rough stand-in for a cheap phone). Under 30 here went with heavy first-minute loss on weak phones.`);
if (res.canvas_mb > 40) v.push(`WARN  ${res.canvas_mb} MB of canvas pixels. Android closes heavy pages on phones with 4 GB or less.`);
for (const [k, o] of Object.entries(res.overflow || {})) if (o && (o.scroll_px > 2 || o.controls_off_screen)) v.push(`WARN  At ${k}: page is ${o.scroll_px} px wider than the screen, ${o.controls_off_screen} control(s) off screen. See layout-${k.split('x')[0]}.png.`);
if (hookMissing) v.push(`WARN  Hook ${hook} was not found (often it is in dev builds only). "Ready" below means a canvas was on screen, which can be earlier than a playable game.`);
if (compare && res.live_is_local_build === false) v.push(`FAIL  The live game does not run your local build: ${res.live_files_missing_from_local_build.join(', ')} not in ${compare}. Either the deploy did not happen, it is still in review, or the local build changed since.`);
if (compare && res.live_is_local_build === null) v.push('NOTE  --compare found no hashed bundle file names to compare. Use --marker.');
if (res.fps != null) v.push('NOTE  A headless browser draws at 60 fps at most. 60 with the CPU slowed says only that the first screen is light. It is not a phone result.');
if (!/^https?:/.test(target)) v.push('NOTE  Local run: ready time and bytes are from this machine and say nothing about a phone on mobile data. Use them to compare two builds.');
if (marker && res.marker_in_live_bundle === false) v.push(`FAIL  "${marker}" is not in the live bundle. The deploy is not the build you think it is.`);
if (!hook) v.push('NOTE  No --hook given: "ready" means a canvas is on screen, which can be earlier than a playable game.');
console.log(JSON.stringify(res, null, 1));
console.log('\n' + (v.length ? v.join('\n') : 'No problem found by this check.'));
console.log(`\nScreenshots in ${out}. LOOK at them: a blank or half-drawn first screen passes every number above.`);
await browser.close(); if (server) server.close();
process.stdout.write('', () => process.exit(v.some((x) => x.startsWith('FAIL')) ? 1 : 0));
