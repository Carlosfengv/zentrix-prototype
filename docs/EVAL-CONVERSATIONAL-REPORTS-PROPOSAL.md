# Zentrix Eval 对话式可观测分析与报表方案

**状态** 修订稿（已纳入权限与上下布局反馈）  
**适用模块** `Zentrix Eval™`（租户级 `scopeMode: "tenant"`，按角色收敛个人/空间/租户数据范围）  
**依赖组件参考** Zeron UI `artifact-01` / `chat-workspace-01` / `chat-thread` / `artifact-panel` / `data-table` / `markdown` / Zeron Charts

---

## 1. 背景与产品目标

### 1.1 问题背景
当前 Zentrix Eval 已规划「可观测概览」「会话与工作流」「全链路追踪」等页面，覆盖了固定指标监控与单条 Trace 排障，但在企业真实使用 AI 网关的过程中仍存在明显断层：
- **看板固化，定制成本高**：除 Grafana 等重型工具外，传统可观测平台很难按临时业务问题（例如“对比近 7 天各工作空间的模型降级率与成本变化”）快速拼装定制分析视图。
- **只有图表，没有结论与叙事**：监控面板适合实时盯盘，不适合周报复盘、异常根因说明、成本优化建议等需要「图表 + 文字解读」的沟通场景。
- **权限与分享割裂**：不同角色（平台超管、租户管理员、空间审计员、普通成员）可见的数据范围不同，直接截图发群既难追溯口径，又容易泄露敏感明细。

### 1.2 核心产品定位
在 `Zentrix Eval™` 中新增 **「数据分析与报表」** 工作台（Conversational Observability & Reports），将经过 AI 网关的结构化观测数据转化为可对话分析、可迭代编辑、可安全分享的图文报表：
1. **右侧数据与报表一体联动**：右侧既能查看受权限过滤的 AI 网关观测数据（`DataGrid` / `DataTable`），也能在对话生成后切换为交互式报表画布（`Chart + Markdown` 混排）。
2. **左侧对话驱动分析与改稿**：左侧 `ChatThread` 自动绑定右侧筛选集或勾选行上下文，支持自然语言提问生成报表、多轮追问局部修改、版本对比（Diff）与一键回滚。
3. **计算与叙述分离**：所有统计数字与图表数据由服务端确定性聚合计算产生，LLM 仅负责意图解析、图表编排与洞察撰写，杜绝“看表算错数”的幻觉。
4. **分级权限与双模式分享**：数据查询先鉴权后聚合；报表分享区分「静态快照」与「动态权限」，兼顾汇报便利性与多租户数据安全。

---

## 2. 信息架构与页面入口

### 2.1 导航位置
遵循 [workspace-products.ts](../src/features/workspace/workspace-products.ts) 中 `Eval` 的导航结构：
- 在 `Eval` 侧栏新增入口 **「分析与报表」**（`id: "eval-reports"`，建议置于「运行观测」分组末尾或独立「分析与报表」分组）。
- **普通成员可见性**：在租户开通 `Eval` 的前提下，普通成员也可看到 `Eval → 分析与报表`（自动隐藏租户级全链路追踪、告警中心、采集与导出等管理入口），仅展示并分析自己有权限的数据。
- **跨页联动入口**：
  - 在 `Eval → 全链路追踪（gateway-requests）` 工具栏新增 **「转入报表分析」**，携带当前筛选条件新建分析工作台标签页。
  - 在 `Connect → 请求日志`（普通成员的「本人请求」视图与管理员的「租户请求」视图）同样提供 **「转入报表分析」**，一键带入当前请求范围。

### 2.2 三类核心视图

| 视图 | 路径/标签形态 | 核心职责 |
| --- | --- | --- |
| **报表列表页（Reports Hub）** | `Eval → 分析与报表` 主页面 | 浏览「我的报表」「空间共享」「租户共享」；按状态/分享模式搜索；一键「新建数据分析」。 |
| **分析与报表工作台（Report Studio）** | 独立工作区标签页（`eval-report:<id>`） | 核心生产界面：左 `ChatThread` + 右 `DataGrid / Report Artifact` 分栏联动，支持多轮改稿、手工编辑、版本回滚与分享。 |
| **只读分享视图（Shared Report View）** | 租户内分享链接或列表点击只读报表打开 | 面向被分享者的阅读态界面，展示数据口径横幅、Chart + Markdown 交互报表；有写权限者可点击「复制为副本继续分析」。 |

