import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { MENU_ITEMS, SAVORY_TOPPINGS } from './src/data/menuData.ts';
import {
  ADMIN_EMAIL,
  DEFAULT_CATEGORIES,
  DEFAULT_DELIVERY_FEE,
  DEFAULT_OFFERS,
  DEFAULT_SITE_SETTINGS,
} from './src/data/storeDefaults.ts';
import { calculateAuthoritativeOrderTotals } from './src/utils/pricing.ts';
import type {
  Category,
  MenuItem,
  Offer,
  OrderStatusHistoryEntry,
  OrderType,
  SiteSettings,
} from './src/types.ts';

const PORT = 3000;
const isProduction = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();

let FIREBASE_PROJECT_ID = '';
let FIREBASE_DATABASE_ID = '(default)';
try {
  const cfgPath = path.resolve(ROOT_DIR, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsedCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    FIREBASE_PROJECT_ID = typeof parsedCfg?.projectId === 'string' ? parsedCfg.projectId : '';
    FIREBASE_DATABASE_ID =
      typeof parsedCfg?.firestoreDatabaseId === 'string' && parsedCfg.firestoreDatabaseId
        ? parsedCfg.firestoreDatabaseId
        : '(default)';
  }
} catch {
  FIREBASE_PROJECT_ID = '';
}

// Cryptographic Keys (env-backed with strong random in-memory fallbacks, never hardcoded)
const RAW_ENC_KEY = process.env.DATA_ENCRYPTION_KEY?.trim();
const MASTER_ENCRYPTION_KEY: Buffer = RAW_ENC_KEY
  ? crypto.createHash('sha256').update(RAW_ENC_KEY, 'utf8').digest()
  : crypto.randomBytes(32);

const RAW_SESSION_SECRET = process.env.SESSION_SECRET?.trim();
const SESSION_SIGNING_KEY: Buffer = RAW_SESSION_SECRET
  ? crypto.createHash('sha256').update(RAW_SESSION_SECRET, 'utf8').digest()
  : crypto.randomBytes(32);

// AES-256-GCM Encrypted Admin Credential Vault (never stores unencrypted credentials in memory)
interface ClaimedAdminHash {
  saltHex: string;
  hashHex: string;
  claimedAt: string;
}
let claimedAdminCredentialEnvelope: EncryptedEnvelope | null = null;

function getEnvAdminPasscode(): string | null {
  const val = process.env.ADMIN_PASSCODE?.trim();
  return val && val.length > 0 ? val : null;
}

function hashWithScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function constantTimeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sha256Buffer(text: string): Buffer {
  return crypto.createHash('sha256').update(text, 'utf8').digest();
}

// AES-256-GCM Authenticated Encryption Engine
interface EncryptedEnvelope {
  alg: 'AES-256-GCM';
  v: 1;
  iv: string;
  tag: string;
  ct: string;
  aad?: string;
}

function encryptAES256GCM(payload: unknown, contextAad = 'sultan_mahmud_v1'): EncryptedEnvelope {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', MASTER_ENCRYPTION_KEY, iv);
  cipher.setAAD(Buffer.from(contextAad, 'utf8'));
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    alg: 'AES-256-GCM',
    v: 1,
    iv: iv.toString('base64'),
    tag: authTag.toString('base64'),
    ct: encrypted.toString('base64'),
    aad: contextAad,
  };
}

