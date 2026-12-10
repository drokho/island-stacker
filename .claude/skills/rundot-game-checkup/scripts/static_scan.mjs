#!/usr/bin/env node
// Static scan of a RUN game project for known footguns. No dependencies.
//   node static_scan.mjs [projectDir] [--json] [--src=src] [--dist=dist]
// Each finding: level FAIL (fix before deploy), WARN (look at it), INFO (know about it).
// These are text heuristics. A finding is a place to look, not proof. Read the cited line.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const args = process.argv.slice(2);
const flag = (n, d) => { const a = args.find((x) => x.startsWith(`--${n}=`)); return a ? a.split('=')[1] : d; };
const root = path.resolve(args.find((a) => !a.startsWith('--')) || '.');
const asJson = args.includes('--json');
const SKIP = new Set(['node_modules', '.git', 'out', 'Builds', 'android', 'ios', 'reference', 'marketing', 'play-csl', 'growth']);
const TEXT = /\.(ts|tsx|js|jsx|mjs|cjs|html|css|json|vue|svelte)$/i;

function walk(dir, out = []) {
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
    for (const e of ents) {
        if (e.name.startsWith('.') && e.name !== '.env') continue;
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(p, out); } else out.push(p);
    }
    return out;
}
const rel = (p) => path.relative(root, p).replace(/\\/g, '/');
const exists = (p) => fs.existsSync(path.join(root, p));

