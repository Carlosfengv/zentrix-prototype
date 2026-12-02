# Zentrix Works 定时任务功能提案

成员在当前工作空间为一个智能体设定任务指令、运行时间和交付位置。计划启用后，云端按时执行，成员回到 Works 就能查看本次结果、下次运行时间和需要处理的问题。适合工作日简报、每周工单汇总和例行巡检。

Works 侧栏管理当前空间内有权访问的计划，智能体详情展示同一批计划中由它执行的任务。一次触发对应一条主运行记录。若执行入口具备委派能力，参与协作的智能体及其结果在该条运行中展开。

## zenova-mono 实现与当前原型

| 能力 | 已有实现 | Works 首版设计 |
| --- | --- | --- |
| 任务管理 | zenova-mono `38fb4c3f` 的 Web 界面在智能体详情提供任务与日志。Cron 接口按 `agentId` 提供新建、编辑、启停、删除、手动触发、运行历史和重投。 [智能体自动化页](/Users/carlos/Downloads/Zenova-mono-shallow/lobsterpool/web/src/components/agent-detail/tabs/AgentAutomationsTab.tsx:254) [Cron 路由](/Users/carlos/Downloads/Zenova-mono-shallow/lobsterpool/crates/lp-api-agent-runtime/src/cron.rs:110) | 沿用智能体绑定，在工作空间视图聚合有权访问的计划。 |
| 启动与派发 | 当前 Waner 路径创建计划要求智能体就绪，「立即运行」还要求计划已启用，提交后可能异步派发。中央调度可以唤醒休眠中的智能体，人工停用后需人工启动。 [创建与触发](/Users/carlos/Downloads/Zenova-mono-shallow/lobsterpool/crates/lp-api-agent-runtime/src/cron.rs:385) [手动触发](/Users/carlos/Downloads/Zenova-mono-shallow/lobsterpool/crates/lp-api-agent-runtime/src/cron.rs:964) [调度唤醒条件](/Users/carlos/Downloads/Zenova-mono-shallow/lobsterpool/crates/lp-agent-runtime-store/src/scheduler_scan.rs:319) | 在提交前显示智能体的可用状态。手动提交后先显示「待执行」，按真实运行状态更新结果。 |
| 结果与交付 | Cron 运行记录有执行状态、结果摘要、关联会话和独立的投递状态。创建时可指定有权使用的交付目标，待确认的目标会阻止调度。 [运行记录字段](/Users/carlos/Downloads/Zenova-mono-shallow/lobsterpool/crates/lp-agent-dto/src/cron.rs:300) [交付目标校验](/Users/carlos/Downloads/Zenova-mono-shallow/lobsterpool/crates/lp-api-agent-runtime/src/cron.rs:404) | 首版将结果交付到 Works，运行详情可打开关联会话和已有产物。 |
| 原型入口 | Works 侧栏「装配与任务 → 定时任务」目前是占位页。智能体详情已有定时任务只读表，读取演示数据。 [侧栏入口](/Users/carlos/Downloads/zentrix-prototype/src/features/workspace/workspace-products.ts:60) [占位页](/Users/carlos/Downloads/zentrix-prototype/src/features/workspace/workspace-feature-pages.tsx:460) [智能体任务表](/Users/carlos/Downloads/zentrix-prototype/src/features/works/works-agent-panels.tsx:109) | 两个入口读取同一份计划和运行记录，可从任一入口进入计划详情。 |

## 竞品对照