---

## 3. 工作台布局与交互设计

整体布局复用 Zeron `artifact-01`（底层组合 `ChatWorkspace`、`ChatThread`、`ResizablePanelGroup` 与 `ArtifactPreviewPanel`），通过外层业务适配层把「数据源 DataGrid」纳入右侧面板体系，不修改 `.zeron/install-state.json` 受管组件源码。

### 3.1 桌面端分栏结构（≥760px；侧栏遵循 1280px 折叠规则）

整体采用 **左右分栏（左 `ChatThread` + 右工作区）**；右侧工作区采用 **「顶部主 Tabs 切换 + 上下布局」**：
- 最上方提供主 Tabs（`数据源` / `报表`），并支持 **上下布局模式（上：数据源 DataGrid，下：报表画布，中间可拖拽高度）** 与 **单视图聚焦模式（点击顶部 Tab 单独全高展开数据源或报表）**。

```text
+---------------------------------------------------------------------------------------------------+
| [← 列表]  本周 AI 网关成本与延迟复盘 (可编辑标题)   [恒星科技 · 个人/空间范围]   [v2 ▾]  [分享]  [◧] |
+------------------------------------+--------------------------------------------------------------+
| 左侧：ChatThread (默认 38%)        | 右侧：数据与报表工作区 (默认 62%，上下布局 + 顶部 Tabs)        |
|                                    | +----------------------------------------------------------+ |
|  [用户] 分析本周模型成本与 5xx 原因 | | Tabs: [ 数据源 (96) ]  [ 报表 · v2 ]   [上下分屏 ⬓]       | |
|                                    | +----------------------------------------------------------+ |
|  [AI 思考步骤 · 可折叠]             | ┌─ 上半区：数据源（DataGrid，可拖拽高度 / 切 Tab 独享）────┐ |
|   ✓ 校验数据范围：当前账号有权数据  | │ [近7天▾] [空间▾] [模型▾] [状态▾] [搜索...]  [基于数据提问]│ |
|   ✓ 聚合统计：96条请求 / 8条异常    | │ 汇总：96次 | 成功率 91.7% | P95 4.8s | 费用 $1.42        │ |
|   ✓ 编排 3 组指标与 2 张交互图表    | │ ☑ 时间        空间      模型         状态   耗时   费用  │ |
|                                    | │ ☐ 12-03 14:12 平台工程  Haiku 5.5    200   620ms  $0.01  │ |
|  已生成报表 v1，重点指出 DeepSeek  | │ ☑ 12-03 13:58 设计协作  DeepSeek V3  504  5120ms   —     │ |
|  超时与 Haiku 降级影响。            | └──────────────────────────────────────────────────────────┘ |
|  +------------------------------+  | ======================== 拖拽分隔条 ======================== |
|  | ▤ 网关成本与延迟复盘 · v1     |  | ┌─ 下半区：报表画布（Report Artifact，切 Tab 可全高展开）──┐ |
|  |   Markdown + Charts · 3 节    |  | │ [预览] [编辑] [源码] [Diff]          [v2 ▾] [复制] [导出] │ |
|  +------------------------------+  | │ # 本周 AI 网关成本与延迟复盘                             │ |
|                                    | │ > 口径：近 7 天 · 当前有权数据 · 96 条调用               │ |
|  [用户] 把成本图改成按工作空间分组  | │ [总调用 96] [成功率 91.7%] [P95 4.8s] [估算费用 $1.42]   │ |
|  [AI] 已更新为 v2（变更 1 张图表）  | │ ## 1. 模型调用量与成本分布                               │ |
|  +------------------------------+  | │ +------------------------------------------------------+ │ |
|  | ▤ 网关成本与延迟复盘 · v2     |  | │ | [Zeron BarChart: 各模型费用与调用量]  [引用修改] [数据]| │ |
|  +------------------------------+  | │ +------------------------------------------------------+ │ |
|                                    | │ ## 2. 失败与降级根因分析 ...                             │ |
| 上下文：[近7天 · 全部筛选(96条)] ×  | └──────────────────────────────────────────────────────────┘ |
| [向数据提问或描述报表修改要求...] ↵ |                                                              |
+------------------------------------+--------------------------------------------------------------+
```

