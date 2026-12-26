# website 协作约定

- 站点默认 8080。启动时检查并启动或复用 python-a、quant-a。scrapling-ui、skill-finder、lottery、personal-agent、health 按原入口点击启动。保持模型与视频页的本机面板行为。Python 业务与数据留在各自目录，前端 dist、就绪判断和生命周期约定见对应模块。
- 主页改动看根工程手册“微服务主页入口约定”和本站手册。保留四场景、Dock、原片时序、补层交叉淡化、静态降级和按需状态检查。仅上层补层改变透明度。循环改动验证 node website/src/test/js/homepage-video-loop.test.js。
- 修改提示词库时保留深色工具式界面、分页与旧响应隔离，沿用 MyBatis DAO + XML Mapper。不要添加营销 Hero 或改变图像库的单一来源。
- 巡检以 application.yml 的服务顺序与超时为准，保留 30 分钟汇总、独立状态刷新和字段语义。本机控制读 integration/local/AGENTS.md 的进程身份及端口保护，不按进程名批量结束。
- 模型只读根 model.properties，其他凭据遵守原渠道。不泄露或提交凭据与私有文件。单元测试关闭自动启动，隔离 Nacos、MySQL、OSS 和付费调用。
- 影响启动、入口、接口、配置、测试、集成或目录时，同步本站和根 AGENTS.md / README.md 及受影响服务说明。按影响范围验证，Java 集成从根运行 mvn -pl website -am test，纯前端验证页面与构建。
- 命令、目录、配置、身份、授权、日报、渲染、部署和测试细节按任务查 [本站手册](AGENTS.reference.md) 对应章节。模块规则和业务契约继续有效。
