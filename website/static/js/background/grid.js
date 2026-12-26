// Isometric grid helpers.
// Cell (i, j) center: x = cx + (i - j) * tileW / 2, y = cy + (i + j) * tileH / 2.
// The four allowed moves are the four isometric axes (diagonal on screen).

export const DIRS = [
    { di: 1, dj: 0 },   // down-right
    { di: 0, dj: 1 },   // down-left
    { di: -1, dj: 0 },  // up-left
    { di: 0, dj: -1 }   // up-right
];

export function createGrid(width, height) {
    // Keep the tile size an integer multiple of 4 so half sizes and pixel-art sprites stay exact.
    let tileW = Math.round(width / 14);
    tileW = Math.min(64, Math.max(32, tileW));
    tileW = Math.round(tileW / 4) * 4;
    const tileH = tileW / 2;

    // World bounds expressed in screen-aligned coordinates:
    // a = i - j (horizontal spread), b = i + j (vertical spread).
    const bounds = {
        a: Math.max(3, Math.floor((width * 0.8) / tileW)),
        b: Math.max(3, Math.floor((height * 0.8) / tileH))
    };

    return {
        width,
        height,
        tileW,
        tileH,
        halfW: tileW / 2,
        halfH: tileH / 2,
        cx: width / 2,
        cy: height / 2,
        bounds,
        cellToScreen(i, j) {
            return {
                x: this.cx + (i - j) * this.halfW,
                y: this.cy + (i + j) * this.halfH
            };
        }
    };
}

export function inBounds(i, j, bounds) {
    return Math.abs(i - j) <= bounds.a && Math.abs(i + j) <= bounds.b;
}

export function clampCellToBounds(i, j, bounds) {
    let a = Math.max(-bounds.a, Math.min(bounds.a, i - j));
    let b = Math.max(-bounds.b, Math.min(bounds.b, i + j));

    // i and j are integers only when a and b have the same parity.
    if ((a ^ b) & 1) {
        a = a > -bounds.a ? a - 1 : a + 1;
        if (Math.abs(a) > bounds.a) a = -a;
    }

    return {
        i: (a + b) / 2,
        j: (b - a) / 2
    };
}
