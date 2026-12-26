package com.example.website.integration.modelpanel;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import javax.servlet.http.HttpServletRequest;
import java.net.InetAddress;
import java.net.URI;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 本地模型控制台（{@code local-model-panel}，端口 8199）的点击启动、状态与健康入口。
 *
 * <p>属于 website 的 integration 适配层：首页 Dock 的「本地模型」卡片调用
 * {@code POST /api/services/local-model-panel/start}；本类只做本机来源校验、状态码映射和
 * 响应体组装，进程管理与就绪探测交给 {@link LocalModelPanelProcessManager}。</p>
 *
 * <p>安全边界与个人资料库入口一致：只接受本机回环地址、{@code localhost} /
 * {@code 127.0.0.1} / {@code ::1} 主机名与同源 {@code Origin}；写操作还要求
 * {@code Sec-Fetch-Site} 为 {@code same-origin} 或 {@code none}，挡住跨站网页借用浏览器
 * 启动宿主机进程。校验失败一律 HTTP 403，且不透露进程细节。</p>
 *
 * <p>{@code /health} 供统一健康巡检使用：在线返回 HTTP 200 与 {@code success=true}，
 * 离线返回 HTTP 503 与 {@code success=false}，{@code service} 字段保持稳定。</p>
 */
@RestController
@RequestMapping("/api/services/local-model-panel")
@ConditionalOnProperty(prefix = "local-model-panel.click-start", name = "enabled", havingValue = "true")
public class LocalModelPanelController {

    private final LocalModelPanelProcessManager processManager;
    private final LocalModelPanelGateway gateway;

    public LocalModelPanelController(LocalModelPanelProcessManager processManager,
                                     LocalModelPanelGateway gateway) {
        this.processManager = processManager;
        this.gateway = gateway;
    }

    /**
     * 启动或复用本地模型控制台。
     *
     * @param request 当前请求，用于本机与同源校验
     * @return 成功为 HTTP 200 与 {@code {success, status, url}}，{@code status} 为
     *         {@code started} 或 {@code already-running}；非本机请求为 HTTP 403；
     *         启动失败为 HTTP 503 与 {@code {success=false, message}}
     */
    @PostMapping("/start")
    public ResponseEntity<Map<String, Object>> start(HttpServletRequest request) {
        if (!isLocal(request, true)) {
            return error(403, "请在本机浏览器中通过 love530 首页启动本地模型控制台");
        }
        try {
            LocalModelPanelStartResult result = processManager.start();
            Map<String, Object> body = new LinkedHashMap<String, Object>();
            body.put("success", true);
            body.put("status", result.getStatus());
            body.put("url", result.getUrl());
            return ResponseEntity.ok(body);
        } catch (LocalModelPanelStartException exception) {
            return error(503, exception.getMessage());
        }
    }

    /**
     * 读取面板管理的服务状态，供「模型与视频」页渲染原生卡片。
     *
     * <p>面板没有 CORS 头，浏览器不能直接访问 8199；这里做同源代理，返回
     * {@code {success, state}}。面板未启动时返回 503，页面会先调用 {@code /start}
     * 拉起面板再重试。</p>
     *
     * @param request 当前请求，要求本机来源
     * @return 成功为 HTTP 200 与面板状态；面板不可用为 HTTP 503
     */
    @GetMapping("/state")
    public ResponseEntity<Map<String, Object>> state(HttpServletRequest request) {
        if (!isLocal(request, false)) {
            return error(403, "请在本机浏览器中查看本地模型控制台");
        }
        JsonNode state = gateway.state();
        if (state == null) {
            return error(503, "本地模型控制台未启动或状态读取失败");
        }
        Map<String, Object> body = new LinkedHashMap<String, Object>();
        body.put("success", true);
        body.put("state", state);
        return ResponseEntity.ok(body);
    }

