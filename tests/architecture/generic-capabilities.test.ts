import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { channels } from '../../src/ipc-channels';
import { inside, sourceFiles } from '../helpers/source-inspection';

const root = path.resolve(__dirname, '../../../src');

test('generic application code does not select concrete plugin implementations', () => {
  const implementations = path.join(root, 'main', 'plugins', 'implementations');
  const builtins = new Set(
    readdirSync(implementations, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name.toLowerCase())
  );
  assert.ok(builtins.size > 0);
  // Registration and initial user preferences may name built-in plugins; feature workflows may not.
  const registrationAndDefaults = new Set(
    [
      'main/desktop/composition.ts',
      'main/desktop/builtin-configurations.ts',
      'settings/default-settings.ts'
    ].map((file) => path.join(root, file))
  );
  const violations: string[] = [];
  for (const file of sourceFiles(root)) {
    if (!inside(implementations, file) && !registrationAndDefaults.has(file)) {
      const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
      function visit(node: ts.Node): void {
        if (ts.isStringLiteralLike(node) && builtins.has(node.text.toLowerCase())) {
          violations.push(`${path.relative(root, file)}: ${node.text}`);
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
  }
  assert.deepEqual(violations, []);
});

test('export mappings use plugin configuration rather than a built-in transport endpoint', () => {
  assert.ok(Object.values(channels).every((channel) => !/(?:retropie|libretro|launchbox)/i.test(channel)));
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
  assert.equal(Object.hasOwn(channels, 'runPluginAction'), false);
  assert.equal(Object.hasOwn(channels, 'cancelPluginAction'), false);
  assert.equal(Object.hasOwn(channels, 'onPluginActionProgress'), false);
  assert.equal(channels.listMetadataCatalogueProviders, 'metadata:catalogue-providers');
  assert.equal(channels.getMetadataCatalogueStatus, 'metadata:catalogue-status');
  assert.equal(channels.refreshMetadataCatalogue, 'metadata:catalogue-refresh');
  assert.equal(channels.cancelMetadataCatalogueUpdate, 'metadata:catalogue-cancel');
  assert.equal(channels.onMetadataCatalogueProgress, 'metadata:catalogue-progress');
});

test('metadata presentation exposes catalogue operations rather than generic plugin action dispatch', () => {
  const files = ['MetadataPanel.tsx', 'useMetadata.ts'];
  for (const file of files) {
    const source = readFileSync(path.join(root, 'renderer', 'features', 'metadata', file), 'utf8');
    assert.doesNotMatch(
      source,
      /\b(?:runPluginAction|cancelPluginAction|actionRunning|actionProgress|actionMessage)\b/
    );
    for (const operation of ['refreshCatalogue', 'cancelCatalogueUpdate']) {
      assert.ok(source.includes(operation), `${file}: missing ${operation}`);
    }
  }
});

test('capability discovery and configuration access do not use aggregate plugin management', () => {
  assert.equal(Object.hasOwn(channels, 'listPlugins'), false);
  assert.equal(channels.listPluginConfigurations, 'plugins:list-configurations');
  assert.equal(channels.listExporters, 'plugins:list-exporters');
  assert.equal(channels.listMetadataProviders, 'plugins:list-metadata-providers');
  assert.equal(channels.listArtworkProviders, 'plugins:list-artwork-providers');
  const source = readFileSync(path.join(root, 'contracts/plugins/configuration.ts'), 'utf8');
  assert.doesNotMatch(source, /\b(?:PluginInfo|PluginCapability|listPlugins)\b/);
});

test('the desktop composition root does not define plugin mapping schemas or validators', () => {
  const source = readFileSync(path.join(root, 'main/desktop/composition.ts'), 'utf8');
  assert.doesNotMatch(source, /\b(?:MappingConfiguration|validate\w+Mappings)\b/);
});

test('feature discovery requests only the relevant capability lists', () => {
  const features = [
    ['export/useExport.ts', ['listExporters']],
    ['metadata/EnrichmentController.ts', ['listMetadataProviders', 'listArtworkProviders']],
    [
      'metadata/useMetadata.ts',
      ['listMetadataProviders', 'listArtworkProviders', 'listMetadataCatalogueProviders']
    ],
    ['settings/useSettings.ts', ['listMetadataProviders', 'listCollectionArtworkProviders']]
  ] as const;
  const discovery =
    /\b(?:listExporters|listMetadataProviders|listArtworkProviders|listCollectionArtworkProviders|listMetadataCatalogueProviders|listPluginConfigurations|listPlugins)\b/g;
  for (const [file, expected] of features) {
    const source = readFileSync(path.join(root, 'renderer/features', file), 'utf8');
    assert.deepEqual([...new Set(source.match(discovery) ?? [])].sort(), [...expected].sort(), file);
  }
});
