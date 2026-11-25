# 二级导航图标主题修复

## 统计

修改 4 个应用源文件，新增 1 个主题行为测试文件。自动组件清单覆盖 4 个源文件，识别 1 种外部组件（ThemeContext.Provider）、1 次 JSX 使用；未引入或修改受管理的 Zeron 组件。完整来源清单见 [after.json](after.json)，原始基线见 [before.json](before.json)。

类型检查、应用 ESLint、36 项测试和生产构建通过。开发与生产浏览器各验证 6 种系统/应用主题组合、2 次系统主题即时切换；没有运行时错误。亮色和暗色侧栏截图已人工检查。生产浏览器结果与截图位于 `output/playwright/sidebar-icon-theme-production/`。

## 组件

- 现有宿主：AppShell、产品侧栏和跨产品 Tabs，保持布局归属。
- 页面类型：现有工作台的小范围主题修复，无新增页面。
- Block：无需新增；沿用已安装的 Sidebar、NavMenu、NavItem 图标插槽。
- 布局与滚动：保留 AppShellMain 下 PageContent 的功能侧栏及原内容滚动归属。
- 应用图标适配器：继续使用原 SVG 作为 alpha mask，颜色继承 currentColor，保留 Bulk 透明层次和尺寸；不再对深蓝 SVG 执行反色。
- ThemeProvider 与首屏脚本：将 system 解析为统一的 light/dark 根类；系统变化时同步，持久化值仍保留 system。

## 问题与说明

根因：消费者的默认静态亮色 token 与基于系统偏好的图标反色媒体规则不一致；系统暗色且应用选择 system 时出现亮背景、浅米色图标。现已统一主题来源并删除图标反色规则。

消费者未配置私有 Zeron 样式规则，自动设计 lint 仍为 unchecked；应用 ESLint、组件边界人工审查和浏览器视觉检查分别通过。本次没有改变产品 Logo、导航行为、页面结构或数据服务。
