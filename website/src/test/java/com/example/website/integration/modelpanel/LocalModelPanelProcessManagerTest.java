package com.example.website.integration.modelpanel;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * {@link LocalModelPanelProcessManager} 的单元测试。
 *
 * <p>被测对象只在首页「本地模型」卡片点击时拉起 {@code L:/talking/panel/panel.py}。
 * 本类不启动 Python、不连真实端口：就绪探测由 mock 的 {@link LocalModelPanelProbe}
 * 固定返回结果，工作目录用 {@link TempDir}，启动超时压到 1 秒。</p>
 *
 * <p>固定的关键分支：命令与 UTF-8 环境变量、已在线则复用、缺少 {@code panel.py}、
 * 解释器不可执行时的可读提示、日志文件路由，以及绝对路径工作目录解析。</p>
 */
class LocalModelPanelProcessManagerTest {

    @Test
    void createsPythonProcessBuilderForPanelScript(@TempDir Path tempDir) {
        LocalModelPanelProcessManager manager = new LocalModelPanelProcessManager(
                mockProbe(false), properties(tempDir, "python"));

        ProcessBuilder builder = manager.createProcessBuilder(tempDir.toFile());

        assertThat(builder.directory()).isEqualTo(tempDir.toFile());
        assertThat(builder.command()).containsExactly(
                "python", "panel.py", "--port", "8199", "--no-open");
        assertThat(builder.environment()).containsEntry("PYTHONUTF8", "1");
        assertThat(builder.environment()).containsEntry("PYTHONIOENCODING", "utf-8");
        assertThat(builder.environment()).containsEntry("PYTHONUNBUFFERED", "1");
        assertThat(builder.redirectOutput()).isEqualTo(ProcessBuilder.Redirect.INHERIT);
        assertThat(builder.redirectError()).isEqualTo(ProcessBuilder.Redirect.INHERIT);
    }

    @Test
    void appendsLogsToFilesWhenConsoleLoggingIsDisabled(@TempDir Path tempDir) {
        LocalModelPanelProperties properties = properties(tempDir, "python");
        properties.setLogToConsole(false);
        LocalModelPanelProcessManager manager = new LocalModelPanelProcessManager(mockProbe(false), properties);

        ProcessBuilder builder = manager.createProcessBuilder(tempDir.toFile());

        assertThat(builder.redirectOutput()).isEqualTo(
                ProcessBuilder.Redirect.appendTo(new File(tempDir.toFile(), "server.out.log")));
        assertThat(builder.redirectError()).isEqualTo(
                ProcessBuilder.Redirect.appendTo(new File(tempDir.toFile(), "server.err.log")));
    }

    @Test
    void returnsAlreadyRunningWhenStateEndpointIsReady() {
        LocalModelPanelProcessManager manager = new LocalModelPanelProcessManager(
                mockProbe(true), new LocalModelPanelProperties());

        LocalModelPanelStartResult result = manager.start();

        assertThat(result.getStatus()).isEqualTo(LocalModelPanelStartResult.STATUS_ALREADY_RUNNING);
        assertThat(result.getUrl()).isEqualTo("http://127.0.0.1:8199/");
    }

    @Test
    void failsWithReadableMessageWhenPanelScriptIsMissing(@TempDir Path tempDir) {
        LocalModelPanelProcessManager manager = new LocalModelPanelProcessManager(
                mockProbe(false), properties(tempDir, "python"));

        assertThatThrownBy(manager::start)
                .isInstanceOf(LocalModelPanelStartException.class)
                .hasMessageContaining("panel.py");
    }

    @Test
    void failsWithReadableMessageWhenLauncherCannotStart(@TempDir Path tempDir) throws Exception {
        Files.createFile(tempDir.resolve("panel.py"));
        LocalModelPanelProcessManager manager = new LocalModelPanelProcessManager(
                mockProbe(false), properties(tempDir, "missing-launcher-for-test"));

        assertThatThrownBy(manager::start)
                .isInstanceOf(LocalModelPanelStartException.class)
                .hasMessageContaining("Python");
    }

    @Test
    void resolvesConfiguredAbsoluteWorkDir(@TempDir Path tempDir) throws Exception {
        LocalModelPanelProperties properties = new LocalModelPanelProperties();
        properties.setWorkDir(tempDir.toAbsolutePath().toString());
        LocalModelPanelProcessManager manager = new LocalModelPanelProcessManager(mockProbe(false), properties);

        File directory = manager.resolveWorkDir();

        assertThat(directory).isEqualTo(tempDir.toFile().getCanonicalFile());
    }

    @Test
    void reportsRunningStateFromProbe() {
        LocalModelPanelProcessManager running = new LocalModelPanelProcessManager(
                mockProbe(true), new LocalModelPanelProperties());
        LocalModelPanelProcessManager stopped = new LocalModelPanelProcessManager(
                mockProbe(false), new LocalModelPanelProperties());

        assertThat(running.isRunning()).isTrue();
        assertThat(stopped.isRunning()).isFalse();
        assertThat(stopped.appUrl()).isEqualTo("http://127.0.0.1:8199/");
    }

    /**
     * 造一个固定返回给定就绪结果的探测器。
     *
     * <p>这样 {@code start()} 不会真的请求 8199，也不会启动 Python 进程。</p>
     *
     * @param ready 探测结果
     * @return 固定返回该结果的 mock
     */
    private LocalModelPanelProbe mockProbe(boolean ready) {
        LocalModelPanelProbe probe = mock(LocalModelPanelProbe.class);
        when(probe.isReady(8199, "/api/state")).thenReturn(ready);
        return probe;
    }

    /**
     * 构造指向临时目录的配置。
     *
     * <p>启动超时压到 1 秒；命令由用例指定，传入不存在的命令即可模拟解释器缺失。</p>
     *
     * @param workDir 临时工作目录，通常不含 {@code panel.py}
     * @param command 子进程命令，例如 {@code python} 或不存在的命令
     * @return 已填好工作目录、命令与超时的配置
     */
    private LocalModelPanelProperties properties(Path workDir, String command) {
        LocalModelPanelProperties properties = new LocalModelPanelProperties();
        properties.setWorkDir(workDir.toAbsolutePath().toString());
        properties.setCommand(command);
        properties.setStartupTimeoutSeconds(1);
        return properties;
    }
}
