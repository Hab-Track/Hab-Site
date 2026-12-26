export const CONFIG = {
    storageKey: 'hab-bg-sim',
    version: 6,

    // Fixed seed: the world is always the same layout and initial cast.
    seed: 0x1337BEEF,

    // Pool of players; only a subset is active depending on the viewport area.
    agentCount: 24,
    agentArea: 45000, // one active player per ~45000 px²
    minActiveAgents: 6,

    // Simulation runs on a fixed 10 Hz step; rendering interpolates between steps.
    tickSeconds: 0.1,
    maxCatchUpTicks: 18000, // 30 minutes of "offline" progression at most

    // Agent movement: one cell at a time, ~2 cells per second.
    moveSpeed: 2.15,

    // Lit cells cool down quickly and fade smoothly to invisible.
    trailDecay: 2.0,
    trailCutoff: 0.004,
    tileOpacity: 0.55, // keeps the background dim behind the page content

    saveIntervalMs: 2000,

    // Every player gets its own hue, spread around the wheel with the golden angle.
    tileColors: {
        hueStart: 212,
        hueStep: 137.508,
        saturation: 78,
        lightness: 60
    },

    // Behaviour tuning
    seekChance: 0.2,
    seekMaxDistance: 8,
    seekMaxCells: 8,
    walkMinCells: 2,
    walkMaxCells: 6,
    idleMin: 1.0,
    idleMax: 2.8,
    idleLongChance: 0.2,
    idleLongMin: 3.0,
    idleLongMax: 6.0,
    chatMin: 1.8,
    chatMax: 4.0,
    turnChance: 0.22,
    reverseChance: 0.08
};

// Distinct color for each player index, computed from the golden angle.
export function tileColor(index) {
    const t = CONFIG.tileColors;
    const hue = ((t.hueStart + index * t.hueStep) % 360 + 360) % 360;
    const s = t.saturation / 100;
    const l = t.lightness / 100;

    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    const m = l - c / 2;

    let r = 0;
    let g = 0;
    let b = 0;
    if (hue < 60) { r = c; g = x; }
    else if (hue < 120) { r = x; g = c; }
    else if (hue < 180) { g = c; b = x; }
    else if (hue < 240) { g = x; b = c; }
    else if (hue < 300) { r = x; b = c; }
    else { r = c; b = x; }

    return [
        Math.round((r + m) * 255),
        Math.round((g + m) * 255),
        Math.round((b + m) * 255)
    ];
}
