#!/usr/bin/env node
// Find the big drops in a RUN game's load and tutorial funnel, using only `rundot analytics export`.
//   node funnel_drops.mjs [--game-id <id>] [--dir funnel-out] [--platform android] [--version 1.4.0] [--min-players 30] [--no-fetch]
// Without --game-id, rundot reads the id from the game config in the current folder.
// RED: a step keeps under 75% of the step before; WARN: under 88%. Rules of thumb, not laws.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const REPORTS = [['funnel_steps_30d', 'csv'], ['funnel_steps_30d', 'json'], ['custom_event_metrics_30d', 'csv'], ['top_custom_events_30d', 'csv'], ['error_signatures_7d', 'csv'],
    ['daily_activity_30d', 'csv'], ['retention_by_platform_30d', 'csv']];
const RED = 75, WARN = 88;
// The rundot-analytics boot triad first; the older names some games send after.
const LOAD_START = ['load_started', 'launch_start'];
const LOAD_READY = ['load_finished', 'boot_ok'];
const FIRST_INPUT = ['first_tap', 'first_input'];
const LOAD_TIME_EVENTS = ['load_finished', 'load_timing', 'boot_ok', 'boot_done', 'boot', 'loaded', 'load_done', 'game_ready', 'first_frame'];
const MS_PARAMS = ['t_boot', 't_ready', 't_first_playable', 'ms', 'boot_ms', 'load_ms', 'launch_ms', 'total_ms', 'duration_ms', 't_ms'];
const SEC_PARAMS = ['sec', 'load_sec', 'boot_sec', 'duration_sec', 'elapsed_sec'];

// ---------- arguments
const argv = process.argv.slice(2);
function opt(name) {
    const i = argv.findIndex((x) => x === `--${name}` || x.startsWith(`--${name}=`));
    if (i < 0) return undefined;
    return argv[i].includes('=') ? argv[i].slice(name.length + 3) : argv[i + 1];
}
if (argv.includes('--help') || argv.includes('-h')) {
    console.log('usage: node funnel_drops.mjs [--game-id <id>] [--dir funnel-out] [--platform android] [--version 1.4.0] [--min-players 30] [--no-fetch]');
    process.exit(0);
}
const a = {
    gameId: opt('game-id'),
    dir: opt('dir') || 'funnel-out',
    platform: opt('platform'),
    version: opt('version'),
    minPlayers: Number(opt('min-players') ?? 30),
    noFetch: argv.includes('--no-fetch'),
};
if (a.gameId && !/^[A-Za-z0-9_-]+$/.test(a.gameId)) { console.error(`Not a game id: ${a.gameId}`); process.exit(2); }
fs.mkdirSync(a.dir, { recursive: true });

// ---------- helpers
const num = (v) => { if (v === undefined || v === null || String(v).trim() === '') return null; const n = Number(v); return Number.isNaN(n) ? null : n; };
const int = (v) => Math.trunc(num(v) || 0);
const f0 = (x) => x.toFixed(0);
const L = (s, w) => String(s).padEnd(w);
const R = (s, w) => String(s).padStart(w);
const cmpTuple = (x, y) => { for (let i = 0; i < Math.max(x.length, y.length); i++) { if (x[i] === y[i]) continue; if (x[i] === undefined) return -1; if (y[i] === undefined) return 1; return x[i] < y[i] ? -1 : 1; } return 0; };
const vkey = (v) => (v || '0').split('.').map((x) => (/^\d+$/.test(x) ? Number(x) : 0));

function parseCsv(text) {
    const rows = []; let row = [], field = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c;
        } else if (c === '"') quoted = true;
        else if (c === ',') { row.push(field); field = ''; }
        else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(field); rows.push(row); row = []; field = ''; }
        else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    const [head, ...body] = rows.filter((r) => r.length > 1 || r[0] !== '');
    if (!head) return [];
    const keys = head.map((h) => h.replace(/^﻿/, ''));
    return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ''])));
}
const file = (name) => path.join(a.dir, name);
const rowsCsv = (name) => { try { return parseCsv(fs.readFileSync(file(name), 'utf8')); } catch { return []; } };

