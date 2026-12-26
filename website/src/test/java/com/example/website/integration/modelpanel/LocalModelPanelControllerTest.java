package com.example.website.integration.modelpanel;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * {@link LocalModelPanelController} 的 Web 层测试：standalone MockMvc 加 mock 的
 * {@link LocalModelPanelProcessManager} 与 {@link LocalModelPanelGateway}，不启动 Python、
 * 不连接 8199。
 *
 * <p>固定「模型与视频」页依赖的响应契约：面板启动返回 started/already-running；
 * {@code /state} 代理面板状态；{@code /services/{id}/{start|stop}} 只接受白名单标识与动作；
 * {@code /log} 返回纯文本；面板不可用时统一 503；跨站写请求返回 403。</p>
 */
class LocalModelPanelControllerTest {

    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void startsPanelAndReturnsUrl() throws Exception {
        LocalModelPanelProcessManager manager = mock(LocalModelPanelProcessManager.class);
        when(manager.start()).thenReturn(
                new LocalModelPanelStartResult(LocalModelPanelStartResult.STATUS_STARTED, "http://127.0.0.1:8199/"));
        MockMvc mockMvc = mockMvc(manager);

        mockMvc.perform(post("/api/services/local-model-panel/start")
                        .header("Origin", "http://localhost")
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.status").value("started"))
                .andExpect(jsonPath("$.url").value("http://127.0.0.1:8199/"));
    }

    @Test
    void reusesAlreadyRunningPanel() throws Exception {
        LocalModelPanelProcessManager manager = mock(LocalModelPanelProcessManager.class);
        when(manager.start()).thenReturn(
                new LocalModelPanelStartResult(LocalModelPanelStartResult.STATUS_ALREADY_RUNNING, "http://127.0.0.1:8199/"));
        MockMvc mockMvc = mockMvc(manager);

        mockMvc.perform(post("/api/services/local-model-panel/start")
                        .header("Origin", "http://localhost")
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.status").value("already-running"));
    }

    @Test
    void returnsServiceUnavailableWithMessageWhenStartFails() throws Exception {
        LocalModelPanelProcessManager manager = mock(LocalModelPanelProcessManager.class);
        when(manager.start()).thenThrow(new LocalModelPanelStartException("本地模型控制台缺少 panel.py"));
        MockMvc mockMvc = mockMvc(manager);

        mockMvc.perform(post("/api/services/local-model-panel/start")
                        .header("Origin", "http://localhost")
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("本地模型控制台缺少 panel.py"));
    }

    @Test
    void rejectsCrossSiteStart() throws Exception {
        LocalModelPanelProcessManager manager = mock(LocalModelPanelProcessManager.class);
        MockMvc mockMvc = mockMvc(manager);

        mockMvc.perform(post("/api/services/local-model-panel/start")
                        .header("Origin", "http://evil.example")
                        .header("Sec-Fetch-Site", "cross-site"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void reportsCurrentStatus() throws Exception {
        LocalModelPanelProcessManager manager = mock(LocalModelPanelProcessManager.class);
        when(manager.isRunning()).thenReturn(true);
        when(manager.appUrl()).thenReturn("http://127.0.0.1:8199/");
        MockMvc mockMvc = mockMvc(manager);

        mockMvc.perform(get("/api/services/local-model-panel/status"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.running").value(true))
                .andExpect(jsonPath("$.url").value("http://127.0.0.1:8199/"));
    }

    @Test
    void proxiesPanelState() throws Exception {
        LocalModelPanelGateway gateway = mock(LocalModelPanelGateway.class);
        JsonNode state = mapper.readTree("{\"services\":[{\"id\":\"qwen4\",\"running\":false}]}");
        when(gateway.state()).thenReturn(state);
        MockMvc mockMvc = mockMvc(mock(LocalModelPanelProcessManager.class), gateway);

        mockMvc.perform(get("/api/services/local-model-panel/state"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.state.services[0].id").value("qwen4"))
                .andExpect(jsonPath("$.state.services[0].running").value(false));
    }

    @Test
    void startsPanelManagedService() throws Exception {
        LocalModelPanelGateway gateway = mock(LocalModelPanelGateway.class);
        when(gateway.start("qwen4")).thenReturn(mapper.readTree("{\"ok\":true,\"pid\":123}"));
        MockMvc mockMvc = mockMvc(mock(LocalModelPanelProcessManager.class), gateway);

        mockMvc.perform(post("/api/services/local-model-panel/services/qwen4/start")
                        .header("Origin", "http://localhost")
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.result.pid").value(123));
    }

    @Test
    void returnsServiceUnavailableWhenPanelActionFails() throws Exception {
        LocalModelPanelGateway gateway = mock(LocalModelPanelGateway.class);
        when(gateway.start("musetalk"))
                .thenReturn(mapper.readTree("{\"ok\":false,\"error\":\"这个服务没有配置启动命令\"}"));
        MockMvc mockMvc = mockMvc(mock(LocalModelPanelProcessManager.class), gateway);

        mockMvc.perform(post("/api/services/local-model-panel/services/musetalk/start")
                        .header("Origin", "http://localhost")
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("这个服务没有配置启动命令"));
    }

    @Test
    void rejectsUnsupportedServiceAction() throws Exception {
        MockMvc mockMvc = mockMvc(mock(LocalModelPanelProcessManager.class));

        mockMvc.perform(post("/api/services/local-model-panel/services/qwen4/unload")
                        .header("Origin", "http://localhost")
                        .header("Sec-Fetch-Site", "same-origin"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void proxiesServiceLog() throws Exception {
        LocalModelPanelGateway gateway = mock(LocalModelPanelGateway.class);
        when(gateway.log("qwen4")).thenReturn(mapper.readTree("{\"text\":\"hello\"}"));
        MockMvc mockMvc = mockMvc(mock(LocalModelPanelProcessManager.class), gateway);

        mockMvc.perform(get("/api/services/local-model-panel/log").param("service", "qwen4"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.text").value("hello"));
    }

    @Test
    void healthProbeReturnsOkWhenPanelIsRunning() throws Exception {
        LocalModelPanelProcessManager manager = mock(LocalModelPanelProcessManager.class);
        when(manager.isRunning()).thenReturn(true);
        when(manager.appUrl()).thenReturn("http://127.0.0.1:8199/");
        MockMvc mockMvc = mockMvc(manager);

        mockMvc.perform(get("/api/services/local-model-panel/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.service").value("local-model-panel"))
                .andExpect(jsonPath("$.running").value(true));
    }

    @Test
    void healthProbeReturnsServiceUnavailableWhenPanelIsStopped() throws Exception {
        LocalModelPanelProcessManager manager = mock(LocalModelPanelProcessManager.class);
        when(manager.isRunning()).thenReturn(false);
        when(manager.appUrl()).thenReturn("http://127.0.0.1:8199/");
        MockMvc mockMvc = mockMvc(manager);

        mockMvc.perform(get("/api/services/local-model-panel/health"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.service").value("local-model-panel"));
    }

    private MockMvc mockMvc(LocalModelPanelProcessManager manager) {
        return mockMvc(manager, mock(LocalModelPanelGateway.class));
    }

    private MockMvc mockMvc(LocalModelPanelProcessManager manager, LocalModelPanelGateway gateway) {
        return MockMvcBuilders
                .standaloneSetup(new LocalModelPanelController(manager, gateway))
                .build();
    }
}
