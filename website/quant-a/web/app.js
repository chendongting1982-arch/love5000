const state = {
    busy: false,
    activeAction: null,
    interactionVersion: 0,
    paramNotice: false,
};

const ACTIONS = {
    sync: { button: "syncButton", running: "同步中" },
    score: { button: "scoreButton", running: "评分中" },
    backtest: { button: "backtestButton", running: "回测中" },
};

const els = {
    serviceStatus: document.querySelector("#serviceStatus"),
    providerStatus: document.querySelector("#providerStatus"),
    modelStatus: document.querySelector("#modelStatus"),
    notice: document.querySelector("#notice"),
    syncButton: document.querySelector("#syncButton"),
    scoreButton: document.querySelector("#scoreButton"),
    backtestButton: document.querySelector("#backtestButton"),
    startDate: document.querySelector("#startDate"),
    endDate: document.querySelector("#endDate"),
    scoreDate: document.querySelector("#scoreDate"),
    indexCodes: document.querySelector("#indexCodes"),
    initialCash: document.querySelector("#initialCash"),
    scoreMeta: document.querySelector("#scoreMeta"),
    scoreTableBody: document.querySelector("#scoreTableBody"),
    backtestMeta: document.querySelector("#backtestMeta"),
    metricsList: document.querySelector("#metricsList"),
    biasList: document.querySelector("#biasList"),
    summaryMeta: document.querySelector("#summaryMeta"),
    summaryContent: document.querySelector("#summaryContent"),
    ordersMeta: document.querySelector("#ordersMeta"),
    orderTableBody: document.querySelector("#orderTableBody"),
};

const paramFields = [
    els.startDate,
    els.endDate,
    els.scoreDate,
    els.indexCodes,
    els.initialCash,
];

document.addEventListener("DOMContentLoaded", () => {
    bindActions();
    loadStatus();
});

function bindActions() {
    els.syncButton.addEventListener("click", () => runAction("sync"));
    els.scoreButton.addEventListener("click", () => runAction("score"));
    els.backtestButton.addEventListener("click", () => runAction("backtest"));
    paramFields.forEach((input) => {
        const clearRelated = () => {
            if (input === els.startDate || input === els.endDate) {
                clearFieldError(els.startDate);
                clearFieldError(els.endDate);
            } else {
                clearFieldError(input);
            }
        };
        const handleEdit = () => {
            state.interactionVersion += 1;
            clearRelated();
            const stillInvalid = paramFields.some((field) => field.hasAttribute("aria-invalid"));
            if (state.paramNotice && !stillInvalid) {
                state.paramNotice = false;
                showNotice("等待操作。", "info");
            }
        };
        input.addEventListener("input", handleEdit);
        input.addEventListener("change", handleEdit);
    });
}

async function loadStatus() {
    const versionAtStart = state.interactionVersion;
    try {
        const payload = await requestJson("/api/status");
        const data = payload.data || {};
        els.serviceStatus.textContent = `${data.service || "quant-a"} 正常`;
        els.providerStatus.textContent = data.provider || "-";
        els.modelStatus.textContent = data.model_version || "-";
        if (state.interactionVersion === versionAtStart) {
            renderDataIntegrity(data.data_integrity || {});
        }
    } catch (error) {
        els.serviceStatus.textContent = "不可用";
        els.providerStatus.textContent = "-";
        els.modelStatus.textContent = "-";
        if (state.interactionVersion === versionAtStart) {
            showNotice(`状态加载失败：${error.message}`, "error");
        }
    }
}

