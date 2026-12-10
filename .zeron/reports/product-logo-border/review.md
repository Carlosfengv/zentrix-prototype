# 左侧产品 Logo 描边试用

## 统计

范围为 2 个业务文件：product-navigation.tsx 与 zentrix-workspace.module.css。组件清单保持 20 种、29 次 JSX 使用；没有安装依赖或修改受管理的组件。类型检查、应用 ESLint、36 项现有测试通过。完整来源和使用位置见 [after.json](after.json)，修改前清单见 [before.json](before.json)。

## 组件

- 保留 AppShell、Sidebar、NavMenu、NavItem 的布局、交互和滚动归属。
- ZentrixLogo：仅在左侧产品切换栏的既有 picture 外框增加描边，图形尺寸仍为 32×32px；小于 1280px 时按钮仍为 40×40px。
- 描边使用主题语义色 var(--border)，圆角使用 radius-lg。独立伪元素绘制 1px 边框后缩放至 0.5，避免 Chromium 将亚像素边框取整；不参与布局和指针命中。

## 问题与说明

3050 Web 预览已检查亮色/暗色、1400px/1200px、默认/悬停/选中状态。浏览器断言确认描边最终宽度为 0.5px，Logo 为 32×32px，小屏按钮为 40×40px，点击 Connect 后高亮正确更新。截图位于 output/playwright/product-logo-border-{light,dark}{,-hover,-compact}.png；亮暗截图已人工审阅。

自动清单仍有 1 处动态 Icon 使用未解析，来自 workspaceIcons[page.icon]，与本次描边无关，已人工追踪。消费者未配置私有 Zeron 设计 lint，自动设计 lint 保持 unchecked；应用 ESLint 和实际浏览器检查是独立的通过证据。
