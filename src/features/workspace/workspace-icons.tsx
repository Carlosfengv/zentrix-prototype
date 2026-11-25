import type { IconComponent, IconComponentProps } from "@/lib/icon-context";
import styles from "./zentrix-workspace.module.css";

const iconNames = [
  "home",
  "search", "new-chat", "files", "capability", "tasks", "chat", "overview", "model", "provider", "service",
  "key", "mcp", "element", "trace", "database", "add-tab",
] as const;

export type WorkspaceIconName = (typeof iconNames)[number];

function createWorkspaceIcon(name: WorkspaceIconName): IconComponent {
  const [width, height] = name === "mcp" ? [13.5256, 15.0461] : [16, 16];

  return function WorkspaceIcon({ className, size = 16 }: IconComponentProps) {
    return (
      <span
        aria-hidden
        data-workspace-icon={name}
        className={`shrink-0 ${styles.workspaceIcon} ${className ?? ""}`}
        style={{
          width: size * width / 16,
          height: size * height / 16,
          maskImage: `url(/zentrix-workspace/icons/${name}.svg)`,
        }}
      />
    );
  };
}

export const workspaceIcons = Object.fromEntries(iconNames.map((name) => [name, createWorkspaceIcon(name)])) as Record<WorkspaceIconName, IconComponent>;
