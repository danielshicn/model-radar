# 鱼鱼连线（YYLX）模型目录调研

采样日期为 2026-12-15。初次访问收到 `403`，随后在新无痕浏览器标签页按「官网定价 → 模型广场」的顺序访问，两页均渲染了实时定价。两次结果差异的原因未确认。 [模型广场](https://app.yylx.io/model-plaza) · [官网定价](https://yylx.io/pricing/#price-details)

## 浏览器复测

- 官网定价页自然发起 `/api/v1/model-plaza`，浏览器记录为 HTTP `200`。模型广场自然发起带 `timezone=Asia%2FShanghai` 的同端点请求，也记录为 `200`。可用 Playwright 复现正常导航，优先保存页面实际取得的业务响应，并与渲染表格交叉核对。本轮验证了请求状态与页面数据，响应体字段仍待逐项核对。 [官网定价](https://yylx.io/pricing/#price-details) · [模型广场](https://app.yylx.io/model-plaza)
- 广场渲染 9 个分组、108 条分组内报价行，提供平台、分组、费率和模型筛选。公开表格并列展示折后价、官方参考价与费率，涵盖输入、输出、缓存读取、分时长的缓存写入，以及按图片分辨率计费。`gpt-6-astra` 在 GPT Codex 标准组的输入折后价按 `272K` 分档，为 `1` 和 `2 USD / 百万 Token`。同名条目可跨组出现，应保留分组。 [模型广场](https://app.yylx.io/model-plaza)
- 此次页面未发现分页按钮。抽查的模型行只有复制模型 ID 的按钮，独立模型详情或更深层页面仍未核实。站点提示登录后可见专属分组和个人费率。 [模型广场](https://app.yylx.io/model-plaza)

## 初次调研记录

## 公开页面与接口

| 入口 | 观察结果 | 证据 |
| --- | --- | --- |
| 模型广场 `https://app.yylx.io/model-plaza` | 官方文档将其列为模型列表，官网定价页的完整价格入口也指向此处。浏览器收到 nginx 的 `403 Forbidden`，没有渲染列表、模型卡片或筛选控件。此结果仅描述本次访问，登录要求和 403 触发原因未确认。 | [文档入口](https://yylx.io/docs/en/#key-information) · [官网定价](https://yylx.io/pricing/) · [模型广场](https://app.yylx.io/model-plaza) |
| 官网定价 `https://yylx.io/pricing/` | 页面能访问。模型价格区显示实时价格暂不可用，并提供跳转至模型广场的链接。浏览器资源记录显示页面加载时发起目录请求。 | [价格区](https://yylx.io/pricing/#price-details) · [页面脚本](https://yylx.io/assets/index-Evy1OACB.js) |
| `GET https://app.yylx.io/api/v1/model-plaza` | 官网脚本直接调用 `fetch`，网址无查询参数，调用未设置请求头或显式启用跨源凭据。浏览器直接打开此地址也返回 `403 Forbidden`，无成功 JSON。接口有公开页面调用证据，匿名可达性和对外契约未确认。 | [发起请求的页面](https://yylx.io/pricing/#price-details) · [调用代码，可搜索 `/api/v1/model-plaza`](https://yylx.io/assets/index-Evy1OACB.js) · [接口 URL](https://app.yylx.io/api/v1/model-plaza) |
| `GET https://app.yylx.io/v1/models` | 官方 OpenAI 兼容接入指南用 `Authorization: Bearer …` 请求此端点做模型列表连通性测试。创建 Key 时必须选分组，文档说明分组间的费率和可用模型可能不同。未使用 Key 实测，也未核实它与广场列表的覆盖交集或响应字段。 | [快速连通性测试](https://yylx.io/docs/access/overview#快速连通性测试) · [创建 Key](https://yylx.io/docs/en/access/create-api-key) · [接口 URL](https://app.yylx.io/v1/models) |

## 定价页读取的字段

以下字段来自官网公开脚本的消费逻辑。脚本检查 `code === 0` 且 `data.groups` 为数组，再读取每个分组的 `models`。实际数据类型、必填性、空值范围及未在官网使用的其他字段均待成功响应核实。 [官网定价脚本](https://yylx.io/assets/index-Evy1OACB.js)

| 粒度 | 脚本读取的字段 | 用途 |
| --- | --- | --- |
| 分组 | `data.groups[].id`、`name`、`description`、`rate_multiplier`、`models` | `id` 作为分组渲染键。页面展示分组名、描述、费率倍数和组内模型。 |
| 模型 | `data.groups[].models[].name` | 定价表展示模型名称，以 `${group.id}-${model.name}` 作为行渲染键。 |
| 基础价格 | `models[].pricing.input_price`、`output_price`、`cache_write_price`、`cache_read_price` | 对应输入、输出、缓存写入、缓存读取四列。 |
| 官方参考价 | `models[].official_pricing?.input_price`、`output_price` | 对应输入、输出的划线原价。字段为空时回退至同名 `pricing` 字段。 |

页面把基础价格乘分组倍数，再乘 `1,000,000` 展示为美元／百万 Token。划线原价直接换算为百万 Token 单位，`null` 以 `-` 显示。脚本里的行键表明定价视角是**分组 × 模型名**，全局模型 ID 与分组 ID 跨时间稳定性仍待核实。接入文档另外要求客户端使用控制台所示模型名，Codex 指南要求名称精确匹配。 [价格单位](https://yylx.io/pricing/#price-details) · [换算与行键代码](https://yylx.io/assets/index-Evy1OACB.js) · [接入概览](https://yylx.io/docs/access/overview#openai-兼容接入) · [Codex 接入](https://yylx.io/docs/en/access/codex)

## 分页、过滤与详情

- 官网定价页发起一次无参数目录请求，在客户端排序各组模型并隐藏空分组。已核查的定价页模型价格区未出现分页或搜索输入。此证据只覆盖定价页，接口返回范围、服务端分页和广场自身的搜索、筛选、排序及翻页方式仍待核实。 [价格区](https://yylx.io/pricing/#price-details) · [定价脚本](https://yylx.io/assets/index-Evy1OACB.js)
- 实时定价组件的组链接统一指向 `/model-plaza`，模型名称渲染为表格文本。广场入口返回 403，未能沿真实卡片进入详情、线路展开或其他更深层界面。详情 URL、slug、共享链接及相应请求未核实。 [定价脚本](https://yylx.io/assets/index-Evy1OACB.js) · [模型广场](https://app.yylx.io/model-plaza)
- 模型总数、供应商与模型的关联、上下文窗口、输入输出模态、接口协议、限制、状态、更新日期、按次或按张计费字段，以及目录中同名模型的跨组重复情况，均无广场或成功响应样本可核实。 [模型广场](https://app.yylx.io/model-plaza) · [目录接口](https://app.yylx.io/api/v1/model-plaza)

## 代表性公开示例

| 样本 | 可核实的信息 | 证据 |
| --- | --- | --- |
| GPT Codex、Claude API、Gemini | 官网首页公示 GPT Codex 标准线路为官方价格 `0.1×`，Claude API 与 Gemini 标准线路各为 `0.2×`。这些是首页线路级示例，当前分组 ID、精确调用模型名及实时单价仍待目录核实。 | [YYLX 官网首页](https://yylx.io/) |
| GPT Image-2 | 官网首页公示 `$0.02 / image`。官方指南称其支持文生图和图生图，包括编辑和参考图，并要求确认当前 Key 所属分组支持该模型。每张计费的目录字段和适用规格仍待核实。 | [YYLX 官网首页](https://yylx.io/) · [GPT-image-2 接入指南](https://yylx.io/docs/en/gpt-image-2) |