async function runAction(type) {
    if (state.busy) {
        return;
    }

    state.interactionVersion += 1;
    const params = readParams(type);
    if (!params) {
        return;
    }

    state.paramNotice = false;
    clearActionResults();
    setBusy(true, type);
    try {
        if (type === "sync") {
            showNotice("正在检查今日数据快照...", "loading");
            const payload = await requestJson("/api/data/sync-daily", {
                method: "POST",
                body: JSON.stringify({
                    start_date: params.startDate,
                    end_date: params.endDate,
                    index_codes: params.indexCodes,
                }),
            });
            const syncData = payload.data || {};
            renderSyncResult(syncData);
            const syncOutcome = showDailySyncNotice(syncData);
            markActionResult(type, syncOutcome === "syncing" ? "syncing" : "success");
        }

        if (type === "score") {
            showNotice("正在计算多因子评分...", "loading");
            const payload = await requestJson("/api/scores/run", {
                method: "POST",
                body: JSON.stringify({
                    trade_date: params.scoreDate,
                    index_codes: params.indexCodes,
                }),
            });
            renderScores(payload.data || {});
            const scores = Array.isArray(payload.data?.scores) ? payload.data.scores : [];
            if (scores.length > 0) {
                showNotice("评分运行完成。结果仅表示模型排序信号，不代表交易指令。", "success");
                markActionResult(type, "success");
            } else {
                showNotice("评分运行完成，但没有可展示的评分结果。请先确认本地行情、估值和财务数据完整。", "warning");
                markActionResult(type, "warning");
            }
        }

        if (type === "backtest") {
            showNotice("正在运行回测，请稍候...", "loading");
            const payload = await requestJson("/api/backtests/run", {
                method: "POST",
                body: JSON.stringify({
                    start_date: params.startDate,
                    end_date: params.endDate,
                    index_codes: params.indexCodes,
                    initial_cash: params.initialCash,
                }),
            });
            renderBacktest(payload.data || {});
            showNotice("回测运行完成。请结合披露区检查数据和执行假设。", "success");
            markActionResult(type, "success");
        }
    } catch (error) {
        showNotice(`操作失败：${error.message}`, "error");
        markActionResult(type, "error");
    } finally {
        setBusy(false);
    }
}

function readParams(type) {
    clearAllFieldErrors();
    const indexCodes = els.indexCodes.value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
    const initialCash = toFiniteNumber(els.initialCash.value);
    const errors = [];

    if (type === "sync" || type === "backtest") {
        if (!els.startDate.value) {
            errors.push(setFieldError(els.startDate, "请填写开始日期。"));
        }
        if (!els.endDate.value) {
            errors.push(setFieldError(els.endDate, "请填写结束日期。"));
        }
        if (els.startDate.value && els.endDate.value && els.startDate.value > els.endDate.value) {
            errors.push(setFieldError(els.endDate, "结束日期不能早于开始日期。"));
        }
        if (indexCodes.length === 0) {
            errors.push(setFieldError(els.indexCodes, "请至少填写一个指数池代码。"));
        }
    }

    if (type === "score") {
        if (!els.scoreDate.value) {
            errors.push(setFieldError(els.scoreDate, "请填写评分日期。"));
        }
        if (indexCodes.length === 0) {
            errors.push(setFieldError(els.indexCodes, "请至少填写一个指数池代码。"));
        }
    }

    if (type === "backtest" && (initialCash === null || initialCash <= 0)) {
        errors.push(setFieldError(els.initialCash, "初始资金必须为大于 0 的数字。"));
    }

    if (errors.length > 0) {
        const first = errors[0];
        showNotice(`参数有误：${first.message} 请修正标红项后再运行。`, "error");
        state.paramNotice = true;
        first.input.focus();
        return null;
    }

    return {
        startDate: els.startDate.value,
        endDate: els.endDate.value,
        scoreDate: els.scoreDate.value,
        indexCodes,
        initialCash,
    };
}

function fieldErrorElement(input) {
    return document.querySelector(`#${input.id}Error`);
}

function setFieldError(input, message) {
    input.setAttribute("aria-invalid", "true");
    const field = input.closest(".field");
    if (field) {
        field.classList.add("has-error");
    }
    const errorEl = fieldErrorElement(input);
    if (errorEl) {
        errorEl.textContent = message;
    }
    return { input, message };
}

function clearFieldError(input) {
    if (!input.hasAttribute("aria-invalid")) {
        return;
    }
    input.removeAttribute("aria-invalid");
    const field = input.closest(".field");
    if (field) {
        field.classList.remove("has-error");
    }
    const errorEl = fieldErrorElement(input);
    if (errorEl) {
        errorEl.textContent = "";
    }
}

