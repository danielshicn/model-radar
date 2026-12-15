# ModelGo 公开模型目录调研

采样日期为 2026-12-15，范围为 ModelGo 国际站简体中文模型广场、其公开详情与下游页面，以及 ModelGo 官方 API 文档。证据来自页面 HTML、页面加载的前端模块和这些模块所用的公开 GET 接口。目录接口匿名返回结构化数据，本次按网页的目录范围翻到末页，得到 **113 条记录，113 个不同的 `id` 和 `model_id`**。接口字段和样本价格均为当日快照。[模型广场][market] · [目录第 1 页][list] · [目录第 2 页][list2]

## 列表、筛选与分页

| 核查项 | 实测结果与证据 |
| --- | --- |
| 首屏与翻页 | 默认列表 HTML 的 Astro `ModelsRoute` 注入 `initialPage`，含 `items`、`page_size`、`has_more`、`next_cursor`。网页请求 `page_size=100` 并带 `exclude_model_prefix=pytest`。第 1 页 100 条、`has_more=true`、`next_cursor="100"`，第 2 页 13 条、`has_more=false`、`next_cursor=null`。前端滚动接近页底时自动加载，同时提供加载更多按钮，合并结果时按 `id` 去重。复用原筛选条件，将 `next_cursor` 原值传回 `cursor`。[列表 HTML][market] · [列表逻辑][route] · [第 1 页][list] · [第 2 页][list2] |
| 搜索与页面状态 | 页面查询参数为 `q`、`f`、`sort`。`f` 为逗号分隔的 `类型:值` 项，排序代码为 `default`、`newest`、`cheapest`。抽样搜索 `q=gpt-6.1-sol` 得到 1 条，抽样筛选 OpenAI 图片得到 5 条。带搜索或筛选的页面 HTML 抽样中 `initialPage=null`，结果由前端请求补齐。[搜索页面][ui-search] · [搜索 JSON][search] · [筛选页面][ui-filter] · [筛选 JSON][filter] · [价格排序请求][sort] |
| 可用筛选 | 页面有折扣、输入类型、模型厂商、API 协议、上下文长度、免费/付费，以及文本、图片、视频、音频、向量嵌入、重排序输出分类。前端把筛选映射为 `promo`、`input_modality`、`provider`、`protocol`、`context_min`、`price`、`modality`，并预留 `capability_tag`。厂商、输入类型、协议和能力标签可传逗号分隔值。分类计数接入 `model-facets`，此次返回 `total=113`，同一模型可计入多个模态。启用标签接口此次为空。[模型广场][market] · [参数映射][route] · [分类计数][facets] · [标签][tags] |

## 可采集字段与模型身份

| 字段组 | 已观察到的字段与口径 |
| --- | --- |
| 目录身份 | `id` 是 ModelGo 目录记录 UUID，`model_id` 是逻辑模型名，`slug` 是可选网页路由字段。保留三者及实际详情 URL。GPT-6.1 Sol 的 UUID 为 `6d3ff3b4-5825-4469-b9f7-5064318f5303`，其 `model_id` 和 `slug` 均为 `gpt-6.1-sol`。Nano Banana 3 列表项缺少 `slug`，页面仍链接 `/zh/models/gemini-nano-banana-3`，而首页精选记录同名字段 `model_id` 装的是目录 UUID。`deepseek-flash` 当前展示为 DeepSeek V4.1 Flash (12.14)，逻辑名和显示版本宜分别保存。[GPT 详情 JSON][detail] · [列表][list] · [Nano Banana 3 详情][nano] · [精选][featured] · [DeepSeek Flash 详情][deepseek] |
| 展示与能力 | `name`、`display_name`、`provider`、`vendor`、`description`、`description_en`、`logo_url`、`tags`、`released_at`、`knowledge_cutoff`、`is_new`、`context_length`、`max_output_tokens`、`input_modalities`、`output_modalities`、`protocols`、`coding_tools`、`supports_web_search`。保留 `provider` 与 `vendor` 原值，另保留输入和输出模态数组。页面显示的 `1M` 等为缩写，精确长度可从 JSON 取值。[列表][list] · [GPT 详情][gpt] · [GPT 详情 JSON][detail] |
| 可用与治理 | `status`、`experience_disabled`、`compare_enabled`、`providers_count`、`zero_data_retention`、`in_region_routing`。向量样本目录为 `status=available`，详情的「去体验」控件仍显示「暂未开放」，但页面提供 OpenAI Embeddings 示例。API 访问范围由调用方的 Key 决定。[列表][list] · [向量详情][embed] · [官方鉴权与目录][openapi] |
| 价格 | 基础值包含 `input_price`、`output_price`、`pricing` 内的币种、计价模式、输入/输出/缓存读取及单次价格。另有可选的 `cache_write_5m_per_1m`、`cache_write_1h_per_1m`、`price_unit`、`price_unit_en`、`price_tiers`、`pricing_rules`、`promotion`。分档含档名、单位、价格、原价和档位类别等，规则支持上下文区间或带时区的高峰时段。保存基础价及分档原始值；图像、视频和语音的页面主价可能来自分档。列表 `free`、促销字段与免费分面也有口径差异，本次 `flux-3-1-image` 的 `free=true`，同时存在非零分档价，分面返回免费 0。[列表][list] · [分类计数][facets] · [FLUX 详情][flux] · [DeepSeek Flash 详情][deepseek] |
| 协议与参数 | 详情 HTML 的 `ModelDetailRoute` 注入 `modelId` 和 `initialDetail`。详情 JSON 的 `api_styles[]` 含 `protocol_code`、`protocol`、`base_url`、`endpoint`、`supported_params`、`parameter_details`、`parameter_catalog` 及 `samples`。参数目录可含参数路径、类型、状态、约束和文档链接，例如 GPT 的 Chat Completions 对 `max_tokens` / `max_completion_tokens` 保证范围 1–128000，对 `temperature` 给出 `const: 1`。参数状态有 `guaranteed`、`protocol`、`unverified`、`not_guaranteed` 和 `unsupported`，适合原样保存。详情页另展示按协议切换的请求示例。[GPT 详情][gpt] · [GPT 详情 JSON][detail] · [协议字典][protocols] |

