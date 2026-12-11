import {
  FolderOpen,
  Gamepad2,
  HardDrive,
  Library,
  Settings2,
  Server,
  RefreshCw,
  AlertCircle,
  CheckCircle2
} from 'lucide-react';
import { SystemLibraryPanel } from '../features/library/SystemLibraryPanel';
import { LibraryWorkspace } from '../features/library/LibraryWorkspace';
import { ScanStatus } from '../features/scanner/ScanStatus';
import { IdentificationStatus } from '../features/identification/IdentificationStatus';
import { ExportPanel } from '../features/export/ExportPanel';
import { SettingsPanel } from '../features/settings/SettingsPanel';
import type { AppViewModel } from './useApp';

export function AppView({ model }: { model: AppViewModel }) {
  const {
    library,
    scanner,
    identification,
    enrichment,
    preferences,
    workspaceBlocked,
    error,
    dismissError,
    showExport,
    closeExport,
    showSettings,
    closeSettings,
    saveSettings
  } = model;
  return (
    <div className="app">
      <Sidebar model={model} />
      <main>
        <WorkspaceHeader model={model} />
        {scanner.busy && <ScanStatus progress={scanner.progress} cancel={scanner.cancel} />}
        {identification.identifying && (
          <IdentificationStatus progress={identification.progress} cancel={identification.cancel} />
        )}
        {enrichment.busy && (
          <section className="scan-status" role="status">
            <div>
              <strong>Enriching collection…</strong>
              <p>
                {enrichment.progress
                  ? `${enrichment.progress.processed}/${enrichment.progress.total} checked · ${enrichment.progress.metadataAdded} metadata · ${enrichment.progress.coversAdded} covers`
                  : 'Starting…'}
              </p>
              <small>{enrichment.progress?.title}</small>
            </div>
            <button className="secondary" onClick={enrichment.cancel}>
              Cancel enrichment
            </button>
          </section>
        )}
        {enrichment.message && <p role="status">{enrichment.message}</p>}
        {identification.importing && <p role="status">Importing DAT catalogue…</p>}
        {library.mutating && <p role="status">Updating ROM source…</p>}
        {identification.message && (
          <div className="identity-message" role="status">
            {identification.message}
          </div>
        )}
        {error && (
          <div className="error" role="alert">
            <AlertCircle size={18} />
            {error}
            <button className="dismiss-error" onClick={dismissError}>
              Dismiss
            </button>
          </div>
        )}
        <LibrarySummary library={library} />
        {library.romSources.length ? (
          <LibraryWorkspace
            library={library}
            systemDefinitions={scanner.systems}
            metadataPreferences={preferences.settings.metadata}
            blocked={workspaceBlocked}
          />
        ) : (
          <EmptyLibrary scan={scanner.scan} disabled={workspaceBlocked || !scanner.canScan} />
        )}
        {showExport && (
          <ExportPanel
            systemId={library.preferences.systemId}
            preferences={preferences.settings.export}
            onPreferencesChange={preferences.rememberExport}
            onClose={closeExport}
          />
        )}
        {showSettings && (
          <SettingsPanel settings={preferences.settings} onClose={closeSettings} onSaved={saveSettings} />
        )}
        <p className="footnote">
          Removing a ROM source only forgets its database entries; your original ROM files are never deleted.
        </p>
      </main>
    </div>
  );
}

