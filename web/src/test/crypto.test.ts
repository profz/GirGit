import { describe, expect, it } from 'vitest';
import {
  computeSha256Hex,
  decryptBytesAesGcm,
  encryptFileAesGcm,
  formatBytes,
  isGirGitEncryptedPayload,
} from '@/lib/crypto';

describe('crypto utilities', () => {
  it('computes deterministic SHA-256 hex digest', async () => {
    const data = new TextEncoder().encode('hello girgit');
    const hash1 = await computeSha256Hex(data);
    const hash2 = await computeSha256Hex(new Blob([data]));
    expect(hash1).toHaveLength(64);
    expect(hash1).toBe(hash2);
  });

  it('encrypts and decrypts a file round-trip with AES-256-GCM', async () => {
    const originalBytes = new TextEncoder().encode('Secret GirGit payload 1234567890!');
    const file = new File([originalBytes], 'secret.txt', { type: 'text/plain' });

    const encryptedFile = await encryptFileAesGcm(file, 'correct-horse-battery');
    expect(encryptedFile.name).toBe('secret.txt.enc');

    const encryptedBytes = new Uint8Array(await encryptedFile.arrayBuffer());
    expect(isGirGitEncryptedPayload(encryptedBytes)).toBe(true);

    const decryptedBytes = await decryptBytesAesGcm(encryptedBytes, 'correct-horse-battery');
    expect(new TextDecoder().decode(decryptedBytes)).toBe('Secret GirGit payload 1234567890!');
    expect(await computeSha256Hex(decryptedBytes)).toBe(await computeSha256Hex(originalBytes));
  });

  it('rejects wrong password on AES-256-GCM decryption', async () => {
    const file = new File([new TextEncoder().encode('top secret')], 'note.txt');
    const encrypted = await encryptFileAesGcm(file, 'password-one');
    const buf = await encrypted.arrayBuffer();

    await expect(decryptBytesAesGcm(buf, 'wrong-password')).rejects.toThrow();
  });

  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(10 * 1024 * 1024)).toBe('10 MB');
  });
});