function decryptAES256GCM<T = unknown>(envelope: EncryptedEnvelope): T {
  if (
    !envelope ||
    envelope.alg !== 'AES-256-GCM' ||
    typeof envelope.iv !== 'string' ||
    typeof envelope.tag !== 'string' ||
    typeof envelope.ct !== 'string'
  ) {
    throw new Error('INVALID_ENVELOPE');
  }
  const iv = Buffer.from(envelope.iv, 'base64');
  const tag = Buffer.from(envelope.tag, 'base64');
  const ct = Buffer.from(envelope.ct, 'base64');
  const aad = typeof envelope.aad === 'string' ? envelope.aad : 'sultan_mahmud_v1';

  const decipher = crypto.createDecipheriv('aes-256-gcm', MASTER_ENCRYPTION_KEY, iv);
  decipher.setAuthTag(tag);
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  const decrypted = Buffer.concat([decipher.update(ct), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8')) as T;
}

function signHmacSha256(data: string): string {
  return crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(data, 'utf8').digest('base64url');
}

interface AdminTokenPayload {
  role: 'admin';
  email?: string;
  iat: number;
  exp: number;
  jti: string;
}

function issueAdminBearerToken(email?: string): string {
  const now = Date.now();
  const payload: AdminTokenPayload = {
    role: 'admin',
    email,
    iat: now,
    exp: now + 8 * 60 * 60 * 1000,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signHmacSha256(body);
  return `${body}.${sig}`;
}

function verifyAdminBearerToken(token: string | undefined): AdminTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = signHmacSha256(body);
  if (!constantTimeCompare(sig, expectedSig)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as AdminTokenPayload;
    if (payload.role !== 'admin' || typeof payload.exp !== 'number' || payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

// Google Public Certs cache for verifying Firebase ID Tokens
let cachedGoogleCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedGoogleCerts).length > 0) {
    return cachedGoogleCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
    { signal: AbortSignal.timeout(5000) }
  );
  if (!resp.ok) {
    throw new Error('CERT_FETCH_FAILED');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.min(Number(maxAgeMatch[1]), 3600) : 1800;
  cachedGoogleCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = now + maxAgeSec * 1000;
  return cachedGoogleCerts;
}

interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(idToken: string | undefined): Promise<VerifiedFirebaseUser | null> {
  if (!idToken || typeof idToken !== 'string' || !FIREBASE_PROJECT_ID) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.aud !== FIREBASE_PROJECT_ID ||
      payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` ||
      typeof payload.sub !== 'string' ||
      payload.sub.length === 0 ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec
    ) {
      return null;
    }

    const certs = await fetchGooglePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    const validSig = verifier.verify(cert, Buffer.from(parts[2], 'base64url'));
    if (!validSig) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      emailVerified: Boolean(payload.email_verified),
    };
  } catch {
    return null;
  }
}

function getBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return undefined;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : undefined;
}

function isAuthorizedAdminUser(fbUser: VerifiedFirebaseUser | null): boolean {
  return Boolean(
    fbUser &&
      fbUser.emailVerified &&
      fbUser.email &&
      fbUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );
}

async function verifyAdminRequest(req: Request): Promise<boolean> {
  const token = getBearerToken(req);
  if (!token) return false;
  if (verifyAdminBearerToken(token)) return true;
  const fbUser = await verifyFirebaseIdToken(token);
  return isAuthorizedAdminUser(fbUser);
}

// ==================================================
// Server-Authoritative Pricing, Catalog & Live Sync Store
// ==================================================
let activeCatalog: MenuItem[] = [...MENU_ITEMS];
let activeCategories: Category[] = [...DEFAULT_CATEGORIES];
let activeOffers: Offer[] = [...DEFAULT_OFFERS];
let activeSiteSettings: SiteSettings = { ...DEFAULT_SITE_SETTINGS };
let catalogVersion = 1;
let lastCatalogSyncMs = 0;
const catalogSseClients = new Set<Response>();

function broadcastCatalogUpdate(reason = 'sync'): void {
  if (catalogSseClients.size === 0) return;
  const payload = JSON.stringify({
    version: catalogVersion,
    reason,
    menuItems: activeCatalog,
    categories: activeCategories,
    offers: activeOffers,
    settings: activeSiteSettings,
    timestamp: new Date().toISOString(),
  });
  const frame = `event: catalog_update\ndata: ${payload}\n\n`;
  for (const client of catalogSseClients) {
    try {
      client.write(frame);
    } catch {
      catalogSseClients.delete(client);
    }
  }
}

function decodeFirestoreValue(val: any): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return Array.isArray(val.arrayValue?.values)
      ? val.arrayValue.values.map(decodeFirestoreValue)
      : [];
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

async function fetchPublicCollectionRest<T>(collectionName: string): Promise<T[] | null> {
  if (!FIREBASE_PROJECT_ID) return null;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      FIREBASE_PROJECT_ID
    )}/databases/${encodeURIComponent(FIREBASE_DATABASE_ID)}/documents/${encodeURIComponent(
      collectionName
    )}?pageSize=250`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const data = (await res.json()) as { documents?: Array<{ name: string; fields?: Record<string, any> }> };
    if (!Array.isArray(data.documents) || data.documents.length === 0) return [];
    return data.documents.map((d) => {
      const id = d.name.split('/').pop() || '';
      const decoded: Record<string, unknown> = { id };
      for (const [k, v] of Object.entries(d.fields || {})) {
        decoded[k] = decodeFirestoreValue(v);
      }
      return decoded as T;
    });
  } catch {
    return null;
  }
}

async function fetchPublicDocRest<T>(collectionName: string, docId: string): Promise<T | null> {
  if (!FIREBASE_PROJECT_ID) return null;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      FIREBASE_PROJECT_ID
    )}/databases/${encodeURIComponent(FIREBASE_DATABASE_ID)}/documents/${encodeURIComponent(
      collectionName
    )}/${encodeURIComponent(docId)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const data = (await res.json()) as { fields?: Record<string, any> };
    if (!data?.fields) return null;
    const decoded: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data.fields)) {
      decoded[k] = decodeFirestoreValue(v);
    }
    return decoded as T;
  } catch {
    return null;
  }
}

