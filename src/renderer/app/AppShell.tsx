import type { ReactNode } from 'react';

type Workspace = 'library' | 'dats' | 'configuration';

const workspaces: readonly { id: Workspace; label: string; heading: string }[] = [
  { id: 'library', label: 'Library', heading: 'Library' },
  { id: 'dats', label: 'DATs', heading: 'DAT catalogues' },
  { id: 'configuration', label: 'Configuration', heading: 'Configuration' }
];

interface AppShellProps {
  readonly actions?: ReactNode;
  readonly children: ReactNode;
  readonly heading?: string;
  readonly subtitle?: string;
  readonly sidebar?: ReactNode;
  readonly navigationDisabled: boolean;
  readonly workspace: Workspace;
  onNavigate(workspace: Workspace, opener: HTMLButtonElement): void;
}

export function AppShell({
  actions,
  children,
  heading,
  navigationDisabled,
  sidebar,
  subtitle,
  workspace,
  onNavigate
}: AppShellProps) {
  return (
    <div className="app">
      <aside className="app-sidebar">
        <div className="app-brand">
          <strong>Retrohandler</strong>
          <small>ROM collection manager</small>
        </div>
        <nav aria-label="Main navigation">
          {workspaces.map(({ id, label }) => (
            <button
              key={id}
              aria-current={workspace === id ? 'page' : undefined}
              disabled={navigationDisabled}
              onClick={(event) => onNavigate(id, event.currentTarget)}
            >
              {label}
            </button>
          ))}
        </nav>
        {sidebar}
      </aside>
      <main className="app-workspace">
        <header className="app-header">
          <div>
            <h1>{heading ?? workspaces.find(({ id }) => id === workspace)?.heading}</h1>
            {subtitle && <p className="app-subtitle">{subtitle}</p>}
          </div>
          {actions}
        </header>
        {children}
      </main>
    </div>
  );
}
