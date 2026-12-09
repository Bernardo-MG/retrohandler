const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const source = path.join(root, 'src', 'main');
const targets = {
  electron: path.join(root, 'dist-electron', 'main'),
  tests: path.join(root, 'dist-tests', 'src', 'main')
};

function copySql(from, to) {
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const input = path.join(from, entry.name);
    const output = path.join(to, entry.name);
    if (entry.isDirectory()) {
      copySql(input, output);
    } else if (entry.isFile() && entry.name.endsWith('.sql')) {
      fs.mkdirSync(to, { recursive: true });
      fs.copyFileSync(input, output);
    }
  }
}

// Incremental builds must not load a catalogue that has moved or been deleted.
function removeObsoleteSql(from, to) {
  if (!fs.existsSync(to)) {
    return;
  }
  for (const entry of fs.readdirSync(to, { withFileTypes: true })) {
    const input = path.join(from, entry.name);
    const output = path.join(to, entry.name);
    if (entry.isDirectory()) {
      removeObsoleteSql(input, output);
    } else if (entry.isFile() && entry.name.endsWith('.sql') && !fs.existsSync(input)) {
      fs.unlinkSync(output);
    }
  }
}

const target = process.argv[2];
if (!Object.hasOwn(targets, target)) {
  throw new Error('Usage: copy-sql.cjs electron|tests');
}
removeObsoleteSql(source, targets[target]);
copySql(source, targets[target]);
