# 首版技术栈与测试数据库

## 已确认

- 首版在一台长期在线的 Linux 主机上使用 Docker Compose 部署。采集、入库和查询同机运行。英合浏览器会话过期时由操作者续登，容器中的会话持久化与续登入口待设计。
- 使用 TypeScript 和 Node.js。Playwright 用于浏览器采集，JSON Schema 与 Ajv 用于校验入库数据契约。
- SQLite 存储批次清单、入库运行、报价及历史、事件记录。原始 JSON 按站点与批次保存为文件，批次清单保存文件引用。恢复时使用配套的数据库和原始文件备份。
- 前端使用 Next.js、React 和 Tailwind CSS，包管理使用 pnpm，测试使用 Vitest。Vite 作为 Vitest 的工具链使用。Next.js 应用采用 `create-next-app` 脚手架建议，开发与构建使用 `next dev` 和 `next build`。
- Next.js App Router 和 Route Handlers 提供界面与查询 API。采集、补采和历史重放使用独立 CLI。Web 和 CLI 通过 pnpm workspace 共享领域模型、数据契约与入库逻辑。
- SQLite 使用 `better-sqlite3` 和有序 SQL 迁移。固定 Node.js LTS 和 pnpm 版本，在目标 Linux 容器镜像内验证原生驱动可用性。
- GitHub Actions 自动执行锁文件安装、静态检查、Vitest、Next.js 构建，以及以本地测试数据运行的 Playwright 冒烟测试。

## 本地集成测试

本地集成测试由 Docker Compose 在隔离容器中运行，使用真实的应用组件和 SQLite。每次测试使用独立的测试环境，每组在临时目录内创建 SQLite 文件和配套的模拟原始 JSON。生产和集成测试使用同一个驱动、迁移入口和数据库设置，以验证多连接事务、回滚、关闭后重开，以及原始文件引用。

测试数据、临时数据库及文件存储与生产隔离。测试进程使用固定样本重现采集、转换、写库与查询流程。真实站点连通验证使用授权环境单独运行。

## 待确认

- Compose 服务划分与每日采集调度。
- 持久化卷布局、数据库迁移执行时机、备份与恢复。
- 英合授权会话持久化及人工续登方式。