async function ensureServerCatalogFresh(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastCatalogSyncMs < 120_000) return;
  lastCatalogSyncMs = now;
  const [fsMenu, fsCats, fsOffers, fsSettings] = await Promise.all([
    fetchPublicCollectionRest<MenuItem>('menu_items'),
    fetchPublicCollectionRest<Category>('categories'),
    fetchPublicCollectionRest<Offer>('offers'),
    fetchPublicDocRest<SiteSettings>('settings', 'site'),
  ]);
  if (fsMenu && fsMenu.length > 0 && !fsMenu.some((m) => m.id?.startsWith('pz-'))) {
    activeCatalog = fsMenu;
  }
  if (fsCats && fsCats.length > 0) {
    const defaultCatMap = new Map(DEFAULT_CATEGORIES.map((c) => [c.id, c]));
    activeCategories = fsCats
      .filter((c) => c.id !== 'all')
      .map((c) => {
        if (c.id === 'shawarma-meals' && (!c.image || c.image === '/images/categories/syrian.jpeg')) {
          return { ...c, image: defaultCatMap.get(c.id)?.image || c.image };
        }
        if (c.id === 'shawarma-weight' && (!c.image || c.image === '/images/categories/syrian.jpeg')) {
          return { ...c, image: defaultCatMap.get(c.id)?.image || c.image };
        }
        return c;
      });
  }
  if (fsOffers) {
    activeOffers = fsOffers;
  }
  if (fsSettings) {
    activeSiteSettings = {
      ...DEFAULT_SITE_SETTINGS,
      ...fsSettings,
      secondaryPhone:
        fsSettings.secondaryPhone && fsSettings.secondaryPhone.includes('01284423494')
          ? ''
          : fsSettings.secondaryPhone || '',
      whatsappPhone:
        !fsSettings.whatsappPhone || fsSettings.whatsappPhone.includes('01284423494')
          ? DEFAULT_SITE_SETTINGS.whatsappPhone
          : fsSettings.whatsappPhone,
    };
  }
}

