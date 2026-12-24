import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { imports, inside, sourceFiles } from '../helpers/source-inspection';

const root = path.resolve(__dirname, '../../../src/domain');

test('domain contains only model, repositories and services packages with TypeScript sources', () => {
  const entries = readdirSync(root, { withFileTypes: true });
  assert.deepEqual(entries.map((entry) => entry.name).sort(), ['model', 'repositories', 'services']);
  assert.ok(entries.every((entry) => entry.isDirectory()));
  assert.deepEqual(sourceFiles(root, /\.[cm]?jsx?$/), []);
});

test('domain imports resolve to existing source modules', () => {
  const files = [...sourceFiles(path.dirname(root)), ...sourceFiles(path.resolve(root, '../../tests'))];
  const violations = files.flatMap((file) =>
    imports(file)
      .filter((reference) => reference.startsWith('.'))
      .map((reference) => path.resolve(path.dirname(file), reference))
      .filter((target) => inside(root, target))
      .filter((target) => !existsSync(target) && !existsSync(`${target}.ts`))
      .map((target) => `${file}: ${target}`)
  );
  assert.deepEqual(violations, []);
});

test('domain models and rules have no dependencies outside the domain', () => {
  const files = sourceFiles(root);
  assert.ok(files.includes(path.join(root, 'model', 'rom.ts')));
  assert.ok(files.includes(path.join(root, 'model', 'rom-metadata.ts')));
  assert.ok(files.includes(path.join(root, 'model', 'identification.ts')));
  const violations = files.flatMap((file) =>
    imports(file)
      .filter(
        (reference) =>
          !reference.startsWith('.') ||
          (!inside(root, path.resolve(path.dirname(file), reference)) &&
            path.resolve(path.dirname(file), reference) !== path.resolve(root, '../image-identity'))
      )
      .map((reference) => `${path.relative(root, file)}: ${reference}`)
  );
  assert.deepEqual(violations, []);
});

test('ROM persistence adapters implement domain repository ports directly', () => {
  const repositories = path.resolve(root, '../main/database/repositories');
  for (const name of ['rom-artwork']) {
    const file = path.join(repositories, `${name}.ts`);
    assert.ok(
      imports(file).some((reference) => reference.startsWith('../../../domain/repositories/')),
      name
    );
  }
});

test('application services use domain repository ports without backend contract aliases', () => {
  const main = path.resolve(root, '../main');
  const obsolete = ['collection'].map((name) => path.join(main, 'contracts', name));
  for (const file of obsolete) {
    assert.equal(existsSync(`${file}.ts`), false, file);
  }
  const violations = sourceFiles(path.dirname(root)).flatMap((file) =>
    imports(file)
      .filter((reference) =>
        obsolete.includes(path.resolve(path.dirname(file), reference).replace(/\.[cm]?[jt]s$/, ''))
      )
      .map((reference) => `${path.relative(path.dirname(root), file)}: ${reference}`)
  );
  assert.deepEqual(violations, []);
});

function forbiddenTransportImports(file: string, contents?: string): string[] {
  const contracts = path.resolve(root, '../contracts');
  const models = path.join(root, 'model');
  return imports(file, contents).filter((reference) => {
    if (!reference.startsWith('.')) return true;
    const target = path.resolve(path.dirname(file), reference);
    return !inside(contracts, target) && !inside(models, target);
  });
}

test('transport contracts depend only on other contracts and domain models', () => {
  const contracts = path.resolve(root, '../contracts');
  const violations = sourceFiles(contracts).flatMap((file) =>
    forbiddenTransportImports(file).map((reference) => `${path.relative(contracts, file)}: ${reference}`)
  );
  assert.deepEqual(violations, []);
});

test('transport boundary rejects implementation dependencies even in type imports and reexports', () => {
  const file = path.resolve(root, '../contracts/example.ts');
  assert.deepEqual(
    forbiddenTransportImports(
      file,
      `
      import type { RomData } from '../domain/model/rom';
      export type { LibrarySort } from './library';
      import type { Port } from '../domain/repositories/artwork';
      export type { Service } from '../main/services/library';
      type View = import('../renderer/app/LibraryApp').View;
      import type { BrowserWindow } from 'electron';
      const runtime = import('node:fs');
    `
    ),
    [
      '../domain/repositories/artwork',
      '../main/services/library',
      '../renderer/app/LibraryApp',
      'electron',
      'node:fs'
    ]
  );
});

test('domain models do not depend on services or repository ports', () => {
  const models = path.join(root, 'model');
  const violations = sourceFiles(models).flatMap((file) =>
    imports(file)
      .filter(
        (reference) =>
          !inside(models, path.resolve(path.dirname(file), reference)) &&
          path.resolve(path.dirname(file), reference) !== path.resolve(root, '../image-identity')
      )
      .map((reference) => `${path.relative(root, file)}: ${reference}`)
  );
  assert.deepEqual(violations, []);
});

