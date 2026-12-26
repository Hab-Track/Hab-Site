import { CONFIG, tileColor } from './config.js';

function rgba(rgb, alpha) {
    return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + alpha + ')';
}

function darken(rgb, factor) {
    return [
        Math.round(rgb[0] * factor),
        Math.round(rgb[1] * factor),
        Math.round(rgb[2] * factor)
    ];
}

function lighten(rgb, amount) {
    return [
        Math.min(255, rgb[0] + amount),
        Math.min(255, rgb[1] + amount),
        Math.min(255, rgb[2] + amount)
    ];
}

export class Renderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.floor = document.createElement('canvas');
        this.floorCtx = this.floor.getContext('2d');
        this.grid = null;
        this.w = 0;
        this.h = 0;
        this.heat = new Map(); // numeric key -> { i, j, heat, colorIdx }
        this.colors = [];
        for (let i = 0; i < CONFIG.agentCount; i++) this.colors.push(tileColor(i));
        this.sprites = [];
        this.thickness = 0;
    }

    resize(grid, width, height, dpr) {
        const previous = this.grid;
        this.grid = grid;
        this.w = width;
        this.h = height;

        const pixelW = Math.round(width * dpr);
        const pixelH = Math.round(height * dpr);
        if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
            this.canvas.width = pixelW;
            this.canvas.height = pixelH;
        }
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.ctx.imageSmoothingEnabled = false;

        // Only rebuild what actually changed: lit cells survive window resizes.
        if (!previous || previous.tileW !== grid.tileW || previous.tileH !== grid.tileH) {
            this.buildSprites();
        }
        if (this.floorW !== width || this.floorH !== height || this.floorDpr !== dpr) {
            this.floorW = width;
            this.floorH = height;
            this.floorDpr = dpr;
            this.buildFloor(dpr);
        }
    }

    buildFloor(dpr) {
        const { w, h, grid } = this;
        const floor = this.floor;
        floor.width = Math.round(w * dpr);
        floor.height = Math.round(h * dpr);

        const ctx = this.floorCtx;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        // Faint isometric grid aligned with the cell edges.
        const step = grid.tileH;
        const count = Math.ceil((h + w * 0.5) / step) + 2;
        const basePlus = grid.cy - 0.5 * grid.cx + grid.halfH;
        const baseMinus = grid.cy + 0.5 * grid.cx + grid.halfH;

        ctx.strokeStyle = 'rgba(91,157,255,0.035)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let k = -count; k <= count; k++) {
            const c = basePlus + k * step;
            ctx.moveTo(0, c);
            ctx.lineTo(w, c + 0.5 * w);

            const d = baseMinus + k * step;
            ctx.moveTo(0, d);
            ctx.lineTo(w, d - 0.5 * w);
        }
        ctx.stroke();
    }

    buildSprites() {
        const { tileW, tileH } = this.grid;
        const thickness = Math.max(2, Math.round(tileH / 8));
        this.thickness = thickness;
        const cx = tileW / 2;

        const halfWidths = [];
        for (let y = 0; y < tileH; y++) {
            halfWidths.push(2 * Math.min(y + 1, tileH - y));
        }

        this.sprites = this.colors.map(rgb => {
            const sprite = document.createElement('canvas');
            sprite.width = tileW;
            sprite.height = tileH + thickness;
            const sctx = sprite.getContext('2d');

            const sideRgb = darken(rgb, 0.42);
            const lightRgb = lighten(rgb, 55);
            const shadeRgb = darken(rgb, 0.72);

            // Thin 3D lip below the tile.
            sctx.fillStyle = rgba(sideRgb, 1);
            for (let y = 0; y < tileH; y++) {
                const half = halfWidths[y];
                sctx.fillRect(cx - half, y + thickness, half * 2, 1);
            }

            // Top face with a light top-left edge and a shaded bottom-right edge.
            for (let y = 0; y < tileH; y++) {
                const half = halfWidths[y];
                sctx.fillStyle = rgba(rgb, 1);
                sctx.fillRect(cx - half, y, half * 2, 1);
                if (y <= tileH / 2) {
                    sctx.fillStyle = rgba(lightRgb, 1);
                    sctx.fillRect(cx - half, y, 2, 1);
                } else {
                    sctx.fillStyle = rgba(shadeRgb, 1);
                    sctx.fillRect(cx + half - 2, y, 2, 1);
                }
            }

            return sprite;
        });
    }

    draw(world, dt) {
        const { ctx, w, h, grid } = this;
        if (!grid) return;

        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(this.floor, 0, 0, w, h);

        // Fade all lit cells toward fully transparent, then drop the ones that are invisible.
        const decay = Math.exp(-Math.max(0, dt) * CONFIG.trailDecay);
        for (const [key, cell] of this.heat) {
            cell.heat *= decay;
            if (cell.heat < CONFIG.trailCutoff) this.heat.delete(key);
        }

        const keyOf = (i, j) => (i + 2048) * 4096 + (j + 2048);
        const boost = (i, j, amount, colorIdx) => {
            const key = keyOf(i, j);
            let cell = this.heat.get(key);
            if (!cell) {
                cell = { i, j, heat: 0, colorIdx };
                this.heat.set(key, cell);
            }
            if (amount > cell.heat) {
                cell.heat = amount;
                cell.colorIdx = colorIdx;
            }
        };

        for (let index = 0; index < world.activeCount; index++) {
            const agent = world.agents[index];
            if (agent.moving) {
                const p = world.visualProgress(agent);
                boost(agent.i, agent.j, (1 - p) * 0.85, agent.colorIdx);
                boost(agent.ti, agent.tj, 0.3 + p * 0.7, agent.colorIdx);
            } else {
                boost(agent.i, agent.j, 1, agent.colorIdx);
            }
        }

        const halfW = grid.halfW;
        const halfH = grid.halfH;
        const tileW = grid.tileW;
        const tileH = grid.tileH;
        const margin = tileH * 2 + this.thickness;

        for (const cell of this.heat.values()) {
            const heat = Math.min(1, cell.heat);
            const alpha = heat * CONFIG.tileOpacity;
            if (alpha < 0.004) continue;

            const center = grid.cellToScreen(cell.i, cell.j);
            if (center.x < -tileW || center.x > w + tileW || center.y < -margin || center.y > h + margin) continue;

            const sprite = this.sprites[cell.colorIdx] || this.sprites[0];
            if (!sprite) continue;
            ctx.globalAlpha = alpha;
            ctx.drawImage(sprite, Math.round(center.x - halfW), Math.round(center.y - halfH));
        }
        ctx.globalAlpha = 1;
    }
}
