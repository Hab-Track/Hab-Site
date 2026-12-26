import { CONFIG } from './config.js';
import { World } from './world.js';

// Save/restore the simulation with localStorage so every page and every refresh
// continues the same world instead of starting over.
export function loadWorld(bounds, now) {
    try {
        const raw = localStorage.getItem(CONFIG.storageKey);
        if (!raw) return null;

        const saved = JSON.parse(raw);
        if (!saved || saved.version !== CONFIG.version || !saved.world) return null;

        const world = World.fromJSON(saved.world);
        if (!world) return null;

        world.setBounds(bounds);

        const savedAt = typeof saved.savedAt === 'number' ? saved.savedAt : now;
        const elapsed = (now - savedAt) / 1000;
        if (elapsed > 0) world.advanceSeconds(elapsed);

        return world;
    } catch (error) {
        return null;
    }
}

export function saveWorld(world) {
    try {
        localStorage.setItem(CONFIG.storageKey, JSON.stringify({
            version: CONFIG.version,
            savedAt: Date.now(),
            world: world.toJSON()
        }));
    } catch (error) {
        // Storage can be unavailable (private mode, quota); the background still works.
    }
}
