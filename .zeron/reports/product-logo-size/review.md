# 产品栏 Logo 放大

## 统计

修改 1 个业务文件 product-navigation.tsx 的 2 处参数：Logo size 从 32 调整为 40，小屏按钮 padding 从 4px 调整为 0。组件清单保持 20 种、29 次 JSX 使用。未修改受管理组件。明细见 [after.json](after.json)，基线见 [before.json](before.json)。

## 组件

- 沿用 ProductNavigation 的 AppShellSidebar、Sidebar、NavMenu、NavItem 布局与行为，无新增 Block 或滚动容器。
- ZentrixLogo 使用现有公开 size 参数设置 40×40px，与顶部品牌 Logo 一致；继续使用原 0.5px 描边。
- 小于 1280px 时产品按钮仍为 40×40px，移除内部 padding 以容纳放大的 Logo。

## 问题与说明

3050 浏览器验证亮/暗主题与 1400px/1200px 共 4 个组合：顶部品牌及所有产品 Logo 均为 40×40px，图形未溢出按钮，描边最终宽度为 0.5px；小屏按钮仍为 40×40px。悬停后点击 Connect，高亮正常更新。亮色宽屏、暗色小屏截图已人工审阅；截图位于 output/playwright/product-logo-size-{light,dark}-{1400,1200}.png。

应用 ESLint、36 项测试、生产构建通过；类型检查单独在构建结束后运行。自动清单的 1 处动态 Icon 来自未改变的 workspaceIcons[page.icon]，已人工追踪。消费者未安装私有 Zeron 设计 lint，该检查保持 unchecked。
