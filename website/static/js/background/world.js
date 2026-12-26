import { CONFIG } from './config.js';
import { createRng } from './rng.js';
import { DIRS, inBounds } from './grid.js';

function neighbor(i, j, dir) {
    const d = DIRS[dir];
    return { i: i + d.di, j: j + d.dj };
}

function directionTo(di, dj) {
    if (di === 1 && dj === 0) return 0;
    if (di === 0 && dj === 1) return 1;
    if (di === -1 && dj === 0) return 2;
    if (di === 0 && dj === -1) return 3;
    return -1;
}

function distance(a, b) {
    return Math.abs(a.i - b.i) + Math.abs(a.j - b.j);
}

function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
}

function isInt(value) {
    return isFiniteNumber(value) && Math.floor(value) === value;
}

function clamp(value, lo, hi) {
    return value < lo ? lo : (value > hi ? hi : value);
}

// Normalized position (u, v in [-1, 1]) back to an integer cell inside bounds.
function cellFromNormalized(u, v, bounds) {
    let a = Math.round(clamp(u, -1, 1) * bounds.a);
    let b = Math.round(clamp(v, -1, 1) * bounds.b);
    a = clamp(a, -bounds.a, bounds.a);
    b = clamp(b, -bounds.b, bounds.b);

    if ((a ^ b) & 1) {
        if (b < bounds.b) b += 1;
        else if (b > -bounds.b) b -= 1;
        else if (a < bounds.a) a += 1;
        else a -= 1;
    }
    return { i: (a + b) / 2, j: (b - a) / 2 };
}

// Deterministic, persistable little crowd of players walking on an isometric floor.
export class World {
    constructor(seed, bounds) {
        this.seed = seed >>> 0;
        this.rng = createRng(this.seed);
        this.acc = 0;
        this.bounds = { a: bounds ? bounds.a : 3, b: bounds ? bounds.b : 3 };
        this.agents = [];
        this.activeCount = 0;
        this.spawn();
    }

    // Store the position as normalized coordinates relative to the current bounds.
    syncNormalized(agent) {
        agent.na = (agent.i - agent.j) / this.bounds.a;
        agent.nb = (agent.i + agent.j) / this.bounds.b;
    }

    spawn() {
        const used = new Set();
        const { a: A, b: B } = this.bounds;

        for (let id = 0; id < CONFIG.agentCount; id++) {
            let cell = null;
            for (let tries = 0; tries < 400; tries++) {
                let a = this.rng.int(2 * A + 1) - A;
                let b = this.rng.int(2 * B + 1) - B;
                if ((a ^ b) & 1) b = b < B ? b + 1 : b - 1;
                if (Math.abs(b) > B) continue;
                const i = (a + b) / 2;
                const j = (b - a) / 2;
                const key = i + ',' + j;
                if (used.has(key)) continue;
                used.add(key);
                cell = { i, j };
                break;
            }
            if (!cell) cell = { i: 0, j: 0 };

            this.agents.push({
                id,
                colorIdx: id,
                i: cell.i,
                j: cell.j,
                ti: cell.i,
                tj: cell.j,
                moving: false,
                p: 0,
                state: 'idle',
                heading: this.rng.int(4),
                idleLeft: 0.3 + this.rng.next() * 2.6,
                path: [],
                targetId: -1,
                seekSteps: 0,
                na: 0,
                nb: 0
            });
        }

        for (const agent of this.agents) this.syncNormalized(agent);
        this.activeCount = this.agents.length;
    }

    setBounds(bounds) {
        this.bounds = { a: bounds.a, b: bounds.b };

        // Map every player proportionally onto the new bounds using its normalized
        // position, so a resize keeps the layout spread out instead of piling up.
        for (const agent of this.agents) {
            this.placeFromNormalized(agent);
        }
        this.separateActive();
    }

    setActiveCount(count) {
        const next = Math.max(1, Math.min(this.agents.length, count));
        if (next === this.activeCount) return;
        this.activeCount = next;

        for (let index = 0; index < next; index++) {
            this.placeFromNormalized(this.agents[index]);
        }
        this.separateActive();
    }

