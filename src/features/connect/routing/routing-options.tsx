"use client";

import { createContext, useContext } from "react";
import type { RoutingOptions } from "@/lib/api/routing/catalog";

const RoutingOptionsContext = createContext<RoutingOptions | null>(null);
export const RoutingOptionsProvider = RoutingOptionsContext.Provider;

export function useRoutingOptions() {
  const options = useContext(RoutingOptionsContext);
  if (!options) throw new Error("路由规则编辑器缺少当前租户的配置选项。");
  return options;
}
