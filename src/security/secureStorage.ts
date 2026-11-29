import * as SecureStore from 'expo-secure-store';

export const MPIN_STORAGE_KEY = 'rently_mpin_hash';

const HASH_VERSION = 'v1';
const HASH_ITERATIONS = 512;
const SALT_BYTES = 16;

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
] as const;

const SHA256_INIT = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
  0x1f83d9ab, 0x5be0cd19,
] as const;

let fallbackCounter = 0;

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

function encodeUtf8Bytes(input: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input);
  }
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

export function sha256Hex(message: string): string {
  const bytes = encodeUtf8Bytes(message);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  const hash = Uint32Array.from(SHA256_INIT);
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = hash[0];
    let b = hash[1];
    let c = hash[2];
    let d = hash[3];
    let e = hash[4];
    let f = hash[5];
    let g = hash[6];
    let h = hash[7];

    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    hash[0] = (hash[0] + a) >>> 0;
    hash[1] = (hash[1] + b) >>> 0;
    hash[2] = (hash[2] + c) >>> 0;
    hash[3] = (hash[3] + d) >>> 0;
    hash[4] = (hash[4] + e) >>> 0;
    hash[5] = (hash[5] + f) >>> 0;
    hash[6] = (hash[6] + g) >>> 0;
    hash[7] = (hash[7] + h) >>> 0;
  }

  return Array.from(hash)
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('');
}

function generateSaltHex(): string {
  const bytes = new Uint8Array(SALT_BYTES);
  const cryptoObj = (
    globalThis as { crypto?: { getRandomValues?: (arr: Uint8Array) => Uint8Array } }
  ).crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
    return Array.from(bytes)
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  }

  fallbackCounter += 1;
  const entropy = `${Date.now()}:${Math.random()}:${Math.random()}:${fallbackCounter}`;
  return sha256Hex(entropy).slice(0, SALT_BYTES * 2);
}

function constantTimeEqual(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    const codeA = i < a.length ? a.charCodeAt(i) : 0;
    const codeB = i < b.length ? b.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0;
}

export function deriveMpinDigest(pin: string, saltHex: string): string {
  let digest = sha256Hex(`${HASH_VERSION}:${saltHex}:${pin}`);
  for (let i = 1; i < HASH_ITERATIONS; i += 1) {
    digest = sha256Hex(`${saltHex}:${digest}:${pin}`);
  }
  return `${HASH_VERSION}$${saltHex}$${digest}`;
}

export function sanitizeMpinInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 4);
}

export function isValidMpin(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

async function isSecureStoreReady(): Promise<boolean> {
  try {
    if (typeof SecureStore.isAvailableAsync === 'function') {
      return await SecureStore.isAvailableAsync();
    }
    return false;
  } catch {
    return false;
  }
}

export async function saveMpin(pin: string): Promise<boolean> {
  if (!isValidMpin(pin)) {
    throw new Error('MPIN must be exactly 4 digits');
  }

  const ready = await isSecureStoreReady();
  if (!ready) {
    return false;
  }

  const salt = generateSaltHex();
  const payload = deriveMpinDigest(pin, salt);

  try {
    await SecureStore.setItemAsync(MPIN_STORAGE_KEY, payload);
    return true;
  } catch {
    return false;
  }
}

function parseValidStoredMpin(
  stored: unknown,
): { salt: string; payload: string } | null {
  if (typeof stored !== 'string' || stored.trim().length === 0) {
    return null;
  }
  const parts = stored.split('$');
  if (
    parts.length !== 3 ||
    parts[0] !== HASH_VERSION ||
    parts[1].trim().length === 0 ||
    !/^[0-9a-f]{64}$/i.test(parts[2])
  ) {
    return null;
  }
  return { salt: parts[1], payload: stored };
}

export async function verifyMpin(pin: string): Promise<boolean> {
  if (!isValidMpin(pin)) {
    return false;
  }

  const ready = await isSecureStoreReady();
  if (!ready) {
    return false;
  }

  try {
    const stored = await SecureStore.getItemAsync(MPIN_STORAGE_KEY);
    const parsed = parseValidStoredMpin(stored);
    if (!parsed) {
      return false;
    }

    const expected = deriveMpinDigest(pin, parsed.salt);
    return constantTimeEqual(parsed.payload, expected);
  } catch {
    return false;
  }
}

export type MpinStorageStatus = 'ready' | 'missing' | 'unavailable';

export async function getMpinStorageStatus(): Promise<MpinStorageStatus> {
  const ready = await isSecureStoreReady();
  if (!ready) {
    return 'unavailable';
  }

  try {
    const stored = await SecureStore.getItemAsync(MPIN_STORAGE_KEY);
    if (!parseValidStoredMpin(stored)) {
      return 'missing';
    }
    return 'ready';
  } catch {
    return 'unavailable';
  }
}

export async function hasConfiguredMpin(): Promise<boolean> {
  return (await getMpinStorageStatus()) === 'ready';
}

export async function clearMpin(): Promise<boolean> {
  const ready = await isSecureStoreReady();
  if (!ready) {
    return false;
  }

  try {
    await SecureStore.deleteItemAsync(MPIN_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
