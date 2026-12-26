const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const scriptSource = fs.readFileSync(path.resolve(__dirname, "../../main/resources/static/js/script.js"), "utf8");
const localServicesSource = fs.readFileSync(path.resolve(__dirname, "../../main/resources/static/local-services/app.js"), "utf8");

class FakeClassList {
    constructor() {
        this.values = new Set();
    }
    add(...names) {
        names.forEach((name) => this.values.add(name));
    }
    remove(...names) {
        names.forEach((name) => this.values.delete(name));
    }
    contains(name) {
        return this.values.has(name);
    }
    toggle(name, force) {
        const enabled = force === undefined ? !this.values.has(name) : !!force;
        if (enabled) this.values.add(name);
        else this.values.delete(name);
        return enabled;
    }
}

class FakeElement {
    constructor(tag, attributes) {
        this.tagName = tag;
        this.attributes = Object.assign({}, attributes || {});
        this.classList = new FakeClassList();
        this.listeners = {};
        this.children = [];
        this.parent = null;
        this.hidden = false;
        this.disabled = false;
        this.dataset = {};
        this._textContent = "";
        this._innerHTML = "";
        this.selectors = {};
    }
    get textContent() {
        return this._textContent;
    }
    set textContent(value) {
        this._textContent = String(value);
    }
    get innerHTML() {
        return this._innerHTML;
    }
    set innerHTML(value) {
        this._innerHTML = String(value);
    }
    get offsetWidth() {
        return 320;
    }
    getAttribute(name) {
        return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
    }
    setAttribute(name, value) {
        this.attributes[name] = String(value);
    }
    removeAttribute(name) {
        delete this.attributes[name];
    }
    addEventListener(type, listener) {
        if (!this.listeners[type]) this.listeners[type] = [];
        this.listeners[type].push(listener);
    }
    dispatchEvent(event) {
        const listeners = this.listeners[event.type] || [];
        listeners.forEach((listener) => listener(event));
        return true;
    }
    querySelector(selector) {
        return this.selectors[selector] || null;
    }
    querySelectorAll() {
        return [];
    }
    appendChild(child) {
        child.parent = this;
        this.children.push(child);
        return child;
    }
    removeChild(child) {
        this.children = this.children.filter((item) => item !== child);
        return child;
    }
    matches(selector) {
        if (selector === "[data-action]") return Object.prototype.hasOwnProperty.call(this.attributes, "data-action");
        if (selector === "[data-service-id]") return Object.prototype.hasOwnProperty.call(this.attributes, "data-service-id");
        if (selector === "[data-open-app]") return Object.prototype.hasOwnProperty.call(this.attributes, "data-open-app");
        if (selector === "[data-retry-page]") return Object.prototype.hasOwnProperty.call(this.attributes, "data-retry-page");
        if (selector === "[data-retry-meta]") return Object.prototype.hasOwnProperty.call(this.attributes, "data-retry-meta");
        if (selector === "[data-load-more]") return Object.prototype.hasOwnProperty.call(this.attributes, "data-load-more");
        if (selector === "[data-entry-index]") return Object.prototype.hasOwnProperty.call(this.attributes, "data-entry-index");
        if (selector === "[hidden]") return this.hidden;
        return false;
    }
    closest(selector) {
        let node = this;
        while (node) {
            if (node.matches && node.matches(selector)) return node;
            node = node.parent;
        }
        return null;
    }
    focus() {
        if (this.ownerDocument) this.ownerDocument.activeElement = this;
    }
    close() {
        this.open = false;
    }
    showModal() {
        this.open = true;
    }
    reset() {
        this.value = "";
    }
}

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

function response(payload, ok) {
    const success = ok !== false;
    return Promise.resolve({
        ok: success,
        status: success ? 200 : 503,
        type: "basic",
        json: () => Promise.resolve(payload)
    });
}

function flush() {
    let chain = Promise.resolve();
    for (let index = 0; index < 5; index += 1) {
        chain = chain.then(() => new Promise((resolve) => setImmediate(resolve)));
    }
    return chain;
}