| 产品 | 定时任务设计 | Works 取舍 |
| --- | --- | --- |
| LobeHub | 主界面聚合各 Agent 的任务，Agent 页面仅展示该 Agent 的任务。任务详情可配置定时、时区和运行次数，查看每次运行及产出。群组另有主持人和协作模式。 [任务入口](https://lobehub.com/zh/docs/usage/getting-started/task) [Agent 任务](https://lobehub.com/zh/docs/usage/agent/scheduled-task) [群组](https://lobehub.com/zh/docs/usage/agent/agent-team) | 工作空间聚合和智能体视图共享计划及历史。每个计划绑定一个执行入口。 |
| Relevance AI Workforce | 周期触发器连接到团队中首先响应的 Agent，后续节点参与协作。团队的 Task View 展示参与者、步骤耗时、失败和人工介入。 [团队触发器](https://relevanceai.com/docs/build/workforces/build-an-ai-workforce/add-triggers) [团队运行记录](https://relevanceai.com/docs/build/workforces/workforce-features/workforce-task-view) | 用主运行承载一次多智能体协作，在运行详情展开参与者和失败环节。 |
| Claude Cowork | 云端按计划运行，侧栏可查看即将发生和已完成的任务。对话可生成任务配置，用户核对后启用。 [Cowork 定时任务](https://support.claude.com/en/articles/13854387-schedule-recurring-tasks-in-claude-cowork) | 首版把离线执行和回看结果做完整，后续在对话中生成可确认的计划草稿。 |
| Manus | Automations 提供运行历史、测试运行，以及延续原任务上下文或为每次运行新开任务的选择。 [Manus Automations](https://manus.im/blog/introducing-automations) | 首版用独立运行记录定位当次结果。后续支持显式引用上次成功的产物，方便做周期对比。 |

## 首版页面与操作

| 页面 | 用户能做什么 |
| --- | --- |
| Works → 装配与任务 → 定时任务 | 搜索任务，按执行智能体、计划状态和最近运行结果筛选。列表显示任务名称、智能体、计划摘要、下次运行和最近结果。右上角提供「新建定时任务」。 |
| 智能体详情 → 定时任务 | 查看当前智能体的计划及运行记录。「新建定时任务」预填该智能体，沿用工作空间入口的创建表单。 |
| 定时任务详情 | 查看配置和下一次运行时间，编辑指令、排期与交付位置，暂停、恢复或立即运行。运行记录按时间倒序，可进入每次结果。 |

新建时填写任务名称、执行智能体和任务指令，再选择频率和时间。指令提示成员写清数据来源、时间范围和期望产物。首版提供每天、工作日（周一至周五）和每周（可选多个星期）的预设，交付位置默认为本人的 Works 会话。表单显示实际调度时区并预览接下来三次运行。选择「创建并启用」前，检查智能体就绪、成员权限和交付目标是否有效。智能体在计划创建时绑定。

计划保存后可点「立即运行」，用当时的任务指令和权限发起一次手动运行，后续周期仍按原规则排期。暂停停止未来的自动触发，运行中的任务可完成，原有记录可继续查看。恢复以当前时间计算下一个运行时点。编辑后的配置用于下一次触发，历史保留当时的计划和指令摘要。

## 云端执行与多智能体协作

定时计划记录工作空间、所有者、执行智能体、任务指令、调度规则和交付位置。成员关掉页面或切换工作空间后，云端仍按保存的工作空间和权限执行。运行详情记录计划触发时间、实际开始与结束时间、触发方式、结果摘要和失败原因。自动触发和手动触发都能从该计划的历史看到。

以「工作日 09:00 工单简报」为例，计划指定工单助手为执行入口。如果该入口已配置委派，主智能体可以让一个协作者整理新增与积压，另一个复核数字，最后汇总为一份报告。使用者看到一条主运行，可展开各步骤查看参与者、状态和输出。必需步骤失败时，主运行显示失败环节和已保存的部分结果。首版原型可用一条标明「模拟协作」的记录验证这条路径。由已发布团队或流程直接作为执行入口，放在相应运行能力可用后接入。

## 状态、结果与异常

计划显示「已启用」或「已暂停」。遇到待修复的依赖，展示「需处理」提示和具体原因。单次运行显示「待执行」「运行中」「成功」「失败」或「已跳过」。成功运行可通过「查看结果」打开关联会话，报告等文件可在「文件空间 → 会话产物」访问。有 Eval 权限且该产品已启用时，运行详情可进入关联 Trace。

| 情况 | 产品行为 |
| --- | --- |
| 到点时智能体休眠或被人工停用 | 休眠智能体由云端调度唤醒，等待就绪期间显示「待执行」。人工停用时显示「等待启动智能体」及可用操作，启动后恢复调度。 |
| 同一任务尚在执行，或调度发生中断 | 原型采用串行执行。上一轮仍在运行时，下一时点记为「已跳过 · 上一轮仍在运行」。错过的时点以「已跳过」和原因呈现，恢复后从下一时点继续。生产接入后按运行记录展示调度实际发生的等待、补跑与跳过。 |
| 指令失败、超时或被护栏拦截 | 保留原记录和可见的部分结果，说明失败环节及修复动作。权限和依赖恢复后，可手动发起新运行。已启用计划按规则继续计算后续时点。 |
| 执行成功，结果投递失败 | 展示「执行成功 · 投递失败」。成员仍能从运行记录查看结果摘要和已生成的文件。接入外部投递后，有权限的成员可对已有结果执行「重新投递」。 |

## 工作空间权限

计划、运行和产物都归属一个工作空间。定时任务页向该空间有 Works 读权限的成员开放，列表按任务访问权筛选。有 Works 写权限且有权使用该智能体的成员，可为支持 Cron 的智能体创建计划，或修改自己的计划。计划和结果默认对创建人可见。空间管理员在授权范围内可查看任务状态和暂停计划，打开任务指令、会话或产物仍需要相应内容权限。

自动执行以计划所有者在该空间的有效权限为准，同时检查智能体、数据源、工具和交付目标。所有者失去访问权或所需凭据失效时，该计划进入待处理并提示需要恢复的权限。定时、手动和委派步骤沿用相同的访问边界。

## 原型实现与验收

在 `src/features/works` 补齐列表、表单和详情，经 `src/lib/api` 读写 SQLite 中按 `<tenantId>/<workspaceId>` 隔离的计划及运行记录。智能体详情按 `agentId` 查询同一数据。沿用现有会话、产物和权限检查。Trace 和请求仍归属租户并带 `workspaceId`，便于 Eval 按空间过滤。

在 Mock 调试入口提供「模拟到点」，以任务和计划时点作为去重依据。保留「立即运行」作为业务入口。演示用固定结果和确定性的失败场景在服务端写入真实可回看的 Mock 记录。

1. 在「定时任务」创建「工作日工单简报」，核对时区及下次运行，再到指定智能体的页签看到同一个任务。
2. 对同一时点模拟触发两次，历史只出现一条记录。沿该记录打开结果会话和文件产物，刷新后仍能看到。
3. 立即运行后能看到手动记录。暂停时下一次运行显示为空，恢复后出现未来时点，历史仍可打开。
4. 分别演示智能体停用、护栏拦截和投递失败。使用者能看到相应原因、可用操作和已保存的结果。
5. 将当前成员切到只读场景，验证仍可查看原计划和结果，并核对写操作的权限提示。再切换到其他工作空间，验证列表和结果的访问范围。

## 后续扩展与生产对接

- 对话产出可确认的任务草稿，支持一次性、每月、固定间隔、自定义 Cron 和运行次数上限。生产 Routine 的时点计算支持时区，当前 Web 创建和编辑 DTO 通过 `schedule` 接收 Cron 表达式。显式选择逐任务时区时，应验证保存、预览与运行实际使用同一时区。 [Cron DTO](/Users/carlos/Downloads/Zenova-mono-shallow/lobsterpool/crates/lp-agent-dto/src/cron.rs:124) [时区计算](/Users/carlos/Downloads/Zenova-mono-shallow/lobsterpool/crates/lp-web-kernel/src/cron_schedule.rs:26)
- 接入已发布的多智能体执行入口、工作空间共享计划、企业频道交付和重投。现有 Cron 路由以智能体为入口，生产接入工作空间汇总时需要为已授权的计划提供聚合查询，并保留按智能体和单计划查看历史的入口。 [Cron 路由](/Users/carlos/Downloads/Zenova-mono-shallow/lobsterpool/crates/lp-api-agent-runtime/src/cron.rs:110)
- 增加启用前试跑和计划归档。启用前试跑需独立的按需运行入口。归档应验证未来触发停止后，运行记录和已交付结果可继续访问。
