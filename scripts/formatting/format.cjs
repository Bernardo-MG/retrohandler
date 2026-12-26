const fs = require('node:fs');
const path = require('node:path');
const prettier = require('prettier');
const ts = require('typescript');

const patterns = [
  'src/**/*.{ts,tsx,css,json}',
  'tests/**/*.{ts,cjs}',
  'scripts/**/*.cjs',
  'vite.config.ts',
  '*.json',
  'index.html',
  'eslint.config.cjs'
];

// Prettier removes blank lines at class boundaries. Restore the source style
// using syntax positions rather than matching braces in strings or comments.
function classSpacing(source, filename) {
  const tree = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const edits = [];
  function visit(node) {
    if ((ts.isClassDeclaration(node) || ts.isClassExpression(node)) && node.members.length) {
      const start = node.members.pos;
      const end = node.end - 1;
      const leading = source.slice(start).match(/^\s*/)[0];
      const trailing = source.slice(0, end).match(/\s*$/)[0];
      const openingIndent = leading.slice(leading.lastIndexOf('\n') + 1);
      const closingIndent = trailing.slice(trailing.lastIndexOf('\n') + 1);
      edits.push([start, start + leading.length, `\n\n${openingIndent}`]);
      edits.push([end - trailing.length, end, `\n\n${closingIndent}`]);
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  for (const [start, end, replacement] of edits.sort((a, b) => b[0] - a[0])) {
    source = source.slice(0, start) + replacement + source.slice(end);
  }
  return source;
}

async function main() {
  const mode = process.argv[2];
  if (mode !== '--check' && mode !== '--write') {
    throw new Error('Expected --check or --write.');
  }
  let changed = 0;
  const files = [...new Set(fs.globSync(patterns))].sort();
  for (const filename of files) {
    const info = await prettier.getFileInfo(filename, { ignorePath: ['.prettierignore', '.gitignore'] });
    if (!info.ignored && info.inferredParser) {
      const original = fs.readFileSync(filename, 'utf8');
      const config = await prettier.resolveConfig(filename, { editorconfig: true });
      let formatted = await prettier.format(original, { ...config, filepath: filename });
      if (filename.startsWith(`src${path.sep}`) && /\.tsx?$/.test(filename)) {
        formatted = classSpacing(formatted, filename);
      }
      if (formatted !== original) {
        changed++;
        console.log(filename);
        if (mode === '--write') {
          fs.writeFileSync(filename, formatted);
        }
      }
    }
  }
  console.log(`${changed} file(s) ${mode === '--write' ? 'formatted' : 'require formatting'}.`);
  if (mode === '--check' && changed) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { classSpacing };
