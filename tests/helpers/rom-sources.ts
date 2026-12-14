import assert from 'node:assert/strict';
import type { RomSourceRepository } from '../../src/main/contracts/persistence';

export function romSources(
  listRomSources: RomSourceRepository['listRomSources'] = () => []
): RomSourceRepository {
  return {
    listRomSources,
    saveScan: () => assert.fail('Unexpected scan persistence'),
    removeRomSource: () => assert.fail('Unexpected source removal')
  };
}
