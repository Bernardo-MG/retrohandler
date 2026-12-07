import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SystemCatalogue } from '../../src/main/systems/system-catalogue';

function system(id: string, name: string) {
  return { id, name, manufacturer: null, extensions: ['.test'] };
}

test('legacy identity accepts punctuation-insensitive labels and aliases of the same system', () => {
  const catalogue = new SystemCatalogue({ systems: [system('game-boy', 'Game Boy')] });
  for (const label of ['game-boy', 'Game Boy', ' GAME.BOY ', 'game_boy']) {
    assert.equal(catalogue.legacySystemId(label), 'game-boy');
  }
  for (const label of [null, '', '!?', 'unknown', 'constructor']) {
    assert.equal(catalogue.legacySystemId(label), null);
  }
  assert.equal(catalogue.lookup('GAME.BOY'), undefined);
});

test('legacy identity rejects ambiguous labels even when one matches an exact ID', () => {
  const catalogue = new SystemCatalogue({
    systems: [system('first', 'Shared name'), system('second', 'Shared-name'), system('third', 'first')]
  });
  assert.equal(catalogue.legacySystemId('shared_name'), null);
  assert.equal(catalogue.legacySystemId('first'), null);
  assert.equal(catalogue.legacySystemId('second'), 'second');
  assert.equal(catalogue.lookup('first')?.id, 'first');
});

test('a third matching alias cannot turn an ambiguous legacy label into a unique match', () => {
  const catalogue = new SystemCatalogue({
    systems: [system('first', 'A.B'), system('second', 'A B'), system('ab', 'AB')]
  });
  assert.equal(catalogue.legacySystemId('AB'), null);
  assert.equal(catalogue.lookup('ab')?.id, 'ab');
});
