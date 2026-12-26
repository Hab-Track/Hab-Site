const loadedStyles = new Set();
const loadingStyles = new Map();
const loadedScripts = new Map();

let lastRoute = location.pathname + location.search;
let navigationId = 0;
let controller = null;

function absolute(url) {
    return new URL(url, location.href).href;
}

function rememberCurrentAssets() {
    document.querySelectorAll('link[rel="stylesheet"]').forEach(function(link) {
        if (link.href) loadedStyles.add(link.href);
    });
    document.querySelectorAll('script[src]').forEach(function(script) {
        if (script.src) loadedScripts.set(script.src, Promise.resolve());
    });
}

function loadStyle(href) {
    const url = absolute(href);
    if (loadedStyles.has(url)) return Promise.resolve();
    if (loadingStyles.has(url)) return loadingStyles.get(url);

    const promise = new Promise(function(resolve) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = url;
        link.onload = function() {
            loadedStyles.add(url);
            loadingStyles.delete(url);
            resolve();
        };
        link.onerror = function() {
            loadingStyles.delete(url);
            resolve();
        };
        document.head.appendChild(link);
    });
    loadingStyles.set(url, promise);
    return promise;
}

function loadScript(src) {
    const url = absolute(src);
    if (loadedScripts.has(url)) return loadedScripts.get(url);

    const promise = new Promise(function(resolve) {
        const script = document.createElement('script');
        script.src = url;
        script.async = false;
        script.onload = resolve;
        script.onerror = resolve;
        document.head.appendChild(script);
    });
    loadedScripts.set(url, promise);
    return promise;
}

async function preparePage(doc) {
    const links = Array.from(doc.querySelectorAll('link[rel="stylesheet"]'));
    await Promise.all(links.map(function(link) {
        return loadStyle(link.getAttribute('href'));
    }));

    const scripts = Array.from(doc.querySelectorAll('script'));
    for (const oldScript of scripts) {
        const type = (oldScript.getAttribute('type') || '').toLowerCase();
        if (type && type !== 'text/javascript' && type !== 'application/javascript') continue;

        const src = oldScript.getAttribute('src');
        if (src) {
            if (src.indexOf('/_vercel/') !== -1) continue;
            await loadScript(src);
        } else if (oldScript.textContent && oldScript.textContent.trim()) {
            const script = document.createElement('script');
            script.textContent = oldScript.textContent;
            document.head.appendChild(script);
            script.remove();
        }
    }
}

function applyPage(doc) {
    const newMain = doc.querySelector('main');
    const oldMain = document.querySelector('main');
    if (!newMain || !oldMain) return false;

    const newTopbar = doc.querySelector('header.topbar');
    const oldTopbar = document.querySelector('header.topbar');
    if (newTopbar && oldTopbar) {
        oldTopbar.replaceWith(document.importNode(newTopbar, true));
    }

    oldMain.replaceWith(document.importNode(newMain, true));
    if (doc.title) document.title = doc.title;
    return true;
}

function runPageInit() {
    if (document.getElementById('shared-legend') && window.initStatsPage) {
        window.initStatsPage();
    } else if (document.getElementById('online-graph') && window.initOnlinePage) {
        window.initOnlinePage();
    } else if (document.getElementById('searchForm') && window.initSearchPage) {
        window.initSearchPage();
    } else if (document.querySelector('.retros-grid') && window.initRetrosPage) {
        window.initRetrosPage();
    } else if (document.querySelector('.markdown-body') && window.initMarkdownPage) {
        window.initMarkdownPage();
    }
}

function scrollToTarget(hash) {
    if (hash) {
        try {
            const target = document.querySelector(hash);
            if (target) {
                target.scrollIntoView();
                return;
            }
        } catch (error) {
            // Invalid selector: fall through to top.
        }
    }
    window.scrollTo(0, 0);
}

async function navigate(url, push) {
    const target = new URL(url, location.href);
    if (target.origin !== location.origin) {
        location.href = target.href;
        return;
    }

    const id = ++navigationId;
    if (controller) controller.abort();
    controller = new AbortController();

    try {
        const response = await fetch(target.href, {
            signal: controller.signal,
            credentials: 'same-origin',
            headers: { Accept: 'text/html' }
        });
        const type = response.headers.get('content-type') || '';
        if (!response.ok || type.indexOf('text/html') === -1) {
            throw new Error('Not an HTML page');
        }

        const html = await response.text();
        if (id !== navigationId) return;

        const doc = new DOMParser().parseFromString(html, 'text/html');
        await preparePage(doc);
        if (id !== navigationId) return;

        if (window.__pageCleanup) {
            try {
                window.__pageCleanup();
            } catch (error) {
                // Ignore cleanup errors from a broken page.
            }
            window.__pageCleanup = null;
        }

        if (!applyPage(doc)) throw new Error('Missing main content');

        if (push) {
            history.pushState({ softNav: true }, '', target.href);
        }
        lastRoute = location.pathname + location.search;

        try {
            runPageInit();
        } catch (error) {
            console.error('Page init failed:', error);
        }

        scrollToTarget(target.hash);
    } catch (error) {
        if (error && error.name === 'AbortError') return;
        if (id === navigationId) location.href = target.href;
    }
}

export function initRouter() {
    rememberCurrentAssets();

    const originalPush = history.pushState.bind(history);
    const originalReplace = history.replaceState.bind(history);

    history.pushState = function(state, title, url) {
        originalPush(state, title, url);
        lastRoute = location.pathname + location.search;
    };
    history.replaceState = function(state, title, url) {
        originalReplace(state, title, url);
        lastRoute = location.pathname + location.search;
    };

    document.addEventListener('click', function(event) {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

        const link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
        if (!link) return;
        if (link.target && link.target !== '_self') return;
        if (link.hasAttribute('download')) return;

        const rawHref = link.getAttribute('href');
        if (!rawHref) return;
        if (rawHref.charAt(0) === '#' || /^(mailto:|tel:|javascript:)/i.test(rawHref)) return;

        const url = new URL(rawHref, location.href);
        if (url.origin !== location.origin) return;
        if (url.pathname.indexOf('/api') === 0 || url.pathname.indexOf('/static') === 0 ||
            url.pathname.indexOf('/_vercel') === 0 || url.pathname === '/discord') return;

        if (url.pathname === location.pathname && url.search === location.search) {
            if (url.hash) return;
            event.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }

        event.preventDefault();
        navigate(url.href, true);
    });

    window.addEventListener('popstate', function() {
        const route = location.pathname + location.search;
        if (route === lastRoute) return;
        navigate(location.href, false);
    });
}
