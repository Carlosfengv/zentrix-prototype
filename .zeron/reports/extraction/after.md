# 组件与样式报告

## 统计

范围：50 个文件；识别 216 种组件、480 次代码使用。静态检查：未检查完整（覆盖 0/50 个文件），0 个错误、0 个警告。

## 组件

| 分类 | 种类 / 使用次数 | 使用组件 |
| --- | --- | --- |
| Block | 13 / 14 | AiGatewayOverview、AiGatewaySessionList、ArtifactCard ×2、ChatWorkspace、ContextWindowCompact、MemberDepartment、ModelDetail02、PersonalSettings、ResourceDetailPage、ResourceListItemIcon、ResourceListTable、RuleFlowEditor、UserAccount |
| UI | 111 / 317 | AppShell、AppShellHeader、AppShellMain、AppShellSidebar、ArtifactPanel、Badge ×11、Breadcrumb、BreadcrumbItem ×2、BreadcrumbLink、BreadcrumbList、BreadcrumbPage、BreadcrumbSeparator、Button ×44、Card、CardContent、CardDescription、CardFooter、CardGroup、CardHeader、CardTitle、ChatMessageAttachments、ChatMarkdown、ChatAssistantMessage、ChatDivider、ChatUserMessage、ContextWindowUsage、DataTable ×3、DetailList ×3、DetailListItem ×5、DetailListLabel ×5、DetailListValue ×5、Dialog ×6、DialogContent ×6、DialogDescription ×6、DialogFooter ×5、DialogHeader ×6、DialogTitle ×6、DropdownContent ×6、DropdownLabel ×2、DropdownMenu ×6、DropdownSeparator ×4、Empty、EmptyActions、EmptyDescription、EmptyHeader、EmptyIllustration、EmptyMedia、EmptyTitle、Field、FieldLabel、FileType、InfoItem ×2、InfoItemContent ×2、InfoItemDescription、InfoItemGroup ×2、InfoItemLeading ×2、InfoItemTitle ×2、InfoItemTrailing、InlineNotice、InlineNoticeContent、InputGroup ×2、InputGroupAddon ×2、InputGroupInput ×2、InputMessage、Input ×8、MenuItem ×11、MobileDrawer、ModelSelector、NavItem ×3、NavItemContent ×2、NavItemLabel ×3、NavItemLeading ×2、NavItemTrigger ×3、NavMenu ×3、PageBody、PageContent、PageContentHeader、PageDescription ×12、PageLayout、PageTitle、Popover ×2、PopoverContent ×2、PopoverTitle、PopoverTrigger ×2、Select ×5、SelectContent ×5、SelectItem ×10、SelectTrigger ×5、SidebarIdentityAvatar ×3、SidebarIdentityRow ×2、Sidebar ×2、SidebarContent ×2、SidebarFooter、SidebarHeader ×2、SidebarProvider ×2、SidebarTrigger ×3、Switch、TabItem ×4、TabPanel ×8、Tabs ×3、TabsList ×3、ThinkingIndicator、ThinkingStep、ThinkingStepDetails、ThinkingSteps、ThinkingStepsContent、ThinkingStepsHeader、Toaster、TooltipProvider、TopNav、TopNavNavigation |
| 业务组件 | 80 / 122 | ToolIcon、ModelCard、SearchIcon、TypeIcon、DirectoryMemberDetail、DirectoryOrganization、AgentMessageTrace、GatewayRequestLog、TraceDetail、TraceDrawer、TraceIdentity ×2、PolicyStatus、ShieldAuditDetail、ShieldAuditList、ShieldPolicyDetail、ShieldPolicyList、ChatDemoContextControl、ChatDemoModelControls、ChatDemoResponseContent、Plus、ArrowRight、ArtifactAddMenu、Globe、Plus、WorkspaceDemo、ChatWorkspaceSessionMenu、More、Pin、Conversation、MoreIcon、WorksAgentDetail、WorksSessionPanel、ProductFeatureSidebar、ProductNavigation、ChevronDown ×2、ProductScopeSwitcher ×2、WorkspaceExtensionSettings、ConnectMcpDetail、ConnectModelCatalog、ConnectModelDetail、McpAssets、PersonalSettings ×4、WorkspaceFeaturePage ×2、CloseIcon、NextIcon、PreviousIcon、WorkspaceRecordHeader ×2、PinActionIcon、WorkspaceTabActions ×2、AllTabsIcon、CopyTabIcon ×2、PinTabIcon、RefreshTabIcon、ActionsIcon、CheckIcon、CloseIcon、WorkspaceTabSearch、WorkspaceTitleBar ×6、ZentrixLogo ×7、GatewayOverview、GatewaySessions、ProductOverview、SessionDetail、SessionStatus、WorkspaceHome、WorkspaceProductManagement、WorkspaceRecordDetail ×3、WorkspaceSurface ×17、CheckIcon、CollapsedSidebarTitleLeading、HomeIcon、PlusIcon、WorkspaceTabContents、ZentrixWorkspace、MockScopeProvider ×3、Elevated ×2、IconProvider、PortalContainerProvider、AppProviders、ThemeProvider |
| 第三方 | 12 / 27 | MenuItem ×7、MenuPopup ×2、MenuPortal ×2、MenuPositioner ×2、MenuRoot ×2、MenuTrigger、Separator、QueryClientProvider、Fragment ×2、Provider ×2、MotionConfig、Image ×4 |

## 问题与说明

| 位置 | 问题 | 归属 |
| --- | --- | --- |
| src/features/connect/connect-model-catalog.tsx:60 | 组件 ProviderIcon 的来源待确认 | 未检查 |
| src/features/connect/connect-model-catalog.tsx:146 | 组件 ProviderIcon 的来源待确认 | 未检查 |
| src/features/connect/connect-model-detail.tsx:70 | 组件 Icon 的来源待确认 | 未检查 |
| src/features/eval/workspace-diagnostics.tsx:95 | 组件 icons.search 的来源待确认 | 未检查 |
| src/features/works/components/conversation.tsx:49 | 组件 DropdownTrigger 的来源待确认 | 未检查 |
| src/features/works/components/session-actions.tsx:49 | 组件 DropdownTrigger 的来源待确认 | 未检查 |
| src/features/works/works-agent-detail.tsx:74 | 组件 SessionIcon 的来源待确认 | 未检查 |
| src/features/works/works-agent-detail.tsx:137 | 组件 DropdownTrigger 的来源待确认 | 未检查 |
| src/features/workspace/product-navigation.tsx:144 | 组件 Icon 的来源待确认 | 未检查 |
| src/features/workspace/product-scope-switcher.tsx:31 | 组件 DropdownTrigger 的来源待确认 | 未检查 |

共 19 条问题与待确认项，此处展示前 10 条；其余见 JSON。

组件选择、合理定制与样式变量语义需人工确认；请在交付时补充必要说明。完整来源、位置与检查明细见同名 JSON。次数按代码统计，Block/UI 种类不等于 Registry 条目数。

## 本次交付复核

独立安装、Registry 文件校验、类型检查、应用 ESLint、29 项测试、生产构建与 standalone HTTP 访问均通过。源码不再依赖旧文档站或源仓库路径。业务文件的自动组件统计见 JSON；19 个动态/上下文别名已按来源人工复核，自动 inventory 保留 unchecked。消费者未配置私有 Zeron 样式规则，style lint 为 unchecked；正常 ESLint 与 1440×900 / 390×844 的布局几何检查独立通过。跨产品诊断、密钥和成员创建、暗色与 1200px 导航交互已验证。完整覆盖与保留边界见 docs/verification.json。
