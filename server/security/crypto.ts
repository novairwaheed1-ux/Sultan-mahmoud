import type { AdminTokenPayload, BackendEnv, EncryptedEnvelope } from '../types.ts';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// In-memory JTI revocation fallback (synced with SULTAN_KV in Cloudflare)
const revokedTokenJtis = new Map<string, number>();

function pruneRevokedTokens(): void {
  if (revokedTokenJtis.size < 200) return;
  const now = Date.now();
  for (const [jti, exp] of revokedTokenJtis.entries()) {
    if (exp <= now) revokedTokenJtis.delete(jti);
  }
}

export async function revokeAdminTokenJti(
  jti: string,
  expMs: number,
  env?: BackendEnv
): Promise<void> {
  if (!jti) return;
  const now = Date.now();
  const safeExp = Math.max(expMs, now + 60_000);
  revokedTokenJtis.set(jti, safeExp);
  pruneRevokedTokens();

  if (env?.SULTAN_KV) {
    try {
      const ttlSec = Math.max(60, Math.ceil((safeExp - now) / 1000));
      await env.SULTAN_KV.put(`revoked_jti:${jti}`, '1', { expirationTtl: ttlSec });
    } catch {}
  }
}

export async function isAdminTokenRevoked(jti: string, env?: BackendEnv): Promise<boolean> {
  if (!jti) return true;
  const localExp = revokedTokenJtis.get(jti);
  if (localExp !== undefined) {
    if (localExp > Date.now()) return true;
    revokedTokenJtis.delete(jti);
  }

  if (env?.SULTAN_KV) {
    try {
      const val = await env.SULTAN_KV.get(`revoked_jti:${jti}`, 'text');
      if (val) return true;
    } catch {}
  }

  return false;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  return base64ToBytes(padded);
}

export function utf8ToBase64Url(text: string): string {
  return bytesToBase64Url(encoder.encode(text));
}

export function base64UrlToUtf8(b64url: string): string {
  return decoder.decode(base64UrlToBytes(b64url));
}

export function randomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Bytes(text: string): Promise<Uint8Array> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(text));
  return new Uint8Array(digest);
}

export function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function constantTimeEqualStrings(a: string, b: string): boolean {
  return constantTimeEqualBytes(encoder.encode(a), encoder.encode(b));
}

async function importAesKey(rawMaterial: string): Promise<CryptoKey> {
  const keyBytes = await sha256Bytes(rawMaterial);
  return globalThis.crypto.subtle.importKey(
    'raw',
    keyBytes as BufferSource,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptAES256GCM(
  payload: unknown,
  rawKeyMaterial: string,
  contextAad = 'sultan_mahmud_v1'
): Promise<EncryptedEnvelope> {
  const key = await importAesKey(rawKeyMaterial);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);
  const plaintext = encoder.encode(JSON.stringify(payload));
  const aadBytes = encoder.encode(contextAad);

  const encryptedBuf = await globalThis.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv as BufferSource,
      additionalData: aadBytes as BufferSource,
      tagLength: 128,
    },
    key,
    plaintext as BufferSource
  );

  const combined = new Uint8Array(encryptedBuf);
  const tagOffset = Math.max(0, combined.length - 16);
  const ctBytes = combined.subarray(0, tagOffset);
  const tagBytes = combined.subarray(tagOffset);

  return {
    alg: 'AES-256-GCM',
    v: 1,
    iv: bytesToBase64(iv),
    tag: bytesToBase64(tagBytes),
    ct: bytesToBase64(ctBytes),
    aad: contextAad,
  };
}

export async function decryptAES256GCM<T = unknown>(
  envelope: EncryptedEnvelope,
  rawKeyMaterial: string
): Promise<T> {
  if (
    !envelope ||
    envelope.alg !== 'AES-256-GCM' ||
    typeof envelope.iv !== 'string' ||
    typeof envelope.tag !== 'string' ||
    typeof envelope.ct !== 'string'
  ) {
    throw new Error('INVALID_ENVELOPE');
  }

  const key = await importAesKey(rawKeyMaterial);
  const iv = base64ToBytes(envelope.iv);
  const ctBytes = base64ToBytes(envelope.ct);
  const tagBytes = base64ToBytes(envelope.tag);
  const aad = typeof envelope.aad === 'string' ? envelope.aad : 'sultan_mahmud_v1';
  const aadBytes = encoder.encode(aad);

  const combined = new Uint8Array(ctBytes.length + tagBytes.length);
  combined.set(ctBytes, 0);
  combined.set(tagBytes, ctBytes.length);

  const decryptedBuf = await globalThis.crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: iv as BufferSource,
      additionalData: aadBytes as BufferSource,
      tagLength: 128,
    },
    key,
    combined as BufferSource
  );

  return JSON.parse(decoder.decode(decryptedBuf)) as T;
}

async function importHmacKey(secretMaterial: string): Promise<CryptoKey> {
  const keyBytes = await sha256Bytes(secretMaterial);
  return globalThis.crypto.subtle.importKey(
    'raw',
    keyBytes as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signHmacSha256(data: string, secretMaterial: string): Promise<string> {
  const key = await importHmacKey(secretMaterial);
  const sigBuf = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(data) as BufferSource
  );
  return bytesToBase64Url(new Uint8Array(sigBuf));
}

export async function verifyHmacSha256(
  data: string,
  signatureB64Url: string,
  secretMaterial: string
): Promise<boolean> {
  const expected = await signHmacSha256(data, secretMaterial);
  return constantTimeEqualStrings(signatureB64Url, expected);
}

export async function hashPasscodePBKDF2(
  passcode: string,
  saltHex: string,
  iterations = 100_000
): Promise<string> {
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(passcode) as BufferSource,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: hexToBytes(saltHex) as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

export async function issueAdminBearerToken(
  sessionSecretMaterial: string,
  email?: string
): Promise<string> {
  const now = Date.now();
  const payload: AdminTokenPayload = {
    role: 'admin',
    email,
    iat: now,
    exp: now + 8 * 60 * 60 * 1000,
    jti: randomHex(12),
  };
  const body = utf8ToBase64Url(JSON.stringify(payload));
  const sig = await signHmacSha256(body, sessionSecretMaterial);
  return `${body}.${sig}`;
}

export async function verifyAdminBearerToken(
  token: string | undefined,
  sessionSecretMaterial: string,
  env?: BackendEnv
): Promise<AdminTokenPayload | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const validSig = await verifyHmacSha256(body, sig, sessionSecretMaterial);
  if (!validSig) return null;

  try {
    const payload = JSON.parse(base64UrlToUtf8(body)) as AdminTokenPayload;
    if (
      payload.role !== 'admin' ||
      typeof payload.exp !== 'number' ||
      payload.exp < Date.now() ||
      !payload.jti
    ) {
      return null;
    }
    if (await isAdminTokenRevoked(payload.jti, env)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