    placeFromNormalized(agent) {
        const cell = cellFromNormalized(agent.na, agent.nb, this.bounds);
        agent.i = cell.i;
        agent.j = cell.j;
        agent.ti = cell.i;
        agent.tj = cell.j;
        agent.moving = false;
        agent.p = 0;
        agent.path = [];
        agent.targetId = -1;
        agent.state = 'idle';
    }

    // Keep active agents on distinct in-bounds cells after a resize or activation.
    separateActive() {
        const used = new Set();
        for (let index = 0; index < this.activeCount; index++) {
            const agent = this.agents[index];
            const key = agent.i + ',' + agent.j;
            if (used.has(key)) {
                const spot = this.findFreeCell(agent.i, agent.j, used);
                if (spot) {
                    agent.i = spot.i;
                    agent.j = spot.j;
                    agent.ti = spot.i;
                    agent.tj = spot.j;
                    agent.moving = false;
                    agent.p = 0;
                }
                used.add(agent.i + ',' + agent.j);
            } else {
                used.add(key);
            }
        }
    }

    findFreeCell(i, j, used) {
        const maxRadius = Math.max(this.bounds.a, this.bounds.b) * 2;
        for (let radius = 1; radius <= maxRadius; radius++) {
            for (let di = -radius; di <= radius; di++) {
                for (let dj = -radius; dj <= radius; dj++) {
                    if (Math.max(Math.abs(di), Math.abs(dj)) !== radius) continue;
                    const ni = i + di;
                    const nj = j + dj;
                    if (!inBounds(ni, nj, this.bounds)) continue;
                    if (used.has(ni + ',' + nj)) continue;
                    return { i: ni, j: nj };
                }
            }
        }
        return null;
    }

    isFree(i, j, self) {
        for (let index = 0; index < this.activeCount; index++) {
            const other = this.agents[index];
            if (other === self) continue;
            if (other.i === i && other.j === j) return false;
            if (other.moving && other.ti === i && other.tj === j) return false;
        }
        return true;
    }

    startMove(agent, dir) {
        if (dir < 0 || dir > 3) return false;
        const next = neighbor(agent.i, agent.j, dir);
        if (!inBounds(next.i, next.j, this.bounds)) return false;
        if (!this.isFree(next.i, next.j, agent)) return false;

        agent.ti = next.i;
        agent.tj = next.j;
        agent.p = 0;
        agent.moving = true;
        agent.heading = dir;
        return true;
    }

    randomIdle() {
        if (this.rng.next() < CONFIG.idleLongChance) {
            return CONFIG.idleLongMin + this.rng.next() * (CONFIG.idleLongMax - CONFIG.idleLongMin);
        }
        return CONFIG.idleMin + this.rng.next() * (CONFIG.idleMax - CONFIG.idleMin);
    }

    chatIdle() {
        return CONFIG.chatMin + this.rng.next() * (CONFIG.chatMax - CONFIG.chatMin);
    }

    pickTarget(agent) {
        const wantsNearest = this.rng.next() < 0.7;
        let nearest = null;
        let nearestDistance = Infinity;
        let count = 0;

        for (const other of this.agents) {
            if (other === agent) continue;
            const d = distance(agent, other);
            if (d < 2 || d > CONFIG.seekMaxDistance) continue;
            count++;
            if (d < nearestDistance || (d === nearestDistance && other.id < nearest.id)) {
                nearest = other;
                nearestDistance = d;
            }
        }
        if (!count) return null;
        if (wantsNearest) return nearest;

        let pick = this.rng.int(count);
        for (const other of this.agents) {
            if (other === agent) continue;
            const d = distance(agent, other);
            if (d < 2 || d > CONFIG.seekMaxDistance) continue;
            if (pick === 0) return other;
            pick--;
        }
        return nearest;
    }

