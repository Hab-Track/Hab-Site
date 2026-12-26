let worker = null;

function buildSharedLegend(plots) {
    const container = document.getElementById('shared-legend');
    if (!container || !plots.length) return;
    container.innerHTML = '';

    const traces = plots[0].data || [];
    if (!traces.length) return;

    const wrap = document.createElement('div');
    wrap.className = 'plot-legend panel';

    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'legend-search';
    search.placeholder = 'Find a retro...';
    search.setAttribute('aria-label', 'Find a retro in the legend');

    const list = document.createElement('div');
    list.className = 'legend-list';

    const names = [];
    const state = {};
    const buttons = [];

    traces.forEach(function(trace) {
        const name = trace.name;
        names.push(name);
        state[name] = trace.visible !== 'legendonly' && trace.visible !== false;
    });

    function bindTraceNodes(entry) {
        const groups = Array.from(entry.plotDiv.querySelectorAll('.scatterlayer > .trace'));
        const nodes = new Map();
        const visibleIndices = [];
        entry.data.forEach(function(trace, index) {
            if (trace.visible !== 'legendonly' && trace.visible !== false) visibleIndices.push(index);
        });
        if (groups.length === entry.data.length) {
            entry.data.forEach(function(trace, index) {
                nodes.set(trace.name, groups[index]);
            });
        } else {
            visibleIndices.forEach(function(index, position) {
                if (groups[position]) nodes.set(entry.data[index].name, groups[position]);
            });
        }
        entry.nodes = nodes;
    }

    function applyVisibility() {
        plots.forEach(function(entry) {
            const nodes = entry.nodes || new Map();
            const changedIndices = [];
            const changedValues = [];

            entry.data.forEach(function(trace, index) {
                const on = state[trace.name] !== false;
                const node = nodes.get(trace.name);

                if (node) {
                    node.style.display = on ? '' : 'none';
                    trace.visible = on ? true : 'legendonly';
                } else if ((trace.visible !== 'legendonly') !== on) {
                    changedIndices.push(index);
                    changedValues.push(on ? true : 'legendonly');
                }
            });

            if (changedIndices.length) {
                Plotly.restyle(entry.plotDiv, { visible: changedValues }, [changedIndices]).then(function() {
                    bindTraceNodes(entry);
                    applyNodeDisplay(entry);
                });
            }
        });

        buttons.forEach(function(item) {
            const on = state[item.name] !== false;
            item.button.classList.toggle('is-off', !on);
            item.button.setAttribute('aria-pressed', String(on));
        });
    }

    function applyNodeDisplay(entry) {
        if (!entry.nodes) return;
        entry.nodes.forEach(function(node, name) {
            node.style.display = state[name] === false ? 'none' : '';
        });
    }

    function syncAfterPlotlyRedraw(entry) {
        bindTraceNodes(entry);
        applyNodeDisplay(entry);
    }

    function toggle(name) {
        state[name] = state[name] === false;
        applyVisibility();
    }

    function isolate(name) {
        const othersOff = names.every(function(other) {
            return other === name || state[other] === false;
        });
        const targetOn = state[name] !== false;
        names.forEach(function(other) {
            state[other] = othersOff && targetOn ? true : other === name;
        });
        applyVisibility();
    }

    traces.forEach(function(trace) {
        const name = trace.name;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'legend-item';
        button.dataset.name = (name || '').toLowerCase();

        const dot = document.createElement('span');
        dot.className = 'legend-dot';
        dot.style.background = (trace.marker && trace.marker.color) || (trace.line && trace.line.color) || '#e9eef6';

        const label = document.createElement('span');
        label.className = 'legend-name';
        label.textContent = name;

        button.append(dot, label);
        buttons.push({ name: name, button: button });
        list.appendChild(button);

        button.addEventListener('click', function() {
            toggle(name);
        });
        button.addEventListener('dblclick', function() {
            isolate(name);
        });
    });

    search.addEventListener('input', function() {
        const query = search.value.trim().toLowerCase();
        buttons.forEach(function(item) {
            item.button.hidden = query !== '' && item.button.dataset.name.indexOf(query) === -1;
        });
        list.scrollTop = 0;
    });

    wrap.append(search, list);
    container.appendChild(wrap);

    plots.forEach(function(entry) {
        bindTraceNodes(entry);
        if (typeof entry.plotDiv.on === 'function') {
            entry.plotDiv.on('plotly_afterplot', function() {
                syncAfterPlotlyRedraw(entry);
            });
        }
    });

    applyVisibility();
}

