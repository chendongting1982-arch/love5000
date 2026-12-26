package com.example.website.integration.modelpanel;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * 本地模型控制台（{@code L:/talking/panel}，独立 Python 服务，默认端口 8199）的按需启动器。
 *
 * <p>属于 website 的 integration 适配层，与 {@link LocalModelPanelProperties}、
 * {@link LocalModelPanelProbe} 协作，只负责「解析目录 → 拼命令 → 起进程 → 轮询状态接口
 * → 报告结果」。面板管理的 Qwen4、ComfyUI、AIMedia Studio、IndexTTS、MuseTalk 全部留在
 * Python 侧，本类不解释任何模型状态，也不接受浏览器传入的命令、PID 或路径。</p>
 *
 * <p>关键行为：</p>
 * <ul>
 *   <li>幂等：启动前先探测 {@code /api/state}，已在线直接返回 {@code already-running}，
 *       不重复起进程，也不接管用户用 {@code 打开控制台.bat} 启动的实例。</li>
 *   <li>命令：{@code <command> panel.py --port 8199 --no-open}，工作目录为解析后的面板目录。
 *       {@code --no-open} 防止服务端再弹一个浏览器窗口，入口由首页卡片打开。</li>
 *   <li>等待：最长 {@code startup-timeout-seconds}（默认 30）秒，每 300 毫秒探测一次；
 *       子进程提前退出时立即失败，避免空等满超时。</li>
 *   <li>失败清理：只强杀本次拉起的子进程，用户已有实例不受影响。</li>
 *   <li>日志：默认 {@code inheritIO()} 输出到 website 控制台；关闭 {@code log-to-console}
 *       时追加写入面板目录下的 {@code server.out.log} 与 {@code server.err.log}。</li>
 *   <li>生命周期：只在首页卡片点击时启动，website 关闭时不强杀该服务。</li>
 * </ul>
 */
@Component
@ConditionalOnProperty(prefix = "local-model-panel.click-start", name = "enabled", havingValue = "true")
public class LocalModelPanelProcessManager {

    /** 健康日志与响应里使用的稳定服务标识。 */
    static final String SERVICE_NAME = "local-model-panel";

    private final LocalModelPanelProbe probe;
    private final LocalModelPanelProperties properties;

    private Process process;

    public LocalModelPanelProcessManager(LocalModelPanelProbe probe, LocalModelPanelProperties properties) {
        this.probe = probe;
        this.properties = properties;
    }

    /**
     * 启动或复用本地模型控制台。
     *
     * <p>方法带 {@code synchronized}：并发点击会排队串行执行，不会同时对同一端口拉起两个
     * 进程。先探测状态接口，已在线直接复用；否则校验 {@code panel.py} 后启动并等待就绪。</p>
     *
     * @return 已在线为 {@code already-running}，本次拉起并确认可用为 {@code started}
     * @throws LocalModelPanelStartException 工作目录无法解析、缺少 {@code panel.py}、
     *         Python 不可执行，或在 {@code startup-timeout-seconds} 秒内始终未就绪
     */
    public synchronized LocalModelPanelStartResult start() {
        if (isRunning()) {
            return new LocalModelPanelStartResult(LocalModelPanelStartResult.STATUS_ALREADY_RUNNING, appUrl());
        }

        File workDir;
        try {
            workDir = resolveWorkDir();
        } catch (IOException e) {
            throw new LocalModelPanelStartException("本地模型控制台工作目录解析失败：" + e.getMessage());
        }

        File script = new File(workDir, properties.getScript());
        if (!script.isFile()) {
            throw new LocalModelPanelStartException("本地模型控制台缺少 " + properties.getScript()
                    + "：" + script.getAbsolutePath()
                    + "；可通过 LOCAL_MODEL_PANEL_HOME 指定面板目录");
        }

        try {
            process = createProcessBuilder(workDir).start();
        } catch (IOException e) {
            throw new LocalModelPanelStartException(
                    "本地模型控制台启动失败，请确认 Python 可用（可通过 LOCAL_MODEL_PANEL_COMMAND 指定解释器）。原因："
                            + e.getMessage());
        }

        if (!waitUntilReady()) {
            stopStartedProcess();
            throw new LocalModelPanelStartException("本地模型控制台在 " + properties.getStartupTimeoutSeconds()
                    + " 秒内未就绪，请检查面板目录下的 server.out.log 或 logs/panel.log");
        }

        return new LocalModelPanelStartResult(LocalModelPanelStartResult.STATUS_STARTED, appUrl());
    }

    /**
     * 实时探测面板是否可用。
     *
     * <p>与 {@link #start()} 不同，这里只读探测、不启动任何进程，状态接口与统一健康巡检
     * 都可以安全调用。</p>
     *
     * @return {@code true} 表示 {@code /api/state} 返回 200 且响应含 {@code services} 数组
     */
    public boolean isRunning() {
        return probe.isReady(properties.getPort(), properties.getStatePath());
    }

    /**
     * 面板入口地址。
     *
     * @return 形如 {@code http://127.0.0.1:8199/} 的地址
     */
    public String appUrl() {
        return "http://127.0.0.1:" + properties.getPort() + "/";
    }

