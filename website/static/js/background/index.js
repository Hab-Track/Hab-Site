import { CONFIG } from './config.js';
import { createGrid } from './grid.js';
import { World } from './world.js';
import { Renderer } from './renderer.js';
import { loadWorld, saveWorld } from './store.js';
import { initRouter } from './router.js';

function init() {
    const canvas = document.getElementById('bg-canvas');
    if (!canvas) return;

    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const renderer = new Renderer(canvas);

    let grid = null;
    let world = null;
    let raf = 0;
    let lastFrame = 0;
    let lastSave = 0;
    let hiddenAt = 0;

    function activeCountFor(width, height) {
        const target = Math.round((width * height) / CONFIG.agentArea);
        return Math.max(CONFIG.minActiveAgents, Math.min(CONFIG.agentCount, target));
    }

    function layout() {
        const width = window.innerWidth;
        const height = window.innerHeight;
        grid = createGrid(width, height);
        renderer.resize(grid, width, height, Math.min(window.devicePixelRatio || 1, 2));
    }

    layout();

    const now = Date.now();
    world = loadWorld(grid.bounds, now);
    if (!world) world = new World(CONFIG.seed, grid.bounds);
    world.setActiveCount(activeCountFor(grid.width, grid.height));

    saveWorld(world);
    renderer.draw(world, 0);

    function frame(ts) {
        raf = window.requestAnimationFrame(frame);
        if (ts - lastFrame < 33) return; // ~30 fps keeps it light

        const dt = lastFrame ? Math.min(0.12, (ts - lastFrame) / 1000) : CONFIG.tickSeconds;
        lastFrame = ts;

        world.update(dt);
        renderer.draw(world, dt);

        if (Date.now() - lastSave > CONFIG.saveIntervalMs) {
            lastSave = Date.now();
            saveWorld(world);
        }
    }

    function start() {
        window.cancelAnimationFrame(raf);
        raf = 0;
        lastFrame = 0;
        if (!reduceMotion) raf = window.requestAnimationFrame(frame);
    }

    start();

    window.addEventListener('resize', function () {
        layout();
        const bounds = grid.bounds;
        if (world.bounds.a !== bounds.a || world.bounds.b !== bounds.b) {
            world.setBounds(bounds);
        }
        world.setActiveCount(activeCountFor(grid.width, grid.height));
        renderer.draw(world, 0);
        if (!raf && !reduceMotion) raf = window.requestAnimationFrame(frame);
    });

    document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
            window.cancelAnimationFrame(raf);
            raf = 0;
            hiddenAt = Date.now();
            saveWorld(world);
        } else {
            const elapsed = hiddenAt ? (Date.now() - hiddenAt) / 1000 : 0;
            if (elapsed > 0.5) world.advanceSeconds(elapsed);
            hiddenAt = 0;
            start();
            lastSave = Date.now();
            saveWorld(world);
        }
    });

    window.addEventListener('pagehide', function () {
        saveWorld(world);
    });
    window.addEventListener('beforeunload', function () {
        saveWorld(world);
    });
}

init();
initRouter();