function initWorker() {
    if (typeof Worker !== 'undefined' && !worker) {
        try {
            worker = new Worker('/static/js/graph-worker.js');
        } catch (e) {
            console.warn('Worker not available:', e);
        }
    }
}

function updateGraphs() {
    var showActiveOnly = document.getElementById('show_active_only').checked;
    var newUrl = new URL(window.location.href);
    newUrl.searchParams.set('show_active_only', showActiveOnly ? 'true' : 'false');
    window.history.pushState({}, '', newUrl);
    
    const cacheKey = showActiveOnly ? 'graphs_active' : 'graphs_all';
    cache.remove(cacheKey);
    
    loadGraphs(false);
}

function loadGraphs(scrollToCategory = true) {
    var showActiveOnly = document.getElementById('show_active_only').checked;
    const cacheKey = showActiveOnly ? 'graphs_active' : 'graphs_all';
    
    const cachedData = cache.get(cacheKey);
    if (cachedData) {
        renderGraphs(cachedData, scrollToCategory);
        return;
    }
    
    $.get({
        url: graphsDataUrl,
        data: { show_active_only: showActiveOnly },
        success: function(data) {
            cache.set(cacheKey, data, 12 * 60 * 60 * 1000);
            renderGraphs(data, scrollToCategory);
        }
    });
}

function renderGraphs(data, scrollToCategory) {
    if (worker) {
        worker.onmessage = function(e) {
            if (e.data.type === 'parsed') {
                renderParsedGraphs(e.data.data, scrollToCategory);
            } else {
                renderSync(data, scrollToCategory);
            }
        };
        worker.postMessage({ type: 'parse', data });
    } else {
        renderSync(data, scrollToCategory);
    }
}

function renderSync(data, scrollToCategory) {
    const parsed = data.categories.map((category, index) => ({
        category,
        data: JSON.parse(data.plots[index])
    }));
    renderParsedGraphs(parsed, scrollToCategory);
}

function renderParsedGraphs(parsedGraphs, scrollToCategory) {
    plotlyLoader.load().then(() => {
        const builtPlots = [];
        parsedGraphs.forEach(({ category, data: graphData }) => {
            const plotDiv = document.getElementById(category);
            if (!plotDiv) return;
            
            plotDiv.innerHTML = '';
            plotDiv.classList.remove('plot-placeholder');

            const isMobile = window.innerWidth < 768;
            const layout = graphData.layout;
            delete layout.title;
            layout.showlegend = false;
            layout.height = isMobile ? 380 : 460;
            layout.margin = isMobile
                ? { l: 44, r: 10, t: 20, b: 60 }
                : { l: 60, r: 20, t: 20, b: 65 };

            Plotly.newPlot(category, graphData.data, layout, { responsive: true });

            builtPlots.push({ plotDiv: plotDiv, data: graphData.data });
            
            plotDiv.addEventListener('click', function() {
                history.pushState(null, null, '#' + category);
            });
        });

        buildSharedLegend(builtPlots);

        if (scrollToCategory) {
            const { hash } = window.location;
            if (hash) {
                const element = document.querySelector(hash);
                if (element) {
                    setTimeout(() => {
                        element.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 100);
                }
            }
        }
    }).catch(error => {
        console.error('Failed to load Plotly:', error);
    });
}

$(document).ready(function() {
    initWorker();
    
    var showActiveOnly = new URLSearchParams(window.location.search).get('show_active_only') === 'true';
    $('#show_active_only').prop('checked', showActiveOnly);
    loadGraphs();

    $('#show_active_only').change(function() {
        updateGraphs();
    });
    
    window.addEventListener('popstate', function() {
        var showActiveOnly = new URLSearchParams(window.location.search).get('show_active_only') === 'true';
        $('#show_active_only').prop('checked', showActiveOnly);
        loadGraphs();
    });
});