    // Greedy axis-aligned step toward a target: always moves along one of the 4 axes.
    seekStep(agent, target) {
        const di = target.i - agent.i;
        const dj = target.j - agent.j;
        if (di === 0 && dj === 0) return false;

        const candidates = [];
        if (Math.abs(di) >= Math.abs(dj)) {
            if (di !== 0) candidates.push(directionTo(Math.sign(di), 0));
            if (dj !== 0) candidates.push(directionTo(0, Math.sign(dj)));
        } else {
            if (dj !== 0) candidates.push(directionTo(0, Math.sign(dj)));
            if (di !== 0) candidates.push(directionTo(Math.sign(di), 0));
        }
        for (let d = 0; d < 4; d++) {
            if (!candidates.includes(d)) candidates.push(d);
        }

        for (const dir of candidates) {
            if (this.startMove(agent, dir)) return true;
        }
        return false;
    }

    decide(agent) {
        // Sometimes head toward another player.
        if (this.rng.next() < CONFIG.seekChance) {
            const target = this.pickTarget(agent);
            if (target) {
                agent.state = 'seek';
                agent.targetId = target.id;
                agent.seekSteps = 0;
                if (this.seekStep(agent, target)) return;
                agent.state = 'idle';
                agent.targetId = -1;
                agent.idleLeft = 0.6;
                return;
            }
        }

        // Otherwise walk a short straight-ish corridor in a coherent heading.
        let dir = agent.heading;
        const roll = this.rng.next();
        if (roll < CONFIG.reverseChance) {
            dir = (dir + 2) % 4;
        } else if (roll < CONFIG.reverseChance + 0.34) {
            dir = (dir + (this.rng.next() < 0.5 ? 1 : 3)) % 4;
        }

        if (!this.startMove(agent, dir)) {
            let moved = false;
            for (const alt of [(dir + 1) % 4, (dir + 3) % 4, (dir + 2) % 4]) {
                if (this.startMove(agent, alt)) {
                    moved = true;
                    break;
                }
            }
            if (!moved) {
                agent.idleLeft = 0.5 + this.rng.next() * 0.7;
                return;
            }
        }

        agent.state = 'walk';
        agent.targetId = -1;
        agent.path = [];

        const cells = CONFIG.walkMinCells + this.rng.int(CONFIG.walkMaxCells - CONFIG.walkMinCells + 1);
        let last = agent.heading;
        for (let step = 1; step < cells; step++) {
            let nextDir = last;
            if (this.rng.next() < CONFIG.turnChance) {
                nextDir = (last + (this.rng.next() < 0.5 ? 1 : 3)) % 4;
            }
            agent.path.push(nextDir);
            last = nextDir;
        }
    }

    onArrive(agent) {
        if (agent.state === 'walk') {
            while (agent.path.length) {
                const dir = agent.path.shift();
                if (this.startMove(agent, dir)) return;
            }
            agent.state = 'idle';
            agent.idleLeft = this.randomIdle();
            return;
        }

        if (agent.state === 'seek') {
            const target = this.agents[agent.targetId];
            if (!target || target === agent || distance(agent, target) <= 1) {
                agent.targetId = -1;
                agent.state = 'idle';
                if (target && target !== agent) {
                    const d = directionTo(target.i - agent.i, target.j - agent.j);
                    if (d >= 0) agent.heading = d;
                    agent.idleLeft = this.chatIdle();
                } else {
                    agent.idleLeft = this.randomIdle();
                }
                return;
            }
            agent.seekSteps++;
            if (agent.seekSteps > CONFIG.seekMaxCells) {
                agent.targetId = -1;
                agent.state = 'idle';
                agent.seekSteps = 0;
                agent.idleLeft = this.randomIdle();
                return;
            }
            if (!this.seekStep(agent, target)) {
                agent.targetId = -1;
                agent.state = 'idle';
                agent.seekSteps = 0;
                agent.idleLeft = 0.5 + this.rng.next() * 0.8;
            }
            return;
        }

        agent.state = 'idle';
        agent.idleLeft = this.randomIdle();
    }

    stepAgent(agent, dt) {
        if (agent.moving) {
            agent.p += dt * CONFIG.moveSpeed;
            if (agent.p >= 1) {
                agent.i = agent.ti;
                agent.j = agent.tj;
                agent.p = 0;
                agent.moving = false;
                this.syncNormalized(agent);
                this.onArrive(agent);
            }
            return;
        }

        agent.idleLeft -= dt;
        if (agent.idleLeft <= 0) this.decide(agent);
    }

