(function () {
    function readVar(name, fallback) {
        var value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        return value || fallback;
    }

    window.HabTheme = {
        chart: function () {
            return {
                text: readVar('--chart-text', '#e9eef6'),
                grid: readVar('--chart-grid', 'rgba(255,255,255,0.08)'),
                hoverBg: readVar('--chart-hover-bg', '#1b2330'),
                hoverText: readVar('--chart-hover-text', '#e9eef6'),
                hoverBorder: readVar('--chart-hover-border', '#35445c'),
                font: readVar('--chart-font', 'sans-serif')
            };
        }
    };
})();