test('metadata editing is an application port, not a canonical domain model', () => {
  const adapter = path.resolve(root, '../main/database/repositories/rom-metadata.ts');
  assert.ok(imports(adapter).includes('../../contracts/rom-metadata'));
  assert.equal(existsSync(path.join(root, 'repositories', 'metadata.ts')), false);
});

test('identification persistence uses the application port', () => {
  const file = path.resolve(root, '../main/database/repositories/identification.ts');
  assert.ok(imports(file).includes('../../contracts/identification'));
  assert.equal(existsSync(path.join(root, 'repositories', 'identification.ts')), false);
});

test('registration persistence uses the application port', () => {
  const file = path.resolve(root, '../main/database/repositories/rom.ts');
  assert.ok(imports(file).includes('../../contracts/rom-registration'));
  assert.equal(existsSync(path.join(root, 'repositories', 'registration.ts')), false);
});

test('transport contracts distinguish domain behavior from shared data', () => {
  const contracts = path.resolve(root, '../contracts');
  const fileDetails = readFileSync(path.join(contracts, 'rom-file-details.ts'), 'utf8');
  const metadata = readFileSync(path.join(contracts, 'rom-metadata.ts'), 'utf8');
  assert.doesNotMatch(fileDetails, /\bas Rom(?:File)?\b/);
  assert.match(metadata, /interface ArtworkCandidate extends RomArtworkData\b/);
  assert.match(metadata, /export type \{ ReferenceCatalogues \} from '..\/domain\/model\/rom-metadata'/);
  assert.match(
    readFileSync(path.join(root, 'model', 'rom-metadata.ts'), 'utf8'),
    /interface ReferenceCatalogues\b/
  );
  assert.doesNotMatch(metadata, /interface ReferenceCatalogues\b/);
  assert.doesNotMatch(
    readFileSync(path.join(root, 'model', 'reference-value.ts'), 'utf8'),
    /interface ReferenceCatalogues\b/
  );
});

test('domain vocabulary does not introduce a collection concept or persistence-specific comparison inputs', () => {
  const violations = sourceFiles(root).flatMap((file) => {
    const source = readFileSync(file, 'utf8');
    return /\b(?:Collection[A-Z]\w*|COLLECTION_\w+|StoredContent|StoredDatGame)\b/.test(source)
      ? [path.relative(root, file)]
      : [];
  });
  assert.deepEqual(violations, []);
});

test('persistence resources use ROM and library vocabulary', () => {
  const database = path.resolve(root, '../main/database');
  for (const directory of ['repositories', 'queries', 'schema']) {
    assert.ok(readdirSync(path.join(database, directory)).every((name) => !/collection/i.test(name)));
  }
  assert.equal(existsSync(path.join(database, 'collection-schema.ts')), false);
});

test('application contracts and services use ROM and library vocabulary', () => {
  const main = path.resolve(root, '../main');
  const packages = ['contracts', 'services/library', 'identification'];
  const violations = packages.flatMap((name) =>
    sourceFiles(path.join(main, name)).flatMap((file) =>
      /collection/i.test(path.relative(main, file)) ||
      /\bCollection[A-Z]\w*\b/.test(readFileSync(file, 'utf8'))
        ? [path.relative(main, file)]
        : []
    )
  );
  assert.deepEqual(violations, []);
});

test('desktop boundaries use library and ROM vocabulary instead of collection identifiers', () => {
  const src = path.dirname(root);
  const files = [
    ...sourceFiles(path.join(src, 'main', 'ipc')),
    ...sourceFiles(path.join(src, 'main', 'desktop')),
    ...sourceFiles(path.join(src, 'preload')),
    ...sourceFiles(path.join(src, 'renderer')),
    path.join(src, 'desktop-api.ts'),
    path.join(src, 'ipc-channels.ts'),
    path.join(src, 'contracts', 'library-api.ts')
  ];
  assert.deepEqual(
    files.filter(
      (file) =>
        /collection/i.test(path.relative(src, file)) ||
        /\b\w*Collection\w*\b|\bcollection:|\bcollectionApi\b/.test(readFileSync(file, 'utf8'))
    ),
    []
  );
});

test('coverage exclusions reference existing application sources', () => {
  const project = path.resolve(root, '../..');
  const exclusions = JSON.parse(
    readFileSync(path.join(project, 'coverage-exclusions.json'), 'utf8')
  ) as Record<string, string>;
  assert.deepEqual(
    Object.keys(exclusions).filter((file) => !existsSync(path.join(project, file))),
    []
  );
});

test('artwork association persistence is separate from cache maintenance', () => {
  const port = readFileSync(path.join(root, 'repositories', 'artwork.ts'), 'utf8');
  const adapter = readFileSync(path.resolve(root, '../main/database/repositories/rom-artwork.ts'), 'utf8');
  const maintenance = readFileSync(path.resolve(root, '../main/contracts/persistence.ts'), 'utf8');
  assert.doesNotMatch(port, /getReferencedArtworkIds/);
  assert.match(maintenance, /getReferencedArtworkIds\(\): Set<string>/);
  assert.match(adapter, /implements RomArtworkRepository, ArtworkReferences/);
});
