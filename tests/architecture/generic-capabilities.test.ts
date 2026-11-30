import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { channels } from '../../src/ipc-channels';

const root = path.resolve(__dirname, '../../../src');

test('generic capability workflows do not select built-in providers or exporters', () => {
  const files = [
    'main/metadata/metadata-service.ts',
    'main/metadata/artwork-service.ts',
    'main/export/export-service.ts',
    'renderer/features/metadata/MetadataController.ts',
    'renderer/features/export/ExportController.ts'
  ];
  const builtins = new Set(['launchbox', 'libretro', 'retropie']);
  const violations: string[] = [];
  for (const file of files) {
    const source = ts.createSourceFile(
      file,
      readFileSync(path.join(root, file), 'utf8'),
      ts.ScriptTarget.Latest,
      true
    );
    function visit(node: ts.Node): void {
      if (ts.isStringLiteralLike(node) && builtins.has(node.text)) {
        violations.push(`${file}: ${node.text}`);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  assert.deepEqual(violations, []);
});

test('export mappings use plugin configuration rather than a built-in transport endpoint', () => {
  assert.equal(Object.hasOwn(channels, 'getRetroPieMappings'), false);
  assert.equal(
    Object.values(channels).some((channel: string) => channel === 'export:retropie-mappings'),
    false
  );
  assert.equal(channels.getPluginConfiguration, 'plugins:get-configuration');
});
