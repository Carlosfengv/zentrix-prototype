"use client";

import { Avatar, AvatarFallback, type AvatarSize } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

export function WorksAgentAvatar({ name, size = "md", className, fallbackClassName }: {
  name: string;
  size?: AvatarSize;
  className?: string;
  fallbackClassName?: string;
}) {
  return <Avatar aria-hidden shape="rounded" size={size} className={className}>
    <AvatarFallback className={cn("bg-surface-raised font-semibold text-fg-brand", fallbackClassName)}>{Array.from(name)[0] ?? "A"}</AvatarFallback>
  </Avatar>;
}