function serviceCard(name, attributes, options) {
    const config = options || {};
    const status = new FakeElement("span");
    const small = new FakeElement("small");
    small.textContent = config.small || (name + " · 1234");
    const strong = new FakeElement("strong");
    strong.textContent = config.label || name;
    const card = new FakeElement("a", Object.assign({ "data-health-url": "http://127.0.0.1:9999/api/health", "data-health-service": name }, attributes || {}));
    card.selectors[".service-status"] = status;
    card.selectors[".service-copy small"] = small;
    card.selectors[".service-copy strong"] = strong;
    card.status = status;
    card.small = small;
    return card;
}

function pageCard(url) {
    return new FakeElement("a", { "data-health-url": url });
}

function fireClick(element) {
    const event = {
        type: "click",
        target: element,
        preventDefault() {
            this.defaultPrevented = true;
        },
        stopPropagation() {}
    };
    element.dispatchEvent(event);
    return event;
}

function emit(type, target, host) {
    const event = {
        type,
        target,
        preventDefault() {},
        stopPropagation() {}
    };
    host.dispatchEvent(event);
    return event;
}

function createHomepageHarness(cards, routes) {
    const feedback = new FakeElement("p");
    const intervals = [];
    const calls = [];
    const opened = [];
    let openResult = null;
    const sandbox = {
        console: { log() {} },
        CustomEvent: function (type, init) {
            this.type = type;
            this.detail = init && init.detail;
        },
        document: {
            activeElement: null,
            querySelector(selector) {
                return selector === "[data-dock-feedback]" ? feedback : null;
            },
            querySelectorAll(selector) {
                return selector === ".service-card[data-health-url]" ? cards : [];
            },
            addEventListener() {},
            contains() {
                return true;
            }
        },
        window: {
            setInterval(callback, ms) {
                intervals.push({ callback, ms });
                return intervals.length;
            },
            setTimeout(callback, ms) {
                return setTimeout(callback, ms);
            },
            open(url) {
                opened.push(url);
                return openResult;
            },
            location: { href: "http://127.0.0.1:8080/", origin: "http://127.0.0.1:8080" }
        },
        URL: URL,
        fetch(url, options) {
            calls.push({ url, options: options || {} });
            const route = routes[url];
            if (!route) return Promise.reject(new Error("unexpected fetch " + url));
            return route(url, options);
        }
    };
    vm.createContext(sandbox);
    vm.runInContext(scriptSource, sandbox, { filename: "script.js" });
    sandbox.setupServiceHealth();
    return {
        feedback,
        intervals,
        calls,
        opened,
        setOpenResult(value) {
            openResult = value;
        },
        async flush() {
            await flush();
        }
    };
}

