import { app } from 'electron';
import path from 'node:path';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { createDesktop } from '../composition';
import { verifyPackagedRenderer } from './renderer-verifier';

async function runPackageSmoke(root: string, fixture: string): Promise<void> {
  const core = createDesktop(root);
  try {
    mkdirSync(fixture);
    writeFileSync(path.join(fixture, 'Acceptance.nes'), Buffer.from([1, 2, 3, 4]));
    await verifyPackagedRenderer(fixture);
    if (!readFileSync(path.join(fixture, 'Acceptance.nes')).equals(Buffer.from([1, 2, 3, 4]))) {
      throw new Error('Packaged ROM lifecycle modified the original ROM.');
    }
  } finally {
    try {
      await core.ipc.stop();
    } finally {
      core.database.close();
    }
  }
}

export async function preparePackageSmoke(): Promise<void> {
  // Keep the ROM fixture outside both application data and Chromium session data.
  let temp: string | undefined;
  let exitCode = 1;
  try {
    temp = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-package-'));
    const root = path.join(temp, 'user-data');
    const session = path.join(temp, 'session-data');
    const fixture = path.join(temp, 'acceptance-roms');
    mkdirSync(root);
    mkdirSync(session);
    app.setPath('userData', root);
    app.setPath('sessionData', session);
    await app.whenReady();
    await runPackageSmoke(root, fixture);
    exitCode = 0;
  } catch (error) {
    // Release verification is unattended: never open a blocking error dialog.
    console.error(error);
  } finally {
    if (temp) {
      try {
        rmSync(temp, { recursive: true, force: true });
      } catch {
        /* Windows may still hold Chromium files. */
      }
    }
    app.exit(exitCode);
  }
}
