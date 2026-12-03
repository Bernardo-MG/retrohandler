import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

test('metadata IPC does not depend on concrete metadata providers', () => {
  const file = path.resolve(__dirname, '../../../src/main/ipc/metadata-ipc.ts');
  const imports = ts.preProcessFile(readFileSync(file, 'utf8'), true, true).importedFiles;
  assert.deepEqual(
    imports.map((item) => item.fileName).filter((reference) => /(?:launchbox|libretro)\//.test(reference)),
    []
  );
});

test('metadata and artwork contracts have explicit owners instead of shared re-exports', () => {
  const root = path.resolve(__dirname, '../../../src');
  const shared = readFileSync(path.join(root, 'shared.ts'), 'utf8');
  const sharedTree = ts.createSourceFile('shared.ts', shared, ts.ScriptTarget.Latest, true);
  const relocated = [
    'MetadataFields',
    'GameMetadata',
    'GameMetadataInput',
    'MetadataCandidate',
    'MetadataSearch',
    'ProviderMetadata',
    'CoverChoice',
    'CoverLookup',
    'CoverSearch',
    'RomTarget',
    'MetadataPreferences'
  ];
  for (const statement of sharedTree.statements) {
    if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) {
      assert.ok(!relocated.includes(statement.name.text), statement.name.text);
    }
    assert.ok(!ts.isExportDeclaration(statement), 'shared.ts must not re-export relocated contracts');
  }
  assert.doesNotMatch(shared, /\bMetadataTarget\b/);
  const providers = readFileSync(path.join(root, 'main/plugins/capabilities/metadata-provider.ts'), 'utf8');
  assert.doesNotMatch(providers, /\bGameMetadataInput\b/);
});