async function testOnDemandStatusWinsOverCache() {
    const aggregate = deferred();
    const skillStatus = deferred();
    const lotteryStatus = deferred();
    const skillFinder = serviceCard("skill-finder", {
        "data-health-url": "http://127.0.0.1:5177/api/health",
        "data-start-url": "/api/services/skill-finder/start",
        "data-status-url": "/api/services/skill-finder/status",
        "data-app-url": "http://127.0.0.1:5177/"
    });
    const lottery = serviceCard("lottery", {
        "data-health-url": "http://127.0.0.1:5179/api/health",
        "data-start-url": "/api/services/lottery/start",
        "data-status-url": "/api/services/lottery/status",
        "data-app-url": "http://127.0.0.1:5179/"
    });
    const imageTemplate = serviceCard("imagetemplate");
    const localPage = pageCard("/prompt-console/index.html");
    const harness = createHomepageHarness([skillFinder, imageTemplate, lottery, localPage], {
        "/api/services/health": () => aggregate.promise,
        "/api/services/skill-finder/status": () => skillStatus.promise,
        "/api/services/lottery/status": () => lotteryStatus.promise,
        "/prompt-console/index.html": () => response({}, true)
    });

    await harness.flush();
    assert(localPage.classList.contains("is-online"), "站内静态入口仍按页面可达判断");

    lotteryStatus.reject(new Error("status offline"));
    await harness.flush();
    assert(lottery.classList.contains("is-unknown"), "状态请求失败且无快照时显示未知，而不是离线");
    assert(!lottery.classList.contains("is-offline"), "状态网络失败不能把微服务标离线");

    aggregate.resolve(await response({
        success: true,
        services: [
            { name: "skill-finder", healthy: true },
            { name: "imagetemplate", healthy: false },
            { name: "lottery", healthy: true }
        ]
    }));
    await harness.flush();
    assert(skillFinder.classList.contains("is-online"), "聚合缓存可作为按需入口初值");
    assert(imageTemplate.classList.contains("is-offline"), "普通入口继续使用聚合缓存");
    assert(lottery.classList.contains("is-online"), "失败后回退到已知聚合快照");

    skillStatus.resolve(await response({
        success: true,
        running: false,
        url: "http://127.0.0.1:5177/"
    }));
    await harness.flush();
    assert(skillFinder.classList.contains("is-offline"), "按需入口真实状态覆盖缓存绿点");
    assert(!skillFinder.classList.contains("is-online"));
    assert.strictEqual(harness.calls.filter((call) => call.options.method === "POST").length, 0, "初始化不触发启动");
    assert.strictEqual(harness.intervals.length, 1);
    assert.strictEqual(harness.intervals[0].ms, 1800000);
}

async function testStartFlowAndVerifiedFallback() {
    const start = deferred();
    const status = deferred();
    const card = serviceCard("skill-finder", {
        "data-health-url": "http://127.0.0.1:5177/api/health",
        "data-start-url": "/api/services/skill-finder/start",
        "data-status-url": "/api/services/skill-finder/status",
        "data-app-url": "http://127.0.0.1:5177/"
    }, { label: "Skill Finder", small: "AI 趋势追踪 · 5177" });
    const harness = createHomepageHarness([card], {
        "/api/services/health": () => response({ success: true, services: [{ name: "skill-finder", healthy: true }] }),
        "/api/services/skill-finder/status": () => status.promise,
        "/api/services/skill-finder/start": () => start.promise
    });

    await harness.flush();
    assert(card.classList.contains("is-online"), "缓存绿色只是初值");

    fireClick(card);
    assert.strictEqual(harness.calls.filter((call) => call.url === "/api/services/skill-finder/start").length, 1,
        "点击按需入口必须走幂等启动而不是依赖缓存直跳");
    fireClick(card);
    assert.strictEqual(harness.calls.filter((call) => call.url === "/api/services/skill-finder/start").length, 1,
        "启动进行中禁止重复提交");
    assert.strictEqual(harness.opened.length, 0);

    start.resolve(await response({
        success: true,
        status: "started",
        url: "http://127.0.0.1:5199/"
    }));
    await harness.flush();
    assert.strictEqual(card.small.textContent, "已启动 · 点击打开", "新窗口被拦截时保留可点击入口");
    assert.strictEqual(harness.feedback.hidden, false, "拦截提示必须可见");
    assert(harness.feedback.textContent.includes("浏览器拦截"), "拦截原因在 Dock 内可见");

    status.resolve(await response({ success: true, running: false, url: "http://127.0.0.1:5177/" }));
    await harness.flush();
    assert(!card.classList.contains("is-offline"), "旧状态响应不能覆盖启动成功");

    harness.setOpenResult({ opener: null });
    fireClick(card);
    assert.strictEqual(harness.opened[harness.opened.length - 1], "http://127.0.0.1:5199/",
        "第二次点击打开经验证的响应地址，而不是旧的 href");
    assert.strictEqual(harness.calls.filter((call) => call.url === "/api/services/skill-finder/start").length, 1,
        "已就绪后的第二次点击不再重复启动");
    assert.strictEqual(card.small.textContent, "AI 趋势追踪 · 5177");
}

