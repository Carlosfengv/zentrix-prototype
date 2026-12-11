# Zentrix Prototype

独立的 Next.js 产品原型。沿用 Zentrix 多产品、多标签工作台和 Zeron 组件，Mock HTTP API 与页面在同一个 Node 服务中运行，数据保存在 SQLite。

## 启动

需要 Node.js 22.13+ 和 pnpm 10.12.4。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

使用邮箱和密码登录工作台。预置邮箱为 `carlos@zentrix.dev`、`admin@stellar.example`、`admin@polaris.example` 和 `member@stellar.example`。本地首次打开登录页会生成这些账号共用的演示密码，保存在 `.data/prototype.sqlite.login-password`。自定义数据库时，密码文件位于数据库路径旁，后缀为 `.login-password`。[工作台登录](http://localhost:3050/login)

公开测试站的登录页右下角有「Mock」。选择预置角色后，表单会填入该账号的邮箱和演示密码，点击「登录」即可进入工作台。本地可用 `MOCK_LOGIN_PREFILL=1 pnpm dev` 或 `MOCK_LOGIN_PREFILL=1 pnpm start` 体验填表，服务绑定 `127.0.0.1`。表单下方的 OAuth、钉钉和 GitHub 为暂未接入的登录选项。

登录后可从左下角账号菜单或右下角「Mock」切换账号。SaaS 演示中，超级管理员可从「Mock」开启全产品试用，然后进入 Directory。原入口 `/zentrix-workspace` 会跳转到 `/workspace`。

- SaaS：[http://localhost:3050/workspace](http://localhost:3050/workspace)
- 私有化：[http://localhost:3050/workspace?deployment=private](http://localhost:3050/workspace?deployment=private)
- Mock API：`http://localhost:3050/api/v1`

Hugeicons Rounded Bulk 是已授权的可选依赖。新机器使用自己的 Hugeicons npm 凭据安装；`.npmrc.example` 给出了环境变量方式，项目不包含付费 Key。当前机器已安装官方 Rounded Bulk 图标包；缺少授权包时，构建沿用源项目的官方免费图标回退。

## 构建和检查

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm start
pnpm verify:independence
```

`pnpm build` 生成带静态素材的 `.next/standalone`。`pnpm start` 默认使用端口 3050；例如 `PORT=3060 pnpm start` 可更换端口。开发构建按端口写入 `.next-dev/<端口>`，生产构建使用 `.next`。

本地默认数据库为项目根目录的 `.data/prototype.sqlite`。`MOCK_DATABASE_PATH` 可指定其他文件。开发和 `pnpm start` 使用同一路径，重启服务不会重新覆盖已有数据。

Vercel 部署默认使用 `/tmp/zentrix-prototype.sqlite` 运行演示。相对的 `MOCK_DATABASE_PATH` 从临时目录解析，绝对路径直接使用。每个函数实例独立初始化示例数据，实例回收后演示改动会重置。

本原型的 Vercel 测试站默认开启公开演示，持有链接的访客可以体验全部启用的预置角色。可用 `MOCK_PUBLIC_DEMO=0` 显式关闭公开登录，或用 `MOCK_PUBLIC_DEMO=1` 在本地复现测试站流程。托管部署设置 `MOCK_LOGIN_PASSWORD` 后，选择账号仅填入邮箱，登录需要输入配置的密码。Vercel 每次构建都会为服务端生成会话签名密钥，供同一部署的所有实例使用。设置固定的 `MOCK_SESSION_SECRET` 可在重新部署后保留有效会话。本地默认密钥保存在 SQLite。设置 `MOCK_AUTH_ENABLED=0` 可关闭 Mock 登录和 API。

运行服务后，恢复初始演示数据：

```sh
pnpm mock:reset
```

重置后刷新浏览器。该命令会清除原型中的新增会话、成员、密钥、策略变更和试用设置。

## 目录

- `src/features/workspace`：工作台外壳、Tabs、产品导航、租户/Workspace 切换、设置适配。
- `src/features/{works,connect,eval,shield,directory}`：产品页面、对话和诊断。
- `src/components/{ui,blocks}`、安装清单内的 `src/lib`/`src/hooks`：通过冻结 Registry 安装的 Zeron 依赖。
- `src/lib/api`：请求、错误、缓存与数据范围。
- `src/server/services`：权限校验、产品开通规则、业务操作、流式回复。
- `src/server/repositories`：SQLite 数据访问。
- `src/server/mock/seed.json`：当前原型的初始数据。
- `.zeron/registry`：本地冻结的 Zeron Registry 快照。
- `.zeron/source-manifest.json`：业务文件来源及迁移前哈希。

源码和运行时均不依赖旧 `zeron-ui` 目录、文档站、相对 `file:../` 包或源仓库符号链接。

## Mock API

普通接口返回 `{ data, requestId }`；失败返回 `{ error: { code, message }, requestId }`。会话回复使用 NDJSON 流。

除登录和退出外，接口要求有效会话 Cookie。业务请求按 `tenantId`、`workspaceId` 和 `deployment` 校验数据范围和产品开通状态。省略范围时使用登录账号的默认范围，部署模式默认是 `saas`。Directory 按租户存取，个人资料和偏好按账号存取。

| 接口 | 方法 | 用途 |
| --- | --- | --- |
| `/api/v1/auth/login`、`/auth/logout` | POST | 从预置账号建立会话，或退出当前会话 |
| `/api/v1/auth/mock-credentials` | POST | 公开演示或本地预填开启时，为同源请求返回选中账号的演示凭据 |
| `/api/v1/auth/switch` | POST | 已登录后，通过 Mock 调试功能更换演示账号 |
| `/api/v1/bootstrap` | GET | 当前账号、授权范围、开通和试用状态 |
| `/api/v1/products/trials` | PATCH | SaaS 产品试用状态 |
| `/api/v1/extensions` | GET / PATCH | 插件开关 |
| `/api/v1/connect/models` | GET | 模型列表与详情 |
| `/api/v1/connect/mcp` | GET / POST / PATCH / DELETE | MCP 资源与可编辑属性 |
| `/api/v1/connect/model-services` | GET / POST / PATCH / DELETE | 模型服务 |
| `/api/v1/connect/api-keys` | GET / POST / PATCH / DELETE | API 密钥 |
| `/api/v1/connect/credentials` | GET / POST / PATCH / DELETE | 凭证 |
| `/api/v1/works/sessions` | GET / POST / PATCH / DELETE | 会话和消息 |
| `/api/v1/works/sessions/:id/runs` | POST | 模拟流式回复；取消保留部分回复 |
| `/api/v1/connect/requests`、`/eval/requests` | GET | 请求日志 |
| `/api/v1/connect/traces/:id`、`/eval/traces/:id` | GET | Trace 详情 |
| `/api/v1/shield/policies`、`/shield/audits` | GET / POST / PATCH / DELETE（审计只读） | 护栏与审计 |
| `/api/v1/directory/members`、`/directory/departments` | GET / POST / PATCH / DELETE | 成员与组织 |
| `/api/v1/account/preferences` | GET / PATCH | 个人偏好 |
| `/api/v1/mock/reset` | POST | 超级管理员恢复当前数据库的初始数据 |

集合路径追加 `/:id` 可读取或修改单条记录。支持 `q`、`provider`、`category`、`status` 筛选。模型接口可用 `scenario=empty`、`scenario=error`、`scenario=slow` 验证数据状态；写接口可用 `scenario=readonly` 验证权限失败。

Works 回复、请求日志与 Trace 使用相同的关联 ID。完成或停止回复后，服务端保存消息、请求和链路。

试用通过 `PATCH /api/v1/products/trials` 提交 `{ product }`，插件通过 `PATCH /api/v1/extensions` 提交 `{ id, enabled }`。每次只修改对应的设置项，原有整份配置的请求格式也可继续使用。

MCP 列表、详情和发布是业务适配示例。[`src/lib/api/mcp.ts`](src/lib/api/mcp.ts) 定义请求和数据校验，[`use-mcp-resource.ts`](src/features/connect/use-mcp-resource.ts) 管理按 Workspace 隔离的查询与保存。页面通过 Zeron 的 `ResourceListTable`、`ResourceDetailPage` 和公开回调接入工作台。发布成功后同步详情与列表缓存，失败时恢复已确认状态。标签刷新会重新读取对应数据，并保留当前筛选。

这是模拟身份与业务服务，用于产品原型；没有连接真实模型、真实 API 密钥或正式身份提供商。

## 保留的交互和范围

保留跨产品标签、固定/复制/刷新/关闭、拖拽排序、标签搜索与嵌套 More 菜单、详情当前页打开和右键新标签、筛选与滚动位置在切换时的保留、1280px 响应式导航，以及亮/暗主题和对应 Logo。

原来显示“此功能尚未接入 Web 预览”的入口继续保留该状态。分析图表和部分历史观测页面仍使用原有预设样本；新增会话、回复、资源设置和管理操作走 Mock API。标签集合本身仍是浏览器页面会话内状态，整页刷新后回到启动台，服务端业务数据保持。

## 组件维护

组件和主题来自 Zeron UI GitHub 的固定提交。冻结快照保留了原型依赖的部分嵌入、列表导航和本地化接口。提交与保留项见 [来源清单](.zeron/source-manifest.json)。通过组件 API 和业务适配调整页面。

详情字段和表格单元格用 `@/lib/display-value` 的 `displayValue(value)` 显示空值。日期、金额等格式化函数在缺值分支返回 `EMPTY_VALUE`，支持 `labels.unavailable` 的区块可直接传入该常量。占位符只用于展示。此工具随本地 Zeron 的 `utils` 快照安装，升级快照时运行 `pnpm test` 检查详情与表格的实际输出。

```sh
pnpm ui:doctor
```

该命令临时启动本项目内的冻结 Registry，使用项目内打包的 CLI 校验安装文件，然后关闭 Registry。升级时，先从目标提交更新冻结快照，再用 `pnpm ui:registry` 启动快照服务，并通过 CLI 的 `--dry-run` 审阅安装计划。业务服务使用端口 3050。

应用代码执行 ESLint；安装清单内的第三方组件通过来源/文件校验、类型检查、构建和浏览器检查验证。

验证覆盖和保留边界见 [验证记录](docs/VERIFICATION.md)。