function clearAllFieldErrors() {
    paramFields.forEach((input) => clearFieldError(input));
}

function clearActionResults() {
    Object.values(ACTIONS).forEach((config) => {
        delete els[config.button].dataset.result;
    });
}

function markActionResult(type, result) {
    els[ACTIONS[type].button].dataset.result = result;
}

function renderDataIntegrity(integrity) {
    if (integrity.latest_score_date) {
        els.scoreDate.value = integrity.latest_score_date;
        els.scoreMeta.textContent = `最新可评分日期 ${integrity.latest_score_date}`;
    } else {
        els.scoreDate.value = "";
        els.scoreMeta.textContent = "暂无可评分日期";
    }

    if (integrity.score_ready) {
        const readyCount = toFiniteNumber(integrity.score_ready_stock_count);
        showNotice(`本地数据可评分，覆盖 ${readyCount ?? 0} 只股票。`, "success");
        return;
    }

    const reasons = Array.isArray(integrity.blocking_reasons) ? integrity.blocking_reasons : [];
    if (reasons.length > 0) {
        showNotice(`本地数据暂不可评分：${reasons.join("；")}`, "error");
    }
}

async function requestJson(url, options = {}) {
    const response = await fetch(url, {
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {}),
        },
        ...options,
    });
    let payload;
    try {
        payload = await response.json();
    } catch (error) {
        throw new Error(`接口返回不是 JSON：${response.status}`);
    }
    if (!response.ok || payload.success === false) {
        throw new Error(payload.message || `HTTP ${response.status}`);
    }
    return payload;
}

function renderSyncResult(data) {
    const parts = [
        ["数据版本", data.data_version],
        ["状态", renderSyncStatus(data.status, data.cache_hit)],
        ["交易日", data.calendar_count],
        ["股票", data.stock_count],
        ["行情", data.daily_bar_count],
        ["指数成分", data.index_member_count],
    ].map(([label, value]) => `${label}: ${escapeHtml(value ?? "-")}`);
    els.summaryMeta.textContent = "数据同步";
    els.summaryContent.innerHTML = `<p>${parts.join(" / ")}</p>`;
}

function showDailySyncNotice(data) {
    if (data.status === "syncing") {
        const remaining = syncRemainingText(data);
        showNotice(`${data.message || "今日数据同步正在执行，请稍后查看。"}${remaining}`, "loading");
        return "syncing";
    }
    if (data.cache_hit) {
        showNotice("今日数据已同步，已直接复用本地快照。", "success");
        return "success";
    }
    showNotice("今日数据同步完成，可继续运行评分或回测。", "success");
    return "success";
}

function syncRemainingText(data) {
    const marketRemaining = toFiniteNumber(data.market_remaining_count);
    const valuationRemaining = toFiniteNumber(data.valuation_remaining_count);
    const parts = [];
    if (marketRemaining !== null && marketRemaining > 0) {
        parts.push(`行情剩余 ${marketRemaining} 只`);
    }
    if (valuationRemaining !== null && valuationRemaining > 0) {
        parts.push(`估值剩余 ${valuationRemaining} 只`);
    }
    return parts.length > 0 ? `（${parts.join("，")}）` : "";
}

function renderSyncStatus(status, cacheHit) {
    if (status === "syncing") {
        return "同步中";
    }
    if (cacheHit || status === "cached") {
        return "今日缓存";
    }
    if (status === "synced") {
        return "刚刚同步";
    }
    return status || "-";
}

function renderScores(data) {
    const scores = Array.isArray(data.scores) ? data.scores : [];
    els.scoreMeta.textContent = data.trade_date ? `评分日期 ${data.trade_date}` : "评分完成";

    if (scores.length === 0) {
        els.scoreTableBody.innerHTML = '<tr><td colspan="5" class="empty">没有可展示的评分结果，请先确认本地行情、估值和财务数据完整。</td></tr>';
        return;
    }

    els.scoreTableBody.innerHTML = scores.map((score) => `
        <tr>
            <td class="num">${escapeHtml(score.rank)}</td>
            <td>${escapeHtml(score.code)}</td>
            <td>${escapeHtml(score.name)}</td>
            <td>${escapeHtml(score.industry)}</td>
            <td class="num">${formatNumber(score.total_score, 4)}</td>
        </tr>
    `).join("");
}

