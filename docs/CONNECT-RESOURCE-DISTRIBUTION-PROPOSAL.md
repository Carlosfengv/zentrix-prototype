# Zentrix Connect 资源分发与调用原型方案

Connect 采用一套功能导航。租户管理员从「模型中心」「应用连接」「技能分发」发布并分发资源，普通用户在相同入口查看获授资源、了解接入方式并使用。双方都从「请求日志」查询各自权限范围内的请求。

**当前交付是高保真、可验证的交互原型和 Mock 数据，用于产品演示与产品设计验收。** 管理员和成员在同一个工作台完成各自的任务，发布、分发、成员试用、日志查询和撤回在同一份演示状态上连续操作。Zenova-mono 提供真实的功能、数据字段和状态语义。 [Connect 产品设计验收](CONNECT-RESOURCE-DISTRIBUTION-ACCEPTANCE.md)

## 原型演示方式

| 场景 | 交互与 Mock 数据 |
| --- | --- |
| 发布与分发 | 管理员用样例资源发布、选择分发对象并保存或撤回。成员切换账号后能看到同一份演示状态带来的清单变化。租户、成员、工作空间和模型分组沿用原型已有结构。 |
| 密钥与连接 | 用示例密钥、示例地址和预置申请状态展示领取、复制、待审批、驳回和回收。个人 OAuth 用本地状态演示待授权、已授权和失效。 |
| 试用与调用 | 原型提供试用或模拟调用入口。按当前授权与示例凭据状态展示固定结果。限额、超时、阻断和服务异常通过预置样例复现。 |
| 日志与联动 | 每次可归属的模拟调用生成一条可查询的 Mock 请求记录，和预置历史请求共用日志视图。相关页面使用同一资源、账号和工作空间归属，便于从成员结果回到管理员视角核对。 |

沿用现有工作台、导航和详情页样式。关键动作具备可操作入口、加载与保存反馈，以及空态、失败和撤回后的恢复指引。需要跨页面或账号复现的变化使用现有 SQLite 持久化。到期、超限、服务异常等边缘条件可用预置数据触发，主流程以管理员和成员的实际界面操作串联。 [原型模拟边界](../AGENTS.md)

## Mock 数据与真实实现对齐

从 Zenova-mono 的接口字段和前端呈现中选取支撑原型的部分，映射到原型现有的 Mock API。保留决定界面行为的字段关系和状态含义。资源 ID、分发对象、凭据主体、调用目标和请求 ID 在各页面一致。名称、地址、凭据、用量和结果使用合成样例数据。