**右侧「顶部 Tabs + 上下布局」交互规则：**
1. **未生成报表前（初始分析态）**：顶部 Tabs 显示 `[ 数据源 (N) ]`，下方由数据源 DataGrid 占满，引导用户筛选、勾选数据并向左侧发起提问。
2. **生成报表后（进入对照分析态）**：顶部 Tabs 出现 `[ 报表 · v1 ]`，右侧默认进入 **上下布局**（上：紧凑型数据源约 38% 高度，下：报表画布约 62% 高度，支持垂直拖拽调整比例），方便一边核对明细/改筛选条件、一边看报表更新。
3. **顶部 Tabs 快速切换聚焦**：
   - 点击顶部 `[ 数据源 ]` Tab：切换为数据源单视图（全高展示更多数据行与列）。
   - 点击顶部 `[ 报表 · vN ]` Tab：切换为报表画布单视图（全高沉浸阅读、编辑或看 `CodeDiff`）。
   - 点击顶部 `[ 上下分屏 ]` 切换按钮：随时恢复「上数据源 + 下报表画布」双区对照视图。
4. **窄容器适配（<760px）**：沿用 `ChatWorkspace` 既有行为，顶栏切换「对话 / 工作区」单栏；进入「工作区」后自动收敛为顶部 Tabs 单视图切换（避免窄屏上下双重滚动条），点击消息流中的 `GeneratedArtifactCard` 自动切至报表视图。

### 3.2 左侧 `ChatThread` 交互规范

1. **显式数据范围条（Data Context Bar）**
   - 位于输入区上方，始终明确当前提问绑定的数据边界，避免用户误以为“当前分页的 25 条就是全量”：
     - **筛选全集模式（默认）**：`数据源：近 7 天 · 恒星科技 · 96 条调用`（跟随右侧 DataGrid 筛选条件实时更新）。
     - **勾选子集模式**：当用户在右侧 DataGrid 勾选行时，自动切换为 `已选中 5 条请求（可点击 × 恢复全部筛选集）`。
     - **局部改稿引用**：当用户在右侧报表点击某图表卡片的「引用修改」时，显示引用胶囊 `引用区块：#chart-cost-by-model`，本轮对话仅针对该区块做增量修订。
2. **空态引导与快捷提问芯片**
   - 新建空白分析时，展示 3–4 个基于当前数据源特征的预设问题芯片：
     - `生成近 7 天模型成本与延迟周报`
     - `排查 5xx 超时与 429 限流根因并给优化建议`
     - `对比各工作空间与 Agent 的 Token 消耗`
     - `评估模型自动降级对响应速度的影响`
3. **可信执行反馈（`ThinkingSteps`）**
   - 流式回复阶段分步展示：
     1. 权限与口径校验（租户 / 允许的工作空间 / 时间窗口）
     2. 确定性数据聚合（命中请求数、计算指标维度）
     3. 生成报表结构与图表配置
4. **版本产物卡片（`GeneratedArtifactCard`）**
   - 每次生成或修改报表后，对话流中插入一张绑定具体 `revisionId` 的卡片（显示标题、版本号 `v1/v2`、图表数量、变更摘要）。
   - 点击历史消息中的任意卡片，右侧立即切至对应版本预览。

### 3.3 右侧「数据源 + 报表画布」协同交互

右侧面板顶部由主 Tabs 栏统管（`[数据源]` / `[报表]` + `[上下分屏]` 切换），内部采用 `ResizablePanelGroup orientation="vertical"` 承载上下布局，既可上下同屏对照，也可通过顶部 Tabs 单视图全高切换：

#### A. 数据源视图（DataGrid）
- **筛选工具栏**：
  - 时间范围：`近 1 小时` / `近 24 小时` / `近 7 天`（默认） / `全部示例`
  - 工作空间：多选/单选下拉（**仅列出当前账号有权查看的 Workspace**；租户直调单列）
  - 模型与供应商：按模型或 Provider 筛选
  - 调用状态：`全部` / `成功 (2xx)` / `失败 (4xx/5xx)` / `已降级`
  - 调用来源：`全部` / `Works` / `外部 Agent` / `Connect`
  - 搜索框：匹配 Request ID、Agent 名称、请求路径、错误码