function renderBacktest(data) {
    const report = data.report || {};
    const backtest = data.backtest || {};
    const metrics = report.metrics || {};
    const nav = Array.isArray(report.nav) ? report.nav : [];
    const orders = Array.isArray(report.orders) ? report.orders : [];
    const biases = Array.isArray(report.known_biases) ? report.known_biases : [];
    const skipped = Array.isArray(data.skipped_score_dates) ? data.skipped_score_dates : [];

    els.backtestMeta.textContent = report.experiment_id || backtest.experiment_id || "回测完成";
    const totalReturn = toFiniteNumber(metrics.total_return);
    let returnTone = "";
    if (totalReturn !== null && totalReturn > 0) {
        returnTone = "up";
    } else if (totalReturn !== null && totalReturn < 0) {
        returnTone = "down";
    }
    els.metricsList.innerHTML = metricHtml("起始净值", formatNumber(metrics.start_nav, 4))
        + metricHtml("结束净值", formatNumber(metrics.end_nav, 4))
        + metricHtml("区间收益", formatPercent(metrics.total_return), returnTone)
        + metricHtml("最大回撤", formatPercent(metrics.max_drawdown))
        + metricHtml("订单数", formatNumber(metrics.order_count, 0));

    renderBiases(biases, skipped);
    renderSummary(nav, orders);
    renderOrders(orders);
}

function renderBiases(biases, skipped) {
    const items = biases.map((bias) => `
        <li>
            <strong>${escapeHtml(bias.bias_type)} · ${escapeHtml(bias.severity)}</strong>
            <span>${escapeHtml(bias.impact_description)}</span>
            <small>${escapeHtml(bias.mitigation)}</small>
        </li>
    `);

    if (skipped.length > 0) {
        items.push(`<li><strong>评分日期跳过</strong><span>${skipped.length} 个评分日期未纳入回测。</span></li>`);
    }

    items.push("<li>本页面展示的是历史数据研究输出，不构成确定性收益判断或投资建议。</li>");
    els.biasList.innerHTML = items.join("");
}

function renderSummary(nav, orders) {
    const filledOrders = orders.filter((order) => order.order_status === "filled").length;
    const rejectedOrders = orders.filter((order) => order.order_status === "rejected").length;
    const validEntries = [];
    nav.forEach((item) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
            return;
        }
        const value = toFiniteNumber(item.nav);
        if (value === null) {
            return;
        }
        validEntries.push({
            date: item.trade_date != null ? String(item.trade_date) : "",
            value,
            marketValue: toFiniteNumber(item.market_value),
        });
    });
    const latestNav = validEntries[validEntries.length - 1];
    const points = validEntries.map((entry) => ({ date: entry.date, value: entry.value }));

    els.summaryMeta.textContent = "回测摘要";
    els.summaryContent.innerHTML = `
        <p>最近 NAV：${latestNav ? `${escapeHtml(latestNav.date || "—")} / ${formatNumber(latestNav.value, 4)}` : "-"}</p>
        <p>订单：${orders.length} 条，成交 ${filledOrders} 条，未成交 ${rejectedOrders} 条。</p>
        <p>最近持仓市值：${latestNav ? formatCurrency(latestNav.marketValue) : "-"}</p>
        ${buildNavChart(points)}
    `;
}

