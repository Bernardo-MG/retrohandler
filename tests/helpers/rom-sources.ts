import type { RomSourceRepository } from '../../src/main/contracts/persistence';

export function romSources(
  listRomSources: RomSourceRepository['listRomSources'] = () => []
): RomSourceRepository {
  return { listRomSources };
}
