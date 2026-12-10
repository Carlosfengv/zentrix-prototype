"use client";

import { useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { PortalContainerProvider } from "@/lib/portal-container-context";
import styles from "./rule-workflow.module.css";

export function RoutingEditorDialog({
  title,
  onExit,
  children,
}: {
  title: string;
  onExit: () => void;
  children: ReactNode;
}) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onExit();
      }}
    >
      <DialogContent
        placement="top"
        showCloseButton={false}
        ref={setContainer}
        enterTransition={{ duration: 0 }}
        className="h-dvh w-full max-w-none overflow-hidden rounded-none p-0"
        initialFocus={() => container?.querySelector<HTMLInputElement>("header input") ?? true}
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <PortalContainerProvider value={container}>
          <div className={styles.workspace}>{children}</div>
        </PortalContainerProvider>
      </DialogContent>
    </Dialog>
  );
}
