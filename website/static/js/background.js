(function () {
    var COLORS = [
        [91, 157, 255],   // blue
        [139, 123, 255],  // violet
        [53, 208, 186]    // teal
    ];

    var canvas = null;
    var ctx = null;
    var w = 0;
    var h = 0;
    var tiles = [];
    var raf = 0;
    var startTime = 0;
    var lastFrame = 0;
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function rgba(c, a) {
        return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
    }

    function pseudo(i, j) {
        var x = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
        return x - Math.floor(x);
    }

    var CELL = 64;
    var ROW_H = 32;

    function buildTiles() {
        tiles = [];
        var n = Math.ceil((w + h) / CELL) + 4;
        for (var i = -n; i <= n; i++) {
            for (var j = -n; j <= n; j++) {
                if (pseudo(i, j) > 0.17) continue;
                var x = (i + j) * CELL + w / 2;
                var y = (i - j) * ROW_H + h / 2;
                if (x < -CELL || x > w + CELL || y < -ROW_H || y > h + ROW_H) continue;
                tiles.push({
                    x: x,
                    y: y,
                    phase: pseudo(j, i) * Math.PI * 2,
                    speed: 0.35 + pseudo(i + 3, j - 2) * 0.5,
                    color: COLORS[Math.floor(pseudo(i - 5, j + 7) * COLORS.length) % COLORS.length],
                    size: CELL * (0.34 + pseudo(i + 11, j + 5) * 0.12)
                });
            }
        }
    }

    function draw(t) {
        ctx.clearRect(0, 0, w, h);

        // Faint isometric floor lines
        ctx.strokeStyle = rgba(COLORS[0], 0.05);
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (var b = -w; b < h + w; b += ROW_H) {
            ctx.moveTo(0, b);
            ctx.lineTo(w, b + w * 0.5);
            ctx.moveTo(0, b);
            ctx.lineTo(w, b - w * 0.5);
        }
        ctx.stroke();

        // Tiles lighting up slowly
        for (var k = 0; k < tiles.length; k++) {
            var tile = tiles[k];
            var wave = Math.sin(t * tile.speed + tile.phase);
            var alpha = Math.pow(Math.max(0, wave), 5) * 0.2;
            if (alpha < 0.008) continue;
            var s = tile.size;
            ctx.beginPath();
            ctx.moveTo(tile.x, tile.y - s * 0.5);
            ctx.lineTo(tile.x + s, tile.y);
            ctx.lineTo(tile.x, tile.y + s * 0.5);
            ctx.lineTo(tile.x - s, tile.y);
            ctx.closePath();
            ctx.fillStyle = rgba(tile.color, alpha);
            ctx.fill();
        }
    }

    function resize() {
        w = window.innerWidth;
        h = window.innerHeight;
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        buildTiles();
    }

    function loop(ts) {
        raf = window.requestAnimationFrame(loop);
        if (!startTime) startTime = ts;
        if (ts - lastFrame < 33) return; // ~30 fps keeps it light
        lastFrame = ts;
        draw((ts - startTime) / 1000 + 12);
    }

    function start() {
        window.cancelAnimationFrame(raf);
        raf = 0;
        lastFrame = 0;
        draw(12);
        if (!reduceMotion) {
            raf = window.requestAnimationFrame(loop);
        }
    }

    document.addEventListener('DOMContentLoaded', function () {
        canvas = document.getElementById('bg-canvas');
        if (!canvas) return;
        ctx = canvas.getContext('2d');
        canvas.style.display = 'block';

        resize();
        start();

        var resizeTimer = null;
        window.addEventListener('resize', function () {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(function () {
                resize();
                start();
            }, 150);
        });

        document.addEventListener('visibilitychange', function () {
            if (document.hidden) {
                window.cancelAnimationFrame(raf);
            } else if (!reduceMotion) {
                start();
            }
        });
    });
})();
