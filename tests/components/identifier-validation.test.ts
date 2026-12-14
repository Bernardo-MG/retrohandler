import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isRegistryId } from '../../src/main/components/registry';
import { parseRegistryId } from '../../src/main/ipc/validation';
import { isProviderRecordId } from '../../src/main/components/validation/provider-record-id';

test('registry IDs validate syntax without requiring a registered entry', () => {
  for (const id of ['a', '0', 'custom-provider', 'a'.repeat(64)]) {
    assert.equal(isRegistryId(id), true);
    assert.equal(parseRegistryId(id), id);
  }
  for (const id of [null, 1, '', '-a', 'Uppercase', 'a_b', '../a', 'a'.repeat(65)]) {
    assert.equal(isRegistryId(id), false);
    assert.throws(() => parseRegistryId(id), /Invalid registry ID/);
  }
});

test('provider record IDs are opaque and use a distinct validation policy', () => {
  for (const id of ['1', 'Record_42', 'provider:record/123', 'x'.repeat(80)]) {
    assert.equal(isProviderRecordId(id), true);
  }
  for (const id of [null, 1, '', '  ', 'a\n', 'a\0', 'a\x7f', 'x'.repeat(81)]) {
    assert.equal(isProviderRecordId(id), false);
  }
});
