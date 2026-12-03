import type { McpResource } from "@/lib/api/mcp";

type McpOverview = NonNullable<McpResource["overview"]>;

export const mockMcpOverviews: Readonly<Record<string, McpOverview>> = {
  "feishu-suite": {
    summary: "在飞书中检索云文档、知识空间和多维表格。",
    markdown: `飞书 MCP 为智能体提供访问工作区资料的工具，适合查找工作手册、整理会议内容和维护项目进度表。

- 按关键词查找已授权的云文档，读取正文与评论，也可创建或更新文档。 [飞书远程 MCP 工具清单](https://open.feishu.cn/document/mcp_open_tools/supported-tools?lang=zh-CN)
- 浏览知识空间中的文档，接入多维表格工具后可读取和更新结构化记录。 [飞书 OpenAPI MCP 项目](https://github.com/larksuite/lark-openapi-mcp/blob/main/README_ZH.md)`,
  },
  "tencent-docs": {
    summary: "创建腾讯文档、幻灯片并维护智能表格。",
    markdown: `腾讯文档 MCP 连接腾讯文档开放平台，适合把智能体生成的报告和台账放进团队可协作的文档。

- 用 Markdown 生成文档或幻灯片，并放到指定的文档目录。
- 读取和维护智能表格的工作表、视图、字段与记录，用于处理项目台账和收集表。

支持的操作见 [腾讯文档团队的 MCP 文档](https://developer.cloud.tencent.cn/mcp/server/11803)。`,
  },
  "wechat-work": {
    summary: "通过企业微信开放接口发送应用通知，并读取获授权的客户资料。",
    markdown: `该连接器面向企业微信自建应用，适合将任务结果通知给内部成员，或在客服流程中查询已授权的客户信息。

- 向应用可见范围内的成员发送文本、图文或卡片消息。 [发送应用消息](https://developer.work.weixin.qq.com/document/path/90236)
- 查询企业客户及负责跟进的成员，范围由客户联系权限配置决定。 [客户联系 API](https://developer.work.weixin.qq.com/document/path/92109)`,
  },
  slack: {
    summary: "查找 Slack 消息、文件和频道，并发送消息或维护 Canvas。",
    markdown: `Slack MCP 可帮助智能体回顾工作区里的讨论，定位决策来源，并将已有上下文同步给团队。

- 按关键词、成员或日期检索消息与文件，读取频道历史和线程回复。
- 向获授权的会话发送消息，并创建、读取或更新 Slack Canvas。

工具与授权范围见 [Slack MCP 开发文档](https://docs.slack.dev/ai/slack-mcp-server)。`,
  },
  notion: {
    summary: "检索 Notion 知识库并维护页面、数据库和任务记录。",
    markdown: `Notion MCP 连接已授权的工作区，可把规范、项目说明和会议记录作为问答与写作的资料来源。

- 搜索工作区页面并读取正文，将出处带回问答结果。
- 创建或编辑页面，整理数据库和任务记录，例如补充会议纪要或更新项目追踪表。

使用场景见 [Notion MCP 官方文档](https://developers.notion.com/guides/mcp/overview)。`,
  },
  zoom: {
    summary: "查询和安排 Zoom 会议，并读取获授权的会后资料。",
    markdown: `Zoom 按 Meetings、Chat 等产品提供 MCP 服务。会议连接适合安排会议和汇总会后行动项。

- 查找现有会议，创建或更新单次与周期会议。
- 获取会议关联的摘要、转录文本或录制资料，以账号权限和实际生成的资料为准。

会议工具见 [Zoom Meetings MCP 文档](https://godevelopers.zoom.us/docs/mcp/zoom-meetings-mcp-server/)。`,
  },
  confluence: {
    summary: "检索 Confluence 空间、项目文档和团队知识库。",
    markdown: `Atlassian 的 MCP 服务可读取用户有权访问的 Confluence 内容，适合定位项目规范、运行手册和历史决策。

- 查找空间和页面，读取指定页面、博客或实时文档的内容。
- 查看页面评论和版本记录，核对规范变更及讨论出处。

工具范围见 [Atlassian Confluence 工具清单](https://support.atlassian.com/atlassian-ai-gateway/docs/supported-tools/)。`,
  },
  "web-access": {
    summary: "通过浏览器读取网页、填写表单和检查交互流程。",
    markdown: `Web Access 面向浏览器自动化，参考 Playwright MCP 的交互方式，让智能体根据页面的可访问性结构定位内容和控件。

- 访问网页、查看页面结构、读取可见内容，并在标签页之间切换。
- 执行点击、输入和表单交互，必要时保留截图用于核对页面状态。

能力参考 [Playwright MCP 官方文档](https://playwright.dev/mcp/introduction)。`,
  },
  gitlab: {
    summary: "查看 GitLab 仓库、合并请求、工作事项和 CI/CD 流水线。",
    markdown: `GitLab MCP 按工具集连接项目研发流程。账号能使用的具体工具取决于项目权限和已启用的工具集。

- 浏览仓库文件、提交和版本，读取合并请求的变更与评审信息。
- 查找工作事项、查看流水线和任务产物，并在授权时创建或更新工作事项。

工具集见 [GitLab MCP 工具文档](https://docs.gitlab.com/user/model_context_protocol/mcp_server_tools/)。`,
  },
  github: {
    summary: "检索 GitHub 仓库和代码，查看 Issue、拉取请求及评审。",
    markdown: `GitHub 官方 MCP 服务把仓库内容和协作记录提供给智能体，适合排查项目背景和准备代码评审。

- 查找仓库和代码，读取文件、提交或分支信息。
- 查询 Issue 和拉取请求的状态及讨论。启用写入工具时，可以维护 Issue 或提交拉取请求评论。

工具集与只读模式见 [GitHub MCP Server 官方仓库](https://github.com/github/github-mcp-server)。`,
  },
  jira: {
    summary: "在 Jira 中查询和维护研发任务、缺陷与迭代事项。",
    markdown: `Atlassian 的 MCP 服务可把 Jira 工作事项用于项目追踪、缺陷整理和进度汇报，操作遵循 Jira 账号权限。

- 使用 JQL 按项目、负责人或状态筛选工作事项，并读取详情和评论。
- 在具备写入授权时创建或修改工作事项、添加评论或推进工作流状态。

工具范围见 [Atlassian Jira 工具清单](https://support.atlassian.com/atlassian-ai-gateway/docs/supported-tools/)。`,
  },
  linear: {
    summary: "在 Linear 中查找和维护 Issue、项目和评论。",
    markdown: `Linear 的远程 MCP 服务可用于跟踪产品与工程任务，结合现有项目资料汇总进度、识别阻塞或整理待办。

- 搜索 Issue 和项目，读取任务状态、说明和协作记录。
- 按授权创建或更新 Issue、项目和评论，将梳理出的任务写回 Linear。

连接方式与能力说明见 [Linear MCP 官方文档](https://linear.app/docs/mcp)。`,
  },
  "google-cloud": {
    summary: "通过 Google Cloud 的服务级 MCP 访问云日志、数据仓库等资源。",
    markdown: `Google Cloud 为不同产品提供独立的远程 MCP 服务。可用工具由所选服务、项目配置和 IAM 权限决定。

- 使用 Cloud Logging MCP 查询项目日志，按资源、时间或日志字段定位运行问题。 [Cloud Logging MCP](https://docs.cloud.google.com/logging/docs/use-logging-mcp)
- 使用 BigQuery 等服务的 MCP 查询相关数据资源。 [Google Cloud MCP 支持的产品](https://docs.cloud.google.com/mcp/supported-products)`,
  },
  figma: {
    summary: "读取 Figma 设计上下文、画面截图和设计变量。",
    markdown: `Figma MCP 可以把设计稿节点提供给智能体，用于理解页面布局、组件层级及实现所需的样式信息。

- 按设计链接或桌面端选区获取节点的结构与设计上下文。
- 获取选中设计的截图，查看设计中使用的变量、样式和组件映射。

可用工具见 [Figma MCP 工具与提示词文档](https://developers.figma.com/docs/figma-mcp-server/tools-and-prompts/)。`,
  },
  canva: {
    summary: "搜索、生成、编辑和导出 Canva 设计。",
    markdown: `Canva MCP 可从简报生成可继续编辑的设计，也可以基于团队现有文件制作演示文稿、社媒图片和营销素材。

- 搜索已有设计和素材，读取设计元数据或创建新设计。
- 编辑现有设计，并按设计类型和账号方案导出支持的格式。

工具和方案限制见 [Canva MCP 工具文档](https://www.canva.dev/docs/apps/mcp/tools/)。`,
  },
  "word-generator": {
    summary: "将报告、纪要或模板内容生成可编辑的 Word 文档。",
    markdown: `该连接器面向工作报告、会议纪要和交付说明的 Word 文档生成，文档结构参照 Office Open XML。

- 按段落、标题和表格组织内容，并应用文档样式。
- 生成可在 Microsoft Word 中继续编辑的 .docx 文件，便于审阅和交付。

文档结构参考 [Microsoft Word Open XML 文档](https://learn.microsoft.com/en-us/office/open-xml/word/overview)。`,
  },
  "google-slides": {
    summary: "读取 Google Slides 演示文稿，并批量更新幻灯片内容。",
    markdown: `Google Slides MCP 适合检查已有演示文稿、提取素材，或把更新批量应用到团队的幻灯片。

- 读取整份演示文稿、单张幻灯片的结构或页面缩略图。
- 批量修改可编辑演示文稿中的文字、元素及页面布局。

工具范围见 [Google Workspace MCP 工具文档](https://developers.google.com/workspace/guides/mcp-server-tools#slides-toolsets)。`,
  },
  dropbox: {
    summary: "通过 Dropbox Dash 检索已连接来源中的文件和文档。",
    markdown: `Dropbox Dash 的远程 MCP 服务用于在企业已连接的内容来源中查找资料，适合定位交付文件和团队参考文档。

- 按关键词、文件类型或来源筛选搜索结果。
- 获取命中文档的元数据，并在支持时提取文本内容用于整理或问答。

工具范围见 [Dropbox Dash 远程 MCP 文档](https://help.dropbox.com/integrations/set-up-MCP-server)。`,
  },
  salesforce: {
    summary: "通过 Salesforce 托管 MCP 读取客户、联系人和商机记录。",
    markdown: `Salesforce 的托管 MCP 服务可以把 CRM 记录提供给智能体，用于了解客户背景、查看商机进展和整理销售简报。

- 查询 Salesforce 对象的结构和字段，并读取客户、联系人、商机等记录。
- 使用 SOQL 查询或 Salesforce 搜索在授权数据范围内筛选记录。

查询工具见 [Salesforce SObject 读取服务文档](https://developer.salesforce.com/docs/platform/hosted-mcp-servers/guide/sobject-reads.html)。`,
  },
  hubspot: {
    summary: "查询 HubSpot CRM 记录、销售活动和客户跟进情况。",
    markdown: `HubSpot 的远程 MCP 服务连接 CRM 与活动数据，适合准备客户沟通、回顾跟进记录和汇总销售管道。

- 搜索联系人、公司、交易与工单，读取获授权的通话、邮件和任务记录。
- 在支持且获授权的对象上创建或更新记录，例如补充交易备注和跟进任务。

对象、权限与操作范围见 [HubSpot MCP 开发文档](https://developers.hubspot.com/docs/apps/developer-platform/build-apps/integrate-with-the-remote-hubspot-mcp-server)。`,
  },
  shopify: {
    summary: "通过 Shopify 管理端 MCP 查询和维护商店数据。",
    markdown: `Shopify MCP 将获授权的 GraphQL Admin API 能力提供给商家的智能体，适合核对商品、订单和库存情况。

- 查询商店的商品、库存、订单及客户记录，并按需整理经营摘要。
- 在商家授权的范围内更新商品和运营数据，具体操作取决于店铺访问权限。

管理端能力见 [Shopify MCP 官方文档](https://shopify.dev/docs/api/shopify-mcp)。`,
  },
  stripe: {
    summary: "查询 Stripe 客户、发票和付款记录，检索 Stripe 文档。",
    markdown: `Stripe 官方 MCP 服务连接 Stripe API 和知识库，适合核对交易背景、汇总开票信息和了解集成方式。

- 在获授权的 Stripe 账户中查找客户、发票与付款对象。
- 根据已授予的 API 权限使用创建付款链接等工具，并检索 Stripe 文档与支持文章。

连接方式和 API 权限见 [Stripe MCP 官方文档](https://docs.stripe.com/mcp)。`,
  },
  "dynamics-sales": {
    summary: "在 Dynamics 365 Sales 中查看销售线索、商机和客户背景。",
    markdown: `Dynamics 365 Sales MCP 提供面向销售工作流的工具，适合回顾商机进展和准备客户沟通。

- 获取商机摘要和近期活动，帮助销售人员了解当前阶段与后续跟进事项。
- 需要直接查询、创建或更新 Dataverse 的业务记录时，可以按授权连接 Dataverse MCP。

工具与 Dataverse 的关系见 [Dynamics 365 Sales MCP 官方说明](https://learn.microsoft.com/en-us/dynamics365/sales/model-context-protocol-sales-overview)。`,
  },
  "stellar.service-desk": {
    summary: "按队列导出脱敏工单并核对待跟进事项。",
    markdown: `客服服务台是平台工程工作空间的样例 MCP 服务，用于演示工单周报、积压分析和分派核对。

- 按客服队列与日期导出脱敏工单，可将统计期开始时尚未关闭的工单纳入样本。
- 查询指定工单的优先级、负责队列和当前分派，也可添加内部备注。`,
  },
  "stellar.warehouse-inspector": {
    summary: "读取数仓分区统计与脱敏样本，用于质量巡检。",
    markdown: `数据仓库巡检是平台工程工作空间的样例 MCP 服务，提供只读的分区统计和数据抽样。

- 查看指定分区的行数、最近更新时间和数据版本。
- 按固定种子抽取脱敏样本，用于检查字段缺失、重复记录和主键完整性。`,
  },
  "polaris.lab-notebook": {
    summary: "查询实验批次、对照结果与复测记录。",
    markdown: `实验记录簿是研发沙盒工作空间的样例 MCP 服务，用于整理实验条件和复测证据。

- 查看指定实验批次的样本量、对照组配置和记录版本。
- 列出批次的复测记录及覆盖条件，标出需要人工复核的项目。`,
  },
};
