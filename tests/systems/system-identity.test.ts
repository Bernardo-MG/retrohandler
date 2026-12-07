import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SystemCatalogue } from '../../src/main/systems/system-catalogue';

function system(id: string, name: string) {
  return { id, name, manufacturer: null, extensions: ['.test'] };
}

test('system identity uses stable IDs and normalized names without stripping punctuation', () => {
  const catalogue = new SystemCatalogue({ systems: [system('game-boy', 'Game Boy')] });
  for (const label of ['game-boy', 'Game Boy', ' GAME_BOY ']) {
    assert.equal(catalogue.lookup(label)?.id, 'game-boy');
  }
  for (const label of [null, '', '!?', 'GAME.BOY', 'gameboy', 'unknown', 'constructor']) {
    assert.equal(catalogue.lookup(label), undefined);
  }
});

test('exact system IDs take precedence over names while ambiguous names remain unresolved', () => {
  const catalogue = new SystemCatalogue({
    systems: [system('first', 'Shared name'), system('second', 'Shared-name'), system('third', 'first')]
  });
  assert.equal(catalogue.lookup('shared_name'), undefined);
  assert.equal(catalogue.lookup('first')?.id, 'first');
  assert.equal(catalogue.lookup('second')?.id, 'second');
});
