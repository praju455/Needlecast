import type { ReactNode } from "react";
import { WorkspaceShell } from "@/components/layout/workspace-shell";

export default function AppGroupLayout({ children }: { children: ReactNode }) {
  return <WorkspaceShell>{children}</WorkspaceShell>;
}
