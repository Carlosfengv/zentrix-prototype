import { worksFileMimeType, type WorksFile } from "@/lib/api/works-files";

export type StoredWorksFile = Omit<WorksFile, "path" | "starred" | "space">;

type SeedFile = { entry: StoredWorksFile; content?: string };
const seededAt = "2026-11-30T02:38:00.000Z";

function folder(id: string, name: string, parentId: string | null = null): SeedFile {
  return { entry: { id, kind: "folder", name, parentId, createdAt: seededAt, modifiedAt: seededAt, createdBy: "工作空间" } };
}

function file(id: string, name: string, parentId: string | null, createdBy: string, content: string, modifiedAt = seededAt, trashedAt?: string): SeedFile {
  return {
    entry: { id, kind: "file", name, parentId, createdBy, createdAt: modifiedAt, modifiedAt, trashedAt,
      mimeType: worksFileMimeType(name), size: Buffer.byteLength(content) },
    content: Buffer.from(content).toString("base64"),
  };
}

export const worksFileSeed: Readonly<Record<string, { files: SeedFile[]; stars?: Record<string, string[]> }>> = {
  "stellar/platform": {
    files: [
      folder("drive-gateway", "模型网关迁移"),
      folder("drive-gateway-release", "RC2 验收证据", "drive-gateway"),
      folder("drive-support", "客服运营"),
      folder("drive-support-input", "工单导出", "drive-support"),
      folder("drive-data-quality", "数据质量"),
      folder("drive-team", "团队资料"),
      file("drive-handoff", "平台工程交接说明.md", null, "周睿", "# 平台工程交接\n\n## 本周交付\n- 模型网关 RC2 的预发回归已完成，验收证据在「模型网关迁移」。\n- 客服工单批次 SUP-W48-v2 已脱敏，可用于周报复盘。\n\n## 待复核\n- 账单回灌批次 bill-import-1129-b 出现联合主键重复，待数据组确认。\n- 生产切流窗口待服务负责人和平台值班人确认。"),
      file("drive-weekly-board", "交付与风险台账.csv", null, "恒星管理员", "事项,负责人,状态,证据\n网关 RC2,周睿,待确认,REL-224\n售后工单周报,陆遥,已归档,SUP-W48-v2\n日账单对账,数据平台,待复核,bill-import-1129-b\n", "2026-11-30T01:32:00.000Z"),
      file("drive-file-guidelines", "文件命名与归档约定.txt", null, "平台工程", "文件名称包含主题和日期。验收证据放入项目目录。共享前检查导出字段，只保留任务所需的信息。", "2026-11-27T07:05:00.000Z"),
      file("drive-gateway-checklist", "网关接入检查清单.md", "drive-gateway", "周睿", "# 网关接入检查清单\n\n1. 预发工作空间提交接入单。\n2. 核对模型白名单和日调用量。\n3. 保存可回查的请求 ID，记录回滚联系人。\n4. 汇总服务负责人和当班值班人的审批记录。"),
      file("drive-gateway-rc2", "预发回归结果.csv", "drive-gateway-release", "周睿", "批次,检查项,通过,总计\nREL-224,调用与限额,6,6\nREL-224,路由和回退,5,5\nREL-224,可观测性,3,3\n"),
      file("drive-support-export", "SUP-W48-v2 工单样例.csv", "drive-support-input", "陆遥", "ticket_id,created_date,closed_date,queue,priority\nSUP-481,2026-11-19,,交付,P1\nSUP-494,2026-11-25,2026-11-27,接入,P2\nSUP-511,2026-11-28,,交付,P1\n", "2026-11-30T01:20:00.000Z"),
      file("drive-support-queue", "队列值班说明.md", "drive-support", "陆遥", "# 客服队列值班\n\n交付、接入与账号按上海时区计算周度统计。周一检查上周期初积压、处理量和未关闭 P1。"),
      file("drive-billing-rules", "账单字段规则.json", "drive-data-quality", "数据平台", '{\n  "table": "billing.invoice_lines",\n  "primaryKey": ["invoice_id", "line_id"],\n  "required": ["currency"],\n  "sampleSize": 1000,\n  "sampleSeed": 419\n}'),
      file("drive-team-contacts", "值班交接模板.md", "drive-team", "平台工程", "# 值班交接模板\n\n- 未关闭事项\n- 当前负责人\n- 下一次同步时间\n- 参考链接或记录编号"),
      file("drive-legacy-release", "网关联调旧清单.md", "drive-gateway", "周睿", "# 历史接入清单\n\n旧清单归档于迁移前。需查看迁移历史时可恢复本文件。", "2026-11-21T02:00:00.000Z", "2026-11-30T04:06:00.000Z"),
    ],
    stars: { carlos: ["drive-gateway", "drive-handoff"], "stellar-admin": ["drive-gateway", "drive-handoff"], "stellar-user": ["drive-weekly-board"] },
  },
  "stellar/design": {
    files: [
      folder("drive-design-delivery", "设计交付"),
      folder("drive-design-research", "研究与访谈"),
      file("drive-design-index", "设计协作交付索引.md", null, "设计协作", "# 设计协作交付索引\n\n- FLT-220 资源筛选抽屉 v2 在 390 px 宽度复核。\n- UX-204 订单筛选访谈已匿名，待验证门店切换后筛选结果。"),
      file("drive-design-review", "窄屏验收任务.csv", "drive-design-delivery", "设计协作", "编号,场景,验收条件\nFLT-220-A,390px 筛选,应用按钮可见\nFLT-220-B,应用筛选,焦点返回入口\nFLT-220-C,结果为空,可以清除筛选\n"),
      file("drive-design-method", "访谈记录规则.md", "drive-design-research", "研究团队", "# 访谈记录规则\n\n保留匿名编号。每条结论记录观察依据和待验证假设。"),
    ],
    stars: { carlos: ["drive-design-index"], "stellar-user": ["drive-design-delivery"] },
  },
  "polaris/research": {
    files: [
      folder("drive-lab-batches", "离线评测批次"),
      folder("drive-lab-rules", "评分规则"),
      file("drive-lab-index", "研发沙盒复测说明.md", null, "北辰管理员", "# 研发沙盒复测说明\n\nBATCH-07 回放使用样本集 v2，共 60 条合成对话。带附件的 10 条样本待补测。"),
      file("drive-lab-comparison", "BATCH-07 结果对照.csv", "drive-lab-batches", "研发支持", "运行,样本版本,通过,总计\nLAB-07-A,v2,51,60\nLAB-07-B,v2,54,60\n"),
      file("drive-lab-score", "引用定位评分规则.json", "drive-lab-rules", "研发支持", '{\n  "version": "v2",\n  "criterion": "引用位置与参考答案匹配",\n  "fixtures": 60\n}'),
    ],
    stars: { "polaris-admin": ["drive-lab-index"] },
  },
};
