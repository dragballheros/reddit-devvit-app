import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const roots = ['src/client', 'src/server', 'src/shared'];
const files = [];

const walk = async (dir) => {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walk(path);
    else if (/\.(ts|tsx|css|html|js|mjs)$/.test(entry.name)) files.push(path);
  }
};

for (const root of roots) await walk(root);

const forbidden = [
  /imgur\.com/i,
  /giphy\.com/i,
  /tenor\.com/i,
  /cloudinary\.com/i,
  /googleapis\.com\/.*upload/i,
  /media\.upload\(\s*\{\s*url:\s*['"]https?:\/\/(?!.*redd)/i,
];

for (const file of files) {
  const text = await readFile(file, 'utf8');
  for (const pattern of forbidden) {
    assert.doesNotMatch(text, pattern, `${file} contains a non-Devvit media path: ${pattern}`);
  }
}

const server = await readFile('src/server/index.ts', 'utf8');
assert.match(server, /media\.upload\(\{ url: dataUrl, type: meta\.type \}\)/);
assert.match(server, /media\.upload\(\{ url: dataUrl, type: mediaType \}\)/);
assert.match(server, /sanitizeAdminConfigMedia/);

const client = await readFile('src/client/admin.tsx', 'utf8');
assert.match(client, /\/api\/admin\/upload-asset\/chunk/);
assert.match(client, /\/api\/admin\/upload-asset\/finalize/);
assert.doesNotMatch(client, /fetch\(['"]https?:\/\//);

console.log('MEDIA_AUDIT_PASS');
