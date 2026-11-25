"use client";

import { useState, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { IconProvider } from "@/lib/icon-context";
import { Toaster } from "@/components/ui/toast";
import { ThemeProvider } from "./theme";

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
  } }));
  return <QueryClientProvider client={queryClient}>
    <MotionConfig reducedMotion="user">
      <IconProvider><ThemeProvider>{children}<Toaster /></ThemeProvider></IconProvider>
    </MotionConfig>
  </QueryClientProvider>;
}
