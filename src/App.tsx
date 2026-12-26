import { AppShell } from './app/AppShell.tsx';
import { ProjectProvider, useProjects } from './app/ProjectContext.tsx';
import { SplitWorkspace } from './components/layout/SplitWorkspace.tsx';
import { PwaProvider } from './pwa/PwaContext.tsx';
import { SettingsProvider, useSettings } from './settings/SettingsContext.tsx';
import { HomeWorkspace } from './workspaces/home/HomeWorkspace.tsx';
import { SettingsWorkspace } from './workspaces/settings/SettingsWorkspace.tsx';

function ActiveWorkspace() {
  const { settings } = useSettings();

  if (settings.activeRoute === 'home') {
    return <HomeWorkspace />;
  }
  if (settings.activeRoute === 'settings') {
    return <SettingsWorkspace />;
  }
  return <SplitWorkspace activeRouteStudio={settings.activeRoute} />;
}

function AppWithPwa() {
  const { activeProject, saveNow } = useProjects();

  return (
    <PwaProvider
      onBeforeReload={async () => {
        if (activeProject) {
          await saveNow();
        }
      }}
    >
      <AppShell>
        <ActiveWorkspace />
      </AppShell>
    </PwaProvider>
  );
}

export default function App() {
  return (
    <SettingsProvider>
      <ProjectProvider>
        <AppWithPwa />
      </ProjectProvider>
    </SettingsProvider>
  );
}