- **实时汇总条（Summary Strip）**：
  - 紧贴筛选栏下方，展示当前筛选集的 5 个核心指标：`调用次数`、`成功率`、`P95 耗时`、`总 Tokens`、`预估费用 (USD)`，让用户在提问前先建立直觉，并可与生成报表中的数字互相核验。
- **数据表格（`DataTable`）**：
  - 支持勾选框多选、按时间/耗时/Token/费用排序、分页（25/50/100）。
  - 核心列：`时间`、`工作空间`、`来源 / Agent`、`模型（含降级标记）`、`状态`、`TTFT`、`总耗时`、`Tokens`、`费用`、`操作（查看 Trace）`。
  - 点击「查看 Trace」直接复用现有 [workspace-diagnostics.tsx](../src/features/eval/workspace-diagnostics.tsx) 中的 `TraceDrawer` 查看单条调用链。
- **一键提问 CTA**：工具栏右侧提供「基于当前数据提问」按钮，点击后聚焦左侧输入框并高亮范围胶囊。

#### B. 报表画布视图（Report Artifact，遵循 `artifact-01` 契约）
- **子视图切换（Tabs）**：
  - `预览`：渲染完整的 Chart + Markdown 交互式报表。
  - `编辑`：提供直接编辑 Markdown 原文的能力（大屏可选左右对照实时预览），点击「保存修改」生成新的修订版本（标记 `source: "manual"`）。
  - `源码`：使用 `CodeBlock` 只读高亮查看完整 Markdown + Chart Spec，支持一键复制与下载 `.md`。
  - `变更对比`：当存在 `v2+` 版本时可用，使用 `CodeDiff` 对比当前版本与上一修订版本的文本与图表配置差异，支持 `Unified` / `Split` 切换。
- **图表块级交互（Preview 态）**：
  - Hover 查看精确 Tooltip（复用 Zeron Chart 原生交互）。
  - 图表卡片右上角提供两个轻操作：
    - **引用到对话修改**：把该图表块定位信息填入左侧 Chat，方便说“把这个柱状图改成折线图”或“只保留 Top 3 模型”。
    - **查看聚合数据**：弹出轻量 Popover/折叠表查看该图背后的确定性汇总表格，增强数据透明度与可核查性。
- **版本管理与回滚**：
  - 顶部版本选择器列出 `v3 (当前) / v2 (手动编辑) / v1 (AI 生成)`，标注时间与来源。
  - 查看历史版本时顶部出现轻量提示条，支持 **「恢复为此版本」**（按 `artifact-01` 约定：追加新版本 `v4` 保留完整历史，不覆盖旧记录）。

---

## 4. 数据源与「Chart + Markdown」协议设计

### 4.1 网关观测数据源字段定义
直接复用并对齐 [connect-request-history.ts](../src/server/mock/connect-request-history.ts) 与 [connect-request-log.ts](../src/server/services/connect-request-log.ts) 的数据结构，按隐私安全级别分层：

| 分类 | 字段 | 是否进入报表聚合与 DataGrid | 说明 |
| --- | --- | --- | --- |
| **基础与归属** | `id`, `timestamp`, `tenantId`, `workspaceId`, `billingAttribution`, `ownerId`, `source`, `agentName` | 是（权限过滤后） | 用于多租户隔离、按空间/部门/Agent 归因 |
| **路由与模型** | `provider`, `model`, `requestedModel`, `path`, `method` | 是 | 支持模型对比与自动降级率统计（`requestedModel !== model`） |
| **性能与状态** | `status`, `errorCode`, `errorMessage`, `durationMs`, `ttftMs` | 是 | 支持错误率、错误码分布、P50/P95 延迟分析 |
| **用量与成本** | `inputTokens`, `outputTokens`, `totalTokens`, `costUsd` | 是 | 从 Trace Span `usage` 归并，支持成本归因 |
| **安全护栏（可选扩展）** | `shieldAction`（`pass`/`redact`/`block`）, `shieldScore` | 是（脱敏标记） | 联动 Shield 展示护栏拦截率，不含敏感原文 |
| **敏感原文** | Prompt / Completion 文本、API Key、Header 凭据 | **默认禁止** | 绝不进入报表聚合或分享快照；仅在有权下钻单条 Trace 时按原有权限校验查看 |

