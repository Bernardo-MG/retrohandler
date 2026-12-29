import assert from 'node:assert/strict';
import { it } from 'node:test';
import { systemName } from '../../src/renderer/utils/system-name';
import { createDefaultSystemCatalogue } from '../../src/main/systems';

it('resolves system display names by ID, including duplicate names and catalogue renames', () => {
  const catalogue = createDefaultSystemCatalogue().snapshot();
  const nes = catalogue.systems.find((system) => system.id === 'nes')!;
  assert.equal(systemName(catalogue.systems, 'nes'), nes.name);
  assert.equal(systemName([{ ...nes, name: 'Renamed NES' }], 'nes'), 'Renamed NES');
  const systems = [
    { ...nes, id: 'other' },
    { ...nes, name: 'Renamed NES' }
  ];
  assert.equal(systemName(systems, 'other'), nes.name);
  assert.equal(systemName(systems, 'nes'), 'Renamed NES');
  assert.equal(systemName([], 'missing'), 'missing');
});