## 代表性详情

| 模型 | 页面与数据交叉核查 |
| --- | --- |
| GPT-6.1 Sol | 文本和图像输入、文本输出，1,050,000 上下文和 128,000 最大输出 token。上下文 ≤272,000 时输入/输出/缓存读取为 1.6/8/0.08 美元每百万 token，超过则为 3.2/12/0.16。三种协议为 OpenAI Chat Completions、OpenAI Responses、Anthropic Messages。[详情页][gpt] · [详情 JSON][detail] |
| GPT-Image-2.5 Flare | 图像输入和输出分档分别为 7.12 和 26.7 美元每百万 token，页面主价 26.7。基础 `pricing.output_per_1m` 为 `"0"`。页面提供图像生成与编辑协议。[详情页][image] · [OpenAI 图片筛选 JSON][filter] |
| Doubao-Seedance-2.0 | 文生、图生、视频生视频三类，各有 480P、720P、1080P、4K 档，共 12 个价目。页面文生 1080P 为 6.7227 美元每百万，视频生 4K 为 2.1091。协议为 OpenAI Video 和 Content Generation。[详情页][video] · [列表 JSON][list] |
| Qwen3.7-Text-Embedding | 文本输入、向量输出，JSON 上下文长度 131,072。输入 0.0758 美元每百万 token，页面输出价显示 `—`，基础 JSON 对应字段为 `"0"`。页面说明输出维度可选 256–2560，默认 1024。[详情页][embed] · [列表 JSON][list] |
| MiniMax Speech 2.8 HD | 文本输入、音频输出。页面显示 53.0303 美元每百万字符，同值在 `price_tiers` 的字符档位，基础 token 价格字段为 `"0"`。页面显示 OpenAI Speech 和 MiniMax 原生协议。[详情页][speech] · [列表 JSON][list] |

## 更深层公开页面与数据接口

下表的网页数据请求均为匿名 GET，实测 HTTP 200，JSON 包装为 `code`、`msg`、`data`、`request_id`、`trace_id`，业务成功为 `code=0`。常规抽样使用网页的 `X-Market: international` 与 `Accept-Language: zh`，未带登录 Cookie 或 API Key。精确搜索同一 URL 另以无这两个请求头的普通 GET 验证成功。端点源于网页加载的 JS 模块。官方 API 文档对 `api.modelgo.ai` 提供独立的鉴权与调用协议说明。[网页请求模块][api-js] · [目录请求模块][catalog-js] · [官方接口清单][openapi]

