import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDefaultSystemCatalogue } from '../../src/main/systems';
import {
  newSystem,
  parseList,
  replaceSystem
} from '../../src/renderer/features/systems/system-management-model';

test('new systems have unique IDs and edits preserve unrelated catalogue data', () => {
  const defaults = createDefaultSystemCatalogue().snapshot();
  const first = newSystem(defaults);
  const catalogue = { ...defaults, systems: [...defaults.systems, first] };
  assert.notEqual(newSystem(catalogue).id, first.id);
  const edited = replaceSystem(catalogue, { ...first, name: 'Renamed' });
  assert.equal(edited.systems.at(-1)?.name, 'Renamed');
  assert.equal(edited.systems.at(-1)?.id, first.id);
  assert.equal(edited.systems[0], defaults.systems[0]);
  assert.deepEqual(Object.keys(edited), ['systems']);
  assert.equal(catalogue.systems.at(-1)?.name, first.name);
  assert.deepEqual(Object.keys(first).sort(), ['extensions', 'id', 'manufacturer', 'name', 'plugins']);
  assert.deepEqual(parseList(' .abc, , .def '), ['.abc', '.def']);
});
