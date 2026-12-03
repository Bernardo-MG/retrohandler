import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { channels } from '../../src/ipc-channels';

const root = path.resolve(__dirname, '../../../src');

test('generic capability workflows do not select built-in providers or exporters', () => {
  const files = [
    'main/ipc/metadata-ipc.ts',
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
  assert.equal(existsSync(path.join(root, 'main/metadata/artwork-service.ts')), false);
  assert.equal(existsSync(path.join(root, 'main/metadata/metadata-service.ts')), false);
});

test('export mappings use plugin configuration rather than a built-in transport endpoint', () => {
  assert.equal(Object.hasOwn(channels, 'getRetroPieMappings'), false);
  assert.equal(
    Object.values(channels).some((channel: string) => channel === 'export:retropie-mappings'),
    false
  );
  assert.equal(channels.getPluginConfiguration, 'plugins:get-configuration');
});

test('export presentation and artwork styling do not name concrete integrations', () => {
  const renderer = path.join(root, 'renderer');
  const exportRoot = path.join(renderer, 'features', 'export');
  const files = [
    ...readdirSync(exportRoot)
      .filter((file) => file.endsWith('.tsx'))
      .map((file) => path.join(exportRoot, file)),
    path.join(renderer, 'app', 'AppView.tsx'),
    path.join(renderer, 'styles', 'library.css'),
    path.join(renderer, 'styles', 'preferences.css'),
    path.join(renderer, 'features', 'metadata', 'MetadataPanel.tsx')
  ];
  const violations = files.filter(
    (file) =>
      /launchbox|retropie|libretro/i.test(file) ||
      /launchbox|retropie|libretro/i.test(readFileSync(file, 'utf8'))
  );
  assert.deepEqual(violations, []);
});

test('metadata catalogue operations use explicit transport without concrete integration names', () => {
  const files = [
    'ipc-channels.ts',
    'main/ipc/metadata-ipc.ts',
    'main/ipc/metadata-catalogue-ipc.ts',
    'main/ipc/plugins-ipc.ts',
    'preload/api/metadata-api.ts',
    'preload/api/plugins-api.ts',
    'renderer/features/metadata/MetadataController.ts',
    'renderer/features/metadata/MetadataPanel.tsx',
    'renderer/features/metadata/metadata-model.ts',
    'renderer/features/metadata/useMetadata.ts'
  ];
  const violations = files.filter((file) =>
    /launchbox|libretro|retropie/i.test(readFileSync(path.join(root, file), 'utf8'))
  );
  assert.deepEqual(violations, []);
  assert.equal(existsSync(path.join(root, 'main/plugins/plugin-action-service.ts')), false);
  assert.equal(existsSync(path.join(root, 'main/metadata/metadata-catalogue-service.ts')), false);
  assert.equal(Object.hasOwn(channels, 'runPluginAction'), false);
  assert.equal(Object.hasOwn(channels, 'cancelPluginAction'), false);
  assert.equal(Object.hasOwn(channels, 'onPluginActionProgress'), false);
  assert.equal(channels.listMetadataCatalogueProviders, 'metadata:catalogue-providers');
  assert.equal(channels.downloadMetadataCatalogue, 'metadata:catalogue-download');
  assert.equal(channels.importMetadataCatalogue, 'metadata:catalogue-import');
  assert.equal(channels.cancelMetadataCatalogueUpdate, 'metadata:catalogue-cancel');
  assert.equal(channels.onMetadataCatalogueProgress, 'metadata:catalogue-progress');
  const discovery = readFileSync(path.join(root, 'main/ipc/capability-discovery-ipc.ts'), 'utf8');
  assert.doesNotMatch(discovery, /MetadataCatalogue|PluginAction|catalogue|actions/);
});

test('metadata presentation exposes catalogue operations rather than generic plugin action dispatch', () => {
  const files = ['MetadataPanel.tsx', 'useMetadata.ts'];
  for (const file of files) {
    const source = readFileSync(path.join(root, 'renderer', 'features', 'metadata', file), 'utf8');
    assert.doesNotMatch(
      source,
      /\b(?:runPluginAction|cancelPluginAction|actionRunning|actionProgress|actionMessage)\b/
    );
    for (const operation of ['downloadCatalogue', 'importCatalogue', 'cancelCatalogueUpdate']) {
      assert.ok(source.includes(operation), `${file}: missing ${operation}`);
    }
  }
});

test('capability discovery and configuration access do not use aggregate plugin management', () => {
  for (const former of [
    'plugin-management-service.ts',
    'capability-discovery.ts',
    'plugin-configuration-access.ts'
  ]) {
    assert.equal(existsSync(path.join(root, 'main/plugins', former)), false);
  }
  assert.equal(Object.hasOwn(channels, 'listPlugins'), false);
  assert.equal(channels.listPluginConfigurations, 'plugins:list-configurations');
  assert.equal(channels.listExporters, 'plugins:list-exporters');
  assert.equal(channels.listMetadataProviders, 'plugins:list-metadata-providers');
  assert.equal(channels.listArtworkProviders, 'plugins:list-artwork-providers');
  const source = readFileSync(path.join(root, 'contracts/plugins/contracts.ts'), 'utf8');
  assert.doesNotMatch(source, /\b(?:PluginInfo|PluginCapability|listPlugins)\b/);
});

test('the desktop composition root does not define plugin mapping schemas or validators', () => {
  const source = readFileSync(path.join(root, 'main/desktop/composition.ts'), 'utf8');
  assert.doesNotMatch(source, /\b(?:MappingConfiguration|validate\w+Mappings)\b/);
});

test('feature discovery requests only the relevant capability lists', () => {
  const features = [
    ['export/useExport.ts', ['listExporters']],
    [
      'metadata/useMetadata.ts',
      ['listMetadataProviders', 'listArtworkProviders', 'listMetadataCatalogueProviders']
    ],
    ['settings/useSettings.ts', ['listMetadataProviders', 'listArtworkProviders']]
  ] as const;
  const discovery =
    /\b(?:listExporters|listMetadataProviders|listArtworkProviders|listMetadataCatalogueProviders|listPluginConfigurations|listPlugins)\b/g;
  for (const [file, expected] of features) {
    const source = readFileSync(path.join(root, 'renderer/features', file), 'utf8');
    assert.deepEqual([...new Set(source.match(discovery) ?? [])].sort(), [...expected].sort(), file);
  }
});
