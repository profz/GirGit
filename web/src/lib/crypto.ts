const AES_MAGIC = new TextEncoder().encode('GIRGIT1');
const SALT_LEN = 16;
const IV_LEN = 12;
const PBKDF2_ITERATIONS = 100_000;

async function readBlobAsArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsArrayBuffer(blob);
  });
}

export async function computeSha256Hex(input: Blob | ArrayBuffer | Uint8Array): Promise<string> {
  let bytes: ArrayBuffer;
  if (input instanceof Uint8Array) {
    bytes = input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength) as ArrayBuffer;
  } else if (
    input instanceof Blob ||
    typeof (input as unknown as Blob).arrayBuffer === 'function'
  ) {
    bytes = await readBlobAsArrayBuffer(input as Blob);
  } else {
    bytes = input;
  }
  const sameRealmView = new Uint8Array(bytes);
  const digest = await crypto.subtle.digest('SHA-256', sameRealmView);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function deriveAesKey(password: string, salt: Uint8Array, usage: KeyUsage[]): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usage,
  );
}

/**
 * Encrypts a File client-side with AES-256-GCM before uploading to the lossless
 * video encoder. Prepends `GIRGIT1` + 16-byte salt + 12-byte IV.
 */
export async function encryptFileAesGcm(file: File, password: string): Promise<File> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LEN));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));
  const key = await deriveAesKey(password, salt, ['encrypt']);
  const plaintext = await readBlobAsArrayBuffer(file);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext),
  );

  const combined = new Uint8Array(AES_MAGIC.length + SALT_LEN + IV_LEN + ciphertext.length);
  combined.set(AES_MAGIC, 0);
  combined.set(salt, AES_MAGIC.length);
  combined.set(iv, AES_MAGIC.length + SALT_LEN);
  combined.set(ciphertext, AES_MAGIC.length + SALT_LEN + IV_LEN);

  return new File([combined], `${file.name}.enc`, { type: 'application/octet-stream' });
}

export function isGirGitEncryptedPayload(data: Uint8Array): boolean {
  if (data.length < AES_MAGIC.length + SALT_LEN + IV_LEN) return false;
  for (let i = 0; i < AES_MAGIC.length; i++) {
    if (data[i] !== AES_MAGIC[i]) return false;
  }
  return true;
}

export async function decryptBytesAesGcm(
  buffer: ArrayBuffer | Uint8Array,
  password: string,
): Promise<Uint8Array> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (!isGirGitEncryptedPayload(bytes)) {
    throw new Error('Payload does not have a valid GirGit AES-256-GCM header.');
  }

  const saltStart = AES_MAGIC.length;
  const ivStart = saltStart + SALT_LEN;
  const dataStart = ivStart + IV_LEN;

  const salt = bytes.slice(saltStart, ivStart);
  const iv = bytes.slice(ivStart, dataStart);
  const ciphertext = bytes.slice(dataStart);

  const key = await deriveAesKey(password, salt, ['decrypt']);
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
  return new Uint8Array(plaintext);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exp);
  return `${value.toFixed(value >= 10 || exp === 0 ? 0 : 1)} ${units[exp]}`;
}