    /**
     * 启动或停止面板管理的单个服务。
     *
     * <p>只允许面板配置中的小写标识（{@code qwen4}、{@code comfyui}、{@code studio}、
     * {@code indextts}、{@code musetalk}）和 {@code start}/{@code stop} 两个动作；
     * 不接受浏览器传入命令、PID 或任意路径。面板返回的 {@code ok=false} 原因会原样
     * 放进 {@code message}，供卡片内提示。</p>
     *
     * @param id      服务标识
     * @param action  start 或 stop
     * @param request 当前请求，要求本机同源写操作
     * @return 成功为 HTTP 200 与 {@code {success, message, result}}；失败为 400/403/503
     */
    @PostMapping("/services/{id}/{action}")
    public ResponseEntity<Map<String, Object>> serviceAction(@PathVariable String id,
                                                             @PathVariable String action,
                                                             HttpServletRequest request) {
        if (!isLocal(request, true)) {
            return error(403, "请在本机浏览器中通过 love530 管理本地模型");
        }
        if (!id.matches("[a-z0-9-]{1,40}") || !("start".equals(action) || "stop".equals(action))) {
            return error(400, "不支持的服务操作");
        }
        JsonNode result = "start".equals(action) ? gateway.start(id) : gateway.stop(id);
        if (result == null) {
            return error(503, "本地模型控制台未启动或操作超时");
        }
        boolean ok = result.path("ok").asBoolean(false);
        Map<String, Object> body = new LinkedHashMap<String, Object>();
        body.put("success", ok);
        body.put("message", ok ? result.path("note").asText("操作完成")
                : result.path("error").asText("操作失败"));
        body.put("result", result);
        return ResponseEntity.status(ok ? 200 : 503).body(body);
    }

    /**
     * 读取某个服务的最近日志。
     *
     * @param service 服务标识
     * @param request 当前请求，要求本机来源
     * @return 成功为 HTTP 200 与 {@code {success, text}}；失败为 400/403/503
     */
    @GetMapping("/log")
    public ResponseEntity<Map<String, Object>> log(@RequestParam("service") String service,
                                                   HttpServletRequest request) {
        if (!isLocal(request, false)) {
            return error(403, "请在本机浏览器中查看本地模型日志");
        }
        if (!service.matches("[a-z0-9-]{1,40}")) {
            return error(400, "服务标识无效");
        }
        JsonNode result = gateway.log(service);
        if (result == null) {
            return error(503, "本地模型控制台未启动或日志读取失败");
        }
        Map<String, Object> body = new LinkedHashMap<String, Object>();
        body.put("success", true);
        body.put("text", result.path("text").asText(""));
        return ResponseEntity.ok(body);
    }

    /**
     * 查询面板运行状态。
     *
     * <p>每次调用都会真实探测 {@code /api/state}，不读缓存，也不会触发启动；面板离线时
     * 只把 {@code running} 置为 {@code false}，HTTP 状态码仍然是 200。</p>
     *
     * @param request 当前请求，同样要求本机来源
     * @return 本机请求为 HTTP 200 与 {@code {success, running, url}}，否则 HTTP 403
     */
    @GetMapping("/status")
    public ResponseEntity<Map<String, Object>> status(HttpServletRequest request) {
        if (!isLocal(request, false)) {
            return error(403, "请在本机浏览器中查看本地模型控制台状态");
        }
        Map<String, Object> body = new LinkedHashMap<String, Object>();
        body.put("success", true);
        body.put("running", processManager.isRunning());
        body.put("url", processManager.appUrl());
        return ResponseEntity.ok(body);
    }

    /**
     * 统一健康巡检使用的探针。
     *
     * <p>{@code success} 表示面板是否可用，因此在线 200、离线 503；{@code service}
     * 固定为 {@code local-model-panel}，供聚合结果按名字匹配。</p>
     *
     * @param request 当前请求；巡检从 127.0.0.1 发起，同样走本机校验
     * @return 在线 HTTP 200、离线 HTTP 503 的稳定状态体
     */
    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health(HttpServletRequest request) {
        if (!isLocal(request, false)) {
            return error(403, "请在本机查看本地模型控制台健康状态");
        }
        boolean running = processManager.isRunning();
        Map<String, Object> body = new LinkedHashMap<String, Object>();
        body.put("success", running);
        body.put("service", LocalModelPanelProcessManager.SERVICE_NAME);
        body.put("running", running);
        body.put("url", processManager.appUrl());
        return ResponseEntity.status(running ? 200 : 503).body(body);
    }