async function testStartFailureMessageIsVisible() {
    const card = serviceCard("personal-agent", {
        "data-health-url": "http://127.0.0.1:5178/api/health",
        "data-start-url": "/api/services/personal-agent/start",
        "data-status-url": "/api/services/personal-agent/status",
        "data-app-url": "http://127.0.0.1:5178/"
    }, { label: "个人资料库", small: "OBSIDIAN + QUARTZ · 5178" });
    const harness = createHomepageHarness([card], {
        "/api/services/health": () => response({ success: true, services: [{ name: "personal-agent", healthy: false }] }),
        "/api/services/personal-agent/status": () => response({ success: true, running: false }),
        "/api/services/personal-agent/start": () => response({
            success: false,
            message: "个人资料库 端口 5178 已被占用或健康实例未就绪，未启动且未停止其他应用"
        }, false)
    });

    await harness.flush();
    fireClick(card);
    await harness.flush();
    assert.strictEqual(card.small.textContent, "启动失败 · 点击重试");
    assert.strictEqual(harness.feedback.hidden, false);
    assert(harness.feedback.textContent.includes("5178"), "失败原因使用后端真实消息");
    assert(card.status.getAttribute("aria-label").includes("5178"), "状态点保留可读失败原因");
    assert.strictEqual(harness.opened.length, 0);
}

async function testAggregateFailureStaysUnknown() {
    const card = serviceCard("python-a");
    const harness = createHomepageHarness([card], {
        "/api/services/health": () => Promise.reject(new Error("network down"))
    });

    await harness.flush();
    assert(card.classList.contains("is-unknown"), "聚合失败时显示未知");
    assert(!card.classList.contains("is-offline"), "聚合网络故障不能把普通微服务全部标离线");
}

async function testTrustedAppUrlRejectsAmbiguousValues() {
    const suspiciousUrls = [
        "\\\\evil.example\\path",
        "//evil.example/",
        "http://user:pass@127.0.0.1:5177/"
    ];
    for (const suspicious of suspiciousUrls) {
        const card = serviceCard("skill-finder", {
            "data-health-url": "http://127.0.0.1:5177/api/health",
            "data-start-url": "/api/services/skill-finder/start",
            "data-status-url": "/api/services/skill-finder/status",
            "data-app-url": "http://127.0.0.1:5177/"
        });
        const harness = createHomepageHarness([card], {
            "/api/services/health": () => response({ success: true, services: [{ name: "skill-finder", healthy: false }] }),
            "/api/services/skill-finder/status": () => response({ success: true, running: false }),
            "/api/services/skill-finder/start": () => response({ success: true, status: "started", url: suspicious })
        });
        await harness.flush();
        fireClick(card);
        await harness.flush();
        assert.strictEqual(harness.opened.length, 0, "不可信地址不能打开：" + suspicious);
        assert(harness.feedback.textContent.includes("不可信"), "不可信地址应显示失败原因：" + suspicious);
    }

    const card = serviceCard("skill-finder", {
        "data-health-url": "http://127.0.0.1:5177/api/health",
        "data-start-url": "/api/services/skill-finder/start",
        "data-status-url": "/api/services/skill-finder/status",
        "data-app-url": "http://127.0.0.1:5177/"
    });
    const harness = createHomepageHarness([card], {
        "/api/services/health": () => response({ success: true, services: [{ name: "skill-finder", healthy: false }] }),
        "/api/services/skill-finder/status": () => response({ success: true, running: false }),
        "/api/services/skill-finder/start": () => response({ success: true, status: "started", url: "/prompt-console/index.html" })
    });
    harness.setOpenResult({ opener: null });
    await harness.flush();
    fireClick(card);
    await harness.flush();
    assert.strictEqual(harness.opened[harness.opened.length - 1], "http://127.0.0.1:8080/prompt-console/index.html",
        "有用途的同源相对路径仍可打开");
}