// ---------- fetch, one report at a time: exports share a small platform-wide limit
function runRundot(args) {
    return new Promise((resolve) => {
        const child = spawn('rundot', args, { timeout: 300_000, stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '';
        child.stdout.on('data', (d) => { out += d; });
        child.stderr.on('data', (d) => { out += d; });
        child.on('error', (e) => resolve({ code: -1, out: String(e.message) }));
        child.on('close', (code, signal) => resolve({ code, out: signal ? `${out}\nstopped by ${signal} (time limit 5 minutes)` : out }));
    });
}
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function fetchReport(query, fmt) {
    const p = file(`${query}.${fmt}`);
    const args = ['analytics', 'export', query, '--format', fmt, '--output', p];
    if (a.gameId) args.push('--game-id', a.gameId);
    fs.rmSync(p, { force: true });
    for (let attempt = 1; ; attempt++) {
        const r = await runRundot(args);
        if (r.code === 0 && fs.existsSync(p)) return null;
        const busy = /EXPORT_BUSY|export limit reached/i.test(r.out);
        if (busy && attempt < 8) { await sleep(5000 * attempt); continue; }
        fs.rmSync(p, { force: true });
        const lines = r.out.trim().split('\n').filter(Boolean);
        return (lines[lines.length - 1] || 'failed').slice(0, 200);
    }
}

const sourceFile = file('source.json');
if (a.noFetch && a.gameId) {
    let cached = null;
    try { cached = JSON.parse(fs.readFileSync(sourceFile, 'utf8')).gameId; } catch { /* no record: reports pulled by hand or by an older version */ }
    if (cached && cached !== a.gameId) { console.error(`${a.dir} holds reports for game ${cached}, not ${a.gameId}. Pull again or use another --dir.`); process.exit(2); }
}
if (!a.noFetch) {
    fs.writeFileSync(sourceFile, JSON.stringify({ gameId: a.gameId ?? null, pulledAt: new Date().toISOString() }));
    console.error(`Pulling ${REPORTS.length} reports${a.gameId ? ` for ${a.gameId}` : ''}, one at a time (up to a minute each)...`);
    for (const [query, fmt] of REPORTS) {
        const err = await fetchReport(query, fmt);
        if (err) console.error(`  could not get ${query}.${fmt}: ${err}`);
    }
}

const problems = []; // [severity, text] for the summary

// ---------- 0. traffic and retention
console.log('\n== 0. TRAFFIC AND RETENTION');
const days = rowsCsv('daily_activity_30d.csv');
if (days.length) {
    // The export leaves out days with no sessions; count them as 0.
    const byDay = new Map(days.map((r) => [r.day, int(r.unique_players)]));
    const through = days[0].activity_through_day || days.map((r) => r.day).sort().at(-1);
    const last = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(`${through}T00:00:00Z`) - (6 - i) * 86_400_000).toISOString().slice(0, 10)).map((d) => byDay.get(d) ?? 0);
    const avg = last.reduce((s, n) => s + n, 0) / last.length;
    console.log(`  players a day, last ${last.length} closed days: ${f0(avg)} on average (${last.join(', ')})`);
    if (avg < 15) {
        console.log('  Low traffic: a new build needs weeks to reach 100 players. Rows from the newest build will be "few";');
        console.log('  most of the funnel below is from older builds. Check the "by build" lines before you call a row current.');
    }
} else console.log('  daily activity not available');
for (const r of rowsCsv('retention_by_platform_30d.csv')) {
    if (a.platform && r.platform !== a.platform) continue;
    const d1n = int(r.d1_cohort_players), d7n = int(r.d7_cohort_players);
    const d1 = num(r.d1_rate_pct), d7 = num(r.d7_rate_pct);
    if (d1n >= 5 && d1 !== null) {
        console.log(`  ${r.platform}: D1 ${f0(d1)}% (${int(r.retained_d1)} of ${d1n})` + (d7 !== null && d7n >= 5 ? `, D7 ${f0(d7)}% (${int(r.retained_d7)} of ${d7n})` : ''));
    }
}

