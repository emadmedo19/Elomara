import { readFile } from 'node:fs/promises';
import { PutObjectCommand, GetObjectCommand, ListObjectsV2Command, DeleteObjectsCommand } from '@aws-sdk/client-s3';
import { createHash } from 'node:crypto';
import { storageClient } from './storage-client.mjs';

const sha = process.env.GITHUB_SHA;
if (!/^[a-f0-9]{40}$/.test(sha || '')) throw new Error('Invalid release SHA');
const { client, endpoint } = await storageClient();
const bucket = 'bunyan-ota';
const bundle = await readFile(`ota-upload/${sha}.zip`);
const checksum = createHash('sha256').update(bundle).digest('hex');
const manifest = Buffer.from(JSON.stringify({
  bundleId: sha,
  url: `${endpoint}/${bucket}/bundles/${sha}.zip`,
  checksum,
}));
try {
  const put = async (key, body, contentType, cacheControl) => {
    await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body,
      ContentType: contentType, CacheControl: cacheControl }));
    const saved = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!saved.Body || createHash('sha256').update(await saved.Body.transformToByteArray()).digest('hex')
      !== createHash('sha256').update(body).digest('hex')) throw new Error(`OTA verification failed for ${key}`);
  };
  await put(`bundles/${sha}.zip`, bundle, 'application/zip', 'public,max-age=31536000,immutable');
  // The manifest is published last: clients never see a reference to a missing bundle.
  await put('latest.json', manifest, 'application/json', 'no-cache');
  console.log(`Verified Neon OTA publication: ${sha}`);
  // Retain the live bundle plus two newest rollback bundles. Never touch other objects.
  const liveKey = `bundles/${sha}.zip`;
  const objects = [];
  let token;
  do {
    const page = await client.send(new ListObjectsV2Command({
      Bucket: bucket, Prefix: 'bundles/', ContinuationToken: token,
    }));
    objects.push(...(page.Contents || []).filter(o => /^bundles\/[a-f0-9]{40}\.zip$/.test(o.Key || '')));
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
    if (page.IsTruncated && !token) throw new Error('Incomplete OTA listing; refusing cleanup');
  } while (token);
  if (!objects.some(o => o.Key === liveKey)) throw new Error('Live bundle missing from listing; refusing cleanup');
  objects.sort((a, b) => (b.LastModified?.getTime() || 0) - (a.LastModified?.getTime() || 0));
  const keep = new Set([liveKey, ...objects.filter(o => o.Key !== liveKey).slice(0, 2).map(o => o.Key)]);
  const stale = objects.filter(o => !keep.has(o.Key)).map(o => ({ Key: o.Key }));
  // Recheck the authoritative manifest before any deletion.
  const current = await client.send(new GetObjectCommand({ Bucket: bucket, Key: 'latest.json' }));
  if (!current.Body || JSON.parse(await current.Body.transformToString()).bundleId !== sha)
    throw new Error('OTA manifest changed; refusing cleanup');
  for (let i = 0; i < stale.length; i += 1000) {
    const result = await client.send(new DeleteObjectsCommand({
      Bucket: bucket, Delete: { Objects: stale.slice(i, i + 1000), Quiet: true },
    }));
    if (result.Errors?.length) throw new Error('Some old OTA bundles could not be removed');
  }
  console.log(`OTA retention: kept ${keep.size}, removed ${stale.length} old bundles`);
} finally { client.destroy(); }
