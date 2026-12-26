import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ProviderSearch } from '../../src/renderer/library/provider-search';

test('only the latest provider search can publish its response', () => {
  const search = new ProviderSearch();
  const first = search.begin();
  const second = search.begin();
  assert.equal(search.matches(first), false);
  assert.equal(search.matches(second), true);
});

test('changing search context invalidates pending responses without preventing a new search', () => {
  const search = new ProviderSearch();
  const pending = search.begin();
  search.invalidate();
  assert.equal(search.matches(pending), false);
  const next = search.begin();
  assert.equal(search.matches(next), true);
  assert.equal(search.matches(pending), false);
});
