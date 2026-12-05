import { spawnSync } from 'node:child_process';
import { appendFile } from 'node:fs/promises';
import { storageClient } from './storage-client.mjs';

const result = spawnSync('neon/node_modules/.bin/neon', ['functions', 'get', 'elomara', '--project-id',
  'misty-glitter-45861249', '--branch', 'br-ancient-thunder-be36ds8e', '--output', 'json'], { encoding: 'utf8' });
if (result.status !== 0) throw new Error('Cannot resolve deployed Neon backend; output omitted');
const data = JSON.parse(result.stdout);
const base = (data.function || data).invocation_url;
if (typeof base !== 'string' || !base.startsWith('https://')) throw new Error('No HTTPS backend URL');
const config = [
  'VITE_BACKEND_PROVIDER=neon',
  'VITE_NEON_CANDIDATE=true',
  `VITE_NEON_FUNCTIONS_URL=${new URL(base).origin}`,
];
if (process.env.VITE_PLAY_ONLY !== 'true') {
  const { client, endpoint } = await storageClient();
  client.destroy();
  config.push(`VITE_OTA_BASE_URL=${endpoint}/bunyan-ota`);
}
await appendFile(process.env.GITHUB_ENV, config.join('\n') + '\n');
console.log('Neon Android endpoints configured (no credentials included in the app)');
