# 组件与样式报告

## 统计

范围：2 个文件；识别 20 种组件、29 次代码使用。静态检查：未检查完整（覆盖 0/2 个文件），0 个错误、0 个警告。

## 组件

| 分类 | 种类 / 使用次数 | 使用组件 |
| --- | --- | --- |
| Block | 1 / 1 | UserAccount |
| UI | 16 / 23 | AppShellSidebar、Badge、NavItem ×2、NavItemContent、NavItemLabel ×2、NavItemLeading、NavItemTrigger ×2、NavMenu ×2、SidebarIdentityAvatar、Sidebar ×2、SidebarContent ×2、SidebarFooter、SidebarHeader ×2、SidebarProvider、SidebarTrigger、TooltipProvider |
| 业务组件 | 2 / 3 | ProductScopeSwitcher、ZentrixLogo ×2 |
| 第三方 | 1 / 2 | Image ×2 |

## 问题与说明

| 位置 | 问题 | 归属 |
| --- | --- | --- |
| src/features/workspace/product-navigation.tsx:144 | 组件 Icon 的来源待确认 | 未检查 |

组件选择、合理定制与样式变量语义需人工确认；请在交付时补充必要说明。完整来源、位置与检查明细见同名 JSON。次数按代码统计，Block/UI 种类不等于 Registry 条目数。
