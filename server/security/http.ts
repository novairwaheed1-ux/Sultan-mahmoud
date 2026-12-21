import { BadJsonError, PayloadTooLargeError, type BackendEnv } from '../types.ts';
import { getAllowedOriginsList, isProductionRuntime } from '../config/env.ts';

const encoder = new TextEncoder();

const DEV_LOCAL_ORIGINS = new Set([
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:5173',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
  'http://127.0.0.1:5173',
]);

export function securityHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-DNS-Prefetch-Control': 'off',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self)',
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    ...extra,
  };
}

export function isOriginAllowed(origin: string, request: Request, env: BackendEnv): boolean {
  try {
    const originUrl = new URL(origin);
    const originNormalized = originUrl.origin.toLowerCase();
    const originHost = originUrl.host.toLowerCase();

    const headerHost =
      (request.headers.get('x-forwarded-host') || request.headers.get('host') || '')
        .split(',')[0]
        .trim()
        .toLowerCase();

    let urlHost = '';
    try {
      urlHost = new URL(request.url).host.toLowerCase();
    } catch {}

    if ((headerHost && originHost === headerHost) || (urlHost && originHost === urlHost)) {
      return true;
    }

    const allowedList = getAllowedOriginsList(env);
    if (allowedList.includes(originNormalized) || allowedList.includes(originHost)) {
      return true;
    }

    if (!isProductionRuntime(env) && DEV_LOCAL_ORIGINS.has(originNormalized)) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

export function resolveCorsHeaders(request: Request, env: BackendEnv): Record<string, string> {
  const origin = request.headers.get('origin');
  if (!origin) {
    return { Vary: 'Origin' };
  }

  if (!isOriginAllowed(origin, request, env)) {
    return { Vary: 'Origin' };
  }

  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export function withCors(response: Response, corsHeaders: Record<string, string>): Response {
  const merged = new Headers(response.headers);
  for (const [k, v] of Object.entries(corsHeaders)) {
    if (k.toLowerCase() === 'vary') {
      const existing = merged.get('Vary');
      if (!existing) merged.set('Vary', v);
      else if (!existing.toLowerCase().includes('origin')) merged.set('Vary', `${existing}, ${v}`);
    } else {
      merged.set(k, v);
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: merged,
  });
}

export function handleCorsPreflight(request: Request, env: BackendEnv): Response {
  const origin = request.headers.get('origin');
  const corsHeaders = resolveCorsHeaders(request, env);

  if (origin && !isOriginAllowed(origin, request, env)) {
    return jsonError(403, 'ORIGIN_MISMATCH', 'طلب غير مصرح به عبر هذا المصدر.', {}, { Vary: 'Origin' });
  }

  return new Response(null, {
    status: 204,
    headers: {
      ...corsHeaders,
      'Cache-Control': 'no-store',
    },
  });
}

export function jsonOk(
  data: Record<string, unknown>,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: securityHeaders(extraHeaders),
  });
}

export function jsonError(
  status: number,
  code: string,
  error: string,
  extra: Record<string, unknown> = {},
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(
    JSON.stringify({
      ok: false,
      code,
      error,
      ...extra,
    }),
    {
      status,
      headers: securityHeaders(extraHeaders),
    }
  );
}

export function getBearerToken(request: Request): string | undefined {
  const header = request.headers.get('authorization');
  if (!header) return undefined;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : undefined;
}

export function sanitizeObject<T>(input: T, depth = 0): T {
  if (depth > 8) return input;
  if (Array.isArray(input)) {
    return input.slice(0, 250).map((item) => sanitizeObject(item, depth + 1)) as unknown as T;
  }
  if (input !== null && typeof input === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      if (
        key === '__proto__' ||
        key === 'constructor' ||
        key === 'prototype' ||
        key.startsWith('$')
      ) {
        continue;
      }
      clean[key] = sanitizeObject(val, depth + 1);
    }
    return clean as T;
  }
  return input;
}

export async function readJsonBody<T = Record<string, unknown>>(
  request: Request,
  maxBytes: number
): Promise<T> {
  const declaredLen = request.headers.get('content-length');
  if (declaredLen !== null) {
    const n = Number(declaredLen);
    if (Number.isFinite(n) && n > maxBytes) {
      throw new PayloadTooLargeError();
    }
  }

  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    throw new BadJsonError();
  }

  const actualBytes = encoder.encode(rawText).byteLength;
  if (actualBytes > maxBytes) {
    throw new PayloadTooLargeError();
  }

  if (!rawText.trim()) {
    return {} as T;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new BadJsonError();
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BadJsonError('Expected a JSON object payload.');
  }

  return sanitizeObject(parsed as T);
}

export function checkSameOriginAndCsrf(
  request: Request,
  env: BackendEnv,
  requireCustomHeaderOnBrowserMutation = true
): { ok: true } | { ok: false; code: string } {
  const origin = request.headers.get('origin');
  if (origin && !isOriginAllowed(origin, request, env)) {
    return { ok: false, code: 'ORIGIN_MISMATCH' };
  }

  const method = request.method.toUpperCase();
  if (
    requireCustomHeaderOnBrowserMutation &&
    (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE')
  ) {
    const secFetchSite = request.headers.get('sec-fetch-site');
    if (origin || secFetchSite) {
      const xrw = request.headers.get('x-requested-with');
      if (!xrw) {
        return { ok: false, code: 'CSRF_HEADER_REQUIRED' };
      }
    }
  }

  return { ok: true };
}

export function maskPhone(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length < 7) return '***';
  return `${digits.slice(0, 3)}****${digits.slice(-3)}`;
}

// Distributed KV + Isolate Fallback Sliding Rate Limiter
const memoryRateBuckets = new Map<string, number[]>();

export function getClientIp(request: Request): string {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown'
  );
}

export async function enforceRateLimit(
  request: Request,
  env: BackendEnv,
  scope: string,
  maxRequests: number,
  windowMs: number
): Promise<{ allowed: true } | { allowed: false; retryAfterSec: number }> {
  const ip = getClientIp(request);
  const now = Date.now();
  const bucketKey = `rl:${scope}:${ip}`;

  if (env.SULTAN_KV) {
    try {
      const windowSec = Math.max(60, Math.ceil(windowMs / 1000));
      const existing = (await env.SULTAN_KV.get(bucketKey, 'json')) as number[] | null;
      const fresh = Array.isArray(existing)
        ? existing.filter((t) => typeof t === 'number' && now - t < windowMs)
        : [];

      if (fresh.length >= maxRequests) {
        const oldest = fresh[0] || now;
        const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
        return { allowed: false, retryAfterSec };
      }

      fresh.push(now);
      await env.SULTAN_KV.put(bucketKey, JSON.stringify(fresh), {
        expirationTtl: windowSec,
      });
      return { allowed: true };
    } catch {
      // Fall through cleanly to in-memory isolate protection if KV transiently errors
    }
  }

  const timestamps = (memoryRateBuckets.get(bucketKey) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    return { allowed: false, retryAfterSec };
  }
  timestamps.push(now);
  memoryRateBuckets.set(bucketKey, timestamps);
  if (memoryRateBuckets.size > 5000) {
    memoryRateBuckets.clear();
  }
  return { allowed: true };
}
