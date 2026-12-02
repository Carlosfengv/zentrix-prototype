"use client";

import Image from "next/image";
import { useThemeContext } from "@/providers/theme";
import { isDarkTheme } from "@/providers/theme-preferences";
import { cn } from "@/lib/utils";

const logoAssetVersion = "fe10846e14ea";

export type ZentrixLogoName =
  | "works"
  | "connect"
  | "eval"
  | "shield"
  | "directory"
  | "ops"
  | "appstore";

export interface ZentrixLogoProps {
  name: ZentrixLogoName;
  active?: boolean;
  size?: number;
  /** Accessible name. Omit when adjacent text already identifies the product. */
  label?: string;
  className?: string;
}

export function ZentrixLogo({
  name,
  active = false,
  size = 32,
  label,
  className,
}: ZentrixLogoProps) {
  const { theme } = useThemeContext();
  const finish = isDarkTheme(theme) ? "graphite" : "pearl";

  return (
    <picture className={cn("inline-flex shrink-0", className)} data-active={active || undefined}>
      {theme === "system" && (
        <source media="(prefers-color-scheme: dark)" srcSet={`/zentrix-workspace/logos/graphite/${name}.svg?v=${logoAssetVersion}`} />
      )}
      <Image
        src={`/zentrix-workspace/logos/${finish}/${name}.svg?v=${logoAssetVersion}`}
        alt={label ?? ""}
        width={size}
        height={size}
        style={{ width: size, height: size }}
        draggable={false}
        unoptimized
      />
    </picture>
  );
}
