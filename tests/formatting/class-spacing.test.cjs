const assert = require('node:assert/strict');
const { test } = require('node:test');
const prettier = require('prettier');
const { classSpacing } = require('../../scripts/formatting/format.cjs');

async function format(source) {
  return classSpacing(await prettier.format(source, { parser: 'typescript' }), 'example.ts');
}

test('class formatting preserves member groups and restores exactly one boundary blank line', async () => {
  const source =
    'class Example {\n  private a = 1;\n  private b = 2;\n\n  public read() { return this.a; }\n}\n';
  const result = await format(source);
  assert.equal(
    result,
    'class Example {\n\n  private a = 1;\n  private b = 2;\n\n  public read() {\n    return this.a;\n  }\n\n}\n'
  );
  assert.equal(await format(result), result);
});

test('class formatting preserves empty classes, nested classes, comments and literal braces', async () => {
  const source =
    'class Empty {}\nclass Outer {\n  // member\n  public make() {\n    return class Inner {\n      public text = "{}";\n    };\n  }\n  // end\n}\n';
  const result = await format(source);
  assert.match(result, /class Empty \{\}/);
  assert.match(result, /class Outer \{\n\n  \/\/ member/);
  assert.match(result, /class Inner \{\n\n      public text = "\{\}";\n\n    \};/);
  assert.match(result, /  \/\/ end\n\n\}/);
  assert.equal(await format(result), result);
});
