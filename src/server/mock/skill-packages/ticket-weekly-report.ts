import type { SkillFile } from "@/lib/api/skills";

export const ticketWeeklyReport = {
  description: "从工单 CSV 统计周内新增、解决和期末积压，生成带队列明细与待跟进项的客服周报。",
  instructions: `## 适用场景

客服运营拿到工单导出后，可用此技能核对周度变化、定位积压队列，并准备团队周会材料。

## 输入要求

- 确认报告周的周一日期和工单系统采用的时区。导出中的日期须已转换为该时区的本地日期。
- 导出需覆盖报告周开始时未关闭的工单，以及周内新建和关闭的工单。只按创建日期筛选本周会低估积压。
- 需要字段 \`ticket_id\`、\`created_date\`、\`closed_date\`、\`queue\` 和 \`priority\`。字段约定见 [指标口径](references/metric-definitions.md)。

## 工作流程

1. 用下面的命令生成统计 JSON。将示例路径和起始日期换成实际值。

   \`python3 scripts/summarize_tickets.py assets/examples/tickets.csv --week-start 2026-11-23\`

2. 若脚本发现字段缺失、日期出错或重复编号的记录互相冲突，指出行号，确认修正后的数据再生成周报。
3. 确认期末积压等于期初积压加新增减解决。按各队列的积压量找出需要跟进的队列。
4. 按 [周报模板](assets/weekly-report.md) 写汇总。期末仍未关闭的 P1 工单逐一列编号，缺失的负责人标记为待确认。

## 交付

输出 Markdown 周报，注明统计区间、时区、输入文件名及覆盖情况。原因和行动项以工单备注或用户补充的信息为依据。`,
  extraFiles: [
    {
      path: "scripts/summarize_tickets.py",
      content: String.raw`"""Summarize a support ticket export over one Monday-to-Monday window."""

import argparse
import csv
import json
from datetime import date, timedelta
from pathlib import Path

FIELDS = ("ticket_id", "created_date", "closed_date", "queue", "priority")


def read_tickets(path):
    tickets = {}
    with path.open(encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file, strict=True)
        if not set(FIELDS).issubset(reader.fieldnames or ()):
            raise ValueError("Missing required columns: " + ", ".join(FIELDS))

        for row in reader:
            try:
                if None in row or any(row[key] is None for key in FIELDS):
                    raise ValueError("Record does not match the CSV header")
                ticket_id, created_raw, closed_raw, queue, priority = (row[key].strip() for key in FIELDS)
                created = date.fromisoformat(created_raw)
                closed = date.fromisoformat(closed_raw) if closed_raw else None
                if not ticket_id or not queue or priority not in {"P1", "P2", "P3", "P4"}:
                    raise ValueError("Ticket ID, queue and a priority from P1 to P4 are required")
                if closed and closed < created:
                    raise ValueError("Closure date precedes creation date")
                ticket = (created, closed, queue, priority)
                if ticket_id in tickets and tickets[ticket_id] != ticket:
                    raise ValueError(f"Conflicting records for {ticket_id}")
            except ValueError as error:
                raise ValueError(f"CSV line {reader.line_num}: {error}") from error
            tickets[ticket_id] = ticket
    return tickets


def summarize(tickets, start):
    end = start + timedelta(days=7)
    totals = dict(opening_backlog=0, opened=0, resolved=0, closing_backlog=0)
    queues = {}
    outstanding_p1 = []

    for ticket_id, (created, closed, queue, priority) in tickets.items():
        counts = {
            "opening_backlog": created < start and (closed is None or closed >= start),
            "opened": start <= created < end,
            "resolved": closed is not None and start <= closed < end,
            "closing_backlog": created < end and (closed is None or closed >= end),
        }
        if not any(counts.values()):
            continue
        queue_totals = queues.setdefault(queue, dict.fromkeys(totals, 0))
        for metric, matched in counts.items():
            totals[metric] += int(matched)
            queue_totals[metric] += int(matched)
        if counts["closing_backlog"] and priority == "P1":
            outstanding_p1.append({"ticket_id": ticket_id, "queue": queue})

    return {
        "week_start": start.isoformat(),
        "week_end_exclusive": end.isoformat(),
        "totals": totals,
        "by_queue": dict(sorted(queues.items())),
        "outstanding_p1": sorted(outstanding_p1, key=lambda item: item["ticket_id"]),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tickets", type=Path)
    parser.add_argument("--week-start", type=date.fromisoformat, required=True)
    args = parser.parse_args()
    if args.week_start.weekday() != 0:
        parser.error("--week-start must be a Monday")
    try:
        report = summarize(read_tickets(args.tickets), args.week_start)
    except (OSError, ValueError, csv.Error) as error:
        parser.error(str(error))
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
`,
    },
    {
      path: "references/metric-definitions.md",
      content: `# 工单周报指标口径

统计区间从报告周周一开始，到下一周周一之前结束。日期使用工单系统配置的业务时区。

| 指标 | 计数规则 |
| --- | --- |
| 期初积压 | 周一之前创建，且到周一时尚未关闭 |
| 本周新增 | 创建日期位于统计区间内 |
| 本周解决 | 关闭日期位于统计区间内，包括历史工单 |
| 期末积压 | 区间结束前创建，且到下一周周一时尚未关闭 |

每个工单编号只计一次。内容完全一致的重复行合并。同一编号出现不同创建日期、关闭日期、队列或优先级时，回到工单系统核对。关闭日期留空表示导出时未关闭，队列按导出记录中的归属统计。

导出需要包含历史积压。示例区间为 2026-11-23 至 2026-11-29，预期为期初 2、周内新增 6、解决 4、期末 4。`,
    },
    {
      path: "assets/examples/tickets.csv",
      content: `ticket_id,created_date,closed_date,queue,priority
SUP-0081,2026-11-15,2026-11-24,接入咨询,P2
SUP-0082,2026-11-21,,计费与额度,P2
SUP-0083,2026-11-23,2026-11-23,接入咨询,P2
SUP-0084,2026-11-24,2026-11-26,计费与额度,P3
SUP-0085,2026-11-24,,服务稳定性,P1
SUP-0086,2026-11-26,2026-11-29,服务稳定性,P2
SUP-0087,2026-11-27,2026-11-30,接入咨询,P3
SUP-0088,2026-11-29,,计费与额度,P3
SUP-0089,2026-11-30,,服务稳定性,P2
`,
    },
    {
      path: "assets/weekly-report.md",
      content: `# 客服工单周报

- 统计区间 · {{start}} 至 {{end_inclusive}}
- 业务时区 · {{timezone}}
- 数据来源 · {{export_name}}

## 本周概况

期初积压 {{opening_backlog}}，本周新增 {{opened}}，本周解决 {{resolved}}，期末积压 {{closing_backlog}}。

## 队列明细

| 队列 | 期初积压 | 新增 | 解决 | 期末积压 |
| --- | ---: | ---: | ---: | ---: |
| {{queue}} | {{opening_backlog}} | {{opened}} | {{resolved}} | {{closing_backlog}} |

## 待跟进 P1

- {{ticket_id}} · {{queue}} · {{owner_or_pending}} · {{next_action}}

## 数据说明

{{export_coverage_and_known_gaps}}`,
    },
  ] satisfies readonly SkillFile[],
};
