import type { SkillFile } from "@/lib/api/skills";

export const tableQualityAudit = {
  description: "校验待导入的 CSV，定位缺列、重复主键及字段格式问题，生成带行号的质量巡检报告。",
  instructions: `## 适用场景

在订单出库明细的批量导入前运行质量检查。使用附件中的字段规范，也可以让用户提供同格式的规范。巡检流程只读取输入文件并输出问题清单。

## 工作流程

1. 确认 CSV 为 UTF-8 编码，首行为列名。使用 [订单明细规范](references/order-lines-schema.json) 检查主键、日期和数量约束。
2. 运行以下命令，替换 CSV 路径和字段规范路径。

   \`python3 scripts/validate_table.py assets/examples/order-lines.csv --schema references/order-lines-schema.json\`

3. 遇到重复列名、缺列或无法解析的 CSV 时，提示修正导出后重试。得到问题清单后，按 [错误码说明](references/issue-codes.md) 解释原因。
4. 重复主键同时给出首次出现行和重复行，交给数据负责人确认保留记录。修改完成后建议重新运行检查。

## 交付

按 [巡检模板](assets/quality-report.md) 列出总行数、问题行数和需处理的行号。状态以脚本输出为准，问题数按规则命中统计，同一行可能命中多条规则。`,
  extraFiles: [
    {
      path: "scripts/validate_table.py",
      content: String.raw`"""Audit a UTF-8 CSV against column and compound primary-key rules."""

import argparse
import csv
import json
import re
from collections import Counter
from pathlib import Path

from column_rules import check_value


def audit(input_path, schema):
    columns = schema["columns"]
    key_columns = schema["primary_key"]
    expected_columns = {rule["name"] for rule in columns}
    if not key_columns or not set(key_columns).issubset(expected_columns):
        raise ValueError("The primary key must name configured columns")

    issues = []
    invalid_rows = set()
    first_seen = {}
    rows = 0

    def add_issue(line, code, column=None, first_line=None):
        issue = {"line": line, "code": code}
        if column is not None:
            issue["column"] = column
        if first_line is not None:
            issue["first_line"] = first_line
        issues.append(issue)
        invalid_rows.add(line)

    with input_path.open(encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file, strict=True)
        headers = reader.fieldnames or []
        if len(headers) != len(set(headers)):
            raise ValueError("Duplicate column names in the header")
        missing = expected_columns.difference(headers)
        if missing:
            raise ValueError("Missing columns: " + ", ".join(sorted(missing)))

        for row in reader:
            rows += 1
            line = reader.line_num
            if None in row or any(value is None for value in row.values()):
                add_issue(line, "invalid_row_width")
                continue

            for rule in columns:
                name = rule["name"]
                code = check_value(row[name].strip(), rule)
                if code:
                    add_issue(line, code, column=name)

            key = tuple(row[name].strip() for name in key_columns)
            if all(key):
                first_line = first_seen.setdefault(key, line)
                if first_line != line:
                    add_issue(line, "duplicate_primary_key", first_line=first_line)

    return {
        "status": "needs_revision" if issues else "passed",
        "rows": rows,
        "invalid_rows": len(invalid_rows),
        "issues_by_code": dict(sorted(Counter(issue["code"] for issue in issues).items())),
        "issues": issues,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("--schema", type=Path, required=True)
    args = parser.parse_args()
    try:
        schema = json.loads(args.schema.read_text(encoding="utf-8"))
        report = audit(args.input, schema)
    except (OSError, ValueError, KeyError, TypeError, csv.Error, re.error) as error:
        parser.error(str(error))
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
`,
    },
    {
      path: "scripts/column_rules.py",
      content: String.raw`"""Checks shared by the CSV audit. Values are returned as issue codes only."""

import re
from datetime import date


def check_value(value, rule):
    if not value:
        return "missing_value" if rule.get("required") else None

    if rule.get("type") == "integer":
        if not re.fullmatch(r"[+-]?[0-9]+", value):
            return "invalid_integer"
        if "min" in rule and int(value) < rule["min"]:
            return "below_minimum"

    if rule.get("type") == "date":
        if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
            return "invalid_date"
        try:
            date.fromisoformat(value)
        except ValueError:
            return "invalid_date"

    if "enum" in rule and value not in rule["enum"]:
        return "not_in_enum"
    if "pattern" in rule and not re.fullmatch(rule["pattern"], value):
        return "pattern_mismatch"
    return None
`,
    },
    {
      path: "references/order-lines-schema.json",
      content: `{
  "primary_key": ["line_id"],
  "columns": [
    { "name": "line_id", "required": true, "type": "string", "pattern": "OL-[0-9]{4}" },
    { "name": "sku", "required": true, "type": "string", "pattern": "SKU-[0-9]{4}" },
    { "name": "warehouse", "required": true, "type": "string", "enum": ["SH1", "HZ1", "SZ1"] },
    { "name": "quantity", "required": true, "type": "integer", "min": 0 },
    { "name": "event_date", "required": true, "type": "date" }
  ]
}
`,
    },
    {
      path: "references/issue-codes.md",
      content: `# 数据巡检错误码

| 错误码 | 处理方式 |
| --- | --- |
| invalid_row_width | 核对分隔符、引号及每列是否有占位 |
| missing_value | 补齐必填项 |
| invalid_integer | 核实原值并使用整数格式 |
| below_minimum | 确认数量符合最低值约束 |
| invalid_date | 确认真实日期并采用 YYYY-MM-DD |
| not_in_enum | 对照规范中的允许值 |
| pattern_mismatch | 核对编号前缀和位数 |
| duplicate_primary_key | 核对首次出现行和重复行 |

行号按文件计数，表头为第 1 行。示例文件有 6 行数据，其中第 4、5、7 行共命中 5 个问题。`,
    },
    {
      path: "assets/examples/order-lines.csv",
      content: `line_id,sku,warehouse,quantity,event_date
OL-0001,SKU-0101,SH1,4,2026-11-24
OL-0002,SKU-0102,HZ1,0,2026-11-25
OL-0003,SKU-0103,SZ1,-2,2026-11-25
OL-0004,,SY1,5,2026-11-31
OL-0005,SKU-0105,HZ1,2,2026-11-26
OL-0005,SKU-0105,HZ1,2,2026-11-26
`,
    },
    {
      path: "assets/quality-report.md",
      content: `# CSV 导入质量巡检

- 输入文件 · {{input}}
- 字段规范 · {{schema}}
- 巡检结果 · {{passed_or_needs_revision}}

共检查 {{rows}} 行，其中 {{invalid_rows}} 行需修正。

| 行号 | 字段 | 问题 | 处理建议 |
| ---: | --- | --- | --- |
| {{line}} | {{column}} | {{issue}} | {{next_action}} |

涉及重复主键时附上首次出现行，并注明待确认的处理人。`,
    },
  ] satisfies readonly SkillFile[],
};