| 数据 | 原型展示所需字段与关系 |
| --- | --- |
| 模型与分组 | 用 `modelId`、调用名、展示名、模型用途和调用协议区分对话与向量等资源。管理员分组、成员详情、Works 选择器和请求目标引用同一个模型。 [Mono 模型目录字段](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/lobsterpool/crates/lp-api-core/src/public_model_service_catalog.rs#L19) |
| 分发 | 关联资源、来源和 `targetType`、`targetId`、展示名。用起止时间及 `effectiveStatus` 对应待生效、生效和已到期状态。成员的列表和下一步操作取决于命中的有效授权。 [Mono 分发目标字段](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/lobsterpool/crates/lp-web-kernel/src/dto/capability_distribution.rs#L115) |
| MCP 与 HTTP API | 按 `capabilityClass` 区分 MCP 与 HTTP 代理，保留协议、鉴权方式、连接就绪状态、工具名和参数说明。成员详情根据样例状态展示获取配置、完成个人授权或查看失败原因。 [Mono MCP 目录字段](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/lobsterpool/crates/lp-api-market/src/public_mcp_catalog.rs#L55) · [Mono MCP 就绪状态](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/lobsterpool/crates/lp-api-core/src/dto/agent_gateway_readiness.rs#L11) |
| 技能 | 同一个技能标识关联发布状态、版本、文件和分发范围。成员从获授技能查看说明与文件，Works 按同一授权判断访问和绑定。 [Mono 技能详情分发](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/lobsterpool/web/src/pages/admin/admin-skills/AdminSkillDetailRoute.tsx#L85) |
| 模型密钥 | 保留名称、前缀、持有人、工作空间、已发放的模型、申请中的模型和失效状态。样例包含模型已分发但密钥缺少该模型，以及密钥仍列出模型但持有人授权已撤回。 [Mono 密钥摘要字段](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/lobsterpool/crates/lp-api-core/src/dto/agent_gateway_mvp.rs#L1417) |
| 调用日志 | 样例记录包含 `requestId`、调用类型、目标、归属、结果，按资源类型补全耗时、Token、费用和失败原因。「按调用」和「按回答」从同一批请求和调用记录读取，列表、详情和管理员查询共用请求 ID。 [Mono 成员调用记录字段](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/lobsterpool/crates/lp-api-core/src/dto/agent_gateway_activity.rs#L290) |

## 角色和入口

| 角色 | 默认入口 | 可以查看和操作 |
| --- | --- | --- |
| 租户管理员 | 模型中心 | 查看租户资源和状态。发布、分发、续期或撤回模型、模型分组、MCP 和技能。审核示例密钥申请，回收示例令牌并查看租户请求。 |
| 普通用户 | 模型中心 | 查看本人获得的资源、授权来源、适用工作空间和有效期。试用模型，查看示例密钥或连接配置，演示个人授权，并在 Works 选择获授权的能力。查看本人的用量、请求详情和失败原因。 |
| 有管理权限的使用者 | 按所处页面进入 | 管理入口依据演示角色显示。进入成员试用、模拟调用或 Works 时，界面按当前调用身份的样例授权与限额状态展示结果。 |
| Zentrix Ops 管理员 | Zentrix Ops | 通过现有租户代管流程进入目标租户。代管期间的页面、请求范围与标签组使用该代管会话，退出后恢复 Ops 工作台。 |

所有账号使用相同的分组、顺序和页名。侧栏和新建标签菜单按同一份权限规则显示入口。网关概览、模型供应商和流量编排沿用各自的管理权限。「IM 工具」对有 Connect 读取权限的账号开放，成员看到当前租户已开放且授权给自己所在工作空间的工具。双方查看资源时使用同一详情布局，发布、编辑范围、管理调用记录等操作按权限显示。页内视图经权限或功能开关筛选后只剩一项时，直接显示该项内容。模型的分组可在「模型中心 › 模型分组」维护。

| 分组 | 共同入口 | 同页内的权限与数据范围 |
| --- | --- | --- |
| 常用功能 | 请求日志 | 成员查看本人请求。具备 `view_connect_requests` 时可切换「租户请求」与「本人请求」。双方共用按调用、按回答、筛选和详情。 |
| 模型与凭据 | 模型中心 | 成员查看获授模型，按适用空间筛选并试用。具备 `manage_models` 时查看租户模型及发布、分发操作。按权限显示分组和调试台。 |
| 模型与凭据 | 密钥与凭据 | 双方从「API 密钥」和「MCP 连接」管理本人凭据。具备 `manage_keys` 时显示租户密钥、申请与连接令牌等标签。 |
| AI 能力与转化 | 应用连接 | 成员查看获授的 MCP 服务，能在详情查看适用范围和连接配置。具备 `manage_mcp` 时查看租户目录、发布与分发，并显示管理标签。 |
| AI 能力与转化 | 技能分发 | 成员查看获授技能、版本、包内文件与适用工作空间，可进入 Works 添加到智能体。具备 `manage_skills` 时可查看租户技能、发布、分发及撤回。 |

Zenova-mono 提供成员目录中的 `canUse`、本人用量与凭据，以及管理端发布和分发的语义。原型在统一入口中应用这些数据范围。 [Mono 双端导航](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/lobsterpool/web/src/components/app-workbench/app-nav-catalog.ts#L541) · [Mono 账号目录](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/lobsterpool/crates/lp-api-model-base/src/public_model_services/catalog_queries.rs#L861)

## 分发与可用规则

### 发布、授权和凭据

资源的发布状态决定是否开放使用。分发授权决定哪些账号、在哪个范围、什么时候可以使用。调用凭据决定这次请求以什么身份接入，以及该凭据覆盖的资源。资源可以已发布但还没有分发对象。成员已获分发时也可能需要申请密钥、完成个人授权或等待额度恢复。

| 条件 | 管理员看到什么 | 成员看到什么 |
| --- | --- | --- |
| 未发布或已停用 | 当前发布状态、已有配置和操作记录 | 列表移除该资源，旧详情提示资源已不可用，并可返回清单 |
| 已发布，未给该成员生效授权 | 可用范围及各目标的生效状态 | 模型中心和应用连接仅展示本人当前已获分发的资源 |
| 已获授权，调用准备未完成 | 资源已分发。可查看授权结果和接入状态 | 保留资源条目，并显示「申请密钥」「获取连接配置」或「完成个人授权」 |
| 已获授权，调用准备完成 | 分发对象和可用来源 | 可试用、复制接入方式或跳转 Works，动作按资源类型提供 |
| 已获授权，额度用尽或服务异常 | 调用或治理记录、失败原因 | 保留资源条目，给出额度恢复时间、重试入口或联系管理员的指引，按实际原因展示 |
| 最后一条授权撤回、到期，或成员失去所属资格 | 对象状态及操作历史 | 资源从有效清单移除。本人密钥详情可标出曾获准的模型当前不可调用，历史请求可按原调用归属查询 |

### 授权对象和重叠授权

- P0 演示全租户、指定工作空间和指定成员。P1 使用 Directory 样例展示部门、职能组及成员关系变化。目标选择只列当前租户内的有效对象。
- 授权默认长期有效。用预置的待生效、生效、到期和续期样例核对起止时间的展示与行为。管理员保存或撤回后，成员清单和下一次模拟调用应反映新状态。保存失败时提供保留编辑内容的重试状态。
- 模型可以直接分发，也可以经正常且已发布的模型分组获得授权。对同一模型，任何一条覆盖调用上下文的授权生效即可进入可用范围。成员清单按资源 ID 合并条目，详情展示自己命中的来源和适用范围。
- 停用资源覆盖它的所有授权来源。用同一份 Mock 数据验证重新发布后的状态。仍有效的示例密钥只有在覆盖该模型且持有人重新获授时显示为可用，已失效的 MCP 示例令牌显示重新获取入口。授权期限和凭据期限分别展示。

Mono 的统一分发规则包含全租户、部门、职能组、工作空间和成员五类对象。模型和模型分组共用分发能力，模型详情同时展示两条授权路径。MCP 与 HTTP API 管理页也把发布与编辑可用范围作为两个操作。 [Mono 授权对象](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/lobsterpool/crates/lp-rules-capability/src/distribution/rules.rs#L32) · [Mono 有效期与撤回](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/doc/products/zentrix/user-manual.md#section-7-2) · [Mono 单模型授权](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/doc/products/zentrix/user-manual.md#section-7-9) · [Mono MCP 可用范围](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/lobsterpool/web/src/pages/admin/admin-apps/AdminMcpServiceDetailPage.tsx#L1531)

### 租户和工作空间

Connect 的资源、分发、凭据管理与请求记录归属租户。成员在「模型中心」「应用连接」「技能分发」默认看到本租户内的全部有效授权，可显式筛选工作空间。仅对某一工作空间开放的资源标出该空间，在试用、领取连接凭据或添加技能时使用该成员有权限的空间。Works 的会话、智能体、模型选择器和应用与技能按当前工作空间判断，切换 Works 空间时按新空间读取可选项。

列表、详情、示例凭据、试用和模拟调用按当时的演示账号、租户、工作空间和资源状态展示结果。切换账号、租户或代管会话时加载新范围的数据。Mock 请求带发起人和工作空间归属，Connect 展示租户或本人视角，Eval 可按工作空间筛选。 [原型范围约定](../AGENTS.md) · [原型产品权限](../src/features/workspace/workspace-scope.ts#L124) · [Works 发送前校验](../src/server/services/works-model-service.ts#L29)

## 各类资源的使用路径

### 模型、分组和模型 API 密钥

1. 管理员使用预置模型和供应商样例，查看模型、用途、协议和分组。模型详情的「可用范围」在左侧详情卡展示发布状态和分组继承，在右侧展示直接分发对象与编辑入口。发布模型后可分发单模型或模型分组，查看演示中覆盖的对象。
2. 成员打开「模型中心 › 模型目录」，可查看模型用途、调用名和可用范围。「API 调用」左侧展示接入信息，右侧 Playground 用 Zeron UI 呈现当前模型的 Mock 调用。Playground 使用当前工作空间的授权，请求与用量也归属到该空间。对话模型可直接发送消息，并从右上角调整温度、Top P 和最大输出 Token。齿轮左侧以灰字展示已应用的参数值。向量化和重排等模型通过当前工作空间的示例密钥进行模拟调用。
3. 成员从模型详情模拟申请密钥或选择一把预置密钥。申请展示名称、用途、归属和可用模型，模型候选按演示授权筛选。用样例展示待审批、通过、驳回和撤销。密钥详情展示示例掩码、状态和可用模型。
4. 成员点击「模拟调用」，按当前的 Mock 授权、凭据和限额状态看到成功或失败原因。P1 用样例继续展示密钥变更、代发、轮换和限额核定的页面状态。

模型已分发但未加入所选密钥时，模拟结果提示「当前密钥未包含此模型」，引导选择另一把密钥或提交申请。密钥包含模型但持有人已失去最后一条授权时，模拟结果提示联系管理员。两种反馈分别对应 Mono 的密钥模型清单和持有人授权范围。 [Mono 成员申请密钥](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/lobsterpool/web/src/pages/public-catalog/ModelApiKeyDialog.tsx#L132) · [Mono API 调用权限判定](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/lobsterpool/crates/lp-gateway/src/model_edge.rs#L1470)

### MCP 服务

管理员在应用连接查看样例服务的协议、工具清单、鉴权方式和就绪状态。发布后配置可用范围。管理员可以查看示例连接令牌的归属、到期时间和状态，并操作回收。

成员在详情查看工具用途、参数与副作用说明。个人 OAuth 样例先提供「完成个人授权」，成功后的演示状态提供连接配置和模拟调用。配置卡可复制包含示例网关地址和示例令牌的片段，列表展示掩码、归属及到期状态。开启 Works 时，成员可在获授权的空间看到该 MCP，并演示一次工具使用。 [Mono MCP 个人授权](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/doc/products/zentrix/user-manual.md#section-11-4) · [Mono 令牌与连接配置](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/doc/products/zentrix/user-manual.md#section-11-6)

### HTTP API 与 API-to-MCP

HTTP API 原型展示代理服务的配置、发布和分发。成员在 API 详情查看示例令牌、代理地址和 HTTP 请求示例，通过原型触发固定的模拟结果。

API-to-MCP 原型提供预置 OpenAPI 样例和对应工具清单。管理员在原型选择拟转化的接口，确认后进入样例 MCP 详情，演示发布与分发。P1 用同一个样例业务系统说明 HTTP 代理和 MCP 工具两条使用路径。 [Mono HTTP API 代理详情](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/lobsterpool/web/src/pages/public-catalog/PublicHttpApiDetailPage.tsx#L101) · [Mono API 导入与接入类型](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/lobsterpool/web/src/pages/admin/admin-apps/AdminMcpServiceCreatePage.tsx#L170)

### 技能

管理员从「技能分发」打开现有技能包，发布后可分发给全租户、指定 Works 工作空间或指定成员，并设置有效期。成员从同一页面查看获授技能、文件与适用空间，点击「在 Works 使用」进入可用空间并绑定到可编辑的智能体。停用、到期或撤回最后一条授权后，成员清单和新绑定按当前状态更新。已绑定关系保留，在智能体中显示为不可用。 [原型技能分发与绑定](../src/server/services/skill-service.ts#L48) · [Mono 技能导入与分发](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/doc/products/zentrix/user-manual.md#section-12-7)

## 调用记录与治理

成员的「请求日志」使用本人名下的 Mock 请求，覆盖 Connect 试用、Works、外部客户端和外部 Agent 四类样例。「按调用」逐条显示模型或 MCP 请求，「按回答」汇总同次回答下的调用。详情展示示例耗时、Token、费用、失败原因和请求 ID，便于根据同一请求回看成员与管理员看到的信息。

管理员查看租户的 Mock 请求。使用请求 ID、发起人、工作空间、资源、来源和状态筛选。用演示角色分别呈现请求查看、密钥管理这两类权限。操作记录展示样例操作人、时间、资源和结果，日志中的凭据用掩码或名称呈现。 [原型日志归属判定](../src/server/services/mock-service.ts#L352) · [Mono 个人日志筛选与两种视图](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/lobsterpool/web/src/pages/zentrix-settings/ZentrixCallLogsPanel.tsx#L133)

P1 用预置用量和限额展示密钥的模型限额，以及模拟请求命中限制时的解释和恢复提示。 [Mono 多层配额规则](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/doc/products/zentrix/user-manual.md#section-7-5)

| 产品 | 联动 |
| --- | --- |
| Works | 读取已获授权的模型、MCP 和技能，根据当前空间决定可选项，发起使用时重新校验。失效的会话模型提示改选，保留草稿、附件和会话历史。 |
| Directory | 提供组织、成员、部门、职能组与成员状态。P1 用组织关系变化验证从该关系继承的授权随之失效。 |
| Eval | 提供 Trace 与深入诊断。Connect 请求日志独立可用，查看 Trace 同时需要已开通 Eval 和诊断权限。 |
| Shield | 已开通且路由引用有效策略时，模拟调用可以出现放行、阻断或脱敏结果，并由对应权限查看命中详情。 |
| AppStore | 提供产品开通与资产来源。租户内的发布、授予及回收由 Connect 管理。 |
| IM 工具 | 管理员在 Connect 详情的「基本信息」管理开放状态，在标题区编辑范围，并在「可用范围」核对已授权的工作空间。普通用户在同一入口只读查看已授权的工具与工作空间。机器人连接状态与个人 IM 身份绑定在 Works 的同名入口查看。 |

## 原型现状与演示顺序

| 功能 | 原型基础 | 当前交互与演示补充 |
| --- | --- | --- |
| 角色与目录 | Connect 管理动作已有权限裁剪，Works 资源已按授权筛选。 | 两种角色共用模型中心、应用连接、技能分发、密钥与凭据和请求日志。成员的目录、详情、领用、模拟调用和技能绑定应用各自的有效授权。 [Connect 读取入口](../src/server/services/mock-service.ts#L325) · [现有角色文档](ROLE-PERMISSIONS-PROPOSAL.md#现有功能权限) |
| 模型与分组 | 单模型发布、按分组推导可用模型、Works 发送前校验、API 示例。 | P0 提供试验台、API 模拟、本人示例密钥和租户审批。模型和分组可分别按全租户、工作空间、成员分发。P1 用预置数据演示代发与变更。 [原型模型授权](../src/server/services/connect-model-service.ts#L61) · [模型调试入口](../src/features/connect/connect-model-detail.tsx#L93) |
| 供应商与上游凭据 | 供应商和凭据保险箱已有管理入口，原型用预置模型和凭据状态演示。 | P0 复用已有样例。P1 用预置成功和失败结果展示接入、验证和关联模型的操作。 [原型 Connect 菜单](../src/features/workspace/workspace-products.ts#L71) · [Mono 模型供应商流程](https://github.com/zstackio/Zenova-mono/blob/38fb4c3ffcde3e8f3e815993b0dc57d1cd77e9d2/doc/products/zentrix/user-manual.md#section-4-2) |
| MCP 与 HTTP API | MCP 详情支持发布、分类和查看工具。Works 应用目录读取 MCP 分发结果。HTTP API 与注册中心是占位。 | P0 演示 MCP 编辑范围、个人授权状态、示例配置和回收。P1 用同一份预置数据演示 HTTP 代理和 API-to-MCP 的界面区别。 [原型 MCP 详情](../src/features/connect/mcp-detail-content.tsx#L110) · [应用连接入口](../src/features/workspace/workspace-feature-pages.tsx#L428) |
| 技能 | 原型已有样例技能包、文件和 Works 绑定页面。 | P0 演示发布、分发、成员查看、Works 绑定和撤回。P1 补充技能包导入和准入。 [原型技能服务](../src/server/services/skill-service.ts#L48) |
| 日志、配额和路由 | 路由画布支持编辑草稿。限额、结算和扩展入口已有占位。 | P0 展示模拟成功、拒绝和超限结果。成员与管理员可按同一请求 ID 对照。P1 用预置命中记录展示治理页面与调用详情之间的关联。 [原型日志权限](../src/server/services/mock-service.ts#L399) · [路由画布草稿](../src/features/connect/connect-routing.tsx#L14) |

**P0 首轮演示**覆盖模型、MCP 和技能的发布、分发及撤回，包括模型与 MCP 的模拟调用和日志，以及技能的 Works 绑定。只开启 Connect 时可独立验收模型、MCP 和已分发技能的目录。

**P1 补充演示**覆盖 HTTP API、API-to-MCP、技能包导入与准入、组织分发及更多凭据与治理状态。外部注册中心、A2A、知识库、插件、域名与对话续接按各自产品或扩展继续梳理。

## 对照基线

Zenova-mono 采用本地 `main` 对照提交 `38fb4c3f`。原型实现基于 `1914833` 的请求日志工作区。
