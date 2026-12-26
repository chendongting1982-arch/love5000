package com.example.website.integration.modelpanel;

/**
 * 本地模型控制台启动失败。
 *
 * <p>{@code message} 是直接展示给用户的中文原因，涵盖「目录无法解析」「缺少 panel.py」、
 * 「Python 无法执行」和「等待超时」四类；{@link LocalModelPanelController} 会把它放进
 * HTTP 503 的 {@code message}，首页卡片据此显示「启动失败 · 点击重试」。
 * 继承 {@link RuntimeException} 以免污染启动方法的签名。</p>
 */
public class LocalModelPanelStartException extends RuntimeException {

    public LocalModelPanelStartException(String message) {
        super(message);
    }
}