function buildNavChart(points) {
    const series = [];
    (Array.isArray(points) ? points : []).forEach((point) => {
        if (!point || typeof point !== "object") {
            return;
        }
        const value = toFiniteNumber(point.value);
        if (value === null) {
            return;
        }
        series.push({
            date: point.date != null ? String(point.date) : "",
            value,
        });
    });

    if (series.length === 0) {
        return `
            <div class="nav-chart">
                <p class="nav-empty">本次回测没有可绘制的净值数据。</p>
            </div>`;
    }

    const width = 560;
    const height = 180;
    const padX = 16;
    const padTop = 26;
    const padBottom = 24;
    const plotWidth = width - padX * 2;
    const plotHeight = height - padTop - padBottom;
    const values = series.map((point) => point.value);
    const minValue = values.reduce((min, value) => Math.min(min, value), values[0]);
    const maxValue = values.reduce((max, value) => Math.max(max, value), values[0]);
    const isFlat = maxValue - minValue < 1e-12;
    const range = maxValue - minValue;
    const padding = isFlat ? 0 : range * 0.12;
    const low = isFlat ? minValue : minValue - padding;
    const high = isFlat ? maxValue : maxValue + padding;
    const span = high - low || 1;
    const xAt = (index) => (series.length === 1 ? width / 2 : padX + (index / (series.length - 1)) * plotWidth);
    const yAt = (value) => (isFlat ? padTop + plotHeight / 2 : padTop + ((high - value) / span) * plotHeight);
    const coords = series.map((point, index) => ({
        x: xAt(index),
        y: yAt(point.value),
        date: point.date,
        value: point.value,
    }));
    const linePath = coords
        .map((coord, index) => `${index === 0 ? "M" : "L"}${coord.x.toFixed(2)} ${coord.y.toFixed(2)}`)
        .join(" ");
    const bottomY = padTop + plotHeight;
    const areaPath = series.length > 1
        ? `${linePath} L${coords[coords.length - 1].x.toFixed(2)} ${bottomY.toFixed(2)} L${coords[0].x.toFixed(2)} ${bottomY.toFixed(2)} Z`
        : "";
    const gridYs = [padTop, padTop + plotHeight / 2, bottomY];
    const grid = gridYs.map((y) => `
        <line class="nav-grid" x1="${padX}" y1="${y.toFixed(2)}" x2="${width - padX}" y2="${y.toFixed(2)}"></line>
    `).join("");
    const start = series[0];
    const end = series[series.length - 1];
    const startValue = formatNumber(start.value, 4);
    const endValue = formatNumber(end.value, 4);
    const startDate = escapeHtml(start.date || "—");
    const endDate = escapeHtml(end.date || "—");
    const lastCoord = coords[coords.length - 1];
    const dots = series.length > 1
        ? `<circle class="nav-dot" cx="${coords[0].x.toFixed(2)}" cy="${coords[0].y.toFixed(2)}" r="3.2"></circle>
           <circle class="nav-dot" cx="${lastCoord.x.toFixed(2)}" cy="${lastCoord.y.toFixed(2)}" r="3.6"></circle>`
        : `<circle class="nav-dot" cx="${lastCoord.x.toFixed(2)}" cy="${lastCoord.y.toFixed(2)}" r="3.6"></circle>`;
    const ariaLabel = `净值曲线：起点 ${start.date || "未知日期"} ${startValue}，终点 ${end.date || "未知日期"} ${endValue}。`;
    let note = "";
    if (series.length === 1) {
        note = '<p class="nav-note">仅有 1 个有效净值点，未连线。</p>';
    } else if (isFlat) {
        note = '<p class="nav-note">区间内净值保持不变。</p>';
    }

    return `
        <figure class="nav-chart">
            <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(ariaLabel)}" preserveAspectRatio="xMidYMid meet">
                <title>${escapeHtml(ariaLabel)}</title>
                <defs>
                    <linearGradient id="navAreaGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#0f7a72" stop-opacity="0.2"></stop>
                        <stop offset="100%" stop-color="#0f7a72" stop-opacity="0.02"></stop>
                    </linearGradient>
                </defs>
                ${grid}
                ${areaPath ? `<path class="nav-area" d="${areaPath}"></path>` : ""}
                ${series.length > 1 ? `<path class="nav-line" d="${linePath}"></path>` : ""}
                ${dots}
                <text class="nav-label" x="${padX}" y="${height - 7}" text-anchor="start">${escapeHtml(startValue)}</text>
                <text class="nav-label" x="${width - padX}" y="16" text-anchor="end">${escapeHtml(endValue)}</text>
            </svg>
            <figcaption class="nav-legend">
                <span><b>起点</b>${startDate} · ${escapeHtml(startValue)}</span>
                <span><b>终点</b>${endDate} · ${escapeHtml(endValue)}</span>
            </figcaption>
            ${note}
        </figure>`;
}