// ---- locate the project parts
let config = null, configPath = null;
for (const c of ['game.config.prod.json', 'rundot/game.config.prod.json', 'game.config.json']) {
    if (exists(c)) { try { config = JSON.parse(fs.readFileSync(path.join(root, c), 'utf8')); configPath = c; } catch { /* bad json reported below */ } break; }
}
const distDir = path.join(root, flag('dist', (config && config.relativePathToDistFolder) || 'dist'));
const srcDirName = flag('src', 'src');
const all = walk(root);
const inDist = (p) => p.startsWith(distDir + path.sep);
const inProject = (p) => `/${rel(p)}`;
const isTool = (p) => /^\/(tools|scripts)\//.test(inProject(p)) || /\/(tests?|e2e)\//.test(inProject(p)) || /\.(test|spec)\./.test(p);
const srcFiles = all.filter((p) => TEXT.test(p) && !inDist(p) && !isTool(p)
    && !/package(-lock)?\.json$|tsconfig|\.config\.(js|ts|mjs)$/.test(p)
    && (inProject(p).includes(`/${srcDirName}/`) || path.dirname(p) === root || /\/public\//.test(inProject(p))));
const src = srcFiles.map((p) => { let t = ''; try { t = fs.readFileSync(p, 'utf8'); } catch { /* unreadable */ } return { p, t, lines: null }; })
    .filter((f) => f.t.length < 6e6);

const findings = [];
const add = (level, id, msg, where = []) => findings.push({ level, id, msg, where: where.slice(0, 6) });
function grep(re, { files = src, max = 50 } = {}) {
    const hits = [];
    for (const f of files) {
        if (!re.test(f.t)) continue;
        f.lines ||= f.t.split('\n');
        for (let i = 0; i < f.lines.length && hits.length < max; i++) if (re.test(f.lines[i]) && !/^\s*(\/\/|\/?\*)/.test(f.lines[i])) hits.push({ f, i, line: f.lines[i] });
    }
    return hits;
}
const at = (h) => `${rel(h.f.p)}:${h.i + 1}`;
const has = (re) => src.some((f) => re.test(f.t));

if (!src.length) { console.log(`No source files found under ${root}. Pass the project folder, or --src=<dir>.`); process.exit(2); }

// ---- 1. build freshness: `rundot deploy` uploads dist as it is, it does not build
const mt = (p) => { try { return fs.statSync(p).mtimeMs; } catch { return 0; } };
const distFiles = all.filter(inDist);
if (distFiles.length) {
    const newestSrc = srcFiles.reduce((a, p) => (mt(p) > a.t ? { t: mt(p), p } : a), { t: 0, p: '' });
    const newestDist = Math.max(...distFiles.map(mt));
    if (newestSrc.t > newestDist + 2000) add('FAIL', 'dist-stale', `Build output is older than the source (${rel(newestSrc.p)} changed ${Math.round((newestSrc.t - newestDist) / 60000)} min after the last build). \`rundot deploy\` uploads dist as it is. Delete dist, build, then deploy.`);
    else add('PASS', 'dist-fresh', 'Build output is newer than the source.');
}

// ---- 2. git: stale checkout or uncommitted work
if (exists('.git')) {
    const sh = (c) => { try { return execSync(c, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return null; } };
    if (args.includes('--fetch') && sh('git fetch --quiet') === null) add('WARN', 'git-fetch-failed', 'git fetch failed, so the remote comparison below uses old remote refs.'); // updates remote refs in .git only; the working tree is not touched
    const behind = sh('git rev-list --count HEAD..@{u}');
    if (behind && +behind > 0) add('FAIL', 'git-behind', `This checkout is ${behind} commit(s) behind its remote branch. A deploy from here rolls the live game back. Pull first.`);
    else if (behind === null) add('INFO', 'git-no-upstream', 'No remote branch to compare with. If another machine also releases this game, fetch before you build.');
    const ahead = sh('git rev-list --count @{u}..HEAD');
    if (ahead && +ahead > 0) add('INFO', 'git-ahead', `${ahead} local commit(s) are not pushed. Another machine does not have them.`);
    const dirty = sh('git status --porcelain');
    if (dirty) add('INFO', 'git-dirty', `${dirty.split('\n').length} uncommitted file(s). The build you deploy will not match any commit.`);
    if (!args.includes('--fetch')) add('INFO', 'git-fetch', 'Remote state is from the last fetch. Run again with --fetch to be sure.');
}

// ---- 3. config and loading screen
if (!config) add('WARN', 'config-missing', 'No readable game.config.prod.json found. Is this a registered RUN project (`rundot init`)?');
else {
    const hides = has(/hideLoadScreen/);
    if (config.usesPreloader === true && !hides) add('FAIL', 'preloader-never-hidden', `${configPath} sets usesPreloader: true, but the code never calls preloader.hideLoadScreen(). Check the host load screen goes away. Use the host loader or your own loading screen, not both.`);
    if (config.usesPreloader === false && !has(/load(ing)?[-_ ]?(screen|bar|progress)|id=["']?(loading|loader|boot|splash)/i)) add('WARN', 'no-loading-screen', 'usesPreloader is false and no loading screen was found in the code. The player sees an empty frame until the first draw. Show something in the first paint.');
    if (!config.orientation) add('INFO', 'config-no-orientation', `${configPath} has no orientation.`);
}

// ---- 4. saves
const ls = grep(/\blocalStorage\b/);
const cloud = has(/appStorage\.(getItem|setItem|setMultipleItems|compareAndSwap)/);
if (ls.length && !cloud) add('FAIL', 'save-local-only', 'The game uses localStorage and never calls RundotGameAPI.appStorage. localStorage does not persist inside the RUN app frame, so players lose progress. Save progress to appStorage.', ls.map(at));
const dc = grep(/deviceCache\.(setItem|set)\b/);
if (dc.length && !cloud) add('WARN', 'save-device-only', 'The game writes to deviceCache and never calls RundotGameAPI.appStorage. If player progress is saved there, it is lost on another device and shared between accounts on this one. Save progress to appStorage.', dc.map(at));
const unguarded = ls.filter((h) => { const from = Math.max(0, h.i - 4); return !/try\s*\{|catch/.test(h.f.lines.slice(from, h.i + 1).join('\n')); });
if (unguarded.length) add('WARN', 'storage-unguarded', `${unguarded.length} localStorage use(s) with no try/catch close by. Storage can throw (private mode, blocked storage) and stop boot.`, unguarded.map(at));
if ((ls.length || cloud) && !has(/visibilitychange|pagehide|lifecycles\.(onSleep|onQuit|onPause)/)) add('WARN', 'save-on-hide', 'No save on visibilitychange / pagehide / host sleep was found. A phone kills the page without warning; the last minutes of play are lost. Flush the save when the page is hidden.');
if (cloud) add('INFO', 'save-manual', 'By hand: (a) a FAILED cloud read at boot must not start a new game and write over the cloud save; (b) writes are serialized; (c) kill the page mid-play and reload: progress is there.');

// ---- 7. analytics
const funnel = has(/trackFunnelStep/);
const custom = has(/recordCustomEvent/);
if (!funnel && !custom) add('FAIL', 'no-analytics', 'No analytics calls found (trackFunnelStep / recordCustomEvent). You cannot see where players leave. Follow the rundot-analytics skill.');
else {
    if (!funnel) add('WARN', 'no-funnel-steps', 'No trackFunnelStep calls. `rundot analytics export funnel_steps_30d` will be empty, so the funnel check has nothing to read. Send each boot stage and tutorial step with trackFunnelStep as well.');
    if (funnel && !custom) add('INFO', 'no-custom-copy', 'Funnel steps are sent only with trackFunnelStep. Send the same steps as custom events (recordCustomEvent) too, so the event reports can show them with numeric fields such as fps.');
}
const bootMissing = [[/['"`](load_started|launch_start|first_open)['"`]/, 'load_started'], [/['"`](load_finished|boot_ok|load_timing)['"`]/, 'load_finished']].filter(([re]) => !has(re)).map(([, name]) => name);
if (bootMissing.length) add('WARN', 'no-boot-events', `No ${bootMissing.join(' or ')} event found (the boot triad in the rundot-analytics skill). You cannot see players lost while the game loads.`);
if (!has(/['"`](first_input|first_tap|first_touch)['"`]/)) add('INFO', 'no-first-input', 'No first_tap event. It separates "loaded but never touched the game" from "tried and left".');
if (!has(/['"`](tut_step|tutorial_[a-z0-9_]+|ftue_[a-z0-9_]+|ftue|tutorial)['"`]/)) add('WARN', 'no-tutorial-events', 'No tutorial step events found. Send one event per tutorial step, shown and done.');

// ---- 8. experiments that touch the tutorial
const exp = grep(/[Ee]xperiment|[Vv]ariant|\barm\b|abTest|AB_TEST|\bexp\.(get|arm|is|on)\b/).filter((h) => /tut|ftue|onboard|first[_-]|guide|intro/i.test(h.line) && !/^\s*(import|export type)/.test(h.line));
if (exp.length) add('WARN', 'tutorial-experiment', 'These lines look like an experiment that changes the tutorial or first session. Half of new players (and the owner, when testing) get the old path. Ship tutorial fixes to everyone unless the owner chose a test.', exp.map(at));

// ---- 9. rendering
const dprUse = grep(/devicePixelRatio/);
const uncapped = dprUse.filter((h) => { const from = Math.max(0, h.i - 1); return !/Math\.min|clamp|maxDpr|MAX_DPR|cap/i.test(h.f.lines.slice(from, h.i + 2).join(' ')); });
if (uncapped.length && !(config && config.maxDpr)) add('WARN', 'dpr-uncapped', 'devicePixelRatio is used with no cap near it. A 3x phone draws 9 times the pixels of 1x. Cap at 2 or lower and step down when the frame rate is low.', uncapped.map(at));
const draws = src.reduce((n, f) => n + (f.t.match(/\.drawImage\(/g) || []).length, 0);
const ctx2d = grep(/getContext\(\s*['"]2d['"]/);
if (ctx2d.length && draws >= 5) add('INFO', 'canvas-2d', `2D canvas with ${draws} drawImage call sites. Measure on a real Android phone: thousands of small drawImage calls ran 23-35 fps on a GPU canvas on a Pixel 9 and 54-61 fps on a software canvas (\`willReadFrequently: true\`) with ImageBitmap sprites cut to their filled pixels. In-page timers do not show this cost.`, ctx2d.map(at));
if (ctx2d.length && !has(/OffscreenCanvas|createImageBitmap|document\.createElement\(\s*['"]canvas['"]/)) add('INFO', 'no-layer-cache', 'No cached layers found. Static ground drawn tile by tile every frame was the slow part of the first screen in two games. Paint it once to a layer and redraw only when it changes.');

// ---- 10. layout and touch
if (!has(/addEventListener\(\s*['"]resize['"]|ResizeObserver|onresize|resizeTo/)) add('WARN', 'no-resize', 'No resize handling found. The RUN Android app changes the web view size during boot; a layout measured once is cut off. Re-measure on resize.');
const sat = grep(/safe-area-inset-top/);
if (sat.length) add('INFO', 'safe-area-top', 'safe-area-inset-top is used. Inside the RUN app the host header already covers that area, so this can pad twice. Look at the game in the app, not only in Chrome.', sat.map(at));
if (!has(/tap-highlight-color/)) add('INFO', 'tap-highlight', 'No -webkit-tap-highlight-color. Android shows a blue flash on each tap; set it to transparent.');
if (!has(/touch-action/)) add('INFO', 'touch-action', 'No touch-action rule. Without `touch-action: none` on the play area the browser takes drags for scroll and zoom.');

// ---- 11. boot waits with no time limit
const fonts = grep(/fonts\.ready|fonts\.load\(/).filter((h) => !/race|timeout|setTimeout/i.test(h.f.lines.slice(Math.max(0, h.i - 3), h.i + 4).join(' ')));
if (fonts.length) add('WARN', 'font-wait', 'Boot waits for fonts with no time limit. A slow or blocked font holds the loading screen. Race it against a timer.', fonts.map(at));
const ads = grep(/show(Rewarded|Interstitial)Ad(Async)?\(/).filter((h) => !/race|timeout|watchdog|setTimeout/i.test(h.f.t));
if (ads.length) add('WARN', 'ad-no-timeout', 'Ad calls with no timeout or watchdog in the same file. An ad that never resolves leaves the game frozen behind it.', ads.map(at));
if (has(/show(Rewarded|Interstitial)Ad/)) add('INFO', 'ads-manual', 'By hand: no ad of any kind (rewarded offers, interstitials) before the tutorial is done; interstitials have a first-minutes guard, a gap and a daily cap.');

// ---- 12. test hook
if (!has(/\.__[a-zA-Z]\w*\s*=[^=]/)) add('INFO', 'no-test-hook', 'No window.__<name> test hook. Driven tests (tutorial by real taps, live bundle check) find the game frame by this hook.');

// ---- 13. weight of the build
if (distFiles.length) {
    const sz = distFiles.map((p) => ({ p, n: fs.statSync(p).size })).sort((a, b) => b.n - a.n);
    const total = sz.reduce((a, x) => a + x.n, 0);
    const mb = (n) => (n / 1048576).toFixed(2) + ' MB';
    let first = 0; const idx = path.join(distDir, 'index.html');
    if (fs.existsSync(idx)) {
        const h = fs.readFileSync(idx, 'utf8'); first = fs.statSync(idx).size;
        for (const m of h.matchAll(/(?:src|href)=["']([^"'#?]+\.(?:js|mjs|css|woff2?|png|jpe?g|webp))["']/gi)) {
            const p = path.join(distDir, m[1].replace(/^\.?\//, '')); if (fs.existsSync(p)) first += fs.statSync(p).size;
        }
    }
    const top = sz.slice(0, 5).map((x) => `${rel(x.p)} ${mb(x.n)}`);
    if (total < 2 * 1048576) add('PASS', 'dist-weight', `Build is ${mb(total)} in ${sz.length} files (${mb(first)} named in index.html). Light.`);
    else add(total > 15 * 1048576 ? 'WARN' : 'INFO', 'dist-weight', `Build is ${mb(total)} in ${sz.length} files; about ${mb(first)} is named in index.html and loads before the first frame. Every extra second of loading loses new players from a paid ad.`, top);
    if (first > 4 * 1048576) add('WARN', 'first-load-heavy', `${mb(first)} loads before the first frame. Load only what the first screen needs; warm the rest in the background.`);
    const big = sz.filter((x) => x.n > 3 * 1048576 && !/\.(js|mjs|css|html)$/.test(x.p));
    if (big.length) add('WARN', 'big-assets', 'Single assets over 3 MB.', big.map((x) => `${rel(x.p)} ${mb(x.n)}`));
    const maps = sz.filter((x) => /\.map$/.test(x.p));
    if (maps.length) add('INFO', 'sourcemaps', `${maps.length} source map file(s) in the build (${mb(maps.reduce((a, x) => a + x.n, 0))}).`);
}

// ---- report
const order = { FAIL: 0, WARN: 1, INFO: 2, PASS: 3 };
findings.sort((a, b) => order[a.level] - order[b.level]);
const count = (l) => findings.filter((f) => f.level === l).length;
if (asJson) console.log(JSON.stringify({ root, files: src.length, fail: count('FAIL'), warn: count('WARN'), findings }, null, 1));
else {
    console.log(`Static scan of ${root} (${src.length} source files)\n`);
    for (const f of findings) {
        console.log(`[${f.level}] ${f.id}: ${f.msg}`);
        for (const w of f.where) console.log(`        ${w}`);
    }
    const ALL = ['dist-stale', 'git-behind', 'preloader-never-hidden', 'no-loading-screen', 'save-local-only', 'save-device-only', 'storage-unguarded', 'save-on-hide', 'no-analytics', 'no-funnel-steps', 'no-boot-events', 'no-first-input', 'no-tutorial-events', 'tutorial-experiment', 'dpr-uncapped', 'no-resize', 'font-wait', 'ad-no-timeout', 'first-load-heavy', 'big-assets'];
    const hit = new Set(findings.map((f) => f.id));
    console.log(`\nLooked for and did not find: ${ALL.filter((id) => !hit.has(id)).join(', ')}`);
    console.log(`\n${count('FAIL')} FAIL, ${count('WARN')} WARN, ${count('INFO')} INFO. Text heuristics: read each cited line before you report it.`);
}
process.exitCode = count('FAIL') ? 1 : 0;