### 4.2 确定性聚合层（防 LLM 幻觉机制）
每次在左侧发起分析请求时，服务端先按当前登录身份的权限与右侧筛选参数，计算出固定结构的 `ReportDatasetMap`：
- `overview`：单条汇总对象（`totalRequests`, `successRate`, `errorCount`, `degradedCount`, `avgDurationMs`, `p95DurationMs`, `avgTtftMs`, `totalTokens`, `totalCostUsd`）
- `trend_by_day`：按天/小时分桶的请求量、错误数、平均耗时、费用时序数组
- `by_model`：按模型分组的调用量、成功率、P95 耗时、Token、费用
- `by_workspace`：按工作空间分组的调用量、错误数、Token、费用
- `by_agent`：按 Agent / 来源分组的 Top 调用与费用
- `errors_by_code`：按 `status` + `errorCode` 分组的失败分布

**核心原则**：报表中的图表不直接手写数据数组，而是通过 `datasetRef` 引用上述确定性聚合结果；即使在导出或快照分享时，也只是冻结这套经过校验的聚合数据集。

### 4.3 「Chart + Markdown」声明式渲染协议
整份报表以标准 GFM Markdown 为宿主，通过两种受控 Fenced Code Block 嵌入可视化组件，由 [markdown.tsx](../src/components/ui/markdown.tsx) 的 `components` 扩展口拦截渲染：

#### 1) KPI 指标卡组（```` ```kpi ````）
```json
{
  "id": "kpi-summary",
  "datasetRef": "overview",
  "items": [
    { "key": "totalRequests", "label": "总调用量", "format": "integer" },
    { "key": "successRate", "label": "成功率", "format": "percent" },
    { "key": "p95DurationMs", "label": "P95 延迟", "format": "ms" },
    { "key": "totalCostUsd", "label": "预估总费用", "format": "usd" }
  ]
}
```
→ 渲染为响应式 2–4 列 Zeron `MetricCard` 网格。

#### 2) 交互图表块（```` ```chart ````）
```json
{
  "id": "chart-cost-by-model",
  "type": "bar",
  "title": "各模型费用与调用分布",
  "subtitle": "按预估费用倒序排列",
  "datasetRef": "by_model",
  "xKey": "model",
  "series": [
    { "key": "costUsd", "label": "费用 (USD)", "format": "usd" }
  ],
  "stacked": false,
  "height": 260
}
```
支持的 `type` 映射至现有 Zeron 图表组件：
- `bar` → `BarChart`（分类对比、堆叠对比）
- `line` → `LineChart`（延迟/成功率趋势）
- `area` → `AreaChart`（调用量/Token 趋势）
- `pie` → `PieChart`（错误码占比、工作空间费用占比）

**容错降级策略**：
- 所有 `kpi` / `chart` 代码块在渲染前通过 `Zod` Schema 校验。
- 若用户在「编辑」态写坏 JSON 或引用了不存在的 `datasetRef`，该块局部降级为 `InlineNotice`（提示具体校验错误 + 一键跳源码定位），不阻断其余 Markdown 与图表渲染。
- 严格禁止 raw HTML / `<script>` 注入（延续 `Markdown` 组件默认安全策略）。

### 4.4 报表持久化数据模型（SQLite `tenant:<tenantId>`）

| 集合 | Scope | 关键字段 |
| --- | --- | --- |
| `evalReports` | `tenant:<tenantId>` | `id`, `title`, `ownerId`, `ownerName`, `workspaceScope`（`all` 或指定 `workspaceIds`）, `queryParams`, `activeRevisionId`, `revisions[]`, `messages[]`, `share`, `createdAt`, `updatedAt` |

其中 `share` 字段结构：
```ts
type ReportShareConfig = {
  enabled: boolean;
  mode: "snapshot" | "live";
  audience: "private" | "workspaces" | "tenant";
  workspaceIds?: string[];
  snapshotRevisionId?: string;
  updatedAt: string;
  updatedBy: string;
};
```

---

## 5. 角色、数据权限与分享安全设计

严格沿用 [ROLE-PERMISSIONS-PROPOSAL.md](./ROLE-PERMISSIONS-PROPOSAL.md) 与 [accounts.ts](../src/server/mock/accounts.ts) 的账号与授权模型：

