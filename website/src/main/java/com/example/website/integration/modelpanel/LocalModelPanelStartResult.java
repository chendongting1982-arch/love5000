package com.example.website.integration.modelpanel;

/**
 * 本地模型控制台一次点击启动的结果。
 *
 * <p>不可变值对象，只供 {@link LocalModelPanelController} 组装响应体，本身不保存进程状态；
 * 真实状态始终以状态接口探测为准。</p>
 */
public class LocalModelPanelStartResult {

    /** 本次调用新拉起子进程并确认状态接口可用；前端据此提示「已启动」。 */
    public static final String STATUS_STARTED = "started";
    /** 启动前探测到已有可用实例，直接复用、未新起进程。 */
    public static final String STATUS_ALREADY_RUNNING = "already-running";

    private final String status;
    private final String url;

    public LocalModelPanelStartResult(String status, String url) {
        this.status = status;
        this.url = url;
    }

    public String getStatus() {
        return status;
    }

    public String getUrl() {
        return url;
    }
}
