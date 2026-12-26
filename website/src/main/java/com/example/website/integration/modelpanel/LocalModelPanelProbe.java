package com.example.website.integration.modelpanel;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * 本地模型控制台的就绪探测器。
 *
 * <p>面板没有 {@code /api/health}，统一健康约定里的 {@code success=true} 也不适用，
 * 因此这里单独读取它的 {@code /api/state}：只有 HTTP 200 且响应是包含 {@code services}
 * 数组的 JSON 对象才算就绪。这个特征足以把「面板在跑」和「端口被别的应用占用」区分开，
 * 避免把别人的服务误报成控制台在线。</p>
 *
 * <p>只向 {@code 127.0.0.1} 的配置端口发起 GET，不接受外部传入的主机名或完整 URL；
 * 连接超时 1200 毫秒、读取超时 2000 毫秒。所有网络异常都折算成 {@code false}，
 * 调用方不需要 try/catch，也不会把上游响应体带进日志或页面。</p>
 */
@Component
public class LocalModelPanelProbe {

    private final ObjectMapper mapper;

    public LocalModelPanelProbe(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    /**
     * 探测面板状态接口是否可用。
     *
     * @param port      面板端口，超出 1–65535 时直接视为不可用
     * @param statePath 状态路径，缺少前导斜杠时自动补齐
     * @return {@code true} 表示 HTTP 200 且响应含 {@code services} 数组
     */
    public boolean isReady(int port, String statePath) {
        if (port < 1 || port > 65535) {
            return false;
        }
        String path = statePath == null || statePath.isEmpty() ? "/api/state"
                : statePath.startsWith("/") ? statePath : "/" + statePath;
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL("http://127.0.0.1:" + port + path).openConnection();
            connection.setRequestMethod("GET");
            connection.setConnectTimeout(1200);
            connection.setReadTimeout(2000);
            connection.setUseCaches(false);
            connection.setInstanceFollowRedirects(false);
            if (connection.getResponseCode() != 200) {
                return false;
            }
            try (InputStream body = connection.getInputStream()) {
                JsonNode root = mapper.readTree(body);
                JsonNode services = root == null ? null : root.get("services");
                return services != null && services.isArray();
            }
        } catch (IOException exception) {
            return false;
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
    }
}