### 5.1 角色权限矩阵

**核心数据隔离原则**：所有角色均可进入「分析与报表」分析**自己有权访问的网关观测数据**，服务端先按当前身份的租户、工作空间与本人归属裁剪数据源，再执行 DataGrid 返回与报表聚合：

| 预置账号 | 角色 | 入口可见性 | 右侧 DataGrid 与报表聚合数据范围 | 创建/编辑/分享边界 |
| --- | --- | --- | --- | --- |
| `carlos` | 超级管理员 | `Eval → 分析与报表`（可切换任意租户） | 所选租户全量 Workspace 及租户直调数据 | 全部读写；可分享给指定空间或所选租户全员 |
| `stellar-admin` | 恒星租户管理员 | `Eval → 分析与报表`（固定恒星科技） | 恒星科技全量 Workspace（`平台工程`、`设计协作`、`质量实验室` 及租户直调） | 可创建/修改本租户报表；可分享给指定空间或恒星科技全员 |
| `polaris-admin` | 北辰租户管理员 | `Eval → 分析与报表`（固定北辰实验室） | 北辰实验室全量 Workspace（`研发沙盒`、`评测实验`） | 仅限北辰实验室；跨租户访问恒星科技报表返回 `403` |
| 空间只读审计角色（仅具 `eval` + `read`） | 质量审计（只读） | `Eval → 分析与报表` | 仅获授权 Workspace 的观测数据 | **只读**：可查看 DataGrid 与共享报表、导出 Markdown；写操作按钮禁用且接口返回 `403` |
| `stellar-user` | 恒星普通用户（获授 `平台工程`、`设计协作`） | `Eval → 分析与报表`（隐藏租户级诊断/告警/采集管理）及 `Connect → 请求日志` 联动入口 | **仅限本人发起且归属获授空间的请求**（`ownerId === "stellar-user"` 且 `workspaceId ∈ {platform, design}`）；看不到他人或未授权空间数据 | 可创建/修改/导出个人报表；分享范围仅限「仅自己」或「本人获授工作空间（`平台工程`/`设计协作`）」，**禁止选择全租户** |
| `stellar-designer` | 恒星设计成员（仅获授 `设计协作`） | 同上 | **仅限本人在 `设计协作` 发起的请求**（`ownerId === "stellar-designer"` 且 `workspaceId === "design"`）；看不到 `平台工程` 或 `stellar-user` 的调用 | 同上；分享范围仅限「仅自己」或「设计协作」 |

> **产品开通与原型数据补齐说明**：
> - 私有化部署下若未开通 `Eval` 许可，则入口隐藏且 `eval/reports` 接口返回 `403 PRODUCT_UNAVAILABLE`；超级管理员开启试用后立即生效。
> - 原型实现时需在 [accounts.ts](../src/server/mock/accounts.ts) / `mock-service.ts` 中允许普通成员访问 `eval/reports` 与受控的 `eval/report-dataset`（按 `ownerId + 获授 workspaceIds` 强制收敛），并在 [connect-request-history.ts](../src/server/mock/connect-request-history.ts) 补齐 `stellar-designer` 与 `stellar-admin` 的调用样本，便于现场演示不同普通成员的数据边界差异。

### 5.2 分享机制与防越权边界

点击工作台右上角 **「分享」** 弹出配置对话框，支持三种操作：

1. **可见范围（Audience）**
   - `仅自己可见`（默认）
   - `指定工作空间成员`（仅可勾选创建人自己有权的 Workspace）
   - `本租户内有权访问 Eval 的成员`（仅租户管理员与超管可选；普通成员隐藏并由服务端校验拒绝；禁止跨租户分享及无鉴权公网匿名链接）
2. **数据模式（Mode）**
   - **静态快照分享（Snapshot，默认推荐）**
     - 锁定选定版本（如 `v2`）的 Markdown 与聚合图表数据集。
     - **安全铁律**：快照仅保存聚合统计结果，绝不附带底层请求明细行、Trace 详情或 Prompt 正文。
     - 阅读页顶部常驻 `InlineNotice` 标注：`静态快照 · v2 · 生成于 2026-12-04 19:20 · 数据口径：恒星科技（全部空间）· 由 恒星管理员 创建`。
   - **动态权限分享（Live Scoped）**
     - 分享报表 Markdown 骨架、图表定义与筛选模板；接收人打开时，服务端实时用 **接收人自己的角色权限** 重算 `datasets` 并渲染图表。
     - 若接收人缺少部分 Workspace 权限，自动剔除无权空间数据并在顶部提示：`部分工作空间不在您的访问权限内，当前图表已按您的权限范围重新计算`。
     - 若过滤后数据为空，图表展示明确空态而非泄露创建人数字。
