import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

const mainRoot = path.resolve(__dirname, '../../../src/main');
const exportRoot = path.join(mainRoot, 'plugins', 'export');
const retropieRoot = path.join(mainRoot, 'plugins', 'implementations', 'retropie');

function inside(directory: string, file: string): boolean {
  const relative = path.relative(directory, file);
  return (
    relative === '' ||
    (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  );
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(file) : entry.name.endsWith('.ts') ? [file] : [];
  });
}

function imports(file: string): string[] {
  const source = readFileSync(file, 'utf8');
  return ts.preProcessFile(source, true, true).importedFiles.map((item) => item.fileName);
}

test('export infrastructure does not depend on Electron, IPC or the RetroPie strategy', () => {
  const files = [...sourceFiles(exportRoot), ...sourceFiles(retropieRoot)];
  assert.equal(existsSync(path.join(exportRoot, 'export-service.ts')), false);
  assert.equal(existsSync(path.join(exportRoot, 'export-execution-guard.ts')), false);
  assert.equal(existsSync(path.join(exportRoot, 'prepared-export.ts')), false);
  const exporter = path.join(retropieRoot, 'retropie-exporter.ts');
  assert.ok(files.includes(exporter));
  assert.equal(existsSync(path.join(mainRoot, 'components', 'concurrency', 'exclusive-operation.ts')), false);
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

test('export IPC resolves exporters directly and only uses public infrastructure entry points', () => {
  const file = path.join(mainRoot, 'ipc', 'export-ipc.ts');
  const references = imports(file).filter(
    (reference) =>
      reference.startsWith('.') && inside(exportRoot, path.resolve(path.dirname(file), reference))
  );
  assert.deepEqual(references, []);
  assert.ok(imports(file).includes('../plugins/capabilities'));
  const source = readFileSync(file, 'utf8');
  assert.match(source, /RegistryView<Exporter>/);
  assert.doesNotMatch(source, /ExportService/);
});

test('export capability exposes execution without filesystem planning types', () => {
  const file = path.join(mainRoot, 'plugins', 'capabilities', 'exporter.ts');
  const source = readFileSync(file, 'utf8');
  assert.doesNotMatch(source, /\bpreview\(|ExportPlan|fingerprint/i);
  assert.match(source, /\bexecute\(/);
  assert.doesNotMatch(
    source,
    /ExportDefinition|ExportDraft|ExportEntry|FileOperation|FileDestination|ExportTargetOptions/
  );
  assert.equal(existsSync(path.join(exportRoot, 'export-definition.ts')), false);
  assert.equal(existsSync(path.join(mainRoot, 'plugins', 'capabilities', 'export-definition.ts')), false);
});

test('reusable export components do not depend on application models or packages', () => {
  const componentsRoot = path.join(mainRoot, 'components');
  const utilsRoot = path.join(mainRoot, 'utils');
  const files = sourceFiles(componentsRoot);
  assert.ok(files.includes(path.join(componentsRoot, 'file-operations', 'file-destination.ts')));
  for (const obsolete of ['file-operation.ts', 'file-operation-planner.ts', 'file-operation-executor.ts']) {
    assert.equal(existsSync(path.join(componentsRoot, 'file-operations', obsolete)), false);
  }
  assert.equal(existsSync(path.join(componentsRoot, 'file-operations', 'file-operation-hash.ts')), false);
  assert.ok(files.includes(path.join(componentsRoot, 'emulationstation', 'gamelist-document.ts')));
  const violations = files.flatMap((file) =>
    imports(file)
      .filter((reference) => {
        if (reference.startsWith('.')) {
          const target = path.resolve(path.dirname(file), reference);
          return (
            !inside(componentsRoot, target) &&
            !inside(utilsRoot, target) &&
            target !== path.resolve(mainRoot, '../contracts/registry-identity')
          );
        }
        return /^electron(?:\/|$)/.test(reference);
      })
      .map((reference) => `${path.relative(mainRoot, file)}: ${reference}`)
  );
  assert.deepEqual(violations, []);
});

test('export input preparation is composed rather than coupled to the exporter repository', () => {
  assert.equal(existsSync(path.join(exportRoot, 'export-input.ts')), false);
  const input = readFileSync(path.join(exportRoot, 'export-input-preparer.ts'), 'utf8');
  const exporter = readFileSync(path.join(retropieRoot, 'retropie-exporter.ts'), 'utf8');
  const composition = readFileSync(path.join(mainRoot, 'desktop', 'composition.ts'), 'utf8');
  assert.match(input, /class ExportInputPreparer/);
  assert.match(exporter, /private readonly input: ExportInputPreparer/);
  assert.doesNotMatch(exporter, /ExportLibrary|prepareExportInput/);
  assert.match(composition, /new ExportInputPreparer\(roms\)/);
});

test('RetroPie resolves systems separately from ROM reference collection', () => {
  assert.equal(existsSync(path.join(retropieRoot, 'retropie-rom.ts')), false);
  const resolver = readFileSync(path.join(retropieRoot, 'retropie-platform-resolver.ts'), 'utf8');
  assert.equal(existsSync(path.join(retropieRoot, 'retropie-export-builder.ts')), false);
  const operation = readFileSync(path.join(retropieRoot, 'retropie-export.ts'), 'utf8');
  const exporter = readFileSync(path.join(retropieRoot, 'retropie-exporter.ts'), 'utf8');
  assert.match(resolver, /class RetroPiePlatformResolver/);
  assert.match(resolver, /public resolveSystem\(/);
  assert.doesNotMatch(resolver, /resolveRom|LibraryEntry|archive-formats|node:path/);
  assert.match(operation, /public async execute\(/);
  assert.doesNotMatch(operation, /static prepare\(|private constructor\(|inspectContainedFile/);
  assert.match(operation, /private collectGames\(/);
  assert.doesNotMatch(operation, /private prepared/);
  assert.doesNotMatch(operation, /seenDestinations/);
  assert.match(exporter, /new RetroPieExport\([^;]+\)\.execute\(\)/);
});
