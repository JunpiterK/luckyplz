// Run with Node 22+ from any directory. Only the loopback relay receives traffic.
// Each guest has its own JS realm, WebSocket, signing keys and session storage.
// BINGO_PEOPLE selects the cohort. BINGO_OBSERVE_SECONDS adds a steady 5-second draw cadence.
// BINGO_NETWORK=lossy adds 60–160 ms latency and 0.5% loss per delivery.
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import fs from 'node:fs';
import { once } from 'node:events';
import net from 'node:net';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, startRelay } from './relay.mjs';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const capacity = Number(process.env.BINGO_PEOPLE || 100);
assert.ok(Number.isInteger(capacity) && capacity >= 3 && capacity <= 100);
const sources = ['scripts/mp/shim.js', 'public/js/lpGames.js', 'public/js/lpRoomsCore.js', 'public/js/lpFair.js']
    .map(file => new vm.Script(fs.readFileSync(path.join(ROOT, file), 'utf8'), { filename: file }));

function storage() {
    const values = new Map();
    return {
        getItem: k => values.get(k) ?? null,
        setItem: (k, v) => values.set(k, String(v)),
        removeItem: k => values.delete(k),
        key: i => [...values.keys()][i],
        get length() { return values.size; }
    };
}

function device(base, name, localStorage = storage(), sessionStorage = storage()) {
    const timers = new Set(), sockets = new Set();
    const listeners = new EventTarget();
    const realm = vm.createContext({
        console, crypto: webcrypto, URL, URLSearchParams, performance, atob, btoa, Uint8Array, ArrayBuffer,
        TextEncoder, TextDecoder, structuredClone, localStorage, sessionStorage, __mpLabel: name,
        location: new URL('/games/bingo/', base), navigator: { onLine: true },
        addEventListener: listeners.addEventListener.bind(listeners),
        removeEventListener: listeners.removeEventListener.bind(listeners),
        setTimeout(fn, ms) {
            const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
            timers.add(id); return id;
        },
        setInterval(fn, ms) { const id = setInterval(fn, ms); timers.add(id); return id; },
        clearTimeout(id) { clearTimeout(id); timers.delete(id); },
        clearInterval(id) { clearInterval(id); timers.delete(id); },
        WebSocket: class extends WebSocket {
            constructor(url) { super(url); sockets.add(this); }
        }
    });
    realm.window = realm;
    sources.forEach(script => script.runInContext(realm));
    realm.LpRooms.adapter({ gameId: 'bingo', kind: 'draw', max: capacity, delta: true, seats: null, migratable: false });
    realm.LpRooms.config({ origin: base, autoNav: false });
    realm.LpRooms.profile.set({ nick: name });
    return {
        rooms: realm.LpRooms, fair: realm.LpFair, localStorage, sessionStorage,
        close() {
            timers.forEach(clearTimeout);
            for (const ws of sockets) { ws.onclose = null; ws.close(); }
        }
    };
}

async function until(check, description, timeout = 20000) {
    const end = Date.now() + timeout;
    do { if (check()) return; await sleep(100); } while (Date.now() < end);
    throw Error('Timed out: ' + description);
}