function createLocalServicesHarness(routes) {
    const grid = new FakeElement("div", { "data-service-grid": "" });
    const feedback = new FakeElement("p");
    const system = new FakeElement("span");
    const systemStrip = new FakeElement("p");
    const assets = new FakeElement("div");
    const drawer = new FakeElement("aside");
    drawer.hidden = true;
    const logTitle = new FakeElement("span");
    const logBody = new FakeElement("pre");
    const logClose = new FakeElement("button");
    const intervals = [];
    const timeouts = [];
    const clearedTimeouts = [];
    let timeoutId = 0;
    function fakeSetInterval(callback, ms) {
        intervals.push({ callback, ms });
        return intervals.length;
    }
    function fakeClearInterval() {}
    function fakeSetTimeout(callback, ms) {
        timeoutId += 1;
        timeouts.push({ id: timeoutId, callback, ms });
        return timeoutId;
    }
    function fakeClearTimeout(id) {
        clearedTimeouts.push(id);
    }
    const document = {
        activeElement: null,
        querySelector(selector) {
            return {
                "[data-service-grid]": grid,
                "[data-console-feedback]": feedback,
                "[data-system]": system,
                "[data-system-strip]": systemStrip,
                "[data-assets]": assets,
                "[data-log-title]": logTitle,
                "[data-log-body]": logBody,
                "[data-log-close]": logClose,
                "[data-hero-image]": null
            }[selector] || null;
        },
        getElementById(id) {
            return id === "log-drawer" ? drawer : null;
        },
        addEventListener() {}
    };
    const sandbox = {
        console: { log() {} },
        document,
        setInterval: fakeSetInterval,
        clearInterval: fakeClearInterval,
        setTimeout: fakeSetTimeout,
        clearTimeout: fakeClearTimeout,
        window: {
            setInterval: fakeSetInterval,
            clearInterval: fakeClearInterval,
            setTimeout: fakeSetTimeout,
            clearTimeout: fakeClearTimeout
        },
        fetch(url, options) {
            const route = routes[url];
            if (!route) return Promise.reject(new Error("unexpected fetch " + url));
            return route(url, options);
        }
    };
    vm.createContext(sandbox);
    vm.runInContext(localServicesSource, sandbox, { filename: "local-services-app.js" });
    return { grid, feedback, drawer, logTitle, logBody, logClose, intervals, timeouts, clearedTimeouts };
}

function localServiceCard(id, label) {
    const heading = new FakeElement("h3");
    heading.textContent = label;
    const logButton = new FakeElement("button", { "data-action": "log" });
    const startButton = new FakeElement("button", { "data-action": "start" });
    const card = new FakeElement("article", { "data-service-id": id });
    card.selectors.h3 = heading;
    card.selectors['[data-action="log"]'] = logButton;
    card.selectors['[data-action="start"]'] = startButton;
    logButton.parent = card;
    startButton.parent = card;
    return { card, logButton, startButton };
}

