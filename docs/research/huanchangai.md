# 英合国内（HC-ATOM）采集调研

实测日期为 2026 年 12 月 15 日（北京时间）。范围为无痕浏览器中的公开导航、模型广场发起的公开读取请求及官方开发者文档。登录前可采集公开模型目录和结构化计费规则，实测 JSON 有 135 条记录，`discount` 全部为 `null`。代理账号折扣见登录后实测，实际结算待核验。站点以 HC-ATOM 为名，协议注明由福州欢畅科技有限公司开发和运营。 [首页](https://admin-aigc.huanchangai.com/home) · [模型广场](https://admin-aigc.huanchangai.com/model-marketplace) · [公开目录响应](https://admin-aigc.fzyinghe.com/admin-api/router/aiModel/marketplace) · [用户服务协议](https://admin-aigc.huanchangai.com/agreements/user-service.html)

## 已实测的公开页面层级

| 层级 | 导航与可采集信息 | 一手来源 |
| --- | --- | --- |
| 入口 | 打开根地址后浏览器进入 `/home`。顶部「产品中心」打开模型广场，「控制台」进入登录。首页的产品描述可记录为站点元数据。 | [入口](https://admin-aigc.huanchangai.com/) · [首页](https://admin-aigc.huanchangai.com/home) |
| 模型列表 | 「产品中心」 → 「模型广场」。表格及卡片切换、模型名模糊搜索、分组及计费类型筛选。表格显示序号、模型显示名、分组、价格摘要、按量或按次、查看详情入口。当天页面显示 135 个在线模型，按量 117、按次 18，未见分页控件。 | [模型广场](https://admin-aigc.huanchangai.com/model-marketplace) |
| 模型详情 | 列表「查看详情」打开同一 URL 内的抽屉。可见模型编码、分组、价格体系、计费明细、计费类型、接口地址及文档入口，部分模型另显示命中规则。`doubao-seed-2.0-code` 列表仅显示前两档，抽屉补齐第 3 档 `(128K, 256K]`。`doubao-seedance-2.0` 列表显示两条场景，抽屉补齐 8 档，以是否含输入视频和输出分辨率区分。 | [模型广场](https://admin-aigc.huanchangai.com/model-marketplace) |
| 开发者文档 | 抽屉「查看文档」打开带 `model` 查询参数和章节锚点的 `/async/doc`。页面内按模型类别、家族及协议组织，支持目录关键词过滤、整页导出 Markdown 和模型条目「导出 MD」。可提取能力与输入模式、协议和端点、请求参数类型及必填性／默认值／范围、响应结构、流式或非流式示例、异步任务查询与模型限制。实测目录有文本与多模态、图片生成与编辑、视频生成与处理、语音识别四个入口，概述却显示「3 模型分类」。分类应以各自来源原值记录。 | [抽样查阅的文档锚点](https://admin-aigc.huanchangai.com/async/doc?model=doubao-seed-2.0-code#models-text-doubao-responses) |
| 控制台登录 | 点击「控制台」，无会话时到 `/login?redirect=/index`，显示账号、密码、验证码、记住我、协议勾选。登录页介绍 API Key 管理、模型调用、用量统计，以及 Token、调用次数、费用和任务记录。介绍可用于确定登录后的查找目标，实际菜单和表格待查。 | [登录页](https://admin-aigc.huanchangai.com/login?redirect=/index) |

## 公开目录响应与字段

模型广场加载时浏览器请求 `https://admin-aigc.fzyinghe.com/admin-api/router/aiModel/marketplace`。在同一无痕环境打开这个已观察到的 URL，得到 JSON `{code, msg, data}`，`code=200`，`data` 为 135 条记录的数组。该响应适合优先评估为公开目录快照源，可与页面抽屉和官方文档互相校验。接口版本、限额、长期稳定性和发布契约待确认。 [模型广场](https://admin-aigc.huanchangai.com/model-marketplace) · [公开目录响应](https://admin-aigc.fzyinghe.com/admin-api/router/aiModel/marketplace)

| 数据组 | 实测 JSON 字段与含义 | 一手来源 |
| --- | --- | --- |
| 模型身份和显示信息 | `id`（字符串）、`innerCode`、`name`、`groupName`、`modelType`、`isReasoning`、`status`、`sort`、`remark`。该响应内 `id` 与 `innerCode` 各有 135 个唯一值，跨期稳定性待验证。`modelType` 可为 `TEXT`、`VIDEO`、`IMAGE`、`AUDIO`，也出现组合值 `IMAGE,TEXT`。 | [公开目录响应](https://admin-aigc.fzyinghe.com/admin-api/router/aiModel/marketplace) |
| 接入及附加元数据 | `apiBaseUrl`、`apiPath`、`callProtocol`、`docContent`、`providerNames`、`billingTemplate`、`usageTokenTemplate`。`apiPath` 有以 `\|` 拼接多个路径的样本。`docContent` 当天全为 `null`，文档从页面入口补齐。`providerNames` 是接口返回的原始名称数组，其具体含义及与模型分组的对应关系待核。 | [公开目录响应](https://admin-aigc.fzyinghe.com/admin-api/router/aiModel/marketplace) · [开发者文档](https://admin-aigc.huanchangai.com/async/doc?model=doubao-seed-2.0-code#models-text-doubao-responses) |
| 计价与结算 | `billingRule.pricingCurrency`（86 条 `CNY`，49 条 `USD`）、`settlementCurrency`（135 条 `CNY`）、`exchangeRate`、`tokenUnitSize`、`inputPricePerMillion`、`outputPricePerMillion`、音频与缓存读写价格、`minPrice`、倍率、模板代码和规则来源。例：`gpt-image-2` 的响应价格为 USD 5/30，结算人民币、汇率字段为 `7`，页面显示 ¥35/210，单位均为每百万 Token。金额常为十进制字符串，应保留原值和币种。 | [公开目录响应](https://admin-aigc.fzyinghe.com/admin-api/router/aiModel/marketplace) · [模型广场](https://admin-aigc.huanchangai.com/model-marketplace) |
| 阶梯及分时 | `tiers[]` 有输入／输出阈值、描述、输入／输出／缓存／音频价格。`timeBands[]` 有代码、描述、价格倍率、默认标记和时间窗，并有独立 `timeZone`。`deepseek-v4.1-flash` 返回 `Asia/Shanghai`、两个高峰时间窗和默认空闲时段倍率 `0.5`，属于公开计费规则。阶梯边界保留原文，抽样已有最后一档 `inputThresholdK=null`、描述仍含显式上界的情况。 | [公开目录响应](https://admin-aigc.fzyinghe.com/admin-api/router/aiModel/marketplace) |
| 视频场景和附加费 | `scenarioRules[]` 有场景代码、名称、输入模式、分辨率、场景模板、币种、每百万 Token 或每秒价格及 `surcharges[]`。`surcharges[]` 有 `code`、`metricKey`、`name`、`multiplier`、`unitPrice`、`unitSize`。`s-gpt-image-2` 的两条同名同价「图片生成」对应 `image_count`、`generated_images` 两个键，收费触发关系待核。公开列表可见 `/1M Tokens`、`/张`、`/秒`。 | [公开目录响应](https://admin-aigc.fzyinghe.com/admin-api/router/aiModel/marketplace) · [模型广场](https://admin-aigc.huanchangai.com/model-marketplace) |

列表、文档与响应的统计口径待核。实测页面出现两条显示名 `wan2.5-i2v-preview`，一条按次／张、一条按量／秒。随后顶层打开公开 JSON 时只找到按量视频这一条。两次观察未做同一时刻、同一响应与渲染结果逐行对照，当前无法确认差异源于刷新期间的数据变化或页面处理。实现前需核对同一次加载的响应和 DOM，快照保留原始标识和计费形态。 [模型广场](https://admin-aigc.huanchangai.com/model-marketplace) · [公开目录响应](https://admin-aigc.fzyinghe.com/admin-api/router/aiModel/marketplace)

## 登录后实测：代理模型折扣

授权代理登录后，控制台首页 `/index` 直接展示「我的模型折扣」。页面说明 `1 = 原价`，支持按模型名或编码搜索、按分组和类型筛选，以及「仅看已配置折扣」。页面显示目录共 135 个模型；局部视图中的条目数取决于筛选。首页加载了 `GET /admin-api/router/agent/models`，响应状态为 HTTP 200；本次校验了页面呈现，接口响应字段尚未逐项核对。 [控制台首页](https://admin-aigc.huanchangai.com/index)

`doubao-seedance-2.0` 的代理折扣倍率为 `0.62`，`doubao-seedance-2.0-mini` 为 `0.25`，`doubao-seedance-2.0-fast` 为 `0.35`。点击 `doubao-seedance-2.0` 的卡片，在同页「计费方式」弹窗看到模型编码、命中规则、按输入视频有无和分辨率区分的八档价格、模板、最小计费、Token 单位及计价和结算币种。例如无输入视频 480p 展示 `46 CNY/1M tokens`，计价和结算均为 `CNY`。页面分别呈现折扣倍率和计费规则，样本未见标注为折后的单价。 [控制台首页](https://admin-aigc.huanchangai.com/index)

采集时可在该站内按模型编码关联代理折扣与计费规则，保留各自来源和账号可见范围。实际账单、折扣对附加费和最低价的适用性、生效期与取整仍待核验。 [控制台首页](https://admin-aigc.huanchangai.com/index)
