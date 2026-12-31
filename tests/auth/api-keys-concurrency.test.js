import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApiKey, listApiKeys, verifyApiKey, revokeApiKey } from '../../src/auth/api-keys.js';

const ROUNDS = 30;

describe('API keys used at the same time', () => {
  let dir;
  let file;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sh-api-keys-'));
    file = path.join(dir, 'api-keys.json');
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('keeps a key revoked when it is verified during the revocation', async () => {
    for (let i = 0; i < ROUNDS; i += 1) {
      const { record, rawKey } = await createApiKey({ name: `Key ${i}` }, file);
      await Promise.all([
        verifyApiKey(rawKey, file),
        revokeApiKey(record.id, file),
        verifyApiKey(rawKey, file),
      ]);
      const saved = (await listApiKeys(file)).find(k => k.id === record.id);
      expect(saved.revokedAt).not.toBeNull();
      expect(await verifyApiKey(rawKey, file)).toBeNull();
    }
  });

  it('keeps a new key when another key is verified during its creation', async () => {
    const { rawKey } = await createApiKey({ name: 'In use' }, file);
    for (let i = 0; i < ROUNDS; i += 1) {
      const [, created] = await Promise.all([
        verifyApiKey(rawKey, file),
        createApiKey({ name: `New ${i}` }, file),
        verifyApiKey(rawKey, file),
      ]);
      const ids = (await listApiKeys(file)).map(k => k.id);
      expect(ids).toContain(created.record.id);
    }
    expect(await listApiKeys(file)).toHaveLength(ROUNDS + 1);
  });

  it('carries on after a failed file operation', async () => {
    const broken = path.join(dir, 'broken.json');
    await fs.writeFile(broken, 'not json');
    const [failed, created] = await Promise.allSettled([
      createApiKey({ name: 'Fails' }, broken),
      createApiKey({ name: 'Works' }, file),
    ]);
    expect(failed.status).toBe('rejected');
    expect(created.status).toBe('fulfilled');
    const { record, rawKey } = created.value;
    expect((await verifyApiKey(rawKey, file)).id).toBe(record.id);
    expect((await revokeApiKey(record.id, file)).revokedAt).toBeTruthy();
  });
});