function renderOrders(orders) {
    if (!els.orderTableBody) {
        return;
    }

    const recentOrders = orders.slice(-20).reverse();
    els.ordersMeta.textContent = orders.length > 0
        ? `共 ${orders.length} 条，显示最近 ${recentOrders.length} 条`
        : "无操作记录";

    if (recentOrders.length === 0) {
        els.orderTableBody.innerHTML = '<tr><td colspan="8" class="empty">本次回测没有产生操作流水。</td></tr>';
        return;
    }

    els.orderTableBody.innerHTML = recentOrders.map((order) => `
        <tr>
            <td>${escapeHtml(order.signal_date)}</td>
            <td>${escapeHtml(order.trade_date)}</td>
            <td>${escapeHtml(order.code)}</td>
            <td>${renderSide(order.side)}</td>
            <td class="num">${formatNumber(order.filled_quantity, 0)}</td>
            <td class="num">${formatNumber(order.filled_price, 4)}</td>
            <td>${renderOrderStatus(order.order_status)}</td>
            <td class="wrap">${escapeHtml(order.reject_reason || "-")}</td>
        </tr>
    `).join("");
}

function renderSide(side) {
    if (side === "buy") {
        return '<span class="side-badge side-buy">买入</span>';
    }
    if (side === "sell") {
        return '<span class="side-badge side-sell">卖出</span>';
    }
    return `<span class="side-badge">${escapeHtml(side || "-")}</span>`;
}

function renderOrderStatus(status) {
    if (status === "filled") {
        return '<span class="status-badge status-filled">已成交</span>';
    }
    if (status === "rejected") {
        return '<span class="status-badge status-rejected">已拒绝</span>';
    }
    return `<span class="status-badge">${escapeHtml(status || "-")}</span>`;
}

function metricHtml(label, value, tone = "") {
    const className = tone ? ` class="metric-${tone}"` : "";
    return `<div${className}><dt>${label}</dt><dd>${value ?? "-"}</dd></div>`;
}

function setBusy(isBusy, type = null) {
    state.busy = isBusy;
    state.activeAction = isBusy ? type : null;
    Object.entries(ACTIONS).forEach(([action, config]) => {
        const button = els[config.button];
        const isActive = isBusy && action === type;
        button.disabled = isBusy;
        button.classList.toggle("is-running", isActive);
        if (isActive) {
            button.dataset.label = button.dataset.label || button.textContent;
            button.textContent = config.running;
            button.setAttribute("aria-busy", "true");
        } else {
            if (button.dataset.label) {
                button.textContent = button.dataset.label;
                delete button.dataset.label;
            }
            button.removeAttribute("aria-busy");
        }
    });
}

function showNotice(message, type) {
    els.notice.textContent = message;
    els.notice.dataset.type = type || "info";
}

function toFiniteNumber(value) {
    if (typeof value === "number") {
        return Number.isFinite(value) ? value : null;
    }
    if (typeof value === "string") {
        const trimmed = value.trim();
        if (trimmed === "") {
            return null;
        }
        const number = Number(trimmed);
        return Number.isFinite(number) ? number : null;
    }
    return null;
}

function formatNumber(value, digits = 2) {
    const number = toFiniteNumber(value);
    if (number === null) {
        return "-";
    }
    return number.toLocaleString("zh-CN", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    });
}

function formatPercent(value) {
    const number = toFiniteNumber(value);
    if (number === null) {
        return "-";
    }
    return `${(number * 100).toFixed(2)}%`;
}

function formatCurrency(value) {
    const number = toFiniteNumber(value);
    if (number === null) {
        return "-";
    }
    return number.toLocaleString("zh-CN", {
        style: "currency",
        currency: "CNY",
        maximumFractionDigits: 0,
    });
}

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "\"": "&quot;",
        "'": "&#039;",
    }[char]));
}
