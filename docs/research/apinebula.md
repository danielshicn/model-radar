# API Nebula 公开模型目录与业务字段调研

2026-12-15（Asia/Shanghai）抽样。范围为 API Nebula 定价页、站内公开模型详情、官方文档中的模型广场及官网链接的模型监测。使用未登录浏览器操作公开界面，按照页面实际发起的请求和文档明示的 URL 验证接口。匿名复查省略 Cookie 和 Authorization。数量、报价、用量和监测读数均是当次样本。

## 1. 公开入口、筛选与分页

| 入口 | 可见数据和实测行为 | 证据 |
| --- | --- | --- |
| 官网定价／模型广场 | 默认卡片渲染 51 个模型，无卡片翻页。模型名搜索、供应商、可用令牌分组、卡片／表格切换及 M／K 价格单位切换。列表列有模型、供应商、计费类型、端点类型、折扣、输入／补全／缓存读取／缓存创建价格、描述与标签。 | [官网定价](https://apinebula.cc/zh/pricing) |
| 官网表格分页 | 默认每页 20 行，实测三页依次为 20、20、11 行，末页的下一页按钮禁用。页容量选项为 10、20、40、100。翻页不改 URL，且未新增定价请求。 | [官网定价 → 侧栏「列表」](https://apinebula.cc/zh/pricing)、[定价数据](https://apinebula.cc/api/pricing) |
| 官网筛选 | 搜索 `seedance` 命中 8 条并从第三页重置为 `1/1`，保留大小写不同的名称。清空搜索后，`CODEX` 命中 8 条。随后切到 `Anthropic`，令牌分组回到「全部分组」，显示 17 条。抽样操作保持 `/zh/pricing`。 | [官网定价](https://apinebula.cc/zh/pricing) |
| 官方文档模型广场 | 按厂商分段展示模型名称、可用令牌分组、接口，以及上新的标记。显示 51 模型、18 分组及分组倍率，支持搜索模型／厂商／分组、协议和令牌分组过滤。点击 `Responses` 后显示 8 个模型，URL 保持原样，未观察到带筛选参数的请求。 | [文档模型广场](https://docs.apinebula.cc/docs/model-groups/model-market/)、[文档目录数据](https://docs.apinebula.cc/api/model-market) |

## 2. 详情抽样与计费口径

点击官网模型卡片进入同页详情抽屉。抽样的三个模型都保留 `/zh/pricing`，也未发现单模型详情数据请求。复核方法是打开下表链接，搜索对应模型名并点击卡片。详情包括供应商、计费类型、分组、接口类型、API 路径和 HTTP 方法，并按计费类型展示分组费率或阶梯价格。证据为[官网定价](https://apinebula.cc/zh/pricing)和[定价数据](https://apinebula.cc/api/pricing)。

| 模型 | 详情与卡片示例 | 证据 |
| --- | --- | --- |
| `gpt-6.3-astra` | OpenAI，动态计费，`POST /v1/chat/completions` 和 `POST /v1/responses`。`billing_expr` 以 `len <= 272000` 区分 `standard` 和 `long_context`。基础输入价分别为 ¥6.400 和 ¥12.800／百万 token。`CODEX`（0.39×）标准档输入、输出、缓存读取、写入分别为 ¥2.4960、¥12.4800、¥0.1250、¥6.2400／百万 token，长上下文输入 ¥4.9920。`gpt官key`（4×）标准档输入 ¥25.6000。卡片显示 ¥2.4960／百万 token、官方对照价 ¥42.8288、折扣 0.47 折。 | [官网定价 → gpt-6.3-astra](https://apinebula.cc/zh/pricing)、[定价数据](https://apinebula.cc/api/pricing) |
| `gpt-image-2.6` | OpenAI，按次计费，`POST /v1/images/generations` 和 `POST /v1/chat/completions`。`default`、`gpt-image-2-1K` 均为 ¥0.0500／次，官方对照价 ¥0.3346。API 行包含 `quota_type: 1`、`model_price: 0.05`、`supports_image_input: true`。 | [官网定价 → gpt-image-2.6](https://apinebula.cc/zh/pricing)、[定价数据](https://apinebula.cc/api/pricing) |
| `Doubao-Seedance-2.5` | 字节跳动，按量计费，`POST /v1/videos`。`video_pricing.rates` 按分辨率和是否含参考视频拆分。1080p 基础价为 ¥77／M（无）和 ¥46／M（有），`M-SD` 0.85× 后为 ¥65.45 和 ¥39.10／M，单次最高预扣 ¥19.635。`SD` 0.9× 后为 ¥69.30 和 ¥41.40／M，最高预扣 ¥20.79。详情注明任务完成后按实际用量结算，以提交时的价格快照为准。 | [官网定价 → Doubao-Seedance-2.5](https://apinebula.cc/zh/pricing)、[定价数据](https://apinebula.cc/api/pricing) |
| `glm-5.3` | 常规按量样本。卡片在 `智谱-自部署` 0.85× 下显示输入 ¥6.8000、输出 ¥23.8000、缓存读取 ¥1.7000／百万 token。API 行有 `vendor_id: 6`、`model_ratio: 4`、`completion_ratio: 3.5`、`cache_ratio: 0.25`。 | [官网定价 → glm-5.3](https://apinebula.cc/zh/pricing)、[定价数据](https://apinebula.cc/api/pricing) |

官方文档描述分组同时约束调用权限并影响价格。官网已展示应用分组倍率后的报价，另有以人民币显示的官方对照价。样本 `usd_cny_rate` 为 `6.692`，视频费率样本单独标注 `CNY` 和 `usd_cny_rate: 1`。`gpt-6.3-astra` 等行的原始 `official_price` 为 `0`，页面仍有非零官方对照价。建议采集原始计费结构与展示数值时分别保留来源、分组、币种和计费单位，按量、按次、动态表达式和视频费率表各自保留。证据为[分组与费用文档](https://docs.apinebula.cc/docs/model-groups/token-groups/)、[官网定价](https://apinebula.cc/zh/pricing)和[定价数据](https://apinebula.cc/api/pricing)。

## 3. 实测数据接口

| GET URL | 发现路径与实测状态 | 可采集字段和样本 |
| --- | --- | --- |
| [apinebula.cc/api/pricing](https://apinebula.cc/api/pricing) | 官网定价页加载请求。匿名 `200` JSON，无查询参数，返回 51 行，本次未观察到分页字段或后续页请求。 | `data[]` 包含 `model_name`、`vendor_id`、`enable_groups`、`supported_endpoint_types`、`supports_image_input`、`quota_type`、`model_ratio`、`completion_ratio`、`cache_ratio`、`create_cache_ratio`、`model_price`、`official_price`，可选 `billing_mode`、`billing_expr`、`video_pricing`。展示字段包含 `description`、`icon`、`is_hot`、`is_new`、`display_tags`、`display_style`、`display_label`、`display_animation`、`display_discount`、`pinned_order`、`status_labels`。顶层 `vendors` 含 `id`、`name`、可选 `icon`，另有 `group_ratio`、`usable_group`、`hot_groups`、`auto_groups`、`auto_group_vendor_groups`、`vendor_groups`、`group_labels`、`group_text_tags`、`supported_endpoint`、`pricing_version`、`usd_cny_rate`。`supported_endpoint` 映射协议到方法和路径，本次含 `anthropic`、`gemini`、`image-generation`、`openai`、`openai-response`、`openai-video`。 |
| [docs.apinebula.cc/api/model-market](https://docs.apinebula.cc/api/model-market) | 官方文档模型广场加载请求。匿名 `200` JSON，无查询参数，返回 `success`、`version`、`models`（51）、`groups`（18），未见分页字段。 | 模型行有 `name`、`vendor`、`groups`、`endpoints`、`hot`、`new`。分组行有 `name`、`ratio`、`description`、`hot`，如「满血Claude Code」`1.9`、`hot: true`。样本 `version` 与官网 `pricing_version` 同为 `baf440789f97b945d9a63e4c6162be02`。 |
| [apinebula.cc/api/pricing/usage](https://apinebula.cc/api/pricing/usage) | 官网定价页加载请求。匿名 `200` JSON，无查询参数。 | `data.window_days: 30`，`data.generated_at: 1797177689`（2026-12-14 00:01:29 +08:00），`data.items` 107 行，按 `group`、`model_name` 给出 `request_count`、`prompt_tokens`、`completion_tokens`、`quota`。例如 `CODEX` × `gpt-6.3-astra` 为 712,396 次。存在 `gemini-3-flash-preview` 等未出现在同次定价目录的名字。`quota` 的货币换算及聚合刷新 SLA 未核实。 |
| [apinebula.cc/v1/models](https://apinebula.cc/v1/models) | 官方创建令牌文档明示，用于确认当前 Key 可调用的模型。未带凭证实测 `401`，错误为 `Invalid token`。 | 官方文档说明分组和令牌的模型可用列表约束调用范围，详情中的「创建令牌」按钮落到[登录弹窗](https://apinebula.cc/zh/pricing?redirect=%2Fconsole%2Ftoken%3Ftoken%3Dcreate&auth=login)。持有效 Key 时的响应字段与覆盖范围未查。[创建 API 令牌](https://docs.apinebula.cc/docs/quickstart/create-api-key/)、[令牌分组规则](https://docs.apinebula.cc/docs/model-groups/token-groups/) |

身份对齐可用 `model_name`／`models[].name` 的原始字符串与 `vendor_id → vendors[].id`。51 条定价行中，原样名称有 51 个唯一值，转小写后只有 48 个。`Doubao-Seedance-2.0-fast` 使用 `SD` 且有 `video_pricing`，`Doubao-Seedance-2.0-Fast` 使用 `M-SD`，两条应保留各自拼写。用量的粒度是 `(group, model_name)`。样本 `owner_by` 无非空值，`description` 仅 4 行非空，只有 1 行带行级 `pricing_version`。厂商名和模型名是平台提供的身份线索，跨平台别名对应关系与厂商原始规格未验证。证据为[定价数据](https://apinebula.cc/api/pricing)、[文档目录数据](https://docs.apinebula.cc/api/model-market)和[定价聚合用量](https://apinebula.cc/api/pricing/usage)。

## 4. 更深层公开界面：模型监测

官网「模型监测」进入独立站点。本次监测配置为 `gpt-6.3-astra`、`medium`、流式请求，页面标注每 20 分钟检测一次，展示近 50 轮完成率、单轮耗时、输出 token 和 TPS。检测记录可看作品预览，点击「代码」同页显示生成 HTML。覆盖范围以所见监测配置为限。证据为[模型监测](https://iq.apinebula.cc/)。

| GET URL | 匿名实测与字段 |
| --- | --- |
| [iq.apinebula.cc/api/results?limit=150](https://iq.apinebula.cc/api/results?limit=150) | `200` JSON。页面实际请求带 `limit=150`，当次返回 74 轮。配置字段有 `channel`、`model`、`endpoint`、`reasoning`、`request_mode`、`interval_minutes`、`gen_tasks`、`updated_at`。`results[]` 含 `time`、`model`、`status`、`verdict`、`task_id`、`task_name`、`gen`，后者含 `latency_ms`、`tokens_in`、`tokens_out`、`tps`、`tokens_estimated`、`checks` 和诊断字段。未核实 `limit` 范围和翻页机制。 |
| [iq.apinebula.cc/api/run?time=2026-12-15T09%3A20%3A58.130Z](https://iq.apinebula.cc/api/run?time=2026-12-15T09%3A20%3A58.130Z) | `200` JSON。正常界面传该轮完整时间戳请求单轮结果。样本 `task_id: qinshihuang`、`verdict: pass`、`gen.latency_ms: 355349`、`gen.tokens_out: 17549`、`gen.tps: 49.4`，额外返回 `gen.html`。监测指标对应单轮生成测试。 |

## 5. 未查项

- 未登录、创建密钥或发起推理，个人／团队控制台、实际账单、模型调用权限及生产可用性均未核实。[创建 API 令牌](https://docs.apinebula.cc/docs/quickstart/create-api-key/)
- 本次读到的页面数据接口未找到独立的公开契约。限流、跨域、缓存和更新策略、历史价格查询、未被界面使用的参数均未验证。页面还加载了 `GET /api/status`，本次只观察到请求，未抽样其响应。[官网定价](https://apinebula.cc/zh/pricing)、[文档模型广场](https://docs.apinebula.cc/docs/model-groups/model-market/)、[模型监测](https://iq.apinebula.cc/)
- 未穷举全部模型详情、计费表达式变量和边界条件，也未核实通用规格字段，例如最大上下文、最大输出、上下线日期，以及跨时间的名称和厂商 ID 稳定性。`len <= 272000` 仅核实为该条定价表达式的分档条件。[官网定价](https://apinebula.cc/zh/pricing)、[定价数据](https://apinebula.cc/api/pricing)