async function testLocalLogRaceAndMessageTimers() {
    const logA = deferred();
    const logB = deferred();
    const logReopen = deferred();
    const startRequest = deferred();
    let qwenLogRequests = 0;
    const harness = createLocalServicesHarness({
        "/api/services/local-model-panel/start": () => response({ success: true }),
        "/api/services/local-model-panel/state": () => response({
            success: true,
            state: {
                services: [
                    { id: "qwen4", name: "Qwen4", running: false },
                    { id: "h3", name: "H3", running: false }
                ],
                assets: []
            }
        }),
        "/api/services/local-model-panel/log?service=qwen4": () => {
            qwenLogRequests += 1;
            return qwenLogRequests === 1 ? logA.promise : logReopen.promise;
        },
        "/api/services/local-model-panel/log?service=h3": () => logB.promise,
        "/api/services/local-model-panel/services/qwen4/start": () => startRequest.promise
    });
    await flush();

    const qwen = localServiceCard("qwen4", "Qwen4");
    const h3 = localServiceCard("h3", "H3");

    harness.grid.dispatchEvent({ type: "click", target: qwen.logButton });
    harness.grid.dispatchEvent({ type: "click", target: h3.logButton });
    logB.resolve(await response({ success: true, text: "H3 LOG" }));
    await flush();
    assert.strictEqual(harness.logBody.textContent, "H3 LOG");

    logA.resolve(await response({ success: true, text: "QWEN STALE" }));
    await flush();
    assert.strictEqual(harness.logBody.textContent, "H3 LOG", "切换服务后旧日志响应不得覆盖当前服务");

    harness.logClose.dispatchEvent({ type: "click", target: harness.logClose });
    await flush();
    harness.grid.dispatchEvent({ type: "click", target: qwen.logButton });
    harness.logClose.dispatchEvent({ type: "click", target: harness.logClose });
    logReopen.resolve(await response({ success: true, text: "QWEN AFTER CLOSE" }));
    await flush();
    assert.notStrictEqual(harness.logBody.textContent, "QWEN AFTER CLOSE", "关闭后到达的旧日志不能盖回抽屉");

    harness.grid.dispatchEvent({ type: "click", target: qwen.startButton });
    const firstMessageTimer = harness.timeouts.find((timer) => timer.ms === 8000);
    assert(firstMessageTimer, "操作消息应设置 8 秒定时器");
    startRequest.resolve(await response({ success: true, message: "已启动" }));
    await flush();
    assert(harness.clearedTimeouts.includes(firstMessageTimer.id),
        "替换同一服务消息前必须清理旧定时器");
}

function promptMeta() {
    return {
        total: 96,
        groups: [{ slug: "dev", name: "开发", count: 96, categories: [{ name: "写代码", count: 96 }] }],
        sources: [{ id: "src", name: "来源", status: "imported", count: 96, license: "MIT", summary: "" }]
    };
}

function promptEntry(id, title) {
    return {
        id: id,
        title: title,
        preview: "preview " + title,
        sourceName: "来源",
        groupName: "开发",
        category: "写代码",
        license: "MIT",
        tags: []
    };
}

function createPromptHarness(routes) {
    const nodes = {
        ".entry-count": new FakeElement("strong"),
        ".visible-count": new FakeElement("span"),
        ".source-count": new FakeElement("span"),
        ".category-count": new FakeElement("span"),
        ".source-list": new FakeElement("div"),
        ".category-list": new FakeElement("div"),
        ".entry-list": new FakeElement("div"),
        ".entry-status": new FakeElement("p"),
        ".search-input": new FakeElement("input"),
        ".source-filter": new FakeElement("select"),
        ".group-filter": new FakeElement("select"),
        ".category-filter": new FakeElement("select"),
        ".status-filter": new FakeElement("select"),
        ".entry-dialog": new FakeElement("dialog"),
        ".dialog-title": new FakeElement("h2"),
        ".dialog-source": new FakeElement("p"),
        ".dialog-status": new FakeElement("p"),
        ".dialog-tags": new FakeElement("div"),
        ".dialog-prompt": new FakeElement("pre"),
        ".dialog-license": new FakeElement("p"),
        ".dialog-link": new FakeElement("a"),
        ".dialog-close": new FakeElement("button"),
        ".dialog-retry": new FakeElement("button"),
        ".copy-dialog-button": new FakeElement("button"),
        ".add-prompt-button": new FakeElement("button"),
        ".add-dialog": new FakeElement("dialog"),
        ".add-form": new FakeElement("form"),
        ".add-close": new FakeElement("button"),
        ".add-cancel-button": new FakeElement("button"),
        ".add-submit-button": new FakeElement("button"),
        ".add-title-input": new FakeElement("input"),
        ".add-category-input": new FakeElement("input"),
        ".add-tags-input": new FakeElement("input"),
        ".add-source-url-input": new FakeElement("input"),
        ".add-license-input": new FakeElement("input"),
        ".add-prompt-input": new FakeElement("textarea"),
        ".add-error": new FakeElement("p"),
        "#addCategoryOptions": new FakeElement("datalist")
    };
    nodes[".entry-status"].hidden = true;
    nodes[".dialog-status"].hidden = true;
    nodes[".dialog-retry"].hidden = true;
    nodes[".dialog-link"].hidden = true;
    Object.keys(nodes).forEach((selector) => {
        if (selector.indexOf("-input") !== -1 || selector === ".search-input" || selector.indexOf("-filter") !== -1) {
            nodes[selector].value = "";
        }
    });
    nodes[".source-filter"].value = "all";
    nodes[".group-filter"].value = "all";
    nodes[".category-filter"].value = "all";
    nodes[".status-filter"].value = "all";

    const navigation = {
        writeText: () => Promise.resolve()
    };
    const calls = [];
    const readyCallbacks = [];
    const document = {
        activeElement: null,
        body: new FakeElement("body"),
        addEventListener(type, callback) {
            if (type === "DOMContentLoaded") readyCallbacks.push(callback);
        },
        querySelector(selector) {
            return nodes[selector] || null;
        },
        createRange() {
            return { selectNodeContents() {} };
        }
    };
    const sandbox = {
        console: { log() {} },
        document,
        navigator: { clipboard: navigation },
        window: {
            requestAnimationFrame(callback) {
                callback();
                return 1;
            },
            setTimeout() {
                return 1;
            },
            clearTimeout() {},
            getSelection() {
                return { removeAllRanges() {}, addRange() {} };
            }
        },
        fetch(url, options) {
            calls.push(url);
            const route = routes[url];
            if (!route) return Promise.reject(new Error("unexpected fetch " + url));
            return route(url, options);
        }
    };
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.resolve(__dirname, "../../main/resources/static/prompt-console/prompt-console.js"), "utf8"), sandbox, { filename: "prompt-console.js" });
    return {
        nodes,
        navigator: navigation,
        calls,
        start() {
            readyCallbacks.forEach((callback) => callback());
        },
        async flush() {
            await flush();
        }
    };
}

