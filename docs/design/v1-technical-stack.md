# 首版技术栈与测试数据库

## 已确认

- 首版部署在一台长期在线的 Linux 主机上，采集、入库和查询同机运行。英合浏览器会话过期时，在该主机对应的浏览器环境内人工续登。
- 使用 TypeScript 和 Node.js。Playwright 用于浏览器采集，JSON Schema 与 Ajv 用于校验入库数据契约。
- SQLite 存储批次清单、入库运行、报价及历史、事件记录。原始 JSON 按站点与批次保存为文件，批次清单保存文件引用。恢复时使用配套的数据库和原始文件备份。
- 前端使用 Next.js、React 和 Tailwind CSS，包管理使用 pnpm，测试使用 Vitest。Vite 作为 Vitest 的工具链使用。Next.js 应用采用 `create-next-app` 脚手架建议，开发与构建使用 `next dev` 和 `next build`。

## 集成测试数据库建议

集成测试使用真实 SQLite。每组测试创建独立的临时目录，在目录内创建 SQLite 文件和配套的模拟原始 JSON，并执行与生产相同的迁移。SQLite 文件用于验证多连接事务、回滚、关闭后重开，以及原始文件引用。若生产启用 WAL，相关测试也采用相同设置。内存 SQLite 可以用于不依赖跨连接或持久化的测试。

H2 是另一种数据库引擎，SQL 方言、约束和事务行为与 SQLite 有差异。使用同一引擎可以直接验证报价、历史与事件记录的原子写入，也无需为 Node.js 项目引入 H2 的 Java 运行环境。SQLite 驱动和迁移工具的选型待定，生产与集成测试使用同一驱动和迁移入口。

## 待确认

- 后端边界建议采用 Next.js App Router 和 Route Handlers 提供界面与查询 API，采集、补采和重放继续使用独立 CLI。Web 和 CLI 通过 pnpm workspace 共享领域模型、数据契约与入库逻辑。
- SQLite 建议采用 `better-sqlite3` 与有序 SQL 迁移，固定 Node.js LTS 和 pnpm 版本。生产与 Vitest 集成测试执行同一套迁移，并在目标 Linux 环境验证原生驱动可用性。
- CI 建议用 GitHub Actions 执行锁文件安装、静态检查、Vitest、Next.js 构建及基于本地测试数据的 Playwright 冒烟测试。CD 建议先由操作者选择版本部署，再由 Linux 的 systemd 管理 Web 服务和每日采集定时任务。发布与回滚方案待确认。