| 页面或接口 | 数据与可关联字段 |
| --- | --- |
| 模型广场 JSON | `catalog/models` 列表、`catalog/model-facets` 分类计数、`catalog/model-tags` 能力标签、`catalog/public-protocols` 协议字典与 `catalog/featured` 精选均已实测。协议字典本次有 45 项，单项包含 `code`、双语标签、`endpoint`、`wire_endpoint`。精选有 3 项，带展示文案、图片和促销。[目录][list] · [分面][facets] · [标签][tags] · [协议][protocols] · [精选][featured] |
| 详情与相关模型 JSON | `catalog/models/{model_id}` 返回详情；`catalog/models/{model_id}/related` 为详情动态加载的相关模型。本次 GPT-6.1 Sol 有 4 条，`curated=false`，第一条为 `gpt-5.6-terra`。相关项带 `id`、`model_id`、`slug`、厂商、价格、上下文和输出模态。[详情][detail] · [相关模型][related] · [详情前端模块][detail-js] |
| Agent 模型排行 | `/zh/models/rankings/agent` 的首屏 HTML 是空榜占位，数据由浏览器加载。`model-discovery/rankings` 用 `page`、`page_size`，测试 `type=AGENT&metric=AGENTIC_INDEX` 共 137 条，分页 100 + 37。记录有 `source_model_id`、`source_slug`、`model_base_name`、`model_variant`、`modelgo_id`、`market_model_ids`、接入标志、评分、单任务成本、TPS、时延和用量等；榜单也收录未接入条目。同一个 ModelGo 逻辑名可对应榜单多个规格，关联时保留 `source_model_id` 并使用 `modelgo_id` 或 `market_model_ids.global` 映射。榜首样本 Claude Fable 5.1 (Max, Default Fallback) 的 `modelgo_id` 为 `claude-fable-5.1`，值 57.9，成本 12.99 USD/Task。[排行页][ranking-page] · [榜单第 1 页][ranking] · [榜单第 2 页][ranking2] · [候选模型][options] |
| 排行下游数据 | 同页实测 `overview` 的快照日期与亮点、`analysis` 的坐标点、`usage-trends` 的按日用量序列及增长率。上述榜首模型可按 `source_model_id` 请求图表数据，趋势返回 `usage_unit=TASKS`。热门 Agent 数据接口另返回 `source=openrouter`、应用分类、请求量和 token 量，页面提供日、周、月切换，本次抽查日榜。[排行请求模块][ranking-js] · [概览][overview] · [坐标样本][analysis] · [用量序列][trend] · [热门 Agent 日榜][hot] |
| 价格对比与控制台入口 | 公开价格对比页使用 `compare/price-batch`，返回 `batch_id`、`checked_at`、`valid_until`、币种、单位、手续费率、平台价格、跨平台 ID 和排除原因。快照收录 26 条、排除 89 条；例如 `claude-fable-5.2` 映射到 `anthropic/claude-fable-5.2`，`gpt-6.1-sol` 此批次因 `unsupported_pricing` 排除。详情的「对比模型」指向控制台另一页面，站点也公开链接到带 `model_id` 的体验路由。抽样两个控制台 URL 均返回初始 HTML，内部功能与登录后数据未核实。[公开价格对比页][compare] · [价格批次][price] · [控制台对比][console-compare] · [GPT 体验][play] |

官方网关 `https://api.modelgo.ai` 文档列有 `GET /v1/models`（列出当前 Key 可调用的逻辑模型）、`GET /v1/models/count`（当前 Key 可用数量）、`GET /v1/models/{model}/endpoints`（模型协议与端点，逻辑名含 `/` 时使用 `GET /v1/models/endpoints?model=...`）。文档要求同一 ModelGo API Key 鉴权，通用方式为 `Authorization: Bearer …`。本次匿名请求 `/v1/models` 实得 HTTP 401，未用 Key 验证响应结构或调用模型。[官方接口与协议清单][openapi] · [官方鉴权][auth] · [网关模型列表][gateway]

## 未核实项

- 网页数据接口的长期兼容承诺、调用频率限制、缓存时效、跨市场差异，以及翻页期间目录变化时的快照一致性。
- 所有筛选组合、筛选值之间的匹配规则、`newest` 排序结果，以及标签配置变为非空时的行为。
- 各模型全部详情、重排序详情、所有接口协议参数、模型可调用性及实际计费。未运行推理、语音、图像或视频生成请求。
- 其他排行任务、单模型 benchmark 请求、热门 Agent 周榜/月榜，以及控制台登录、模型体验、账号级可用目录与模型对比功能。

