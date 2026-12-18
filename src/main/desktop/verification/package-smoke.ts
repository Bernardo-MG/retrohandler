import { app } from 'electron';
import path from 'node:path';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { createCollectionDesktop } from '../composition';
import { verifyPackagedRenderer } from './renderer-verifier';

async function runPackageSmoke(root: string): Promise<void> {
  const core = createCollectionDesktop(root);
  try {
    const fixture = path.join(root, 'acceptance-roms');
    mkdirSync(fixture);
    writeFileSync(path.join(fixture, 'Acceptance.nes'), Buffer.from([1, 2, 3, 4]));
    await verifyPackagedRenderer(fixture);
    if (!readFileSync(path.join(fixture, 'Acceptance.nes')).equals(Buffer.from([1, 2, 3, 4]))) {
      throw new Error('Packaged collection lifecycle modified the original ROM.');
    }
  } finally {
    await core.ipc.stop();
    core.database.close();
  }
  app.exit(0);
}

export function preparePackageSmoke(failStartup: (error: unknown) => void): void {
  // Never open or migrate the real library during release verification.
  const temp = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-package-'));
  app.setPath('userData', temp);
  app.setPath('sessionData', temp);
  process.once('exit', () => {
    try {
      rmSync(temp, { recursive: true, force: true });
    } catch {
      /* Windows may still hold Chromium files. */
    }
  });
  app
    .whenReady()
    .then(() => runPackageSmoke(temp))
    .catch(failStartup);
}