function Sidebar({ model }: { model: AppViewModel }) {
  const { library, scanner, workspaceBlocked, settingsButton, openSettings } = model;
  return (
    <aside className="sidebar" inert={workspaceBlocked}>
      <div className="brand">
        <div className="brand-icon">
          <Gamepad2 size={22} />
        </div>
        <div>
          <strong>Retro</strong>
          <span>HANDLER</span>
        </div>
      </div>
      <div className="nav-title">WORKSPACE</div>
      <div className="nav-item active">
        <Library size={18} /> Game Library
      </div>
      <div className="nav-item">
        <HardDrive size={18} /> Metadata <span className="soon">In library</span>
      </div>
      <button
        ref={settingsButton}
        className="nav-item settings-nav"
        disabled={workspaceBlocked}
        onClick={openSettings}
      >
        <Settings2 size={18} /> Application settings
      </button>
      <div className="nav-item muted">
        <Server size={18} /> Deployment <span className="soon">Soon</span>
      </div>
      <SystemLibraryPanel
        romSources={library.romSources}
        systems={scanner.systems}
        counts={library.systems}
        selected={library.preferences.systemId}
        busy={workspaceBlocked}
        select={library.selectSystem}
        remove={library.remove}
      />
      <div className="sidebar-bottom">
        <span className="status-dot" /> Local mode · v0.4
      </div>
    </aside>
  );
}

function WorkspaceHeader({ model }: { model: AppViewModel }) {
  const { library, scanner, identification, enrichment, workspaceBlocked, openExport } = model;
  return (
    <header>
      <div>
        <p className="eyebrow">SYSTEM LIBRARY</p>
        <h1>Game Library</h1>
        <p className="subtitle">Organize ROM directories by system.</p>
      </div>
      <div className="identity-actions">
        <button
          className="secondary"
          disabled={workspaceBlocked || !library.romSources.length}
          onClick={openExport}
        >
          Export configuration
        </button>
        <button
          className="secondary"
          disabled={workspaceBlocked || !library.statistics.selectedCount}
          onClick={enrichment.run}
          title="Fill missing metadata and artwork without replacing existing data"
        >
          {library.preferences.systemId === null ? 'Enrich all systems' : 'Enrich selected system'}
        </button>
        <button className="secondary" disabled={workspaceBlocked} onClick={identification.importDat}>
          Import DAT XML
        </button>
        <button
          className="secondary"
          disabled={workspaceBlocked || !library.preferences.systemId || !library.statistics.selectedCount}
          onClick={identification.identify}
        >
          Identify system ROMs
        </button>
      </div>
      <button className="primary" onClick={scanner.scan} disabled={workspaceBlocked || !scanner.canScan}>
        {scanner.busy ? <RefreshCw className="spin" size={17} /> : <FolderOpen size={17} />}{' '}
        {scanner.busy ? 'Scanning…' : 'Scan ROM directory'}
      </button>
    </header>
  );
}

function LibrarySummary({ library }: { library: AppViewModel['library'] }) {
  const { statistics } = library;
  return (
    <>
      <section className="stats">
        <div className="stat">
          <div className="stat-icon">
            <Gamepad2 />
          </div>
          <div>
            <span>Games in selection</span>
            <strong>{statistics.selectedCount.toLocaleString()}</strong>
          </div>
        </div>
        <div className="stat">
          <div className="stat-icon">
            <HardDrive />
          </div>
          <div>
            <span>Systems in library</span>
            <strong>{statistics.systemCount}</strong>
          </div>
        </div>
        <div className="stat">
          <div className="stat-icon">
            <FolderOpen />
          </div>
          <div>
            <span>Registered directories</span>
            <strong>{statistics.directoryCount}</strong>
          </div>
        </div>
      </section>
    </>
  );
}

function EmptyLibrary({ scan, disabled }: { scan(): Promise<void>; disabled: boolean }) {
  return (
    <section className="empty">
      <div className="empty-graphic">
        <Gamepad2 size={56} />
      </div>
      <div className="ready">READY TO START</div>
      <h2>Your ROM library, organized by system.</h2>
      <p>
        Choose a system in the sidebar, then select a local or network-mounted ROM directory. RetroHandler
        will index that system’s ROMs and remember the directory between launches.
      </p>
      <button onClick={scan} disabled={disabled} className="secondary">
        <FolderOpen size={18} /> Choose ROM directory
      </button>
      <div className="safe">
        <CheckCircle2 size={15} /> Read-only scan. Your original files stay untouched.
      </div>
    </section>
  );
}
