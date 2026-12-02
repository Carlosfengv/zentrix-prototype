"use client";

import { memo, type ReactNode } from "react";
import Image from "next/image";
import { UserAccount } from "@/components/blocks/user-account-01";
import { AppShellSidebar } from "@/components/ui/app-shell";
import { Badge } from "@/components/ui/badge";
import { NavItem, NavItemContent, NavItemLabel, NavItemLeading, NavItemTrigger } from "@/components/ui/nav-item";
import { NavMenu } from "@/components/ui/nav-menu";
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { SidebarIdentityAvatar } from "@/components/ui/sidebar-identity-row";
import { useIcons } from "@/lib/icon-context";
import { useThemeContext } from "@/providers/theme";
import { isTheme, themeOptions } from "@/providers/theme-preferences";
import { cn } from "@/lib/utils";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ProductScopeSwitcher, type ProductScopeSwitcherProps } from "./product-scope-switcher";
import { workspaceIcons } from "./workspace-icons";
import { accessibleProductSections, workspaceProducts, type WorkspaceArea, type WorkspacePage } from "./workspace-products";
import type { MockAccount, WorkspaceAccess } from "./workspace-scope";
import { ZentrixLogo } from "./zentrix-logo";
import styles from "./zentrix-workspace.module.css";

export type ProductSidebarSlotRenderer = (context: {
  onNavigate: () => void;
}) => ReactNode;

export const ProductNavigation = memo(function ProductNavigation({ account, activeProduct, products, onHomeOpen, onProductChange, onSettingsOpen, onUsageOpen, onSwitchAccount, onSignOut }: {
  account: MockAccount;
  activeProduct: WorkspaceArea | null;
  products: readonly WorkspaceArea[];
  onHomeOpen: () => void;
  onProductChange: (product: WorkspaceArea) => void;
  onSettingsOpen: () => void;
  onUsageOpen: () => void;
  onSwitchAccount: () => void;
  onSignOut: () => Promise<void>;
}) {
  const icons = useIcons();
  const ChevronRight = icons["chevron-right"];
  const { theme, setTheme } = useThemeContext();

  return (
    <AppShellSidebar width="calc(5rem + var(--border-width-hairline))" className="max-xl:w-[calc(3.5rem+var(--border-width-hairline))]">
      <SidebarProvider breakpointBehavior="collapse" open={false}>
        <Sidebar ariaLabel="产品侧栏" className="relative h-full max-xl:block!" collapsible="icon" width="100%" collapsedWidth="100%">
          <SidebarHeader className="flex justify-center">
            <button
              type="button"
              aria-label="返回工作台首页"
              title="工作台首页"
              onClick={onHomeOpen}
              className="rounded-lg focus-visible:outline-2 focus-visible:outline-focus-ring"
            >
              <Image src="/zentrix-workspace/logos/zentrix-brand.svg" alt="Zentrix" width={40} height={40} loading="eager" unoptimized />
            </button>
          </SidebarHeader>
          <TooltipProvider>
            <SidebarContent className="w-max" contentClassName="w-max">
              <NavMenu activeValue={activeProduct} aria-label="产品切换" keyboardNavigation="roving">
                {products.map((product, index) => {
                  const config = workspaceProducts[product];
                  const label = config.label;
                  const railLabel = config.railLabel;
                  const isSystem = "system" in config && Boolean(config.system);
                  const prevConfig = index > 0 ? workspaceProducts[products[index - 1]] : undefined;
                  const prevIsSystem = Boolean(prevConfig && "system" in prevConfig && prevConfig.system);
                  const isFirstSystem = isSystem && (index === 0 || !prevIsSystem);
                  return (
                    <NavItem key={product} value={product} className={cn(
                      "group-data-[collapsible=icon]/sidebar:h-auto group-data-[collapsible=icon]/sidebar:w-16 group-data-[collapsible=icon]/sidebar:min-w-16 max-xl:group-data-[collapsible=icon]/sidebar:mx-auto max-xl:group-data-[collapsible=icon]/sidebar:size-10 max-xl:group-data-[collapsible=icon]/sidebar:min-w-10",
                      isFirstSystem && "mt-2 before:absolute before:-top-1 before:inset-x-1 before:border-t-hairline before:border-border",
                    )}>
                      <NavItemTrigger
                        aria-label={isSystem ? `${railLabel}（${label}）` : label}
                        onClick={() => onProductChange(product)}
                        render={<button type="button" />}
                        tooltip={label}
                        tooltipSide="right"
                        className="flex-col text-center group-data-[collapsible=icon]/sidebar:h-auto group-data-[collapsible=icon]/sidebar:justify-center group-data-[collapsible=icon]/sidebar:px-0 group-data-[collapsible=icon]/sidebar:py-2 group-data-[state=collapsed]/sidebar:gap-1 max-xl:group-data-[collapsible=icon]/sidebar:size-10 max-xl:group-data-[collapsible=icon]/sidebar:p-0"
                      >
                        <ZentrixLogo name={config.logo} active={activeProduct === product} size={40} className={cn("relative shrink-0 rounded-lg", styles.productRailLogo)} />
                        <NavItemLabel className="text-label text-inherit max-xl:hidden">{railLabel}</NavItemLabel>
                      </NavItemTrigger>
                    </NavItem>
                  );
                })}
              </NavMenu>
            </SidebarContent>
            <SidebarFooter className="flex items-center justify-center px-0">
              <UserAccount
                compact
                user={{ name: account.displayName, email: account.email,
                  avatar: <SidebarIdentityAvatar tone="brand" className="rounded-lg">{account.avatarLabel}</SidebarIdentityAvatar> }}
                onSignOut={onSignOut}
                extraSections={[
                  { items: [{
                    id: "theme", label: "主题", icon: icons.sun,
                    trailing: <ChevronRight aria-hidden className="size-4" />,
                    submenu: {
                      options: [...themeOptions],
                      value: theme,
                      onValueChange: (value) => { if (isTheme(value)) setTheme(value); },
                    },
                  }] },
                  { items: [{ id: "settings", label: "个人设置", icon: icons.settings, onSelect: onSettingsOpen }] },
                  { items: [
                    { id: "usage", label: "个人用量", icon: icons.clock, onSelect: onUsageOpen },
                    { id: "switch-account", label: "切换账号", onSelect: onSwitchAccount },
                  ] },
                ]}
              />
            </SidebarFooter>
          </TooltipProvider>
        </Sidebar>
      </SidebarProvider>
    </AppShellSidebar>
  );
});

