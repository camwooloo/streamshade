// Builds dist/streamshade and zips it for the Chrome Web Store, manifest.json at the ZIP root.
import './build.mjs';
import { readFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const { version } = JSON.parse(await readFile('dist/streamshade/manifest.json', 'utf8'));
const zip = path.resolve(`dist/streamshade-${version}.zip`);
await rm(zip, { force: true });
execFileSync('zip', ['-r', '-X', '-q', zip, '.'], { cwd: 'dist/streamshade', stdio: 'inherit' });
console.log(`Packaged ${zip}`);
