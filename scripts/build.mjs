import { mkdir, copyFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, '_site');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of ['index.html', 'styles.css', 'theme.css', 'app.js', 'data.mjs', '.nojekyll', 'robots.txt']) {
  await copyFile(path.join(root, file), path.join(output, file));
}
console.log('Static site built in _site/');
