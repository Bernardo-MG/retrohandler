import React from 'react';
import type { IdentificationStatus, MetadataPreferences, SystemDefinition } from '../../../shared';
import { MetadataPanel } from '../metadata/MetadataPanel';
import { LibraryFilters } from './LibraryFilters';
import { LibraryTable } from './LibraryTable';
import { LibraryGallery } from './LibraryGallery';
import { systemName } from '../../utils/system-name';
import { PAGE_SIZE } from './library-model';
import type { LibraryViewModel } from './useLibrary';

const IDENTIFICATION_STATUSES: readonly IdentificationStatus[] = [
  'pending',
  'verified',
  'probable',
  'ambiguous',
  'unknown',
  'unsupported',
  'error'
];

export function LibraryWorkspace({
  library,
  systemDefinitions,
  metadataPreferences,
  blocked
}: {
  library: LibraryViewModel;
  systemDefinitions: readonly SystemDefinition[];
  metadataPreferences: MetadataPreferences;
  blocked: boolean;
}) {
  const { preferences, selectedInfo, page, systems, offset, loading, details } = library;
  const { search, systemId, sort, descending, identification, view } = preferences;
  const Games = view === 'list' ? LibraryTable : LibraryGallery;
  const nameOf = (id: string) => systemName(systemDefinitions, id);
  return (
    <section className="library" inert={blocked}>
      <div className="library-header">
        <h2>
          {selectedInfo?.label ?? 'All ROM sources'} <span>{page.total.toLocaleString()}</span>
        </h2>
        <label className="identity-filter">
          Identification{' '}
          <select
            aria-label="Identification status"
            value={identification ?? ''}
            onChange={(event) =>
              library.filterIdentification((event.target.value || null) as IdentificationStatus | null)
            }
          >
            <option value="">All statuses</option>
            {IDENTIFICATION_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </label>
        <LibraryFilters
          search={search}
          setSearch={library.filterSearch}
          systemId={systemId}
          setSystem={library.filterSystem}
          systems={systems}
          systemName={nameOf}
          sort={sort}
          setSort={library.filterSort}
          descending={descending}
          setDescending={library.filterDescending}
        />
      </div>
      <div className="view-switch" role="group" aria-label="Library view">
        <button aria-pressed={view === 'list'} onClick={() => library.setView('list')}>
          List
        </button>
        <button aria-pressed={view === 'grid'} onClick={() => library.setView('grid')}>
          Grid
        </button>
      </div>
      <Games
        page={page}
        systemName={nameOf}
        offset={offset}
        limit={PAGE_SIZE}
        loading={loading}
        changeOffset={library.setOffset}
        onSelect={library.setDetails}
      />
      {details && (
        <MetadataPanel
          preferences={metadataPreferences}
          key={details.id}
          entry={details}
          systems={systemDefinitions}
          onClose={library.closeDetails}
          onSaved={library.refresh}
        />
      )}
    </section>
  );
}