// ---------- 1. player funnel (report version 1: counts per step, platform and build)
let steps = rowsCsv('funnel_steps_30d.csv');
const stepsPulled = fs.existsSync(file('funnel_steps_30d.csv')), stepsInAnyScope = steps.length > 0;
if (a.platform) steps = steps.filter((r) => r.platform === a.platform);
if (a.version) steps = steps.filter((r) => r.game_version === a.version);
const agg = new Map(); // funnel|platform|no|name -> {key, players, sessions}
const perb = new Map(); // funnel|platform|name|build -> players
const K = (...xs) => JSON.stringify(xs);
for (const r of steps) {
    const pk = K(r.funnel_name, r.platform, r.step_name, r.game_version);
    perb.set(pk, (perb.get(pk) || 0) + int(r.unique_players));
    const key = [r.funnel_name, r.platform, int(r.step_number), r.step_name];
    const ak = K(...key);
    const cur = agg.get(ak) || { key, players: 0, sessions: 0 };
    cur.players += int(r.unique_players); cur.sessions += int(r.unique_sessions);
    agg.set(ak, cur);
}
const perbGet = (fn, plat, name, b) => perb.get(K(fn, plat, name, b)) || 0;
console.log('\n== 1. PLAYER FUNNEL (players who did each step, 30 days' + (a.version ? `, version ${a.version}` : ', all versions summed') + ')');
if (!agg.size && !stepsPulled) {
    console.log('  The funnel report could not be pulled (see the errors above). Funnel not checked.');
    problems.push(['NOTE', 'The funnel report could not be pulled, so the funnel was not checked.']);
} else if (!agg.size && stepsInAnyScope) {
    console.log(`  No funnel rows for${a.platform ? ` platform ${a.platform}` : ''}${a.version ? ` version ${a.version}` : ''}; other platforms or builds have rows.`);
} else if (!agg.size) {
    console.log('  No funnel steps recorded. The game does not call RundotGameAPI.analytics.trackFunnelStep,');
    console.log('  or nobody has played. Without steps there is nothing to read: see the rundot-analytics skill.');
    problems.push(['RED', 'No funnel steps are recorded, so load and tutorial loss cannot be seen at all.']);
}
const groups = new Map();
for (const { key: [fn, plat, no, name], players, sessions } of agg.values()) {
    const gk = K(fn, plat);
    if (!groups.has(gk)) groups.set(gk, { fn, plat, lst: [] });
    groups.get(gk).lst.push([no, name, players, sessions]);
}
const maxPlayers = (lst) => Math.max(...lst.map((x) => x[2]));
for (const { fn, plat, lst: raw } of [...groups.values()].sort((x, y) => maxPlayers(y.lst) - maxPlayers(x.lst))) {
    raw.sort(cmpTuple);
    if (maxPlayers(raw) < 5) continue;
    const byno = new Map(), renamed = [];
    for (const x of raw) { // a step number with two names: the step list changed between builds
        const had = byno.get(x[0]);
        if (had) {
            const [keepx, dropx] = x[2] > had[2] ? [x, had] : [had, x];
            byno.set(x[0], keepx); renamed.push(dropx);
        } else byno.set(x[0], x);
    }
    const lst = [...byno.values()].sort(cmpTuple);
    console.log(`\n  funnel "${fn}" on ${plat}`);
    console.log(`  ${L('step', 28)}${R('players', 8)}${R('kept', 8)}${R('of start', 10)}  flag`);
    const start = lst[0][2] || 1;
    let prev = null;
    const repeat = lst[0][3] > lst[0][2] * 1.5 && lst[0][2] >= a.minPlayers;
    lst.forEach(([no, name, players], i) => {
        const keep = prev ? (100 * players) / prev : null;
        let fl = flag(keep, prev || 0);
        if (fl && players < 5 && lst.slice(0, i).some((x) => x[1] === name)) fl = 'old list'; // a step name left over from an older build's list
        if (i === 1 && repeat && (fl === 'RED' || fl === 'WARN')) fl += '*';
        console.log(`  ${L(`${no} ${name}`, 28)}${R(players, 8)}${R(keep !== null ? `${f0(keep)}%` : '', 8)}${R(f0((100 * players) / start), 9)}%  ${fl}`);
        if ((fl.startsWith('RED') || fl.startsWith('WARN')) && !a.version) {
            const pname = lst[i - 1][1];
            const builds = [...new Set([...perb.keys()].map((k) => JSON.parse(k)).filter(([f2, p2, n2, b]) => f2 === fn && p2 === plat && n2 === pname && perbGet(f2, p2, n2, b) > 0).map((x) => x[3]))]
                .sort((x, y) => cmpTuple(vkey(x), vkey(y)));
            if (builds.length > 1) {
                const parts = [...builds].sort((x, y) => perbGet(fn, plat, pname, y) - perbGet(fn, plat, pname, x)).slice(0, 5)
                    .map((b) => `${b} ${perbGet(fn, plat, pname, b)}->${perbGet(fn, plat, name, b)}`);
                console.log(`      by build: ${parts.join(',  ')}`);
                const newest = builds[builds.length - 1];
                if (perbGet(fn, plat, pname, newest) < 0.5 * (prev || 1)) {
                    console.log(`      Most of this row is from builds older than ${newest} (${perbGet(fn, plat, pname, newest)} players there). It may already be fixed: read the newest build alone if it has enough players.`);
                }
            }
        }
        if ((fl.startsWith('RED') || fl.startsWith('WARN')) && !fl.endsWith('*')) problems.push([fl, `${fn}/${plat}: ${lst[i - 1][1]} -> ${name} keeps ${f0(keep)}% (${prev} -> ${players} players).`]);
        if (fl === 'ORDER?') problems.push(['NOTE', `${fn}/${plat}: more players at "${name}" than at the step before. Steps can be done out of order, or the earlier step is not sent on every path.`]);
        prev = players;
    });
    for (const [no, name, players] of renamed) console.log(`    (step ${no} also has the name "${name}", ${players} players: the step list changed between builds. Compare by name.)`);
    if (repeat) {
        console.log(`  * Step 1 was sent ${lst[0][3]} times by ${lst[0][2]} players: it fires on every launch, so returning`);
        console.log('    players sit at step 1 with no way to do step 2 again. The first drop is overstated.');
        console.log('    Send funnel steps only once per player (trackFunnelStepOnce in the rundot-analytics skill), or judge this funnel from step 2 on.');
        problems.push(['NOTE', `${fn}/${plat}: step 1 fires on every launch (${lst[0][3]} sessions, ${lst[0][2]} players). The first drop is not a real loss until that is fixed.`]);
    }
    if (!a.version && new Set(steps.filter((r) => r.platform === plat).map((r) => r.game_version)).size > 1) {
        console.log('    (several builds summed: a player on two builds counts twice. --version <build> shows one build, but a step is');
        console.log('     counted on the build the player was on when they did it, so later builds also hold players who started earlier.');
        console.log('     These reports cannot group players by the build they started on.)');
    }
}
function flag(keep, prev) {
    if (keep === null) return '';
    if (prev < a.minPlayers) return 'few';
    if (keep > 103) return 'ORDER?';
    if (keep < RED) return 'RED';
    if (keep < WARN) return 'WARN';
    return '';
}