[market]: https://modelgo.ai/zh/models
[route]: https://modelgo.ai/_astro/models-route.DRfannYy.js
[api-js]: https://modelgo.ai/_astro/api.C23BqxTg.js
[catalog-js]: https://modelgo.ai/_astro/catalog.CgF8ymmy.js
[detail-js]: https://modelgo.ai/_astro/model-detail-route.DkqIQ82f.js
[ranking-js]: https://modelgo.ai/_astro/InfoTip.DZMaMfAg.js
[ui-search]: https://modelgo.ai/zh/models?q=gpt-6.1-sol
[ui-filter]: https://modelgo.ai/zh/models?f=modality%3Aimage%2Cvendor%3Aopenai&sort=cheapest
[list]: https://modelgo-web-api.modelgo.ai/api/v1/catalog/models?exclude_model_prefix=pytest&page_size=100
[list2]: https://modelgo-web-api.modelgo.ai/api/v1/catalog/models?exclude_model_prefix=pytest&page_size=100&cursor=100
[search]: https://modelgo-web-api.modelgo.ai/api/v1/catalog/models?exclude_model_prefix=pytest&q=gpt-6.1-sol&page_size=100
[filter]: https://modelgo-web-api.modelgo.ai/api/v1/catalog/models?exclude_model_prefix=pytest&modality=image&provider=openai&page_size=100
[sort]: https://modelgo-web-api.modelgo.ai/api/v1/catalog/models?exclude_model_prefix=pytest&modality=image&provider=openai&page_size=100&sort=cheapest
[facets]: https://modelgo-web-api.modelgo.ai/api/v1/catalog/model-facets?exclude_model_prefix=pytest
[tags]: https://modelgo-web-api.modelgo.ai/api/v1/catalog/model-tags?enabled=true
[protocols]: https://modelgo-web-api.modelgo.ai/api/v1/catalog/public-protocols
[featured]: https://modelgo-web-api.modelgo.ai/api/v1/catalog/featured
[detail]: https://modelgo-web-api.modelgo.ai/api/v1/catalog/models/gpt-6.1-sol
[related]: https://modelgo-web-api.modelgo.ai/api/v1/catalog/models/gpt-6.1-sol/related
[gpt]: https://modelgo.ai/zh/models/gpt-6.1-sol
[deepseek]: https://modelgo.ai/zh/models/deepseek-flash
[nano]: https://modelgo.ai/zh/models/gemini-nano-banana-3
[flux]: https://modelgo.ai/zh/models/flux-3-1-image
[image]: https://modelgo.ai/zh/models/gpt-image-2.5-flare
[video]: https://modelgo.ai/zh/models/doubao-seedance-2.0
[embed]: https://modelgo.ai/zh/models/qwen3.7-text-embedding
[speech]: https://modelgo.ai/zh/models/speech-2.8-hd
[ranking-page]: https://modelgo.ai/zh/models/rankings/agent
[overview]: https://modelgo-web-api.modelgo.ai/api/v1/model-discovery/overview?type=AGENT
[ranking]: https://modelgo-web-api.modelgo.ai/api/v1/model-discovery/rankings?type=AGENT&metric=AGENTIC_INDEX&page_size=100
[ranking2]: https://modelgo-web-api.modelgo.ai/api/v1/model-discovery/rankings?type=AGENT&metric=AGENTIC_INDEX&page=2&page_size=100
[options]: https://modelgo-web-api.modelgo.ai/api/v1/model-discovery/model-options?type=AGENT
[analysis]: https://modelgo-web-api.modelgo.ai/api/v1/model-discovery/analysis?type=AGENT&x_metric=COST_PER_TASK&y_metric=AGENTIC_INDEX&source_model_ids=3e87c73e-a257-495e-9730-367a66229811
[trend]: https://modelgo-web-api.modelgo.ai/api/v1/model-discovery/usage-trends?type=AGENT&source_model_ids=3e87c73e-a257-495e-9730-367a66229811
[hot]: https://modelgo-web-api.modelgo.ai/api/v1/model-discovery/hot-agents?period=day&limit=20
[compare]: https://modelgo.ai/zh/compare
[price]: https://modelgo-web-api.modelgo.ai/api/v1/compare/price-batch
[console-compare]: https://console.modelgo.ai/models/compare?lang=zh
[play]: https://console.modelgo.ai/models/playground?model_id=gpt-6.1-sol&lang=zh
[openapi]: https://modelgo.ai/zh/docs/quickstart/openapi#heading-3
[auth]: https://modelgo.ai/zh/docs/quickstart/authentication
[gateway]: https://api.modelgo.ai/v1/models
