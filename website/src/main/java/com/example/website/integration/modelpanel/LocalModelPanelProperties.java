package com.example.website.integration.modelpanel;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * {@code local-model-panel.click-start} 的配置绑定（本地模型控制台点击启动参数）。
 *
 * <p>本地模型控制台是宿主机上的独立单文件 Python 应用
 * （{@code L:/talking/panel/panel.py}，默认端口 8199），不属于 Maven 模块，
 * 也不随 website 自动启停。这里只保存它的位置、端口与启动等待时长，
 * 页面入口是首页 Dock 的「本地模型」卡片。</p>
 *
 * <p>默认值对应开发机：目录 {@code L:/talking/panel}、命令 {@code python}、
 * 入口脚本 {@code panel.py}、端口 {@code 8199}、状态路径 {@code /api/state}、
 * 启动等待 {@code 30} 秒。换机器部署时可用 {@code LOCAL_MODEL_PANEL_HOME} 与
 * {@code LOCAL_MODEL_PANEL_COMMAND} 覆盖目录和解释器。</p>
 */
@Component
@ConfigurationProperties(prefix = "local-model-panel.click-start")
public class LocalModelPanelProperties {

    /** 是否注册点击启动端点与进程管理器；为 {@code false} 时相关 Bean 不创建，端点返回 404。 */
    private boolean enabled = true;
    /** 面板目录，相对路径按 {@code user.dir} 及其父目录依次尝试；默认 {@code L:/talking/panel}。 */
    private String workDir = "L:/talking/panel";
    /** Python 可执行命令，默认 {@code python}；需要虚拟环境时可直接改为解释器绝对路径。 */
    private String command = "python";
    /** 面板入口脚本，相对 {@code work-dir}；默认 {@code panel.py}。 */
    private String script = "panel.py";
    /** 面板监听端口，同时用于就绪探测和入口地址；默认 8199。 */
    private int port = 8199;
    /** 面板状态接口，相对于 {@code http://127.0.0.1:<port>}；默认 {@code /api/state}。 */
    private String statePath = "/api/state";
    /** 启动后等待状态接口可用的最长秒数；默认 30。 */
    private int startupTimeoutSeconds = 30;
    /** 是否把子进程 stdout/stderr 继承到 website 控制台；为 {@code false} 时写入面板目录下的日志文件。 */
    private boolean logToConsole = true;

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    public String getWorkDir() {
        return workDir;
    }

    public void setWorkDir(String workDir) {
        this.workDir = workDir;
    }

    public String getCommand() {
        return command;
    }

    public void setCommand(String command) {
        this.command = command;
    }

    public String getScript() {
        return script;
    }

    public void setScript(String script) {
        this.script = script;
    }

    public int getPort() {
        return port;
    }

    public void setPort(int port) {
        this.port = port;
    }

    public String getStatePath() {
        return statePath;
    }

    public void setStatePath(String statePath) {
        this.statePath = statePath;
    }

    public int getStartupTimeoutSeconds() {
        return startupTimeoutSeconds;
    }

    public void setStartupTimeoutSeconds(int startupTimeoutSeconds) {
        this.startupTimeoutSeconds = startupTimeoutSeconds;
    }

    public boolean isLogToConsole() {
        return logToConsole;
    }

    public void setLogToConsole(boolean logToConsole) {
        this.logToConsole = logToConsole;
    }
}
