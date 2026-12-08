import React from 'react';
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
import { SourcePanel } from '../features/sources/SourcePanel';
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
            source={library.preferences.selected}
            preferences={preferences.settings.export}
            onPreferencesChange={preferences.rememberExport}
            onClose={closeExport}
          />
        )}
        {showSettings && (
          <SettingsPanel
            settings={preferences.settings}
            romSources={library.romSources}
            onClose={closeSettings}
            onSaved={saveSettings}
          />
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
      <SourcePanel
        romSources={library.romSources}
        systems={scanner.systems}
        selected={library.preferences.selected}
        busy={workspaceBlocked}
        select={library.selectSource}
        rename={library.rename}
        remove={library.remove}
      />
      <div className="sidebar-bottom">
        <span className="status-dot" /> Local mode · v0.4
      </div>
    </aside>
  );
}

function WorkspaceHeader({ model }: { model: AppViewModel }) {
  const { library, scanner, identification, workspaceBlocked, openExport } = model;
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
        <button className="secondary" disabled={workspaceBlocked} onClick={identification.importDat}>
          Import DAT XML
        </button>
        <button
          className="secondary"
          disabled={workspaceBlocked || !library.preferences.selected}
          onClick={identification.identify}
        >
          Identify ROM source
        </button>
      </div>
      <label>
        ROM system
        <select
          aria-label="ROM system"
          disabled={workspaceBlocked}
          value={scanner.systemId}
          onChange={(event) => scanner.setSystemId(event.target.value)}
        >
          <option value="">Choose a system</option>
          {scanner.systems.map((system) => (
            <option key={system.id} value={system.id}>
              {system.name}
            </option>
          ))}
        </select>
      </label>
      <button className="primary" onClick={scanner.scan} disabled={workspaceBlocked || !scanner.canScan}>
        {scanner.busy ? <RefreshCw className="spin" size={17} /> : <FolderOpen size={17} />}{' '}
        {scanner.busy ? 'Scanning…' : 'Scan ROM folder'}
      </button>
    </header>
  );
}

function LibrarySummary({ library }: { library: AppViewModel['library'] }) {
  const { statistics, selectedInfo } = library;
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
            <span>Systems in selection</span>
            <strong>{statistics.platformTotal}</strong>
          </div>
        </div>
        <div className="stat">
          <div className="stat-icon">
            <CheckCircle2 />
          </div>
          <div>
            <span>Assigned system</span>
            <strong>{statistics.identifiedPercent}</strong>
          </div>
        </div>
      </section>
      {selectedInfo && (
        <div className="source">
          <FolderOpen size={16} />
          <span title={selectedInfo.rootPath}>{selectedInfo.rootPath}</span>
          <em>Scanned {new Date(selectedInfo.scannedAt).toLocaleString()}</em>
        </div>
      )}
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
        Choose a system above, then select a local or network-mounted ROM directory. RetroHandler will index
        that system’s ROMs and remember the directory between launches.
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