3. **离线导出**
   - **导出 Markdown（`.md`）**：导出正文，并自动将每个 ```` ```chart ```` 块附带一份对应的标准 GFM 汇总表格注释，确保在飞书/Notion/本地编辑器打开时数据依然完整可读。
   - **打印 / 导出 PDF**：提供干净的打印样式（隐藏侧栏与 ChatThread，仅输出报表主体与口径页眉）。

### 5.3 会话与缓存隔离
- 遵循现有 `TanStack Query` 缓存键规范（包含 `accountId`、`deployment`、`tenantId`、`workspaceId`、`scenario`）。
- 切换演示账号、切换租户或退出登录时，立即中止进行中的报表流式生成并清空当前工作台状态，杜绝跨租户/跨身份数据串号。

---

## 6. 组件选型与工程落地方案（原型范围）

### 6.1 受管组件复用策略
遵守 [AGENTS.md](../AGENTS.md) 规范，不修改受管组件内部源码，全部扩展放在 `src/features/eval/` 业务层：
- **布局与对话**：安装 `artifact-01`（或直接基于已安装的 `ChatWorkspace` + `ChatThread` + `ArtifactPanel` 组合），保留宽屏拖动与窄屏切换。
- **图表与 Markdown**：通过 `Markdown` 的 `components` 自定义 `pre` / `code` 拦截 `kpi` 和 `chart` 代码块，内部调用 Zeron `MetricCard` / `BarChart` / `LineChart` / `AreaChart` / `PieChart`。
- **数据表**：复用 `DataTable` + `useDataTable`，列定义支持多选与 Trace 抽屉联动。
- **图标按钮**：带边框图标按钮统一使用 `Button variant="tertiary"`。

### 6.2 文件与接口规划

| 层次 | 规划路径 | 职责 |
| --- | --- | --- |
| **前端业务页面** | `src/features/eval/reports/` | `eval-reports-hub.tsx`（列表页）、`eval-report-studio.tsx`（工作台）、`eval-report-data-grid.tsx`（右侧数据源）、`eval-report-renderer.tsx`（Markdown + Chart 混合渲染器）、`eval-report-share-dialog.tsx`（分享弹窗）、`eval-report-spec.ts`（Zod 协议校验） |
| **前端 API 封装** | `src/lib/api/eval-reports.ts` | 列表、详情、聚合查询、生成/修订报表、手动保存、恢复版本、更新分享配置的 React Query Hooks |
| **服务端服务** | `src/server/services/eval-report-service.ts` | 权限范围裁剪、确定性网关数据聚合引擎、规则化多轮报表生成/增量修改引擎、SQLite 持久化与分享校验 |
| **路由接入** | `src/server/services/mock-service.ts` | 注册 `eval/reports`、`eval/reports/:id`、`eval/reports/:id/generate`、`eval/reports/:id/restore`、`eval/reports/:id/share`、`eval/report-dataset` |

### 6.3 原型轻模拟 vs 生产架构边界

| 能力 | 原型阶段（本仓库实现） | 生产阶段（独立演进，不进入原型） |
| --- | --- | --- |
| **数据聚合** | 读取 SQLite 中 `tenant:<tenantId>` 下的 `requests` / `traces`，在 Node 服务层做确定性内存聚合 | ClickHouse / OTLP 分析引擎 + 预聚合物化视图 + 语义指标层 |
| **对话生成与改稿** | 意图识别 + 确定性指标计算 + 模块化 Markdown/Chart Spec 模板生成与增量修补（支持切换图类型、增删维度、聚焦报错/成本/空间对比、回滚） | 真实 LLM + 受控 Tool Calling（只允许调用白名单聚合接口） |
| **分享与通知** | SQLite 持久化的租户内分享状态、动态权限重算、只读视图、`.md` 导出 | 细粒度 RBAC/ABAC、定时报表自动推送至企微/飞书/邮件（联动 Works 定时任务） |

---

## 7. 异常态、调试场景与验收标准

### 7.1 调试场景与异常覆盖
接入现有悬浮调试栏的五种数据场景：
- **正常**：完整读写、聚合、多轮改稿、Diff、恢复与分享持久化。
- **空列表**：无观测数据时，右侧 DataGrid 展示空态，左侧提示「当前筛选范围暂无网关调用数据，请放宽筛选条件」，禁用无数据生成。
- **慢响应**：展示 `DataTable` 骨架与左侧 `ThinkingSteps` 推进动画。
- **请求失败（503）**：DataGrid、报表加载、生成失败均提供明确错误提示与「重试」入口，不丢失已输入的对话草稿与已有版本。
- **只读（403）**：可查看 DataGrid 与报表预览、可导出 `.md`，但发起生成、手动保存、恢复版本与修改分享配置均给出清晰权限提示。

### 7.2 核心验收清单（E2E）

1. **数据源与上下布局联动**：以 `stellar-admin` 进入 `Eval → 分析与报表 → 新建分析`，右侧 DataGrid 展示恒星科技近 7 天调用与顶部汇总指标；筛选「仅失败（4xx/5xx）」或勾选 3 条超时记录后，左侧范围胶囊同步更新。
2. **首次生成、上下对照与顶部 Tabs 切换**：在左侧点击推荐问题「生成近 7 天模型成本与延迟周报」，流式展示思考步骤并生成 `v1`，右侧进入上下布局（上：数据源 DataGrid，下：报表画布，可拖拽分隔条调整高度），顶部 Tabs 显示 `[数据源]` 与 `[报表 · v1]`，点击任一 Tab 可全高聚焦该视图，点击「上下分屏」恢复对照；报表正确渲染 `MetricCard`、至少 2 张交互式 Zeron 图表与 Markdown 结论，且数字与数据源汇总条一致。
3. **多轮修改、Diff 与版本回滚**：点击图表卡片「引用到对话修改」或直接提问「将成本图改为按工作空间分组并补充优化建议」，生成 `v2`；切至 `变更对比` 可查看 `v1 → v2` 的 `CodeDiff`；手动编辑一段文字保存为 `v3`；再切回 `v1` 点击「恢复为此版本」生成 `v4`，刷新页面后完整历史与对话仍保留。
4. **多角色数据权限边界校验**：
   - 切换至 `stellar-user`，可进入「分析与报表」（仅见个人分析入口，无租户管理菜单），右侧仅见自己在 `平台工程` 与 `设计协作` 的调用并可独立生成/修改报表，分享弹窗不可选「全租户」；
   - 切换至 `stellar-designer`，仅见自己在 `设计协作` 的调用，看不到 `stellar-user` 或 `平台工程` 的数据与私有报表；
   - 切换至 `polaris-admin`，仅可见北辰实验室数据与报表，尝试访问恒星科技报表返回 `403`；
   - 切换账号瞬间工作台旧标签与在途生成被清空，无数据串号。
5. **双模式分享与离线导出**：分别测试「静态快照分享」与「动态权限分享」配置持久化与只读视图横幅展示（如 `stellar-admin` 动态分享租户报表给 `stellar-designer` 后，后者打开仅按自身权限重算并出现权限过滤提示）；验证导出 `.md` 文件包含完整正文与图表数据回退表格。
6. **响应与主题**：在桌面宽屏、`1280px` 侧栏折叠、`<760px` 窄容器以及明/暗主题下，图表配色、Markdown 排版、DataGrid、顶部 Tabs 与上下分栏拖动均无溢出或截断。

---

## 8. 分阶段实施建议

- **Phase 1（工作台闭环 MVP）**：新增 `Eval → 分析与报表` 入口、Report Studio 分栏工作台、右侧 DataGrid + 聚合汇总条、Markdown + `kpi`/`chart` 混合渲染器、左侧规则化生成与多轮修订（含源码 / 编辑 / Diff / 版本回滚）。
- **Phase 2（持久化、权限与分享）**：补齐 Reports Hub 列表页、SQLite 持久化、全角色权限联调、静态快照 vs 动态权限分享视图、`.md` 导出、五种调试场景与 E2E 测试。
