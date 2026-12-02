import type { CapabilityDistribution } from "@/lib/api/capability-distribution";
import type { SkillFile, StoredSkill } from "@/lib/api/skills";
import { demoTenants } from "./accounts";
import { tableQualityAudit } from "./skill-packages/table-quality-audit";
import { ticketWeeklyReport } from "./skill-packages/ticket-weekly-report";

const [stellar, polaris] = demoTenants;
const knowledge = { key: "knowledge", raw: "知识管理" };
const writing = { key: "writing", raw: "办公写作" };
const design = { key: "design", raw: "产品设计" };
const engineering = { key: "engineering", raw: "研发效率" };

function skill(tenant: typeof stellar, input: {
  id: string;
  name: string;
  description: string;
  categoryMeta: StoredSkill["categoryMeta"];
  instructions: string;
  scope: "tenant" | "unassigned" | { workspaceId: string; local?: boolean };
  skillVersion?: number;
  extraFiles?: readonly SkillFile[];
}): StoredSkill {
  const { id, name, description, categoryMeta, instructions, scope, skillVersion = 1, extraFiles = [] } = input;
  const installed = scope !== "unassigned";
  const local = typeof scope === "object" && scope.local;
  const targets: CapabilityDistribution["targets"] = [];
  if (scope === "tenant") {
    targets.push({ targetType: "tenant", targetId: tenant.id, displayName: "全租户", status: "effective" });
  } else if (typeof scope === "object" && !local) {
    const workspace = tenant.workspaces.find((item) => item.id === scope.workspaceId);
    if (workspace) targets.push({ targetType: "workspace", targetId: workspace.id, displayName: workspace.label, status: "effective" });
  }

  return {
    id, name, description, categoryMeta, skillVersion, installed,
    tenantId: tenant.id,
    ...(local ? { forkWorkspaceId: scope.workspaceId } : {
      distribution: { enabledForDistribution: true, reachesNobody: targets.length === 0, targets },
    }),
    source: "upload", skillType: "prompt", surface: "skills", status: "active", installCount: installed ? 1 : 0,
    createdAt: "2026-11-25T03:00:00.000Z", updatedAt: "2026-11-28T07:30:00.000Z",
    files: [
      { path: "SKILL.md", content: `---\nname: ${id}\ndescription: ${JSON.stringify(description)}\n---\n\n# ${name}\n\n${instructions}` },
      ...extraFiles,
    ],
  };
}