const portProbe = net.createServer();
portProbe.listen(0, '127.0.0.1');
await once(portProbe, 'listening');
const port = portProbe.address().port;
await new Promise(resolve => portProbe.close(resolve));
const relay = await startRelay({ port });
const lossy = process.env.BINGO_NETWORK === 'lossy';
if (lossy) relay.setFault({ lat: [60, 160], loss: 0.005 });
const traffic = [];
let previous = 0;
relay.tap.push((topic, event, packet) => {
    const total = relay.stats.sends + relay.stats.recvs;
    traffic.push({ time: Date.now(), weight: total - previous, event: event + ':' + packet?.e });
    previous = total;
});
function metrics(from, to = Date.now()) {
    const points = traffic.filter(p => from <= p.time && p.time <= to);
    function peak(ms) {
        let left = 0, sum = 0, max = 0;
        points.forEach(p => {
            sum += p.weight;
            while (points[left].time <= p.time - ms) sum -= points[left++].weight;
            max = Math.max(max, sum);
        });
        return max;
    }
    const events = {};
    for (const p of points) events[p.event] = (events[p.event] || 0) + p.weight;
    return { seconds: (to - from) / 1000, events, transmissions: points.reduce((n, p) => n + p.weight, 0),
        peak1s: peak(1000), peak60s: peak(60000) };
}
const devices = [];
function add(name, previous) {
    const d = device(relay.base, name, previous?.localStorage, previous?.sessionStorage);
    devices.push(d);
    return d;
}
try {
    const host = add('Host');
    const room = await host.rooms.create({ gameId: 'bingo', max: capacity });
    console.log('Created room, launching simultaneous join requests:', capacity - 1);
    const invite = room.inviteUrl();
    const guests = Array.from({ length: capacity - 1 }, (_, i) => add('Guest' + (i + 1)));
    const start = Date.now();
    const joins = await Promise.allSettled(guests.map((d, i) =>
        d.rooms.join(d.rooms.parseInvite(i % 2 ? invite : host.rooms.util.fmtCode(room.code)))));
    const errors = joins.filter(j => j.status === 'rejected').map(j => j.reason?.reason || j.reason?.message);
    console.log('Join burst', { joined: guests.length - errors.length, ...metrics(start), errors: [...new Set(errors)] });
    assert.deepEqual(errors, []);
    assert.equal(new Set(room.roster().map(m => m.p)).size, capacity);
    await until(() => guests.every(d => d.rooms.current()?.roster().length === capacity), 'all rosters converge');
    const stranger = add('Overflow');
    await assert.rejects(stranger.rooms.join({ code: room.code }), error => error.reason === 'full');

    const fairStart = Date.now();
    const chain = await host.fair.chain.create(room, 75);
    const params = { g: 'bingo', s0: chain.s0, size: 5, max: 75, mode: 'manual', iv: 5, wl: 1, tw: 1,
        pl: room.roster().map(m => ({ p: m.p, n: m.n })) };
    const draw = await host.fair.draw(room, { params });
    room.setState(s => { s.game = { run: { id: draw.round, cert: draw.cert, cs: [], w: [], end: 0, ab: 0 }, view: 'game' }; });
    await until(() => guests.every(d => d.rooms.current().state().game?.run?.id === draw.round), 'all round certificates arrive');
    console.log('Round start', { ...metrics(fairStart), contributors: draw.cert.L.length });
    assert.equal(draw.cert.params.pl.length, capacity);
    if (!lossy) assert.equal(draw.cert.L.length, guests.length, 'every online guest contributes to the draw');
    const verified = await guests[0].fair.cert.verify(guests[0].rooms.current().state().game.run.cert);
    assert.equal(verified.ok, true, verified.why);
    const measurement = Number(process.env.BINGO_OBSERVE_SECONDS || 0);
    if (measurement > 0) {
        const first = Date.now(), ticks = Math.ceil(measurement / 5);
        for (let n = 1; n <= ticks; n++) {
            await sleep(5000);
            const secret = host.fair.chain.reveal(n);
            room.setState(s => { s.game.run.cs.push(secret); });
        }
        await until(() => guests.every(d => d.rooms.current().state().game?.run?.cs.length === ticks), 'all called numbers arrive');
        console.log('Steady game (5 s draw interval)', metrics(first));
    }

    // A shared outage takes up to twenty guests offline. Keep one observer online.
    const original = guests[0], guest = original.rooms.current(), pid = guest.me.pid;
    const disconnected = guests.slice(0, Math.min(20, guests.length - 1));
    const observer = guests.at(-1).rooms.current(), previousCalls = room.state().game.run.cs.length;
    disconnected.forEach((d, i) => relay.partition('Guest' + (i + 1)));
    for (let missed = 1; missed <= 3; missed++) {
        const next = previousCalls + missed, reveal = host.fair.chain.reveal(next);
        room.setState(s => { s.game.run.cs.push(reveal); });
        await until(() => observer.state().game.run.cs.length === next, 'observer receives call ' + missed);
    }
    assert.ok(disconnected.every(d => d.rooms.current().state().game.run.cs.length === previousCalls));
    const reconnectStart = Date.now();
    disconnected.forEach((d, i) => { const name = 'Guest' + (i + 1); relay.partition(name, false); relay.kill(name); });
    await until(() => disconnected.every(d => d.rooms.current().state().game.run.cs.length === previousCalls + 3),
        'all disconnected guests replay three missed calls', 60000);
    for (const d of disconnected) assert.deepEqual([...d.rooms.current().state().game.run.cs], [...room.state().game.run.cs]);
    console.log('Recovered sockets', { guests:disconnected.length, ...metrics(reconnectStart) });
    assert.equal(guest.me.pid, pid);
    assert.deepEqual([...guest.state().game.run.cs], [...room.state().game.run.cs]);

    // The caller can lock new admissions. An existing device still owns its place.
    room.setPin(true, '2847');
    room.lock(true);
    // A page crash preserves browser storage. Rejoin by code while capacity is exhausted.
    original.close();
    const replacement = add('Guest1', original);
    const restored = await replacement.rooms.join({ code: room.code });
    assert.equal(restored.me.pid, pid);
    assert.equal(restored.state().game.run.cert.rsig, draw.cert.rsig);
    assert.deepEqual([...restored.state().game.run.cs], [...room.state().game.run.cs]);
    assert.equal(room.roster().length, capacity);
    assert.equal(room.roster().filter(m => m.p === pid).length, 1);
    await restored.leave();
    await until(() => room.roster().length === capacity - 1 && !room.roster().some(m => m.p === pid),
        'explicit departure releases exactly the reserved seat');
    room.lock(false);
    room.setPin(false);
    let admitted;
    try {
        admitted = await stranger.rooms.join({ code: room.code });
    } catch (error) {
        console.error('Replacement admission failed', { reason:error.reason, roster:room.roster().map(m => m.n),
            left:restored._left, memberReturned:room.roster().some(m => m.p === pid) });
        throw error;
    }
    assert.ok(room.roster().some(m => m.p === admitted.me.pid));
    assert.equal(room.roster().length, capacity);
    console.log('PASS ' + capacity + ' members, excess admission refused, socket recovery and full-room reentry.',
        { droppedDeliveries: relay.stats.drops, ...metrics(start) });
} finally {
    devices.forEach(d => d.close());
    await relay.stop();
}
