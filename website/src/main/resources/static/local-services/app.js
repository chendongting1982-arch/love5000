(function () {
    "use strict";
    var grid = document.querySelector("[data-service-grid]");
    if (!grid) return;
    var feedback = document.querySelector("[data-console-feedback]");
    var systemEl = document.querySelector("[data-system]");
    var systemStrip = document.querySelector("[data-system-strip]");
    var assetsEl = document.querySelector("[data-assets]");
    var drawer = document.getElementById("log-drawer");
    var logTitle = document.querySelector("[data-log-title]");
    var logBody = document.querySelector("[data-log-body]");
    var logClose = document.querySelector("[data-log-close]");
    var heroImage = document.querySelector("[data-hero-image]");
    var BASE = "/api/services/local-model-panel";
    var state = null;
    var messages = {};
    var busy = {};
    var panelReady = false;
    var logService = null;
    var logTriggerId = null;
    var logTimer = null;
    var logRequestSeq = 0;
    var drawerHideTimer = null;
    var feedbackTimer = null;

    if (heroImage) {
        var markHeroMissing = function () {
            heroImage.classList.add("is-missing");
        };
        heroImage.addEventListener("error", markHeroMissing);
        if (heroImage.complete && heroImage.naturalWidth === 0) markHeroMissing();
    }

    function escapeHtml(value) {
        return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
        });
    }

    function formatDuration(seconds) {
        if (seconds == null) return "—";
        if (seconds < 60) return seconds + " 秒";
        if (seconds < 3600) return Math.floor(seconds / 60) + " 分 " + (seconds % 60) + " 秒";
        return Math.floor(seconds / 3600) + " 小时 " + Math.floor((seconds % 3600) / 60) + " 分";
    }

    function stripAnsi(text) {
        return String(text || "").replace(/\u001b\[[0-9;]*m/g, "");
    }

    function setFeedback(text, error) {
        if (!feedback) return;
        feedback.textContent = text || "";
        feedback.classList.toggle("is-error", !!error);
        clearTimeout(feedbackTimer);
        if (text) {
            feedbackTimer = window.setTimeout(function () {
                feedback.textContent = "";
                feedback.classList.remove("is-error");
            }, 8000);
        }
    }

    function setSystem(text, error) {
        if (!systemStrip) return;
        systemStrip.textContent = text;
        systemStrip.classList.toggle("is-error", !!error);
    }

    function setHeaderSystem() {
        if (!systemEl || !state) return;
        var system = state.system || {};
        var ram = system.ram_total_gb
            ? Number(system.ram_avail_gb).toFixed(1) + " / " + Number(system.ram_total_gb).toFixed(1) + " GB"
            : "—";
        systemEl.textContent = "内存 " + ram + " · " + (state.now || "—");
    }

    function request(path, options) {
        return fetch(path, options || { cache: "no-store" }).then(function (response) {
            return response.json().catch(function () {
                return {};
            }).then(function (body) {
                if (!response.ok || !body.success) throw new Error(body.message || "请求失败");
                return body;
            });
        });
    }

    function renderConnectionError(message) {
        if (state) return;
        grid.innerHTML = '<p class="empty-state is-error">' + escapeHtml(message) + "</p>";
    }

    function ensurePanel() {
        return request(BASE + "/start", {
            method: "POST",
            cache: "no-store",
            headers: { "X-Love530-Local": "1" }
        }).then(function () {
            panelReady = true;
        }).catch(function (error) {
            panelReady = false;
            setSystem("本地模型控制台未就绪 · 10 秒后自动重试", true);
            setFeedback("无法启动本地模型控制台：" + error.message, true);
            renderConnectionError("暂时无法连接本地模型控制台，10 秒后自动重试。");
            throw error;
        });
    }

    function loadState() {
        return request(BASE + "/state").then(function (body) {
            state = body.state || {};
            panelReady = true;
            setSystem("本地模型控制台在线 · 每 10 秒刷新");
            render();
        });
    }

    function handleStateFailure(error) {
        panelReady = false;
        setSystem("本地模型控制台状态读取失败 · 10 秒后自动重试", true);
        setFeedback("读取本地模型控制台状态失败，正在重试：" + error.message, true);
        renderConnectionError("暂时无法读取本地模型控制台，10 秒后自动重试。");
    }

    function requestState() {
        return loadState().catch(handleStateFailure);
    }

    function ensureAndLoad() {
        return ensurePanel().then(requestState).catch(function () {});
    }

    function refresh() {
        if (!panelReady) {
            ensureAndLoad();
            return;
        }
        requestState();
    }

    function setMessage(id, text, error) {
        var previous = messages[id];
        if (previous && previous.timer) {
            clearTimeout(previous.timer);
        }
        messages[id] = { text: text, error: !!error };
        messages[id].timer = window.setTimeout(function () {
            delete messages[id];
            render();
        }, 8000);
    }

    function findServiceCard(id) {
        var cards = grid.querySelectorAll("[data-service-id]");
        for (var index = 0; index < cards.length; index += 1) {
            if (cards[index].getAttribute("data-service-id") === id) return cards[index];
        }
        return null;
    }

    function captureGridFocus() {
        var active = document.activeElement;
        if (!active || !grid.contains(active)) return null;
        var card = active.closest("[data-service-id]");
        if (!card) return null;
        var id = card.getAttribute("data-service-id");
        if (active.hasAttribute("data-action")) {
            return { id: id, action: active.getAttribute("data-action") };
        }
        if (active.hasAttribute("data-open-app")) {
            return { id: id, open: true };
        }
        return null;
    }

    function restoreGridFocus(token) {
        if (!token) return;
        var card = findServiceCard(token.id);
        if (!card) return;
        var target = token.action
            ? card.querySelector('[data-action="' + token.action + '"]')
            : card.querySelector("[data-open-app]");
        if (!target) return;
        if (target.disabled || target.getAttribute("aria-disabled") === "true" || target.getAttribute("tabindex") === "-1") return;
        try {
            target.focus({ preventScroll: true });
        } catch (error) {
            target.focus();
        }
    }

    function cardHtml(service) {
        var id = escapeHtml(service.id);
        var running = !!service.running;
        var runnable = service.runnable !== false;
        var isBusy = !!busy[service.id];
        var meta = [];
        if (service.port) meta.push("端口 " + escapeHtml(service.port));
        if (service.size_gb) meta.push("体积 " + Number(service.size_gb).toFixed(1) + " GB");
        if (running && service.uptime_s != null) meta.push("运行 " + formatDuration(service.uptime_s));
        var statusText = isBusy ? "操作中…" : (running ? "运行中" : (!runnable ? "未配置" : "已停止"));
        var stateClass = "card " + (running ? "is-online" : "is-offline")
            + (!running && !runnable ? " is-unconfigured" : "")
            + (isBusy ? " is-busy" : "");
        var detail = service.detail ? escapeHtml(service.detail)
            : (!running && !runnable ? "面板未配置启动命令，可查看日志。" : "");
        var hint = service.hint ? '<p class="card-hint">' + escapeHtml(service.hint) + "</p>" : "";
        var message = messages[service.id]
            ? '<p class="feedback' + (messages[service.id].error ? " is-error" : "") + '" data-feedback>'
                + escapeHtml(messages[service.id].text) + "</p>"
            : '<p class="feedback" data-feedback></p>';
        return '<article class="' + stateClass + '" data-service-id="' + id
            + '" id="service-' + id + '">'
            + '<div class="card-identity"><span class="service-type">' + escapeHtml(service.kind || "本机服务")
            + "</span><h3>" + escapeHtml(service.name) + "</h3>" + hint + "</div>"
            + '<div class="card-state"><span class="status" data-status role="status">' + statusText + "</span>"
            + '<p class="card-meta">' + (meta.length ? meta.join(" · ") : "端口与运行信息待读取") + "</p>"
            + (detail ? '<p class="model-state">' + detail + "</p>" : "") + "</div>"
            + '<div class="card-controls"><div class="actions">'
            + '<button' + (!running && runnable && !isBusy ? ' class="primary"' : "")
            + ' data-action="start"' + (!runnable || running || isBusy ? " disabled" : "") + ">启动</button>"
            + '<button class="stop" data-action="stop"' + (!running || isBusy ? " disabled" : "") + ">停止</button>"
            + '<button data-action="log">日志</button>'
            + "</div>"
            + (service.url
                ? (running
                    ? '<a class="open-app is-primary" data-open-app href="'
                        + escapeHtml(service.url) + '" target="_blank" rel="noopener">打开 <span aria-hidden="true">↗</span></a>'
                    : '<span class="open-app is-disabled" aria-disabled="true">打开 <span aria-hidden="true">↗</span></span>')
                : "")
            + "</div>"
            + message
            + "</article>";
    }

    function renderAssets() {
        if (!assetsEl) return;
        var assets = Array.isArray(state.assets) ? state.assets : [];
        assetsEl.innerHTML = assets.map(function (asset) {
            return '<div class="asset-row"><div class="asset-title"><strong>' + escapeHtml(asset.name)
                + '</strong><span class="asset-kind">' + escapeHtml(asset.kind || "") + "</span></div>"
                + '<span class="asset-size">' + (asset.size_gb ? Number(asset.size_gb).toFixed(2) + " GB" : "—") + "</span>"
                + "<p>" + escapeHtml(asset.path || "") + (asset.note ? " — " + escapeHtml(asset.note) : "") + "</p></div>";
        }).join("");
        var section = assetsEl.closest(".assets-section");
        if (section) section.hidden = !assets.length;
    }

    function render() {
        if (!state) return;
        setHeaderSystem();
        var services = Array.isArray(state.services) ? state.services : [];
        var focusToken = captureGridFocus();
        grid.innerHTML = services.length ? services.map(cardHtml).join("")
            : '<p class="empty-state">本地模型控制台还没有配置服务。</p>';
        renderAssets();
        restoreGridFocus(focusToken);
    }

    function act(id, action) {
        if (busy[id]) return;
        busy[id] = true;
        setMessage(id, action === "start" ? "正在启动，请稍候…" : "正在停止，请稍候…");
        render();
        request(BASE + "/services/" + encodeURIComponent(id) + "/" + action, {
            method: "POST",
            cache: "no-store",
            headers: { "X-Love530-Local": "1" }
        }).then(function (body) {
            setMessage(id, body.message || "操作完成");
        }).catch(function (error) {
            setMessage(id, error.message, true);
        }).then(function () {
            busy[id] = false;
            render();
            window.setTimeout(requestState, 1500);
            window.setTimeout(requestState, 4500);
        });
    }

    function pullLog() {
        if (!logService) return;
        var requestedService = logService;
        var sequence = logRequestSeq + 1;
        logRequestSeq = sequence;
        request(BASE + "/log?service=" + encodeURIComponent(requestedService)).then(function (body) {
            if (sequence !== logRequestSeq || logService !== requestedService) return;
            if (logBody) logBody.textContent = stripAnsi(body.text) || "（还没有日志，先启动一次）";
        }).catch(function (error) {
            if (sequence !== logRequestSeq || logService !== requestedService) return;
            if (logBody) logBody.textContent = error.message;
        });
    }

    function openLog(id, name) {
        if (!drawer) return;
        logService = id;
        logTriggerId = id;
        logRequestSeq += 1;
        clearTimeout(drawerHideTimer);
        drawer.hidden = false;
        drawer.removeAttribute("inert");
        drawer.offsetWidth;
        drawer.classList.add("open");
        drawer.setAttribute("aria-hidden", "false");
        if (logTitle) logTitle.textContent = "日志 · " + name;
        if (logBody) logBody.textContent = "正在读取…";
        if (logClose) logClose.focus();
        pullLog();
        clearInterval(logTimer);
        logTimer = window.setInterval(pullLog, 2000);
    }

    function closeLog() {
        if (!logService) return;
        logService = null;
        logRequestSeq += 1;
        clearInterval(logTimer);
        var triggerId = logTriggerId;
        logTriggerId = null;
        if (drawer) {
            drawer.classList.remove("open");
            drawer.setAttribute("inert", "");
            clearTimeout(drawerHideTimer);
            drawerHideTimer = window.setTimeout(function () {
                if (!logService) drawer.hidden = true;
            }, 260);
        }
        if (triggerId) {
            var card = findServiceCard(triggerId);
            var trigger = card ? card.querySelector('[data-action="log"]') : null;
            if (trigger) trigger.focus();
        }
        if (drawer) drawer.setAttribute("aria-hidden", "true");
    }

    grid.addEventListener("click", function (event) {
        var openLink = event.target.closest("[data-open-app]");
        if (openLink && openLink.getAttribute("aria-disabled") === "true") {
            event.preventDefault();
            return;
        }
        var button = event.target.closest("[data-action]");
        if (!button || button.disabled) return;
        var card = button.closest("[data-service-id]");
        if (!card) return;
        var id = card.getAttribute("data-service-id");
        if (button.getAttribute("data-action") === "log") {
            var title = card.querySelector("h3");
            openLog(id, title ? title.textContent : id);
            return;
        }
        act(id, button.getAttribute("data-action"));
    });

    if (logClose) logClose.addEventListener("click", closeLog);
    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && logService) closeLog();
    });

    ensureAndLoad();
    window.setInterval(refresh, 10000);
}());
