# love530 协作约定

## 工作范围
- 默认从当前仓库根目录操作。遵守当前任务范围和安全权限，用户当前指令优先于技能的通用流程。只查与任务相关的模块规则和下方参考章节。
- Java 8、Spring Boot 2.6.13。根 pom.xml 仅聚合与管理依赖版本。业务在所属模块，共用能力放 common，Vault 与鉴权共享在 vault-core。依赖、构建或模块边界变化时检查根和受影响模块的 pom.xml。
- Java 数据访问沿用 MyBatis DAO + XML Mapper 和参数绑定。字段变化同步 DAO、Mapper、模型、相关界面与测试。沿用项目包结构、命名和配置前缀。
- Python 应用独立部署，不加入 Maven。Java 仅做既有入口、管理、检查和代理，保留服务的数据隔离、认证、端口与启动边界。首页、媒体与服务细节见 website/AGENTS.md 和同目录参考手册。

## 配置与安全
- 所有模型、地址和凭据只读仓库私有 model.properties。模板 model.properties.example。模型服务使用 common 的 ModelProperties 或 website/model-routing/model_properties.py。路由与部署约定见 docs/model-routing.md。非模型配置沿用原方式。
- 不记录、回显或提交密钥、私人资料、真实数据库口令、构建产物和运行日志。不擅改 IDE、运行产物或用户未授权的文件。个人资料外发、删除、付款、部署与发布需要本次具体授权。保留 Vault 备份与历史数据保护。
- 统一巡检由 website 聚合，默认启动一次后每 30 分钟巡检 13 个目标，以 application.yml 为准。单项健康要求 HTTP 2xx 与顶层布尔 success=true。独立服务还须稳定返回 service。聚合 success 表示已有汇总，healthy 表示全在线。

## 任务入口与验收
- 根目录和各模块的 AGENTS.md、README.md 仍按原契约同步。结构、职责、启动、端口、配置、API、数据目录、测试或部署入口变化时，同步更新根与受影响模块两份文档及对应参考章节。
- 只改文档核对事实、链接与一致性。单模块运行相关模块测试，跨 Java 模块运行 mvn test。仅改 Python 按服务验证，Java 集成变化加测 website。静态页面核对受影响流程和适配。单元测试不接真实外部服务，不自动拉起依赖，不用生产数据。
- 启动、接口、服务、数据层、UI、测试和提交检查按需查同目录 [工程手册](AGENTS.reference.md) 对应章节，原有业务约束继续有效。新增入口须核对首页和移动端。模型公共源码、选择器修改按统一模型入口章节同步与校验。
- 议题和 PRD 见 docs/agents/issue-tracker.md，分诊见 docs/agents/triage-labels.md，领域与架构见 docs/agents/domain.md。外发需要明确授权。
