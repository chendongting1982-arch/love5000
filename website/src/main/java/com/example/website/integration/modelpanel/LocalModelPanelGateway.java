package com.example.website.integration.modelpanel;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UnsupportedEncodingException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/**
 * 本地模型控制台 HTTP 网关。
 *
 * <p>面板（{@code L:/talking/panel}）自带状态、启动、停止和日志接口，但只监听
 * {@code 127.0.0.1:8199} 且没有 CORS 头。website 页面通过本类做同源代理，
 * 不把面板地址、命令或进程细节暴露给浏览器。主机固定为 {@code 127.0.0.1}，
 * 端口来自 {@link LocalModelPanelProperties}，路径由本类固定拼装。</p>
 *
 * <p>失败语义：连接失败、超时、响应不是 JSON 对象时返回 {@code null}，
 * 由控制器统一映射为 HTTP 503；面板返回的 4xx/5xx JSON（例如启动失败原因）
 * 会原样解析并交给控制器，以便页面显示可读提示。</p>
 */
@Component
public class LocalModelPanelGateway {

    private final ObjectMapper mapper;
    private final LocalModelPanelProperties properties;

    public LocalModelPanelGateway(ObjectMapper mapper, LocalModelPanelProperties properties) {
        this.mapper = mapper;
        this.properties = properties;
    }

    /**
     * 读取面板状态。
     *
     * @return 面板 {@code /api/state} 的 JSON；不可用时返回 {@code null}
     */
    public JsonNode state() {
        return exchange("GET", "/api/state", null, 8000);
    }

    /**
     * 启动面板管理的某个服务。
     *
     * @param id 面板配置中的服务标识，调用方必须已做白名单校验
     * @return 面板 {@code /api/start} 的 JSON；不可用时返回 {@code null}
     */
    public JsonNode start(String id) {
        return exchange("POST", "/api/start", "{\"id\":\"" + id + "\"}", 6000);
    }

    /**
     * 停止面板管理的某个服务。
     *
     * @param id 面板配置中的服务标识，调用方必须已做白名单校验
     * @return 面板 {@code /api/stop} 的 JSON；不可用时返回 {@code null}
     */
    public JsonNode stop(String id) {
        return exchange("POST", "/api/stop", "{\"id\":\"" + id + "\"}", 6000);
    }

    /**
     * 读取面板管理的某个服务的最近日志。
     *
     * @param id 面板配置中的服务标识，调用方必须已做白名单校验
     * @return 面板 {@code /api/log} 的 JSON；不可用时返回 {@code null}
     */
    public JsonNode log(String id) {
        return exchange("GET", "/api/log?id=" + encode(id), null, 5000);
    }

    /**
     * 执行一次面板 HTTP 交换。
     *
     * @param method      请求方法
     * @param path        以斜杠开头的固定路径
     * @param body        请求体；{@code null} 表示 GET
     * @param readTimeout 读取超时毫秒数
     * @return 解析后的 JSON 对象；失败返回 {@code null}
     */
    private JsonNode exchange(String method, String path, String body, int readTimeout) {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(
                    "http://127.0.0.1:" + properties.getPort() + path).openConnection();
            connection.setRequestMethod(method);
            connection.setConnectTimeout(1500);
            connection.setReadTimeout(readTimeout);
            connection.setUseCaches(false);
            connection.setInstanceFollowRedirects(false);
            if (body != null) {
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json");
                try (OutputStream output = connection.getOutputStream()) {
                    output.write(body.getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = connection.getResponseCode();
            InputStream input = status >= 200 && status < 300
                    ? connection.getInputStream() : connection.getErrorStream();
            if (input == null) {
                return null;
            }
            try (InputStream stream = input) {
                JsonNode value = mapper.readTree(stream);
                return value != null && value.isObject() ? value : null;
            }
        } catch (IOException exception) {
            return null;
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
    }

    private String encode(String value) {
        try {
            return URLEncoder.encode(value, "UTF-8");
        } catch (UnsupportedEncodingException exception) {
            return value;
        }
    }
}
