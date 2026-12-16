# 英合双站首版实施任务

以英合国内及国际公开目录与代理折扣为验收范围。采集来源、重放和价格口径分别依据[覆盖规则](../adr/0001-source-coverage-and-snapshots.md)、[版本化入库](../adr/0002-site-specific-processing.md)和[统一数据模型](../design/unified-model.md)。

| 任务 | 依赖 | 验收 |
| --- | --- | --- |
| 1. 采集与封存 | 双站调研 | 两站公开目录可独立补采。折扣通过分别授权的浏览器配置，从控制台正常页面加载。每个来源独立保存 JSON、观测时间、校验摘要、覆盖和失败状态。文件就绪后才可入库，部分完成的批次可恢复入库。 |
| 2. 版本化转换 | 1 的批次契约 | 输入与输出均用 Ajv 校验，按站点选择兼容组合。验证标准模型识别及显式未识别、计价模式、币种和计费条件。折扣规则与目录价格分别留证。异形规则留待转换补齐。 |
| 3. 原子入库与重放 | 1、2 | 独立运行留痕，来源级成功记录唯一，与模型、报价、报价历史和事件原子提交。验证首跑、重复执行、事务失败后重试、部分来源成功和历史重放。 |
| 4. 状态与隔离验收 | 1–3 | 在 Compose 中通过真实 SQLite 和合成样本验证模型持续缺失、整站失效和恢复、折扣失效与过期，以及关闭重开后证据可追溯。 |
| 5. Web 查询 | 3、4 | Next.js 提供当前价、历史、来源证据、事件与运行结果。区分公开价格、代理折扣、可比较报价与缺少的厂商官方报价。 |
| 6. 容器续登与调度 | 1–4 | 在目标主机配置相互隔离的浏览器配置，验证双站人工完成登录和验证码、跨进程复用和定向补采；验证每日调度、互斥及失败日志。 |
| 7. 恢复演练 | 3、4 | 停止写入，备份并在独立环境恢复 SQLite 与原始 JSON；核验文件摘要、报价历史以及重放。 |
| 8. 发布验收 | 4–7 | GitHub Actions 验证构建和冒烟测试；发布独立私有 Web/Worker 镜像，核验摘要部署、多阶段层复用、迁移前配套备份及回滚。 |

任务 1–4 形成首个采集入库切片。双站受保护响应的字段契约以合成样本验证，真实授权环境验收归任务 6。派生折后价需要确认对应计费项的适用性和边界，厂商官方报价可暂缺。

## 本地复现

```sh
docker compose run --build --rm integration
```

Compose 测试使用固定的 Node 与 pnpm 版本、真实 SQLite、临时文件和受控的 Chromium 响应。测试容器没有外网和宿主数据挂载。首次构建需要网络下载依赖和 Chromium。

使用 Node 24、pnpm 10.32.1 和原生构建工具运行 CLI：

```sh
pnpm install --frozen-lockfile
pnpm radar migrate
pnpm radar collect huanchangai --source catalog
pnpm radar collect yseeai --source catalog
pnpm radar status huanchangai
```

`collect` 采集后立即入库并返回批次 ID。默认数据根目录为 `.model-radar/`。生产或授权验证时，将 `RADAR_DATA_DIR` 指向专用私有目录。SQLite 和 `raw/` 原始文件须一并备份。CLI 写入文件使用仅当前用户可访问的权限。

对就绪文件重新执行，或预览指定版本组合：

```sh
pnpm radar inspect "$BATCH_ID"
pnpm radar ingest "$BATCH_ID"
pnpm radar replay "$BATCH_ID" --input huanchangai-1 --transform huanchangai-1 --output unified-1
```

预览留下运行审计，回滚业务写入。加 `--apply` 执行重放。国内站和国际站当前分别使用 `huanchangai-1` 和 `yseeai-1` 输入 Schema，日常转换分别使用 `huanchangai-2` 和 `yseeai-2`。重放可显式选择两站各自的旧版转换。命令退出码 `2` 表示结果有失败、来源缺口或转换问题，已通过的来源仍可能提交。

授权补采需要预先安装 Chromium（`pnpm exec playwright install chromium`），并把 `RADAR_PROFILE_DIR` 指向仓库外的私有目录。两个子目录分别命名为 `huanchangai` 和 `yseeai`，每站对应一个固定代理账号。人工使用各自的 Playwright Chromium 持久化配置正常登录并关闭浏览器后，执行 `pnpm radar collect huanchangai --source discount` 或国际站对应命令。真实账号变更和生产容器内续登需要另行验收。原始授权响应、数据库和浏览器配置都属于私有运行数据。

国内和国际的公开前端折扣组件均读取 `innerCode`、`configured`、`discount`。首版以模型编码关联目录与折扣，保留已配置倍率和未配置状态。计费项和倍率分开保存，等待核实实际适用条件后再生成派生折后价。 [国内公开前端](https://admin-aigc.huanchangai.com/assets/AgentModelDiscountPanel-BMJswMuH.js) · [国际公开前端](https://admin-aigc.yseeai.com/assets/AgentModelDiscountPanel-CNnl1Axm.js)

## 本次验收记录

- 隔离 Compose 内通过 TypeScript 检查与 14 项 Vitest 测试。测试包括 Chromium 持久化配置跨进程复用、来源独立就绪、摘要校验、同组合并发幂等、事务回滚与补试、部分成功、历史重放、报价恢复，以及站点和折扣状态。
- 实时公开目录分别入库国内 135 个模型与 1,217 条计费项、国际 112 个模型与 1,037 条计费项，两次运行均无转换问题。标准模型目录仅包含首批已核对的别名，其余模型保留原编码并标记未识别。
- 真实代理账号的授权响应、会话续登、页面与目录逐项对照、实际账单及派生折后价待验收。后续运行和发布步骤见[运行与发布](operations.md)。

## 任务 5–8 验收记录

- Next.js 支持当前报价、同口径公开价、历史、原始证据、事件和入库运行查询。用合成双站数据跑过生产镜像的 Playwright 冒烟测试，并用本机 Worker 的实时公开目录复核查询。
- Worker、每日定时器、人工续登入口和共享 `flock` 已实现。验证了锁竞争和北京时间调度表达式，并在本机启用 03:15 的用户级定时器。合成浏览器会话跨进程复用已通过。本机英合国内续登入口已验证能启动，真实登录、国际站续登和实际折扣仍待操作员完成。
- 配套恢复演练验证了迁移前 4 份快照、12 条报价历史与 16 条事件。升级原库并恢复到新目录后，Web 能查询原始证据，同版本重放保持幂等。
- GitHub Actions 工作流通过本地静态检查。两个独立镜像完成本地构建，用本机临时镜像仓库验证了 Web 摘要升级与回滚，Worker 摘要保持一致。目标主机无人登录运行、GitHub Actions 在线执行和私有 GHCR 发布仍待验收。
