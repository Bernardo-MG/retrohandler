import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { imports, inside, sourceFiles } from '../helpers/source-inspection';

const mainRoot = path.resolve(__dirname, '../../../src/main');
const exportRoot = path.join(mainRoot, 'plugins', 'export');
const retropieRoot = path.join(mainRoot, 'plugins', 'implementations', 'retropie');

test('export infrastructure does not depend on Electron, IPC or the RetroPie strategy', () => {
  const files = [
    ...sourceFiles(exportRoot),
    ...sourceFiles(retropieRoot),
    path.join(mainRoot, 'services', 'export-workflow-service.ts')
  ];
  const exporter = path.join(retropieRoot, 'retropie.ts');
  assert.ok(files.includes(exporter));
  assert.doesNotMatch(readFileSync(exporter, 'utf8'), /ExclusiveOperation|Mutex/);
  const violations = files.flatMap((file) =>
    imports(file)
      .filter((reference) => {
        if (/^electron(?:\/|$)/.test(reference)) return true;
        if (!reference.startsWith('.')) return false;
        const destination = path.resolve(path.dirname(file), reference);
        return (
          inside(path.join(mainRoot, 'ipc'), destination) ||
          (!inside(retropieRoot, file) && inside(retropieRoot, destination))
        );
      })
      .map((reference) => `${path.relative(mainRoot, file)}: ${reference}`)
  );
  assert.deepEqual(violations, []);
});

test('export IPC uses the public export workflow without selecting plugin implementations', () => {
  const file = path.join(mainRoot, 'ipc', 'export-ipc.ts');
  const references = imports(file);
  assert.ok(references.includes('../services/export-workflow-service'));
  assert.deepEqual(
    references.filter(
      (reference) =>
        reference.startsWith('.') &&
        inside(path.join(mainRoot, 'plugins'), path.resolve(path.dirname(file), reference))
    ),
    []
  );
});

test('export capability exposes only single-folder execution', () => {
  const file = path.join(mainRoot, 'plugins', 'capabilities', 'exporter.ts');
  const source = readFileSync(file, 'utf8');
  assert.match(source, /export\(folderExport: FolderExport\)/);
  assert.doesNotMatch(source, /\bprepare\(|\bresolve\(|ExportPreparation|ExportExecution/);
});

test('reusable export components do not depend on application models or packages', () => {
  const componentsRoot = path.join(mainRoot, 'components');
  const utilsRoot = path.join(mainRoot, 'utils');
  const files = sourceFiles(componentsRoot);
  assert.ok(files.includes(path.join(componentsRoot, 'file-operations', 'file-destination.ts')));
  assert.ok(files.includes(path.join(componentsRoot, 'emulationstation', 'gamelist-document.ts')));
  const violations = files.flatMap((file) =>
    imports(file)
      .filter((reference) => {
        if (reference.startsWith('.')) {
          const target = path.resolve(path.dirname(file), reference);
          return (
            !inside(componentsRoot, target) &&
            !inside(utilsRoot, target) &&
            target !== path.resolve(mainRoot, '../contracts/registry-identity') &&
            target !== path.resolve(mainRoot, '../domain/model/image-identity')
          );
        }
        return /^electron(?:\/|$)/.test(reference);
      })
      .map((reference) => `${path.relative(mainRoot, file)}: ${reference}`)
  );
  assert.deepEqual(violations, []);
});

test('export input preparation belongs to the service, not the exporter', () => {
  const service = readFileSync(path.join(exportRoot, 'export-service.ts'), 'utf8');
  const exporter = readFileSync(path.join(retropieRoot, 'retropie.ts'), 'utf8');
  const composition = readFileSync(path.join(mainRoot, 'desktop', 'composition.ts'), 'utf8');
  assert.match(service, /private readonly input: ExportInputPreparer/);
  assert.doesNotMatch(
    exporter,
    /ExportInputPreparer|ExportLibrary|PlatformResolver|collectReferences|selectGames/
  );
  assert.match(composition, /new ExportInputPreparer\(exportLibrary, exportLibrary\)/);
  assert.match(composition, /new RetroPie\(artwork, catalogue,/);
  assert.match(
    composition,
    /new ExportService\(new ExportInputPreparer\(exportLibrary, exportLibrary\), retroPie, retroPie\)/
  );
});

test('RetroPie resolves systems in validation, not in export execution', () => {
  const validator = readFileSync(path.join(retropieRoot, 'retropie-validator.ts'), 'utf8');
  const exporter = readFileSync(path.join(retropieRoot, 'retropie.ts'), 'utf8');
  assert.match(validator, /private resolveFolder\(/);
  assert.match(validator, /this\.resolveFolder\(/);
  assert.match(exporter, /public async export\(/);
  assert.doesNotMatch(exporter, /\.resolveFolder\(|\bprepare\(|gamesBySystem/);
});