    /**
     * 构造面板启动命令。
     *
     * <p>命令固定为 {@code <command> panel.py --port <port> --no-open}，不经过 shell，
     * 因此路径中的空格不需要额外转义。除命令与工作目录外还注入 {@code PYTHONUTF8=1}、
     * {@code PYTHONIOENCODING=utf-8}、{@code PYTHONUNBUFFERED=1}：Windows 控制台默认 GBK，
     * 面板日志里的中文一旦编码失败会打断进程；固定 UTF-8 并关闭输出缓冲可同时规避
     * 截断与乱码。</p>
     *
     * @param workDir 已解析的面板目录，作为子进程的 {@code user.dir}
     * @return 尚未启动的 {@link ProcessBuilder}，日志路由已按配置设置
     */
    ProcessBuilder createProcessBuilder(File workDir) {
        List<String> command = new ArrayList<String>();
        command.add(properties.getCommand());
        command.add(properties.getScript());
        command.add("--port");
        command.add(String.valueOf(properties.getPort()));
        command.add("--no-open");

        ProcessBuilder builder = new ProcessBuilder(command);
        builder.directory(workDir);
        builder.environment().put("PYTHONUTF8", "1");
        builder.environment().put("PYTHONIOENCODING", "utf-8");
        builder.environment().put("PYTHONUNBUFFERED", "1");
        configureLogging(builder, workDir);
        return builder;
    }

    /**
     * 解析面板目录，兼容绝对路径与「从仓库根目录 / website 模块目录启动」两种相对路径。
     *
     * <p>顺序：绝对路径直接采用；否则先试 {@code user.dir/<work-dir>}；若当前目录本身
     * 就是 {@code website} 模块目录且配置以 {@code website/} 开头，去掉前缀后再拼；
     * 以上都不存在时退回上一级目录，由后续 {@code panel.py} 存在性校验给出明确错误。</p>
     *
     * @return 规范化后的绝对路径；目录不存在时同样返回，交由调用方校验
     * @throws IOException 当前目录或目标路径无法规范化（例如权限不足）
     */
    File resolveWorkDir() throws IOException {
        String workDir = properties.getWorkDir();
        File configured = new File(workDir);
        if (configured.isAbsolute()) {
            return configured.getCanonicalFile();
        }

        File currentDir = new File(System.getProperty("user.dir")).getCanonicalFile();
        File fromCurrentDir = new File(currentDir, workDir);
        if (fromCurrentDir.exists()) {
            return fromCurrentDir.getCanonicalFile();
        }

        File fromWebsiteModuleDir = resolveFromWebsiteModuleDir(currentDir, workDir);
        if (fromWebsiteModuleDir != null && fromWebsiteModuleDir.exists()) {
            return fromWebsiteModuleDir.getCanonicalFile();
        }

        File parentDir = currentDir.getParentFile();
        if (parentDir == null) {
            return fromCurrentDir.getCanonicalFile();
        }

        return new File(parentDir, workDir).getCanonicalFile();
    }

    /**
     * 处理「当前工作目录已经是 website 模块目录」的情况。
     *
     * <p>配置项若写成相对仓库根目录的 {@code website/...}，在 IDE 中直接运行 website 模块时
     * 再拼一次会得到不存在的 {@code .../website/website/...}，因此先去掉 {@code website/}
     * 前缀。</p>
     *
     * @param currentDir 已规范化的当前工作目录
     * @param workDir    配置中的相对路径
     * @return 去掉前缀后的候选目录；当前目录名不是 {@code website}、或配置不以
     *         {@code website/} 开头时返回 {@code null}，由调用方继续回退
     */
    private File resolveFromWebsiteModuleDir(File currentDir, String workDir) {
        if (!"website".equals(currentDir.getName())) {
            return null;
        }
        String normalizedWorkDir = workDir.replace('\\', '/');
        if (!normalizedWorkDir.startsWith("website/")) {
            return null;
        }
        return new File(currentDir, normalizedWorkDir.substring("website/".length()));
    }

    /**
     * 设置子进程日志路由。
     *
     * <p>{@code log-to-console} 为 {@code true} 时用 {@code inheritIO()} 复用 website 的
     * stdout/stderr；为 {@code false} 时追加写入面板目录下的 {@code server.out.log} 与
     * {@code server.err.log}，追加而非覆盖，便于跨次启动回溯。</p>
     *
     * @param builder   待配置的启动器
     * @param directory 日志落地目录，通常是已解析的面板目录
     */
    private void configureLogging(ProcessBuilder builder, File directory) {
        if (properties.isLogToConsole()) {
            builder.inheritIO();
            return;
        }
        builder.redirectOutput(ProcessBuilder.Redirect.appendTo(new File(directory, "server.out.log")));
        builder.redirectError(ProcessBuilder.Redirect.appendTo(new File(directory, "server.err.log")));
    }

    /**
     * 阻塞等待状态接口可用。
     *
     * <p>每 300 毫秒探测一次，直到成功、子进程退出或超过 {@code startup-timeout-seconds}。
     * 子进程提前退出通常意味着端口被占用或 Python 依赖缺失，立即返回失败比空等满超时
     * 更利于页面提示。等待被中断时恢复中断标志并返回 {@code false}。</p>
     *
     * @return 超时或子进程提前退出时为 {@code false}
     */
    private boolean waitUntilReady() {
        int timeoutSeconds = Math.max(1, properties.getStartupTimeoutSeconds());
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(timeoutSeconds);
        while (System.nanoTime() < deadline) {
            if (probe.isReady(properties.getPort(), properties.getStatePath())) {
                return true;
            }
            if (process != null && !process.isAlive()) {
                return false;
            }
            try {
                Thread.sleep(300L);
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
                return false;
            }
        }
        return false;
    }

    /**
     * 清理本次启动失败时残留的子进程。
     *
     * <p>先 {@code destroy()} 发正常终止请求，等待 5 秒仍未退出则 {@code destroyForcibly()}；
     * 只处理本类持有句柄的子进程，因此在复用外部已在线实例的场景下不会误杀他人进程。</p>
     */
    private void stopStartedProcess() {
        if (process != null && process.isAlive()) {
            process.destroy();
            try {
                if (!process.waitFor(5, TimeUnit.SECONDS)) {
                    process.destroyForcibly();
                }
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
                process.destroyForcibly();
            }
        }
    }
}
