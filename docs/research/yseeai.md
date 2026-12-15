# 英合国际（HC-ATOM）模型目录调研

核验日期 2026-12-15（北京时间）。在无痕会话中沿页面导航核验公开入口、模型广场和开发者文档。另用无凭据 GET 复核了模型广场页面自行发出的目录请求。控制台实测到登录页为止，未提交登录表单或调用模型接口。页面品牌显示为 HC-ATOM，浏览器标题为 `HC-ATOM-EN`。

## 登录前导航（实测）

| 层级 | 入口与结果 | 一手来源 |
| --- | --- | --- |
| 站点 → 首页 | 打开根地址后，浏览器落在 `/home`。页首有「首页」「控制台」「产品中心」「立即体验」。页尾描述多模态、智能体编排、模型训练和应用部署。 | [站点根地址](https://admin-aigc.yseeai.com/) · [首页](https://admin-aigc.yseeai.com/home) |
| 首页 → 产品中心 → 模型广场 | 「产品中心」打开 `/model-marketplace`，无需登录。实测表格和卡片均显示 112 条。页面提供模型名模糊搜索、分组和计费筛选。计费筛选显示按量 90 条、按次 22 条。分组示例有 GPT Image、Claude、Gemini、海外seedance系列和 Wan。 | [模型广场](https://admin-aigc.yseeai.com/model-marketplace) |
| 模型广场 → 查看详情 → 查看文档 | 「查看详情」在广场原地址打开对应模型的详情弹层。「查看文档」进入 `/async/doc?model=…#…`。实测文本模型跳到 Chat Completions，视频模型跳到 DreamActor。两页均可在无痕会话中查看。 | [模型广场](https://admin-aigc.yseeai.com/model-marketplace) · [文本示例](https://admin-aigc.yseeai.com/async/doc?model=svip-ergo-1.0#models-text-default-chat-completions) · [视频示例](https://admin-aigc.yseeai.com/async/doc?model=dreamactor-m2.0#models-video-dreamactor) |
| 页首 → 控制台／立即体验 → 登录 | 「控制台」使无痕会话落在 `/login?redirect=/index`。在登录页点「立即体验」仍停留于该地址。登录表单显示账号、密码、验证码、记住我、忘记密码和立即注册；未核验忘记密码及注册流程。 | [登录页](https://admin-aigc.yseeai.com/login?redirect=/index) |

开发者文档目录按「视频生成与处理 → 模型家族／配套流程」「文本与多模态 → 模型家族 → 接口」「图片生成与编辑 → 模型家族」组织，支持关键词和家族筛选，界面提供整页和按模型的 Markdown 导出按钮。参数表使用「字段、类型、必填、说明」，并提供请求、响应和鉴权示例。概述写明文本常用 Chat Completions、Responses 或原生 Messages，图片和视频通常先提交任务再查状态。导出按钮和示例请求未执行。 [开发者文档](https://admin-aigc.yseeai.com/async/doc?model=svip-ergo-1.0#models-text-default-chat-completions)

## 模型与计费字段（实测）

| 位置 | 可见或返回字段 | 一手来源 |
| --- | --- | --- |
| 表格与卡片 | 序号、模型名称、模型分组、价格摘要、按量／按次、详情入口。价格可包含输入、补全、缓存读取、图片输入或输出、视频场景。单价单位实测有每百万 Token、每张、每次、每秒。 | [模型广场](https://admin-aigc.yseeai.com/model-marketplace) |
| 模型详情 | 模型编码、模型分组、价格体系、计费类型、接口地址和「查看文档」。部分模型还显示分场景或阶梯计费明细和命中规则。`dola-seed-sc` 展示两段输入长度阶梯及两个接口地址。`dreamina-seedance-2.0` 的表格只摘要两档，详情展示按是否含输入视频与输出分辨率组合的 8 档价格。 | [模型广场](https://admin-aigc.yseeai.com/model-marketplace) |
| 公开目录响应 | 页面发出 XHR。复核 `GET` 时显式省略凭据，返回 HTTP 200、业务 `code: 200`，外层为 `code`、`msg` 和 `data` 数组，实测 112 条。目录请求未发现分页字段。 | [目录 JSON](https://admin-aigc.yseeai.com/admin-api/router/aiModel/marketplace) |
| 模型记录 | 实测字段 `id`、`name`、`innerCode`、`groupName`、`modelType`、`providerNames`、`status`、`isReasoning`、`sort`、`remark`、`apiBaseUrl`、`apiPath`、`callProtocol`、`docContent`、`usageTokenTemplate`、`billingTemplate`、`discount`、`minCharge`、`billingRule`。样本内 `name` 与 `innerCode` 逐条相同且各自唯一，`status` 全为 `true`。`apiPath` 可为空或以 `\|` 连接多个路径，`callProtocol` 可为空。`docContent`、`discount` 和 `minCharge` 在这一批均为 `null`。 | [目录 JSON](https://admin-aigc.yseeai.com/admin-api/router/aiModel/marketplace) |
| `billingRule` | 规则有 `description`、`templateCode`、`ruleSource`、`matchType`、`matchedRule`、`tokenUnitSize`、`pricingCurrency`、`settlementCurrency`、`exchangeRate` 及输入、输出、缓存读写、音频单价。按模型另有 `tiers`（例如 `inputThresholdK` 与对应单价）、`scenarioRules`（例如 `inputMode`、`resolution`、每秒或每百万 Token 单价）与 `surcharges`（例如 `metricKey`、`unitPrice`、`unitSize`）。字段 `timeBands` 存在，本次均为空数组。金额样本以字符串返回，计价币种实测有 `USD`、`CNY`，结算币种均为 `USD`。 | [目录 JSON](https://admin-aigc.yseeai.com/admin-api/router/aiModel/marketplace) |

计费类型和单价单位应分别记录。广场把部分 Midjourney 模型列为「按量」，同时显示 `/ 次`。`svip-ergo-1.0` 表格显示每百万 Token 的输入 `$1.0000`、补全 `$3.0000`、缓存读 `$0.0300`，详情与结构化规则另有 30 分钟缓存写 `$1.25`。`s-gpt-image-2` 的广场价格行用 `$`，目录的 `pricingCurrency` 为 `CNY`、`settlementCurrency` 为 `USD`，用 `$` 推断币种会丢失这一区别。 [模型广场](https://admin-aigc.yseeai.com/model-marketplace) · [目录 JSON](https://admin-aigc.yseeai.com/admin-api/router/aiModel/marketplace)

## 登录后实测：代理模型折扣

授权代理登录后，控制台首页 `/index` 直接展示「我的模型折扣」。页面说明 `1 = 原价`，支持按模型名或编码搜索、按分组和类型筛选，以及「仅看已配置折扣」。页面显示目录共 112 个模型；局部视图中的条目数取决于筛选。首页加载了 `GET /admin-api/router/agent/models`；本次校验了页面呈现，接口响应字段尚未逐项核对。 [控制台首页](https://admin-aigc.yseeai.com/index)

`gpt-image-2` 的代理折扣倍率为 `0.35`，`s-gpt-image-2` 为 `0.011`，`svip-gpt-image-2` 为 `0.72`。点击 `gpt-image-2` 的卡片，同页「计费方式」弹窗展示模型编码、命中规则、计价与结算、汇率、用量字段及附加项。样本计价与结算均为 `USD`，汇率为 `1`，每百万 Token 的文本输入价为 `5`、图像输出价为 `30`、缓存读取价为 `2`，图片输入另有 `3 USD/1M` 差价。页面分别呈现折扣倍率和计费规则，样本未见标注为折后的单价。 [控制台首页](https://admin-aigc.yseeai.com/index)

## 证据缺口

1. 已验证授权代理账号的模型级折扣。实际账单、折扣在附加费和最低价上的适用性、生效期、取整及其他账号角色的可见范围仍待核验。 [控制台首页](https://admin-aigc.yseeai.com/index)
2. 广场与目录 JSON 均为 112 条，JSON 分类为 `TEXT` 50、`IMAGE` 38、`VIDEO` 24。文档顶部也显示 112，但三分类计数显示 50、38、23。视频侧栏在模型家族外另列「配套流程 → 视频增强」，JSON 中也有 `VIDEO` 模型 `tencent-mps-superres-sg`。计数差异的具体归类逻辑待核验。 [目录 JSON](https://admin-aigc.yseeai.com/admin-api/router/aiModel/marketplace) · [开发者文档](https://admin-aigc.yseeai.com/async/doc?model=dreamactor-m2.0#models-video-dreamactor)
3. DreamActor 的广场摘要显示输入与补全每百万 Token 单价，详情写最长 30 秒预扣及终态按 Duration 结算，开发者文档写按输出 `0.05 USD/秒` 并以平台账单为准。三个页面的计价口径应分别保留，终态账单待核验。公开目录的版本、变更记录及稳定性承诺也尚未找到。 [模型广场](https://admin-aigc.yseeai.com/model-marketplace) · [目录 JSON](https://admin-aigc.yseeai.com/admin-api/router/aiModel/marketplace) · [DreamActor 文档](https://admin-aigc.yseeai.com/async/doc?model=dreamactor-m2.0#models-video-dreamactor)