// ---------- 2. ordered transitions (report version 2)
let transitions = null;
try { transitions = JSON.parse(fs.readFileSync(file('funnel_steps_30d.json'), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') transitions = { rows: [] }; }
if (transitions) {
    const tr = (transitions.rows || []).filter((r) => r.step_conversion_pct !== null && r.step_conversion_pct !== undefined && (!a.platform || r.platform === a.platform));
    if (tr.length) {
        console.log('\n== 2. ORDERED TRANSITIONS (same host session: did step N, then step N+1)');
        console.log('  CROSS-CHECK ONLY, not a measure of loss. It counts a next step in the SAME session, so steps a player');
        console.log('  reaches later read low. Useful only for steps seconds apart: a low row there is a real stop.');
        console.log(`  ${L('funnel/platform', 22)}${L('from -> to', 40)}${R('sessions', 9)}${R('went on', 9)}`);
        tr.sort((x, y) => cmpTuple([x.funnel_name, x.platform, Number(x.step_number)], [y.funnel_name, y.platform, Number(y.step_number)]));
        for (const r of tr) {
            const prevSessions = int(r.previous_step_sessions);
            if (prevSessions < 5) continue;
            console.log(`  ${L(`${r.funnel_name}/${r.platform}`, 22)}${L(`${r.previous_step_name} -> ${r.step_name}`.slice(0, 38), 40)}${R(prevSessions, 9)}${R(f0(Number(r.step_conversion_pct)), 8)}%`);
        }
    }
}

// ---------- 3 + 4. load time, load completion, frame rate
let ev = rowsCsv('custom_event_metrics_30d.csv');
if (a.platform) ev = ev.filter((r) => r.platform === a.platform);
if (a.version) ev = ev.filter((r) => r.game_version === a.version);
const best = new Map(); // platform|version -> most players on any event
for (const r of ev) { const k = K(r.platform, r.game_version); best.set(k, Math.max(best.get(k) || 0, int(r.unique_players))); }
const platVer = new Map(); // platform -> the build with the most players
for (const [k, n] of best) {
    const [plat, ver] = JSON.parse(k);
    if (!platVer.has(plat) || n > best.get(K(plat, platVer.get(plat)))) platVer.set(plat, ver);
}
const newestVer = new Map();
for (const k of best.keys()) {
    const [plat, ver] = JSON.parse(k);
    if (!newestVer.has(plat) || cmpTuple(vkey(ver), vkey(newestVer.get(plat))) > 0) newestVer.set(plat, ver);
}
const shownBuild = (r) => [platVer.get(r.platform), newestVer.get(r.platform)].includes(r.game_version);
console.log('\n== 3. LOAD');
const top = Object.fromEntries(rowsCsv('top_custom_events_30d.csv').map((r) => [r.game_event_type, int(r.unique_players)]));
const pick = (names) => names.find((e) => top[e]);
let anyLoad = false;
const have = [...LOAD_START, 'first_open', ...LOAD_READY, ...FIRST_INPUT].filter((e) => top[e]);
if (have.length) {
    anyLoad = true;
    console.log('  players, all platforms and builds, 30 days:  ' + have.map((e) => `${e} ${top[e]}`).join('  '));
    const [s, rd, inp] = [pick(LOAD_START), pick(LOAD_READY), pick(FIRST_INPUT)];
    for (const [x, y] of [[s, rd], [rd, inp], [s, inp]]) {
        if (x && y && top[x] >= a.minPlayers) {
            const keep = (100 * top[y]) / top[x];
            const fl = keep < 85 ? 'RED' : keep < 93 ? 'WARN' : '';
            console.log(`    ${y} is ${f0(keep)}% of ${x}  ${fl}`);
            if (fl) problems.push([fl, `load: only ${f0(keep)}% of players at ${x} reach ${y} (${top[x]} -> ${top[y]}).`]);
        }
    }
}
const missing = [LOAD_START, LOAD_READY, FIRST_INPUT].filter((names) => !pick(names)).map((names) => names[0]);
if (Object.keys(top).length && missing.length) {
    console.log(`  not in the report: ${missing.join(', ')}. The report lists the 25 most frequent events only, so ABSENT DOES NOT MEAN`);
    console.log('  NOT SENT. Search the game code for these names (or the older launch_start / boot_ok / first_input) before you say they are missing.');
    const s = pick(LOAD_START);
    if (s) {
        const later = Object.entries(top).filter(([e, n]) => e !== s && n <= top[s]).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? 1 : -1)).slice(0, 3);
        if (later.length) console.log('  stand-in for load completion, players by event:  ' + later.map(([e, n]) => `${e} ${n} (${f0((100 * n) / top[s])}% of ${s})`).join('  '));
    }
}
for (const r of ev) {
    if (!shownBuild(r)) continue;
    const evName = String(r.game_event_type).toLowerCase(), param = String(r.param_name).toLowerCase();
    if (!LOAD_TIME_EVENTS.includes(evName)) continue;
    const scale = MS_PARAMS.includes(param) ? 1 : SEC_PARAMS.includes(param) ? 1000 : null;
    if (scale === null) continue;
    anyLoad = true;
    const p50 = (num(r.p50) ?? 0) * scale, p90 = (num(r.p90) ?? 0) * scale;
    const fl = int(r.unique_players) < a.minPlayers ? 'few' : p50 > 5000 ? 'RED' : p50 > 3000 || p90 > 8000 ? 'WARN' : '';
    console.log(`  ${r.platform} ${r.game_version}: ${r.game_event_type}.${r.param_name}  p50 ${f0(p50)} ms  p90 ${f0(p90)} ms  (${r.unique_players} players)  ${fl}`);
    if (fl && fl !== 'few') problems.push([fl, `load/${r.platform} ${r.game_version}: ${r.game_event_type} takes p50 ${f0(p50)} ms, p90 ${f0(p90)} ms.`]);
}
if (!anyLoad) {
    console.log('  No load events in the reports (load_started, load_finished with a duration, first_tap).');
    console.log('  The reports list the 25 most frequent events only. Search the code: if the game does not send them,');
    console.log('  players lost on the loading screen are invisible (the boot triad in the rundot-analytics skill).');
    problems.push(['NOTE', 'No load events in the reports. Check the code before you call them missing (the report is capped at 25 events).']);
} else console.log(`  (Builds shown: the one with the most players and the newest, when the export has a load time for them. "few": under ${a.minPlayers} players, not judged.)\n  A player who quits on the loading screen sends ${pick(LOAD_START) || LOAD_START[0]} but no ${pick(LOAD_READY) || LOAD_READY[0]}. Times are only from players who finished.`);

console.log('\n== 4. FRAME RATE (host heartbeat) AND ERRORS');
for (const r of ev) {
    if (r.game_event_type === 'game_heartbeat' && r.param_name === 'fps' && shownBuild(r)) {
        const p50 = num(r.p50) || 0;
        const fl = int(r.unique_players) < a.minPlayers ? 'few' : p50 < 30 ? 'RED' : p50 < 45 ? 'WARN' : '';
        console.log(`  ${r.platform} ${r.game_version}: median heartbeat ${f0(p50)} fps over ${r.unique_players} players  ${fl}`);
        if (fl && fl !== 'few') problems.push([fl, `frame rate/${r.platform} ${r.game_version}: median heartbeat is ${f0(p50)} fps.`]);
    }
}
console.log('  (Shown: the build with the most players and the newest build. Phones with 90 or 120 Hz screens read above 60.)');
console.log('  The export has no low percentiles. A median near 60 can hide a third of phones under 45 fps, and slow');
console.log('  phones quit before they send many heartbeats. Send fps on your step events to see it per step (references/funnel-read.md).');
const errs = rowsCsv('error_signatures_7d.csv');
if (errs.length) {
    const cnt = ['affected_players', 'unique_players', 'players', 'error_count', 'event_count', 'occurrences', 'count'].find((c) => c in errs[0]);
    const msg = ['normalized_signature', 'normalized_message', 'error_message', 'message', 'signature'].find((c) => c in errs[0]);
    if (cnt) errs.sort((x, y) => (num(y[cnt]) || 0) - (num(x[cnt]) || 0));
    console.log(`  top errors, last 7 days (${cnt || 'rows'}):`);
    for (const r of errs.slice(0, 5)) console.log(`    ${R(cnt ? r[cnt] : '', 6)}  ${String((msg && r[msg]) || JSON.stringify(r)).slice(0, 110)}`);
} else console.log(fs.existsSync(file('error_signatures_7d.csv')) ? '  No error rows in the last 7 days.' : '  The error report could not be pulled.');

// ---------- summary
console.log('\n== SUMMARY');
const sev = { RED: 0, WARN: 1, NOTE: 2 };
problems.sort((x, y) => (sev[x[0]] ?? 3) - (sev[y[0]] ?? 3));
if (!problems.length) console.log('  No big drop found in what is measured. That is not the same as "no problem": check what is NOT measured above.');
for (const [s, t] of problems) console.log(`  [${s}] ${t}`);
console.log('\n  Before you report a drop: check the step is sent when the player DOES the thing (not on a later claim),');
console.log('  that it cannot be skipped, and split by platform. Then play that step on a phone.');
process.exitCode = problems.some((p) => p[0] === 'RED') ? 1 : 0;