    step(dt) {
        for (let index = 0; index < this.activeCount; index++) {
            this.stepAgent(this.agents[index], dt);
        }
    }

    update(dt) {
        this.acc += dt;
        while (this.acc >= CONFIG.tickSeconds) {
            this.acc -= CONFIG.tickSeconds;
            this.step(CONFIG.tickSeconds);
        }
    }

    advanceSeconds(seconds) {
        let ticks = Math.floor(Math.max(0, seconds) / CONFIG.tickSeconds);
        ticks = Math.min(ticks, CONFIG.maxCatchUpTicks);
        for (let t = 0; t < ticks; t++) this.step(CONFIG.tickSeconds);
        this.acc = 0;
        return ticks;
    }

    // Smooth 0..1 progress between the two cells for rendering between ticks.
    visualProgress(agent) {
        if (!agent.moving) return 0;
        const p = agent.p + this.acc * CONFIG.moveSpeed;
        return Math.min(0.999, p);
    }

    toJSON() {
        return {
            seed: this.seed,
            rng: this.rng.getState(),
            bounds: { a: this.bounds.a, b: this.bounds.b },
            agents: this.agents.map(agent => ({
                id: agent.id,
                i: agent.i,
                j: agent.j,
                ti: agent.ti,
                tj: agent.tj,
                mv: agent.moving ? 1 : 0,
                p: agent.p,
                st: agent.state,
                h: agent.heading,
                idle: agent.idleLeft,
                path: agent.path,
                tgt: agent.targetId,
                sk: agent.seekSteps || 0,
                na: agent.na,
                nb: agent.nb
            }))
        };
    }

    static fromJSON(data) {
        if (!data || !Array.isArray(data.agents) || data.agents.length !== CONFIG.agentCount) return null;
        if (!isFiniteNumber(data.seed) || !isFiniteNumber(data.rng)) return null;

        const states = ['idle', 'walk', 'seek'];
        const agents = [];

        for (let index = 0; index < data.agents.length; index++) {
            const agent = data.agents[index];
            if (!agent || typeof agent !== 'object') return null;
            if (!isInt(agent.i) || !isInt(agent.j) || !isInt(agent.ti) || !isInt(agent.tj)) return null;
            if (!states.includes(agent.st)) return null;
            if (!isInt(agent.h) || agent.h < 0 || agent.h > 3) return null;
            if (!isFiniteNumber(agent.p) || agent.p < 0) return null;
            if (!isFiniteNumber(agent.idle)) return null;
            if (typeof agent.mv !== 'boolean' && agent.mv !== 0 && agent.mv !== 1) return null;
            if (!Array.isArray(agent.path) || !agent.path.every(dir => isInt(dir) && dir >= 0 && dir <= 3)) return null;
            if (!isInt(agent.tgt) || agent.tgt < -1 || agent.tgt >= data.agents.length) return null;
            if (!isInt(agent.sk) || agent.sk < 0) return null;
            if (!isFiniteNumber(agent.na) || !isFiniteNumber(agent.nb)) return null;

            agents.push({
                id: index,
                colorIdx: index,
                i: agent.i,
                j: agent.j,
                ti: agent.ti,
                tj: agent.tj,
                moving: !!agent.mv,
                p: agent.p,
                state: agent.st,
                heading: agent.h,
                idleLeft: agent.idle,
                path: agent.path.slice(),
                targetId: agent.tgt,
                seekSteps: agent.sk,
                na: agent.na,
                nb: agent.nb
            });
        }

        const world = Object.create(World.prototype);
        world.seed = data.seed >>> 0;
        world.rng = createRng(world.seed);
        world.rng.setState(data.rng >>> 0);
        world.acc = 0;

        const bounds = data.bounds && isInt(data.bounds.a) && isInt(data.bounds.b) && data.bounds.a > 0 && data.bounds.b > 0
            ? { a: data.bounds.a, b: data.bounds.b }
            : { a: 3, b: 3 };
        world.bounds = { a: bounds.a, b: bounds.b };
        world.agents = agents;
        world.activeCount = agents.length;

        return world;
    }
}