    /**
     * 判断请求是否来自本机同源浏览器。
     *
     * <p>远端地址必须是回环地址，请求主机名必须是 {@code localhost}、{@code 127.0.0.1}
     * 或 {@code ::1}；带 {@code Origin} 时要求与当前站点的协议、主机、端口完全一致。
     * 写操作还要求 {@code Sec-Fetch-Site} 为 {@code same-origin} 或 {@code none}，
     * 并且必须带同源 {@code Origin}，以挡掉跨站表单提交式的 CSRF。任何解析异常都按
     * 非本机处理。</p>
     *
     * @param request  当前请求
     * @param mutation 是否为改变状态的写操作
     * @return {@code true} 表示可以继续处理
     */
    private boolean isLocal(HttpServletRequest request, boolean mutation) {
        try {
            String host = request.getServerName();
            if (!InetAddress.getByName(request.getRemoteAddr()).isLoopbackAddress()
                    || !("localhost".equalsIgnoreCase(host) || "127.0.0.1".equals(host)
                    || "::1".equals(host) || "[::1]".equals(host))) {
                return false;
            }
            String origin = request.getHeader("Origin");
            if (origin != null && !matchesOrigin(request, origin)) {
                return false;
            }
            if (mutation) {
                String fetchSite = request.getHeader("Sec-Fetch-Site");
                if (fetchSite != null && !"same-origin".equals(fetchSite) && !"none".equals(fetchSite)) {
                    return false;
                }
                if (origin == null && !"same-origin".equals(fetchSite)) {
                    return false;
                }
            }
            return true;
        } catch (Exception exception) {
            return false;
        }
    }

    /**
     * 判断 {@code origin} 与当前请求是否同源。
     *
     * <p>逐项比较协议、主机（不区分大小写，IPv6 去掉方括号）与端口（缺省按协议补
     * 80/443），并要求 URI 不含 userinfo、查询串、片段和路径，避免
     * {@code http://127.0.0.1:8080@evil.example} 这类借用 userinfo 伪装同源的写法通过。</p>
     *
     * @param request 当前请求
     * @param origin  待比较的来源字符串
     * @return {@code true} 表示同源
     * @throws Exception 来源字符串不是合法 URI；调用方会按非本机处理
     */
    private boolean matchesOrigin(HttpServletRequest request, String origin) throws Exception {
        URI uri = new URI(origin);
        int port = uri.getPort() < 0 ? ("https".equals(uri.getScheme()) ? 443 : 80) : uri.getPort();
        String host = uri.getHost();
        String requestHost = request.getServerName();
        if (host != null && host.startsWith("[") && host.endsWith("]")) {
            host = host.substring(1, host.length() - 1);
        }
        if (requestHost.startsWith("[") && requestHost.endsWith("]")) {
            requestHost = requestHost.substring(1, requestHost.length() - 1);
        }
        return request.getScheme().equals(uri.getScheme()) && requestHost.equalsIgnoreCase(host)
                && request.getServerPort() == port && uri.getUserInfo() == null
                && uri.getRawQuery() == null && uri.getFragment() == null
                && (uri.getPath() == null || uri.getPath().isEmpty());
    }

    /**
     * 组装失败响应体。
     *
     * @param status  HTTP 状态码，403 表示非本机访问，503 表示启动失败
     * @param message 面向用户的中文原因
     * @return 带 {@code success=false} 与 {@code message} 的响应
     */
    private ResponseEntity<Map<String, Object>> error(int status, String message) {
        Map<String, Object> body = new LinkedHashMap<String, Object>();
        body.put("success", false);
        body.put("message", message);
        return ResponseEntity.status(status).body(body);
    }
}
