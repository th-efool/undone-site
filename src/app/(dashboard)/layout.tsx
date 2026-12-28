import { DashboardShell } from '@/src/client/components/global/DashboardShell/DashboardShell';
import { GlobalUpgradePromptHost } from '@/src/client/components/global/UpgradePromptModal/UpgradePromptModal';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <DashboardShell>
      {children}
      <GlobalUpgradePromptHost />
    </DashboardShell>
  );
}