async function testPromptSearchRaceAndPagination() {
    const pageA = deferred();
    const pageB = deferred();
    const pendingInitial = new Promise(() => {});
    const raceHarness = createPromptHarness({
        "/api/prompts/meta": () => response(promptMeta()),
        "/api/prompts?page=1&size=48": () => pendingInitial,
        "/api/prompts?page=1&size=48&keyword=A": () => pageA.promise,
        "/api/prompts?page=1&size=48&keyword=B": () => pageB.promise
    });
    raceHarness.start();
    await raceHarness.flush();

    raceHarness.nodes[".search-input"].value = "A";
    emit("change", raceHarness.nodes[".source-filter"], raceHarness.nodes[".source-filter"]);
    raceHarness.nodes[".search-input"].value = "B";
    emit("change", raceHarness.nodes[".source-filter"], raceHarness.nodes[".source-filter"]);
    pageB.resolve(await response({ total: 1, entries: [promptEntry(2, "B entry")] }));
    await raceHarness.flush();
    assert(raceHarness.nodes[".entry-list"].innerHTML.includes("B entry"));
    pageA.resolve(await response({ total: 1, entries: [promptEntry(1, "A entry")] }));
    await raceHarness.flush();
    assert(!raceHarness.nodes[".entry-list"].innerHTML.includes("A entry"), "旧搜索响应不能覆盖最新筛选");

    const page1 = deferred();
    const page2First = deferred();
    const page2Second = deferred();
    const page3 = deferred();
    let page2Calls = 0;
    let page3Calls = 0;
    const harness = createPromptHarness({
        "/api/prompts/meta": () => response(promptMeta()),
        "/api/prompts?page=1&size=48": () => page1.promise,
        "/api/prompts?page=2&size=48": () => {
            page2Calls += 1;
            return page2Calls === 1 ? page2First.promise : page2Second.promise;
        },
        "/api/prompts?page=3&size=48": () => {
            page3Calls += 1;
            return page3.promise;
        }
    });
    harness.start();
    await harness.flush();
    page1.resolve(await response({ total: 96, entries: [promptEntry(1, "Entry One")] }));
    await harness.flush();

    const loadMore = new FakeElement("button", { "data-load-more": "" });
    emit("click", loadMore, harness.nodes[".entry-list"]);
    emit("click", loadMore, harness.nodes[".entry-list"]);
    assert.strictEqual(page2Calls, 1, "加载中禁止重复翻页");

    page2First.reject(new Error("page two down"));
    await harness.flush();
    assert(harness.nodes[".entry-list"].innerHTML.includes("Entry One"), "翻页失败保留已加载内容");
    assert(harness.nodes[".entry-list"].innerHTML.includes("加载失败 · 点击重试"));

    emit("click", loadMore, harness.nodes[".entry-list"]);
    assert.strictEqual(page2Calls, 2, "失败后重试同一页");
    page2Second.resolve(await response({ total: 96, entries: [promptEntry(2, "Entry Two")] }));
    await harness.flush();
    assert(harness.nodes[".entry-list"].innerHTML.includes("Entry Two"));

    emit("click", loadMore, harness.nodes[".entry-list"]);
    assert.strictEqual(page3Calls, 1, "成功后才推进到下一页");
    page3.resolve(await response({ total: 96, entries: [promptEntry(3, "Entry Three")] }));
    await harness.flush();
}