export const ProductFeatureSidebar = memo(function ProductFeatureSidebar({ access, product, activePage, scopeSwitcher, renderSidebarSlot, onPageOpen }: {
  access: WorkspaceAccess;
  product: WorkspaceArea;
  activePage: string;
  scopeSwitcher?: ProductScopeSwitcherProps;
  renderSidebarSlot?: ProductSidebarSlotRenderer;
  onPageOpen: (page: WorkspacePage, product: WorkspaceArea) => void;
}) {
  const { label, logo } = workspaceProducts[product];
  const { setOpen, isMobile } = useSidebar();
  const groups = accessibleProductSections(access, product, scopeSwitcher?.scope);
  const handleNavigate = () => {
    if (isMobile) setOpen(false);
  };
  const customSlot = renderSidebarSlot?.({ onNavigate: handleNavigate });

  return (
    <Sidebar ariaLabel={`${label} 功能侧栏`} className="relative h-full" collapsible="offcanvas" width="15rem">
      <SidebarHeader className={cn("flex min-h-control-xl items-center gap-2", styles.featureNavigation)}>
        <ZentrixLogo name={logo} active size={24} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate text-body font-semibold">{label}</span>
        <SidebarTrigger label="收起产品功能导航" size="sm" />
      </SidebarHeader>
      <SidebarContent contentClassName={cn("gap-2 px-2", styles.featureNavigation)}>
        {scopeSwitcher && <ProductScopeSwitcher {...scopeSwitcher} />}
        {groups.map((group) => (
          <section key={group.label}>
            {group.label && <div className="flex items-center justify-between gap-2 px-3 pb-1 text-label text-fg-subtle">
              {group.label}
              {group.plugin && <Badge size="sm" status="info">Plugin</Badge>}
            </div>}
            <NavMenu activeValue={activePage} aria-label={group.label || "常用功能"} keyboardNavigation="roving">
              {group.pages.map((page) => {
                const Icon = workspaceIcons[page.icon];
                return (
                  <NavItem key={page.id} value={page.id}>
                    <NavItemTrigger className="h-8 gap-1.5 px-2"
                      onClick={() => onPageOpen(page, product)}
                      render={<button type="button" />}
                    >
                      <NavItemLeading><Icon aria-hidden size={16} /></NavItemLeading>
                      <NavItemContent><NavItemLabel>{page.label}</NavItemLabel></NavItemContent>
                    </NavItemTrigger>
                  </NavItem>
                );
              })}
            </NavMenu>
          </section>
        ))}
        {customSlot}
      </SidebarContent>
    </Sidebar>
  );
});