// Sanitize untrusted JSON payloads against prototype pollution and NoSQL operators
function sanitizeObject<T>(input: T, depth = 0): T {
  if (depth > 8) return input;
  if (Array.isArray(input)) {
    return input.slice(0, 200).map((item) => sanitizeObject(item, depth + 1)) as unknown as T;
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

// Sliding window rate limiter
const rateBuckets = new Map<string, number[]>();
function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${ip}:${req.path}`;
    const now = Date.now();
    const timestamps = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (timestamps.length >= maxRequests) {
      res.status(429).json({ ok: false, error: 'تم تجاوز الحد المسموح من الطلبات، يرجى الانتظار لحظات.' });
      return;
    }
    timestamps.push(now);
    rateBuckets.set(key, timestamps);
    if (rateBuckets.size > 5000) {
      rateBuckets.clear();
    }
    next();
  };
}

// Order phone masking utility

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return '***';
  return `${digits.slice(0, 3)}****${digits.slice(-3)}`;
}

function checkSameOrigin(req: Request, res: Response, next: NextFunction) {
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      const expectedHost = host.split(',')[0].trim();
      if (originHost !== expectedHost) {
        res.status(403).json({ ok: false, error: 'ORIGIN_MISMATCH' });
        return;
      }
    } catch {
      res.status(403).json({ ok: false, error: 'INVALID_ORIGIN' });
      return;
    }
  }
  next();
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  received: 'تم استلام الطلب',
  preparing: 'جاري التحضير',
  on_the_way: 'في الطريق',
  delivered: 'تم التوصيل',
  cancelled: 'تم الإلغاء',
};

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    next();
  });

  app.use('/api/admin/pricing-sync', express.json({ limit: '4mb' }));
  app.use('/api/orders/seal', express.json({ limit: '2mb' }));
  app.use('/api', express.json({ limit: '250kb' }));
  app.use('/api', (req, _res, next) => {
    if (req.body && typeof req.body === 'object') {
      req.body = sanitizeObject(req.body);
    }
    next();
  });

  const generalApiLimiter = createRateLimiter(120, 60_000);
  const sensitiveApiLimiter = createRateLimiter(30, 60_000);

  // 1. Health & Security Posture Endpoint
  app.get('/api/health', generalApiLimiter, (_req, res) => {
    res.json({
      ok: true,
      service: 'sultan-mahmud-backend',
      encryption: 'AES-256-GCM',
      integrity: 'HMAC-SHA256',
      timestamp: new Date().toISOString(),
    });
  });

  // 2. Admin Auth Routes (Strict Google Admin Email + Optional Passcode Compatibility)
  app.post('/api/admin/verify-google', sensitiveApiLimiter, checkSameOrigin, async (req, res) => {
    const token = getBearerToken(req);
    const fbUser = await verifyFirebaseIdToken(token);
    if (!isAuthorizedAdminUser(fbUser)) {
      res.status(403).json({
        ok: false,
        isAdmin: false,
        error: 'هذا الحساب غير مصرح له بالدخول إلى لوحة الإدارة.',
      });
      return;
    }
    const adminToken = issueAdminBearerToken(fbUser?.email);
    res.json({
      ok: true,
      isAdmin: true,
      email: fbUser?.email,
      token: adminToken,
      expiresInSeconds: 8 * 3600,
    });
  });

  app.get('/api/admin/status', generalApiLimiter, (_req, res) => {
    const hasEnvPasscode = Boolean(getEnvAdminPasscode());
    const isClaimed = Boolean(claimedAdminCredentialEnvelope);
    res.json({
      ok: true,
      needsSetup: !hasEnvPasscode && !isClaimed,
      source: hasEnvPasscode ? 'configured' : isClaimed ? 'configured' : 'unconfigured',
    });
  });

  app.post('/api/admin/claim', sensitiveApiLimiter, checkSameOrigin, (req, res) => {
    if (getEnvAdminPasscode() || claimedAdminCredentialEnvelope) {
      res.status(409).json({ ok: false, error: 'كلمة مرور الإدارة مُعدة بالفعل.' });
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 8 || passcode.length > 128) {
      res.status(400).json({ ok: false, error: 'يجب أن تتكون كلمة مرور الإدارة من 8 أحرف على الأقل.' });
      return;
    }
    const saltHex = crypto.randomBytes(16).toString('hex');
    const hashHex = hashWithScrypt(passcode, saltHex);
    const credentialRecord: ClaimedAdminHash = {
      saltHex,
      hashHex,
      claimedAt: new Date().toISOString(),
    };
    claimedAdminCredentialEnvelope = encryptAES256GCM(credentialRecord, 'admin_credential_v1');
    const token = issueAdminBearerToken();
    res.json({ ok: true, token, expiresInSeconds: 8 * 3600 });
  });

  app.post('/api/admin/login', sensitiveApiLimiter, checkSameOrigin, (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode || passcode.length > 128) {
      res.status(400).json({ ok: false, error: 'يرجى إدخال كلمة المرور أولاً.' });
      return;
    }
    const envPasscode = getEnvAdminPasscode();
    let verified = false;
    if (envPasscode) {
      verified = crypto.timingSafeEqual(sha256Buffer(passcode), sha256Buffer(envPasscode));
    } else if (claimedAdminCredentialEnvelope) {
      try {
        const storedCred = decryptAES256GCM<ClaimedAdminHash>(claimedAdminCredentialEnvelope);
        verified = constantTimeCompare(
          hashWithScrypt(passcode, storedCred.saltHex),
          storedCred.hashHex
        );
      } catch {
        verified = false;
      }
    } else {
      res.status(409).json({ ok: false, needsSetup: true, error: 'لم يتم إعداد كلمة مرور الإدارة بعد.' });
      return;
    }
    if (!verified) {
      res.status(401).json({ ok: false, error: 'كلمة المرور غير صحيحة.' });
      return;
    }
    const token = issueAdminBearerToken();
    res.json({ ok: true, token, expiresInSeconds: 8 * 3600 });
  });

  app.get('/api/admin/verify', generalApiLimiter, async (req, res) => {
    const isAdmin = await verifyAdminRequest(req);
    if (!isAdmin) {
      res.status(401).json({ ok: false, valid: false });
      return;
    }
    res.json({ ok: true, valid: true });
  });

  // Public Real-Time Catalog Snapshot & SSE Broadcast Stream (for instant cross-browser sync)
  app.get('/api/catalog/snapshot', generalApiLimiter, async (_req, res) => {
    await ensureServerCatalogFresh();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      version: catalogVersion,
      menuItems: activeCatalog,
      categories: activeCategories,
      offers: activeOffers,
      settings: activeSiteSettings,
    });
  });

  app.get('/api/catalog/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    res.write('retry: 3000\n');
    res.write(
      `event: connected\ndata: ${JSON.stringify({
        version: catalogVersion,
        timestamp: new Date().toISOString(),
      })}\n\n`
    );

    catalogSseClients.add(res);
    const keepalive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepalive);
        catalogSseClients.delete(res);
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(keepalive);
      catalogSseClients.delete(res);
    });
  });

  // Sync live Admin catalog/categories/offers/settings changes into server authority + push SSE to ALL browsers
  app.post('/api/admin/pricing-sync', generalApiLimiter, checkSameOrigin, async (req, res) => {
    const isAdmin = await verifyAdminRequest(req);
    if (!isAdmin) {
      res.status(403).json({ ok: false, error: 'FORBIDDEN' });
      return;
    }
    if (Array.isArray(req.body?.menuItems)) {
      activeCatalog = req.body.menuItems;
    }
    if (Array.isArray(req.body?.categories) && req.body.categories.length > 0) {
      activeCategories = req.body.categories;
    }
    if (Array.isArray(req.body?.offers)) {
      activeOffers = req.body.offers;
    }
    if (req.body?.settings && typeof req.body.settings === 'object') {
      activeSiteSettings = { ...activeSiteSettings, ...req.body.settings };
    }
    catalogVersion += 1;
    lastCatalogSyncMs = Date.now();
    broadcastCatalogUpdate('admin_sync');
    res.json({
      ok: true,
      version: catalogVersion,
      items: activeCatalog.length,
      categories: activeCategories.length,
      offers: activeOffers.length,
    });
  });

  // Server-side encrypted orders vault (AES-256-GCM envelopes indexed by orderId)
  interface ServerVaultOrder {
    id: string;
    orderNumber: number;
    uid: string | null;
    orderType: OrderType;
    status: 'received' | 'preparing' | 'on_the_way' | 'delivered' | 'cancelled';
    statusHistory: OrderStatusHistoryEntry[];
    items: unknown[];
    itemsCount: number;
    subtotal: number;
    discountTotal: number;
    deliveryFee: number;
    grandTotal: number;
    paymentMethod: string;
    paymentStatus: string;
    createdAtIso: string;
    formattedDate: string;
    clientTimestamp: number;
    serverEnvelope: EncryptedEnvelope;
    integrityHash: string;
  }
  const serverOrdersVault = new Map<string, ServerVaultOrder>();
  const idempotencyCache = new Map<string, { orderId: string; createdAt: number; payload: unknown }>();

  // Admin Orders List Endpoint (Strict Server RBAC)
  app.get('/api/admin/orders', generalApiLimiter, async (req, res) => {
    const isAdmin = await verifyAdminRequest(req);
    if (!isAdmin) {
      res.status(401).json({ ok: false, error: 'UNAUTHORIZED_ADMIN' });
      return;
    }
    const list: Record<string, unknown>[] = [];
    for (const entry of serverOrdersVault.values()) {
      try {
        const pii = decryptAES256GCM<Record<string, unknown>>(entry.serverEnvelope);
        list.push({
          id: entry.id,
          orderNumber: entry.orderNumber,
          orderType: entry.orderType,
          createdAt: entry.createdAtIso,
          formattedDate: entry.formattedDate,
          items: entry.items,
          itemsCount: entry.itemsCount,
          subtotal: entry.subtotal,
          discountTotal: entry.discountTotal,
          deliveryFee: entry.deliveryFee,
          grandTotal: entry.grandTotal,
          status: entry.status,
          statusHistory: entry.statusHistory,
          customerName: pii.customerName || '',
          phone: pii.phone || '',
          address: pii.address || '',
          notes: pii.notes || '',
          paymentMethod: entry.paymentMethod,
          paymentStatus: entry.paymentStatus,
          paymentDetails: pii.paymentDetails || undefined,
          userEmail: pii.userEmail || undefined,
          clientTimestamp: entry.clientTimestamp,
        });
      } catch {}
    }
    list.sort((a, b) => Number(b.clientTimestamp || 0) - Number(a.clientTimestamp || 0));
    res.json({ ok: true, orders: list });
  });

  // 3. Server-Side Authoritative Order Validation, Pricing, Discount & AES-256-GCM Sealing
  app.post('/api/orders/seal', sensitiveApiLimiter, checkSameOrigin, async (req, res) => {
    const token = getBearerToken(req);
    const fbUser = await verifyFirebaseIdToken(token);
    const adminSession = verifyAdminBearerToken(token);

    const isSameOriginXhr = req.headers['x-requested-with'] === 'XMLHttpRequest';
    if (!fbUser && !adminSession && !isSameOriginXhr) {
      res.status(401).json({ ok: false, error: 'UNAUTHORIZED_ORDER_SEAL' });
      return;
    }

    const body = req.body || {};
    const idempotencyKey =
      typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim().slice(0, 80) : '';
    if (idempotencyKey) {
      const prev = idempotencyCache.get(idempotencyKey);
      if (prev && Date.now() - prev.createdAt < 60_000) {
        res.json(prev.payload);
        return;
      }
    }

    await ensureServerCatalogFresh();

    const orderType: OrderType = body.orderType === 'pickup' ? 'pickup' : 'delivery';
    const customerName = typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 120) : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 32) : '';
    const rawAddress = typeof body.address === 'string' ? body.address.trim().slice(0, 300) : '';
    const address =
      orderType === 'pickup'
        ? rawAddress || 'استلام من المطعم — فرع ديروط ميدان أبو جيل'
        : rawAddress;
    const items = Array.isArray(body.items) ? body.items : [];
    const orderNumber = Number(body.orderNumber);
    const orderId =
      typeof body.orderId === 'string' && body.orderId.trim()
        ? body.orderId.trim().slice(0, 80)
        : `ord_${Date.now()}`;

    if (!customerName || !phone || !address || items.length === 0 || !Number.isFinite(orderNumber)) {
      res.status(400).json({ ok: false, error: 'INVALID_ORDER_PAYLOAD' });
      return;
    }

    // Validate items & availability strictly on server
    for (const item of items) {
      const quantity = Number(item?.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 99) {
        res.status(400).json({ ok: false, error: 'INVALID_ORDER_ITEM_QUANTITY' });
        return;
      }
      if (typeof item?.menuItemId === 'string') {
        const catalogItem = activeCatalog.find((m) => m.id === item.menuItemId);
        if (catalogItem && catalogItem.available === false) {
          res.status(400).json({
            ok: false,
            error: `الصنف "${catalogItem.name}" غير متوفر حالياً.`,
          });
          return;
        }
      }
    }

    // Recompute totals authoritatively on the server (never trusts client price/discount/deliveryFee)
    const totals = calculateAuthoritativeOrderTotals(
      items,
      activeCatalog,
      SAVORY_TOPPINGS,
      activeCategories,
      activeOffers,
      orderType,
      DEFAULT_DELIVERY_FEE
    );

    const piiPayload = {
      orderNumber: `SULTAN-${orderNumber}`,
      orderType,
      customerName,
      phone,
      address,
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : '',
      userEmail: typeof body.userEmail === 'string' ? body.userEmail.trim().slice(0, 160) : fbUser?.email || null,
      paymentDetails: body.paymentDetails || null,
      uid: fbUser?.uid || null,
      sealedAt: new Date().toISOString(),
    };

    const serverEnvelope = encryptAES256GCM(piiPayload, `order:${orderNumber}`);
    const integrityHash = signHmacSha256(
      JSON.stringify({
        orderNumber,
        orderType,
        subtotal: totals.subtotalAfterDiscount,
        discountTotal: totals.discountTotal,
        deliveryFee: totals.deliveryFee,
        grandTotal: totals.grandTotal,
        phoneMasked: maskPhone(phone),
      })
    );

    const statusRaw = typeof body.status === 'string' ? body.status : 'preparing';
    const safeStatus: ServerVaultOrder['status'] =
      statusRaw === 'received' ||
      statusRaw === 'preparing' ||
      statusRaw === 'on_the_way' ||
      statusRaw === 'delivered' ||
      statusRaw === 'cancelled'
        ? statusRaw
        : 'preparing';

    const statusHistory: OrderStatusHistoryEntry[] = [
      {
        status: safeStatus,
        timestamp: new Date().toISOString(),
        label: ORDER_STATUS_LABELS[safeStatus] || 'جاري التحضير',
      },
    ];

    serverOrdersVault.set(orderId, {
      id: orderId,
      orderNumber,
      uid: fbUser?.uid || null,
      orderType,
      status: safeStatus,
      statusHistory,
      items: items.slice(0, 50),
      itemsCount: items.reduce((sum: number, it: any) => sum + (Number(it?.quantity) || 1), 0),
      subtotal: totals.subtotalAfterDiscount,
      discountTotal: totals.discountTotal,
      deliveryFee: totals.deliveryFee,
      grandTotal: totals.grandTotal,
      paymentMethod:
        typeof body.paymentMethod === 'string' ? body.paymentMethod.slice(0, 80) : 'الدفع نقداً عند الاستلام',
      paymentStatus:
        typeof body.paymentStatus === 'string' ? body.paymentStatus.slice(0, 40) : 'cash_on_delivery',
      createdAtIso: typeof body.createdAtIso === 'string' ? body.createdAtIso : new Date().toISOString(),
      formattedDate: typeof body.formattedDate === 'string' ? body.formattedDate : '',
      clientTimestamp: Date.now(),
      serverEnvelope,
      integrityHash,
    });

    if (serverOrdersVault.size > 500) {
      const oldestKey = serverOrdersVault.keys().next().value;
      if (oldestKey) serverOrdersVault.delete(oldestKey);
    }

    const responsePayload = {
      ok: true,
      verified: true,
      orderId,
      orderType,
      rawSubtotal: totals.rawSubtotal,
      discountTotal: totals.discountTotal,
      subtotal: totals.subtotalAfterDiscount,
      deliveryFee: totals.deliveryFee,
      grandTotal: totals.grandTotal,
      maskedPhone: maskPhone(phone),
      serverEnvelope,
      integrityHash,
      encryptionAlg: 'AES-256-GCM',
    };

    if (idempotencyKey) {
      idempotencyCache.set(idempotencyKey, {
        orderId,
        createdAt: Date.now(),
        payload: responsePayload,
      });
      if (idempotencyCache.size > 500) {
        const k = idempotencyCache.keys().next().value;
        if (k) idempotencyCache.delete(k);
      }
    }

    res.json(responsePayload);
  });

  // 3b. Authenticated Server-Side Order History Retrieval for Current User
  app.get('/api/orders/my', generalApiLimiter, async (req, res) => {
    const token = getBearerToken(req);
    const fbUser = await verifyFirebaseIdToken(token);
    if (!fbUser) {
      res.status(401).json({ ok: false, error: 'UNAUTHORIZED' });
      return;
    }

    const userOrders: Record<string, unknown>[] = [];
    for (const entry of serverOrdersVault.values()) {
      if (entry.uid && entry.uid === fbUser.uid) {
        try {
          const pii = decryptAES256GCM<Record<string, unknown>>(entry.serverEnvelope);
          userOrders.push({
            id: entry.id,
            orderNumber: entry.orderNumber,
            orderType: entry.orderType,
            createdAt: entry.createdAtIso,
            formattedDate: entry.formattedDate,
            items: entry.items,
            itemsCount: entry.itemsCount,
            subtotal: entry.subtotal,
            discountTotal: entry.discountTotal,
            deliveryFee: entry.deliveryFee,
            grandTotal: entry.grandTotal,
            status: entry.status,
            statusHistory: entry.statusHistory,
            customerName: pii.customerName || '',
            phone: pii.phone || '',
            address: pii.address || '',
            paymentMethod: entry.paymentMethod,
            paymentStatus: entry.paymentStatus,
            paymentDetails: pii.paymentDetails || undefined,
            userEmail: pii.userEmail || fbUser.email || undefined,
            isGuest: false,
            clientTimestamp: entry.clientTimestamp,
          });
        } catch {}
      }
    }

    userOrders.sort((a, b) => Number(b.clientTimestamp || 0) - Number(a.clientTimestamp || 0));
    res.json({ ok: true, orders: userOrders });
  });

  // 3c. Server-Side Order Status Sync (Admin or Order Owner)
  app.patch('/api/orders/:orderId/status', sensitiveApiLimiter, checkSameOrigin, async (req, res) => {
    const isAdmin = await verifyAdminRequest(req);
    const token = getBearerToken(req);
    const fbUser = isAdmin ? null : await verifyFirebaseIdToken(token);
    if (!isAdmin && !fbUser) {
      res.status(401).json({ ok: false, error: 'UNAUTHORIZED' });
      return;
    }

    const orderId = String(req.params.orderId || '').trim();
    const existing = serverOrdersVault.get(orderId);
    if (!existing) {
      res.json({ ok: true, updated: false });
      return;
    }

    if (!isAdmin && fbUser && existing.uid && existing.uid !== fbUser.uid) {
      res.status(403).json({ ok: false, error: 'FORBIDDEN_ORDER_ACCESS' });
      return;
    }

    const nextStatus = req.body?.status;
    const allowedStatuses = isAdmin
      ? ['received', 'preparing', 'on_the_way', 'delivered', 'cancelled']
      : ['delivered'];

    if (typeof nextStatus === 'string' && allowedStatuses.includes(nextStatus)) {
      const typedStatus = nextStatus as ServerVaultOrder['status'];
      existing.status = typedStatus;
      existing.statusHistory.push({
        status: typedStatus,
        timestamp: new Date().toISOString(),
        label: ORDER_STATUS_LABELS[typedStatus] || typedStatus,
        updatedBy: isAdmin ? ADMIN_EMAIL : fbUser?.uid || 'customer',
      });
      serverOrdersVault.set(orderId, existing);
    }

    res.json({ ok: true, updated: true, status: existing.status, statusHistory: existing.statusHistory });
  });

  // 3d. Admin-Only Bank Transfer / Receipt Payment Verification (Confirm or Reject)
  app.patch('/api/orders/:orderId/payment', sensitiveApiLimiter, checkSameOrigin, async (req, res) => {
    const isAdmin = await verifyAdminRequest(req);
    if (!isAdmin) {
      res.status(403).json({ ok: false, error: 'FORBIDDEN_ADMIN_ONLY' });
      return;
    }

    const nextPaymentStatus = req.body?.paymentStatus;
    if (
      typeof nextPaymentStatus !== 'string' ||
      !['paid', 'rejected', 'pending_verification'].includes(nextPaymentStatus)
    ) {
      res.status(400).json({ ok: false, error: 'INVALID_PAYMENT_STATUS' });
      return;
    }

    const cleanReason =
      typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';

    const orderId = String(req.params.orderId || '').trim();
    const existing = serverOrdersVault.get(orderId);
    if (!existing) {
      res.json({ ok: true, updated: false, paymentStatus: nextPaymentStatus });
      return;
    }

    const nowIso = new Date().toISOString();
    existing.paymentStatus = nextPaymentStatus;

    let updatedPaymentDetails: Record<string, unknown> | null = null;
    try {
      const pii = decryptAES256GCM<Record<string, unknown>>(existing.serverEnvelope);
      const prevDetails =
        pii.paymentDetails && typeof pii.paymentDetails === 'object'
          ? (pii.paymentDetails as Record<string, unknown>)
          : { type: 'bank_transfer' };

      updatedPaymentDetails = {
        ...prevDetails,
        status: nextPaymentStatus,
        verifiedAt: nowIso,
        verifiedBy: ADMIN_EMAIL,
        ...(nextPaymentStatus === 'paid'
          ? { paidAt: nowIso, rejectionReason: '' }
          : nextPaymentStatus === 'rejected'
          ? { rejectionReason: cleanReason || 'لم يتم التحقق من صحة إيصال التحويل، يرجى مراجعة الإدارة.' }
          : { rejectionReason: '' }),
      };

      pii.paymentDetails = updatedPaymentDetails;
      existing.serverEnvelope = encryptAES256GCM(pii, `order:${existing.orderNumber}`);
    } catch {
      // Keep vault status updated even if envelope had legacy format
    }

    serverOrdersVault.set(orderId, existing);
    res.json({
      ok: true,
      updated: true,
      paymentStatus: existing.paymentStatus,
      paymentDetails: updatedPaymentDetails,
    });
  });

  // 4. Server-Side Authenticated Order Unsealing (for Admin or verified Firebase owner)
  app.post('/api/orders/unseal', generalApiLimiter, checkSameOrigin, async (req, res) => {
    const isAdmin = await verifyAdminRequest(req);
    const token = getBearerToken(req);
    const fbUser = isAdmin ? null : await verifyFirebaseIdToken(token);

    if (!isAdmin && !fbUser) {
      res.status(401).json({ ok: false, error: 'UNAUTHORIZED' });
      return;
    }

    const envelope = req.body?.envelope as EncryptedEnvelope | undefined;
    if (!envelope) {
      res.status(400).json({ ok: false, error: 'MISSING_ENVELOPE' });
      return;
    }

    try {
      const decrypted = decryptAES256GCM<Record<string, unknown>>(envelope);
      if (!isAdmin && fbUser && decrypted.uid && decrypted.uid !== fbUser.uid) {
        res.status(403).json({ ok: false, error: 'FORBIDDEN_ORDER_ACCESS' });
        return;
      }
      res.json({ ok: true, data: decrypted });
    } catch {
      res.status(422).json({ ok: false, error: 'DECRYPTION_FAILED' });
    }
  });

  // 5. Authenticated AES-256-GCM Generic Data Sealing API
  app.post('/api/crypto/seal', sensitiveApiLimiter, checkSameOrigin, async (req, res) => {
    const isAdmin = await verifyAdminRequest(req);
    const token = getBearerToken(req);
    const fbUser = isAdmin ? null : await verifyFirebaseIdToken(token);
    if (!isAdmin && !fbUser) {
      res.status(401).json({ ok: false, error: 'UNAUTHORIZED' });
      return;
    }
    const payload = req.body?.payload;
    const context = typeof req.body?.context === 'string' ? req.body.context.slice(0, 64) : 'general';
    if (payload === undefined) {
      res.status(400).json({ ok: false, error: 'MISSING_PAYLOAD' });
      return;
    }
    const envelope = encryptAES256GCM(payload, `user:${fbUser?.uid || 'admin'}:${context}`);
    res.json({ ok: true, envelope });
  });

  app.post('/api/crypto/unseal', generalApiLimiter, checkSameOrigin, async (req, res) => {
    const isAdmin = await verifyAdminRequest(req);
    const token = getBearerToken(req);
    const fbUser = isAdmin ? null : await verifyFirebaseIdToken(token);
    if (!isAdmin && !fbUser) {
      res.status(401).json({ ok: false, error: 'UNAUTHORIZED' });
      return;
    }
    const envelope = req.body?.envelope as EncryptedEnvelope | undefined;
    if (!envelope) {
      res.status(400).json({ ok: false, error: 'MISSING_ENVELOPE' });
      return;
    }
    try {
      const data = decryptAES256GCM(envelope);
      res.json({ ok: true, data });
    } catch {
      res.status(422).json({ ok: false, error: 'DECRYPTION_FAILED' });
    }
  });

  // Vite dev middleware OR static production serving
  if (!isProduction) {
    if (!process.env.DISABLE_HMR) {
      process.env.DISABLE_HMR = 'true';
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // Prevent Vite's @vite/client from attempting HMR WebSocket handshakes when HMR is disabled
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (result?.code) {
          const code = result.code.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket connection disabled */'
          );
          res.type('application/javascript').send(code);
          return;
        }
      } catch {}
      next();
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir, { maxAge: '7d' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sultan Mahmud Secure Backend + Frontend listening on port ${PORT}`);
  });
  httpServer.on('error', (err) => {
    console.error('HTTP server listen error:', err);
    process.exit(1);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