async function testPromptDetailErrorRetryAndCopyFailure() {
    const detailFailure = deferred();
    let detailCalls = 0;
    const harness = createPromptHarness({
        "/api/prompts/meta": () => response(promptMeta()),
        "/api/prompts?page=1&size=48": () => response({ total: 1, entries: [promptEntry(7, "Entry Seven")] }),
        "/api/prompts/7": () => {
            detailCalls += 1;
            if (detailCalls === 1) {
                return detailFailure.promise;
            }
            return response({
                entry: {
                    id: 7,
                    title: "Detail Title",
                    prompt: "FULL PROMPT",
                    sourceName: "来源",
                    groupName: "开发",
                    category: "写代码",
                    license: "MIT",
                    sourceUrl: "https://example.com/source",
                    tags: []
                }
            });
        }
    });
    harness.start();
    await harness.flush();

    const entryButton = new FakeElement("button", { "data-entry-index": "0" });
    emit("click", entryButton, harness.nodes[".entry-list"]);
    detailFailure.reject(new Error("详情超时"));
    await harness.flush();
    assert(harness.nodes[".entry-dialog"].open, "详情失败时应打开可见弹窗");
    assert(harness.nodes[".dialog-status"].textContent.includes("详情加载失败"));
    assert.strictEqual(harness.nodes[".dialog-retry"].hidden, false);

    emit("click", harness.nodes[".dialog-retry"], harness.nodes[".dialog-retry"]);
    await harness.flush();
    assert.strictEqual(harness.nodes[".dialog-title"].textContent, "Detail Title");
    assert.strictEqual(harness.nodes[".dialog-prompt"].textContent, "FULL PROMPT");
    assert.strictEqual(harness.nodes[".dialog-status"].hidden, true);

    harness.navigator.writeText = () => Promise.reject(new Error("denied"));
    emit("click", harness.nodes[".copy-dialog-button"], harness.nodes[".copy-dialog-button"]);
    await harness.flush();
    assert.strictEqual(harness.nodes[".copy-dialog-button"].textContent, "复制失败");
    assert(harness.nodes[".dialog-status"].textContent.includes("无法写入剪贴板"));
}

async function main() {
    await testOnDemandStatusWinsOverCache();
    await testStartFlowAndVerifiedFallback();
    await testStartFailureMessageIsVisible();
    await testAggregateFailureStaysUnknown();
    await testTrustedAppUrlRejectsAmbiguousValues();
    await testLocalLogRaceAndMessageTimers();
    await testPromptSearchRaceAndPagination();
    await testPromptDetailErrorRetryAndCopyFailure();
    console.log("service health, on-demand start and local console race tests passed");
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