export const seededSkills: readonly StoredSkill[] = [
  skill(stellar, {
    ...ticketWeeklyReport,
    id: "ticket-weekly-report", name: "工单趋势周报", categoryMeta: writing, skillVersion: 2, scope: "tenant",
  }),
  skill(stellar, {
    ...tableQualityAudit,
    id: "table-quality-audit", name: "数据质量巡检", categoryMeta: engineering, skillVersion: 2, scope: { workspaceId: "platform" },
  }),
  skill(stellar, {
    id: "knowledge-search", name: "知识检索", categoryMeta: knowledge, skillVersion: 3, scope: "tenant",
    description: "从内部资料中查找相关内容，给出答案和可核对的来源。",
    instructions: "1. 提取问题中的产品、主题和时间范围。\n2. 对照内部文档与操作手册检查事实。\n3. 列出引用标题和对应段落，标记仍需核实的信息。",
  }),
  skill(stellar, {
    id: "citation-review", name: "引用整理", categoryMeta: knowledge, scope: "tenant",
    description: "将回答中的事实与原始资料逐一对应，整理引用清单。",
    instructions: "1. 识别需要引用的结论。\n2. 记录来源标题、章节和日期。\n3. 把缺少出处的结论标为待核实。",
  }),
  skill(stellar, {
    id: "content-summary", name: "内容摘要", categoryMeta: writing, skillVersion: 2, scope: "tenant",
    description: "围绕目标提炼工作记录，保留决定、责任人和截止时间。",
    instructions: "1. 合并相同主题的记录。\n2. 按结论、风险、行动项组织摘要。\n3. 对尚未确认的负责人和时间留出待补充项。",
  }),
  skill(stellar, {
    id: "structured-writing", name: "结构化写作", categoryMeta: writing, scope: { workspaceId: "platform" },
    description: "将零散的任务与进度整理成便于评审的周报或项目简报。",
    instructions: "1. 先写本期目标与进度概述。\n2. 按工作项列出交付、风险和下一步。\n3. 合并重复条目，保留原始记录中的事实。",
  }),
  skill(stellar, {
    id: "design-check", name: "设计检查", categoryMeta: design, skillVersion: 2, scope: { workspaceId: "design" },
    description: "对照验收清单检查设计交付，记录问题位置、影响和修改建议。",
    instructions: "1. 找到设计目标、关键流程和目标用户。\n2. 按评审清单核对任务路径、导航和所有交互状态。\n3. 输出可复查的问题说明与修订建议。",
    extraFiles: [{ path: "references/review-checklist.md", content: "# 设计验收清单\n\n- 用键盘完成关键操作。\n- 检查空态、加载态和错误态。\n- 验证不同宽度下的标签、标题和返回路径。" }],
  }),
  skill(stellar, {
    id: "feedback-synthesis", name: "反馈归纳", categoryMeta: design, scope: { workspaceId: "design" },
    description: "按用户任务归纳评审意见，并提取需要跟进的验证项。",
    instructions: "1. 按流程和用户任务分组。\n2. 合并描述同一问题的反馈，保留原始依据。\n3. 列出负责人待确认的后续行动。",
  }),
  skill(stellar, {
    id: "release-check", name: "发布检查", categoryMeta: engineering, scope: { workspaceId: "platform" },
    description: "汇总发布记录、变更范围与回归检查结果。",
    instructions: "1. 读取发布清单和关联变更。\n2. 核对交付范围、负责人和回归记录。\n3. 标记尚未确认的验收项。",
  }),
  skill(stellar, {
    id: "delivery-checklist", name: "交付验收清单", categoryMeta: engineering, scope: "unassigned",
    description: "按交付范围整理验收项、验收证据和待确认的风险。",
    instructions: "1. 从交付目标提取可验证的验收项。\n2. 为每个验收项记录证据或待确认项。\n3. 列出影响验收的依赖与负责人。",
  }),
  skill(stellar, {
    id: "interview-summary", name: "访谈摘要", categoryMeta: design, scope: { workspaceId: "design", local: true },
    description: "从设计协作空间的访谈记录提炼用户任务、问题和原话。",
    instructions: "1. 记录访谈背景和用户任务。\n2. 按主题摘录具有代表性的匿名原话。\n3. 区分观察、假设与待验证问题。",
  }),
  skill(polaris, {
    id: "lab-notes", name: "实验记录整理", categoryMeta: engineering, scope: { workspaceId: "research" },
    description: "将实验问题、记录与结果整理成结构化笔记。",
    instructions: "1. 整理实验目的和观察。\n2. 标记证据出处和待复核的结果。\n3. 输出小结与待补充内容。",
  }),
];

export const demoWorksSkills: readonly StoredSkill[] = [
  skill(stellar, {
    id: "ticket-export-check", name: "工单导出校验", categoryMeta: engineering, skillVersion: 3, scope: { workspaceId: "platform" },
    description: "检查工单导出的字段、重复编号和脱敏状态，为工单周报保留可复查的输入批次。",
    instructions: `1. 记录导出批次、时区、时间范围和来源队列。
2. 按 [导出字段约定](references/export-format.md) 核对表头。运行 \`python3 scripts/validate_export.py assets/sample-export.csv\` 检查重复编号和空字段。
3. 核对导出是否覆盖周一开始前仍未关闭的工单。缺少覆盖时退回补数，再运行「工单趋势周报」。`,
    extraFiles: [
      { path: "references/export-format.md", content: "# 工单导出约定\n\n使用 UTF-8 CSV，日期按 Asia/Shanghai 导出。保留 ticket_id、created_date、closed_date、queue、priority 五列。未关闭时 closed_date 留空。导出中省略客户姓名、联系方式和工单全文。" },
      { path: "assets/sample-export.csv", content: "ticket_id,created_date,closed_date,queue,priority\nSUP-481,2026-11-19,,交付,P1\nSUP-494,2026-11-25,2026-11-27,接入,P2\nSUP-511,2026-11-28,,交付,P1\n" },
      { path: "scripts/validate_export.py", content: `import csv
import sys

required = ("ticket_id", "created_date", "closed_date", "queue", "priority")
seen = set()
with open(sys.argv[1], encoding="utf-8-sig", newline="") as export:
    rows = csv.DictReader(export)
    if set(rows.fieldnames or []) != set(required):
        sys.exit("Unexpected export columns")
    for line, row in enumerate(rows, start=2):
        if any(not row[field] for field in required if field != "closed_date"):
            sys.exit(f"Missing required value on line {line}")
        if row["ticket_id"] in seen:
            sys.exit(f"Duplicate ticket on line {line}")
        seen.add(row["ticket_id"])
print(f"Validated {len(seen)} tickets")
` },
    ],
  }),
];
