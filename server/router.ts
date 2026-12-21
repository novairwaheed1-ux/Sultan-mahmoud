import { SAVORY_TOPPINGS } from '../packages/shared/src/data/menuData.ts';
import { ADMIN_EMAIL, DEFAULT_DELIVERY_FEE } from '../packages/shared/src/data/storeDefaults.ts';
import { calculateAuthoritativeOrderTotals } from '../packages/shared/src/utils/pricing.ts';
import type { OrderLocation, OrderStatusHistoryEntry, OrderType } from '../packages/shared/src/types/index.ts';
import {
  ClaimPasscodeSchema,
  CryptoSealSchema,
  DeliveryLookupSchema,
  DeliveryStatusSchema,
  OrderPaymentUpdateSchema,
  OrderSealSchema,
  OrderStatusUpdateSchema,
  OrderUnsealSchema,
  PasscodeSchema,
  PricingSyncSchema,
  ReverseGeocodeSchema,
  formatZodError,
} from '../packages/shared/src/schemas/apiSchemas.ts';
import {
  AppConfigError,
  BadJsonError,
  PayloadTooLargeError,
  type BackendEnv,
  type ClaimedAdminHash,
  type ServerVaultOrder,
  type VaultOrderStatus,
} from './types.ts';
import {
  constantTimeEqualBytes,
  constantTimeEqualStrings,
  decryptAES256GCM,
  encryptAES256GCM,
  hashPasscodePBKDF2,
  issueAdminBearerToken,
  randomHex,
  revokeAdminTokenJti,
  sha256Bytes,
  signHmacSha256,
  verifyAdminBearerToken,
} from './security/crypto.ts';
import {
  getEnvAdminPasscode,
  getEnvDeliveryPasscode,
  hasProductionConfigReady,
  isCloudflareRuntime,
  resolveSecretsFailClosed,
} from './config/env.ts';
import { isAuthorizedAdminUser, verifyFirebaseIdToken } from './auth/firebaseRest.ts';
import {
  checkSameOriginAndCsrf,
  enforceRateLimit,
  getBearerToken,
  handleCorsPreflight,
  jsonError,
  jsonOk,
  maskPhone,
  readJsonBody,
  resolveCorsHeaders,
  withCors,
} from './security/http.ts';
import { getLiveCatalog, updateCatalogOverride } from './services/catalogService.ts';
import {
  canClaimAdminPasscode,
  getClaimedAdminCredential,
  getIdempotentSealResponse,
  listOrdersForAdmin,
  listOrdersForUser,
  lookupOrderForDelivery,
  saveClaimedAdminCredential,
  saveIdempotentSealResponse,
  saveSealedOrderToVault,
  updateDeliveryOrderStatus,
  updateOrderPaymentInVaultAndFirestore,
  updateOrderStatusInVaultAndFirestore,
} from './services/ordersVault.ts';

const ORDER_STATUS_LABELS: Record<string, string> = {
  received: 'تم استلام الطلب',
  preparing: 'جاري التحضير',
  on_the_way: 'في الطريق',
  delivered: 'تم التوصيل',
  cancelled: 'تم الإلغاء',
};

const MAX_BYTES_DEFAULT = 250 * 1024;
const MAX_BYTES_SEAL = 2 * 1024 * 1024;
const MAX_BYTES_PRICING = 4 * 1024 * 1024;
const DELIVERY_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// One-way PBKDF2-SHA256 credential verifiers (100,000 iterations, zero plaintext secrets)
const DEFAULT_ADMIN_PASSCODE_CRED = {
  iterations: 100_000,
  saltHex: '9b2488cf16155fbe9b610edc4545a159',
  hashHex: 'a5117babced100013aaea2e48f30c7cd14df0181058cc3dab5fa96d4363686dd',
} as const;

const DEFAULT_DELIVERY_PASSCODE_CRED = {
  iterations: 100_000,
  saltHex: '965e254d02f99f8925bac8a524a690ab',
  hashHex: 'b70faa8ac15c2faff27ee28a76bdc1d00f09653515559db4b3cc22c6e8226af0',
} as const;

async function verifyAdminPasscodeCandidate(
  passcode: string,
  env: BackendEnv,
  encryptionKeyMaterial: string
): Promise<boolean> {
  const envPasscode = getEnvAdminPasscode(env);
  if (envPasscode) {
    const [a, b] = await Promise.all([sha256Bytes(passcode), sha256Bytes(envPasscode)]);
    if (constantTimeEqualBytes(a, b)) {
      return true;
    }
  }

  const storedEnvelope = await getClaimedAdminCredential(env);
  if (storedEnvelope) {
    try {
      const storedCred = await decryptAES256GCM<ClaimedAdminHash>(
        storedEnvelope,
        encryptionKeyMaterial
      );
      const derived = await hashPasscodePBKDF2(
        passcode,
        storedCred.saltHex,
        storedCred.iterations || 100_000
      );
      if (constantTimeEqualStrings(derived, storedCred.hashHex)) {
        return true;
      }
    } catch {}
  }

  const defaultDerived = await hashPasscodePBKDF2(
    passcode,
    DEFAULT_ADMIN_PASSCODE_CRED.saltHex,
    DEFAULT_ADMIN_PASSCODE_CRED.iterations
  );
  return constantTimeEqualStrings(defaultDerived, DEFAULT_ADMIN_PASSCODE_CRED.hashHex);
}

async function verifyDeliveryPasscodeCandidate(
  passcode: string,
  env: BackendEnv
): Promise<boolean> {
  const envPasscode = getEnvDeliveryPasscode(env);
  if (envPasscode) {
    const [a, b] = await Promise.all([sha256Bytes(passcode), sha256Bytes(envPasscode)]);
    if (constantTimeEqualBytes(a, b)) {
      return true;
    }
  }

  const derived = await hashPasscodePBKDF2(
    passcode,
    DEFAULT_DELIVERY_PASSCODE_CRED.saltHex,
    DEFAULT_DELIVERY_PASSCODE_CRED.iterations
  );
  return constantTimeEqualStrings(derived, DEFAULT_DELIVERY_PASSCODE_CRED.hashHex);
}

function generateDeliveryCode(length = 6): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += DELIVERY_CODE_CHARS[bytes[i] % DELIVERY_CODE_CHARS.length];
  }
  return out;
}

function sanitizeLocationPayload(raw: unknown): OrderLocation | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const lat = Number(obj.lat);
  const lng = Number(obj.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return null;
  }
  const cleanLat = Number(lat.toFixed(6));
  const cleanLng = Number(lng.toFixed(6));
  const accuracyNum = Number(obj.accuracy);
  const source: OrderLocation['source'] =
    obj.source === 'gps' ? 'gps' : obj.source === 'map_pin' || obj.source === 'map_picker' ? 'map_pin' : 'manual';
  const formattedAddress =
    typeof obj.formattedAddress === 'string' && obj.formattedAddress.trim()
      ? obj.formattedAddress.trim().slice(0, 300)
      : undefined;
  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${cleanLat},${cleanLng}`
  )}`;
  const capturedAt =
    typeof obj.capturedAt === 'string' && obj.capturedAt.trim()
      ? obj.capturedAt.trim().slice(0, 64)
      : new Date().toISOString();

  return {
    lat: cleanLat,
    lng: cleanLng,
    ...(Number.isFinite(accuracyNum) && accuracyNum >= 0
      ? { accuracy: Math.round(accuracyNum) }
      : {}),
    ...(formattedAddress ? { formattedAddress } : {}),
    googleMapsUrl,
    source,
    capturedAt,
  };
}

interface AuthResolution {
  isAdmin: boolean;
  fbUser: Awaited<ReturnType<typeof verifyFirebaseIdToken>>;
  adminSession: Awaited<ReturnType<typeof verifyAdminBearerToken>>;
  rawToken: string | undefined;
  firebaseIdToken: string | undefined;
}

async function resolveCallerAuth(request: Request, env: BackendEnv): Promise<AuthResolution> {
  const token = getBearerToken(request);
  if (!token) {
    return {
      isAdmin: false,
      fbUser: null,
      adminSession: null,
      rawToken: undefined,
      firebaseIdToken: undefined,
    };
  }

  const { sessionSecretMaterial } = resolveSecretsFailClosed(env);
  const adminSession = await verifyAdminBearerToken(token, sessionSecretMaterial, env);
  if (adminSession) {
    return {
      isAdmin: true,
      fbUser: null,
      adminSession,
      rawToken: token,
      firebaseIdToken: undefined,
    };
  }

  const fbUser = await verifyFirebaseIdToken(token, env);
  const isAdmin = isAuthorizedAdminUser(fbUser);
  return {
    isAdmin,
    fbUser,
    adminSession: null,
    rawToken: token,
    firebaseIdToken: fbUser ? token : undefined,
  };
}

async function handleApiRequestInternal(
  request: Request,
  env: BackendEnv
): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  try {
    // 1. Health & Security Posture Endpoint
    if (pathname === '/api/health' && method === 'GET') {
      const rl = await enforceRateLimit(request, env, 'health', 120, 60_000);
      if ('retryAfterSec' in rl) {
        return jsonError(
          429,
          'RATE_LIMITED',
          'تم تجاوز الحد المسموح من الطلبات، يرجى الانتظار لحظات.',
          {},
          { 'Retry-After': String(rl.retryAfterSec) }
        );
      }
      const configReady = hasProductionConfigReady(env);
      return jsonOk(
        {
          ok: configReady,
          status: configReady ? 'healthy' : 'misconfigured',
          service: 'sultan-mahmud-backend',
          runtime: isCloudflareRuntime(env) ? 'cloudflare-pages' : 'node-express',
          encryption: 'AES-256-GCM',
          integrity: 'HMAC-SHA256',
          timestamp: new Date().toISOString(),
        },
        configReady ? 200 : 503
      );
    }

    // Rate limiting classification (no unthrottled bypass on any route)
    const isDeliveryRoute = pathname.startsWith('/api/delivery/');
    const isPricingSyncRoute = pathname === '/api/admin/pricing-sync';
    const isSensitiveRoute =
      (pathname.startsWith('/api/admin/') &&
        pathname !== '/api/admin/verify' &&
        pathname !== '/api/admin/status' &&
        pathname !== '/api/admin/orders' &&
        !isPricingSyncRoute) ||
      pathname === '/api/orders/seal' ||
      pathname === '/api/crypto/seal' ||
      isDeliveryRoute ||
      (method === 'PATCH' && pathname.startsWith('/api/orders/'));

    const maxReqs = isDeliveryRoute ? 20 : isPricingSyncRoute ? 60 : isSensitiveRoute ? 30 : 120;
    const rl = await enforceRateLimit(
      request,
      env,
      isSensitiveRoute
        ? `sensitive:${pathname}`
        : isPricingSyncRoute
        ? 'admin:pricing-sync'
        : `general:${pathname}`,
      maxReqs,
      60_000
    );
    if ('retryAfterSec' in rl) {
      return jsonError(
        429,
        'RATE_LIMITED',
        'تم تجاوز الحد المسموح من الطلبات، يرجى الانتظار لحظات.',
        {},
        { 'Retry-After': String(rl.retryAfterSec) }
      );
    }

    // Allowlisted-Origin & CSRF header checks for mutations
    if (method !== 'GET' && method !== 'HEAD') {
      const originCheck = checkSameOriginAndCsrf(request, env, true);
      if ('code' in originCheck) {
        return jsonError(403, originCheck.code, 'طلب غير مصرح به عبر هذا المصدر.');
      }
    }

    // 2. Admin Auth Routes
    if (pathname === '/api/admin/verify-google' && method === 'POST') {
      const { sessionSecretMaterial } = resolveSecretsFailClosed(env);
      const token = getBearerToken(request);
      const fbUser = await verifyFirebaseIdToken(token, env);
      if (!isAuthorizedAdminUser(fbUser)) {
        return jsonError(
          403,
          'FORBIDDEN_ADMIN',
          'هذا الحساب غير مصرح له بالدخول إلى لوحة الإدارة.',
          { isAdmin: false }
        );
      }
      const adminToken = await issueAdminBearerToken(sessionSecretMaterial, fbUser?.email);
      return jsonOk({
        ok: true,
        isAdmin: true,
        email: fbUser?.email,
        token: adminToken,
        expiresInSeconds: 8 * 3600,
      });
    }

    if (pathname === '/api/admin/logout' && method === 'POST') {
      const { sessionSecretMaterial } = resolveSecretsFailClosed(env);
      const token = getBearerToken(request);
      if (token) {
        const session = await verifyAdminBearerToken(token, sessionSecretMaterial, env);
        if (session?.jti) {
          await revokeAdminTokenJti(session.jti, session.exp, env);
        }
      }
      return jsonOk({ ok: true, loggedOut: true });
    }

    if (pathname === '/api/admin/status' && method === 'GET') {
      const hasEnvPasscode = Boolean(getEnvAdminPasscode(env));
      const claimed = await getClaimedAdminCredential(env);
      return jsonOk({
        ok: true,
        needsSetup: false,
        source: hasEnvPasscode ? 'env' : claimed ? 'claimed' : 'configured',
      });
    }

    if (pathname === '/api/admin/claim' && method === 'POST') {
      const { encryptionKeyMaterial, sessionSecretMaterial } = resolveSecretsFailClosed(env);
      const claimAllowed = await canClaimAdminPasscode(env);
      if (!claimAllowed) {
        return jsonError(
          503,
          'PASSCODE_STORAGE_UNAVAILABLE',
          'يرجى الدخول بحساب Google للإدارة أو ضبط كلمة مرور الإدارة عبر Cloudflare Secrets.'
        );
      }

      const existingCred = await getClaimedAdminCredential(env);
      if (getEnvAdminPasscode(env) || existingCred) {
        return jsonError(409, 'ALREADY_CONFIGURED', 'كلمة مرور الإدارة مُعدة بالفعل.');
      }

      const rawBody = await readJsonBody<Record<string, unknown>>(request, MAX_BYTES_DEFAULT);
      const parsed = ClaimPasscodeSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonError(400, 'WEAK_PASSCODE', formatZodError(parsed.error));
      }

      const saltHex = randomHex(16);
      const iterations = 100_000;
      const hashHex = await hashPasscodePBKDF2(parsed.data.passcode, saltHex, iterations);
      const credentialRecord: ClaimedAdminHash = {
        alg: 'PBKDF2-SHA256',
        iterations,
        saltHex,
        hashHex,
        claimedAt: new Date().toISOString(),
      };
      await saveClaimedAdminCredential(env, credentialRecord, encryptionKeyMaterial);
      const token = await issueAdminBearerToken(sessionSecretMaterial);
      return jsonOk({ ok: true, token, expiresInSeconds: 8 * 3600 });
    }

    if ((pathname === '/api/admin/login' || pathname === '/api/admin/verify-section') && method === 'POST') {
      const { encryptionKeyMaterial, sessionSecretMaterial } = resolveSecretsFailClosed(env);
      const rawBody = await readJsonBody<Record<string, unknown>>(request, MAX_BYTES_DEFAULT);
      const parsed = PasscodeSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonError(400, 'MISSING_PASSCODE', formatZodError(parsed.error));
      }

      const verified = await verifyAdminPasscodeCandidate(
        parsed.data.passcode,
        env,
        encryptionKeyMaterial
      );
      if (!verified) {
        return jsonError(401, 'INVALID_PASSCODE', 'كلمة المرور غير صحيحة.');
      }

      const token = await issueAdminBearerToken(sessionSecretMaterial);
      return jsonOk({ ok: true, token, expiresInSeconds: 8 * 3600 });
    }

    if (pathname === '/api/admin/verify' && method === 'GET') {
      const auth = await resolveCallerAuth(request, env);
      if (!auth.isAdmin) {
        return jsonError(401, 'UNAUTHORIZED', 'Unauthorized', { valid: false });
      }
      return jsonOk({ ok: true, valid: true });
    }

    // 3. Real-Time Catalog Snapshot & SSE Stream
    if (pathname === '/api/catalog/snapshot' && method === 'GET') {
      const catalog = await getLiveCatalog(env, false);
      return jsonOk({
        ok: true,
        version: catalog.version,
        menuItems: catalog.menuItems,
        categories: catalog.categories,
        offers: catalog.offers,
        settings: catalog.settings,
      });
    }

    if (pathname === '/api/catalog/stream' && method === 'GET') {
      const catalog = await getLiveCatalog(env, false);
      const sseBody =
        `retry: 60000\n` +
        `event: connected\ndata: ${JSON.stringify({
          version: catalog.version,
          timestamp: new Date().toISOString(),
        })}\n\n` +
        `event: catalog_update\ndata: ${JSON.stringify({
          version: catalog.version,
          reason: 'snapshot',
          menuItems: catalog.menuItems,
          categories: catalog.categories,
          offers: catalog.offers,
          settings: catalog.settings,
          timestamp: new Date().toISOString(),
        })}\n\n` +
        `event: stream_mode\ndata: ${JSON.stringify({ mode: 'oneshot' })}\n\n`;

      return new Response(sseBody, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    if (pathname === '/api/admin/pricing-sync' && method === 'POST') {
      const auth = await resolveCallerAuth(request, env);
      if (!auth.isAdmin) {
        return jsonError(403, 'FORBIDDEN', 'غير مصرح بتحديث الأسعار.');
      }

      const rawBody = await readJsonBody<Record<string, unknown>>(request, MAX_BYTES_PRICING);
      const parsed = PricingSyncSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonError(400, 'INVALID_PRICING_SYNC', formatZodError(parsed.error));
      }

      const updated = await updateCatalogOverride(env, {
        menuItems: parsed.data.menuItems as any,
        categories: parsed.data.categories as any,
        offers: parsed.data.offers as any,
        settings: parsed.data.settings as any,
      });

      return jsonOk({
        ok: true,
        version: updated.version,
        items: updated.menuItems.length,
        categories: updated.categories.length,
        offers: updated.offers.length,
      });
    }

    // 3.5 Google Maps Reverse-Geocoding Server Proxy
    if (pathname === '/api/maps/reverse-geocode' && method === 'POST') {
      const rawBody = await readJsonBody<Record<string, unknown>>(request, MAX_BYTES_DEFAULT);
      const parsed = ReverseGeocodeSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonError(400, 'INVALID_COORDINATES', 'إحداثيات الموقع الجغرافي غير صالحة.');
      }

      const cleanLat = Number(parsed.data.lat.toFixed(6));
      const cleanLng = Number(parsed.data.lng.toFixed(6));
      const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${cleanLat},${cleanLng}`
      )}`;
      const fallbackCoordText = `ديروط - أسيوط (إحداثيات GPS: ${cleanLat.toFixed(5)}, ${cleanLng.toFixed(5)})`;

      const apiKey = (env.GOOGLE_MAPS_API_KEY || env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
      if (!apiKey) {
        return jsonOk({
          ok: true,
          fallback: true,
          formattedAddress: fallbackCoordText,
          shortAddress: 'موقع GPS محدد',
          googleMapsUrl,
        });
      }

      const extractCleanAddress = (rawFormatted: string) => {
        const cleaned = rawFormatted.trim();
        const parts = cleaned
          .split(/[،,]/)
          .map((p) => p.trim())
          .filter(Boolean);
        const shortAddress =
          parts.length >= 2 ? `${parts[0]}، ${parts[1]}` : parts[0] || 'موقع محدد على الخريطة';
        return { formattedAddress: cleaned, shortAddress };
      };

      try {
        const v4Url = `https://geocode.googleapis.com/v4/geocode/location?location.latitude=${encodeURIComponent(
          String(cleanLat)
        )}&location.longitude=${encodeURIComponent(
          String(cleanLng)
        )}&languageCode=ar&regionCode=EG`;

        const v4Res = await fetch(v4Url, {
          headers: {
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.addressComponents,plusCode',
            'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
          },
          signal: AbortSignal.timeout(5000),
        });

        const v4Json = (await v4Res.json().catch(() => null)) as Record<string, any> | null;
        if (
          v4Res.status === 429 ||
          v4Json?.error?.status === 'RESOURCE_EXHAUSTED' ||
          v4Json?.status === 'RESOURCE_EXHAUSTED'
        ) {
          return jsonError(
            429,
            'QUOTA_EXHAUSTED',
            'تم تجاوز الحد اليومي لخدمة الخرائط، سيتم استخدام الإحداثيات الجغرافية مباشرة.',
            {
              status: 'RESOURCE_EXHAUSTED',
              error: { status: 'RESOURCE_EXHAUSTED' },
            }
          );
        }

        if (v4Res.ok && Array.isArray(v4Json?.results) && v4Json.results.length > 0) {
          const firstFormatted = String(v4Json.results[0]?.formattedAddress || '').trim();
          if (firstFormatted) {
            const { formattedAddress, shortAddress } = extractCleanAddress(firstFormatted);
            return jsonOk({
              ok: true,
              fallback: false,
              formattedAddress,
              shortAddress,
              googleMapsUrl,
            });
          }
        }

        const legacyUrl = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(
          `${cleanLat},${cleanLng}`
        )}&language=ar&region=eg&key=${encodeURIComponent(apiKey)}`;
        const legacyRes = await fetch(legacyUrl, { signal: AbortSignal.timeout(5000) });
        const legacyJson = (await legacyRes.json().catch(() => null)) as Record<string, any> | null;

        if (
          legacyRes.status === 429 ||
          legacyJson?.status === 'OVER_QUERY_LIMIT' ||
          legacyJson?.status === 'RESOURCE_EXHAUSTED'
        ) {
          return jsonError(
            429,
            'QUOTA_EXHAUSTED',
            'تم تجاوز الحد اليومي لخدمة الخرائط، سيتم استخدام الإحداثيات الجغرافية مباشرة.',
            {
              status: 'RESOURCE_EXHAUSTED',
              error: { status: 'RESOURCE_EXHAUSTED' },
            }
          );
        }

        if (
          legacyRes.ok &&
          legacyJson?.status === 'OK' &&
          Array.isArray(legacyJson.results) &&
          legacyJson.results.length > 0
        ) {
          const firstFormatted = String(legacyJson.results[0]?.formatted_address || '').trim();
          if (firstFormatted) {
            const { formattedAddress, shortAddress } = extractCleanAddress(firstFormatted);
            return jsonOk({
              ok: true,
              fallback: false,
              formattedAddress,
              shortAddress,
              googleMapsUrl,
            });
          }
        }
      } catch {
        // Graceful fallback
      }

      return jsonOk({
        ok: true,
        fallback: true,
        formattedAddress: fallbackCoordText,
        shortAddress: 'موقع محدد على الخريطة',
        googleMapsUrl,
      });
    }

    // 4. Orders Routes
    if (pathname === '/api/admin/orders' && method === 'GET') {
      const { encryptionKeyMaterial } = resolveSecretsFailClosed(env);
      const auth = await resolveCallerAuth(request, env);
      if (!auth.isAdmin) {
        return jsonError(401, 'UNAUTHORIZED_ADMIN', 'يجب تسجيل الدخول كمسؤول أولاً.');
      }
      const orders = await listOrdersForAdmin(
        env,
        encryptionKeyMaterial,
        auth.firebaseIdToken
      );
      return jsonOk({ ok: true, orders });
    }

    if (pathname === '/api/orders/seal' && method === 'POST') {
      const { encryptionKeyMaterial, sessionSecretMaterial } = resolveSecretsFailClosed(env);
      const auth = await resolveCallerAuth(request, env);
      if (!auth.fbUser && !auth.adminSession) {
        return jsonError(401, 'UNAUTHORIZED_ORDER_SEAL', 'يرجى تسجيل الدخول لإتمام الطلب.');
      }

      const rawBody = await readJsonBody<Record<string, unknown>>(request, MAX_BYTES_SEAL);
      const parsed = OrderSealSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonError(400, 'INVALID_ORDER_PAYLOAD', formatZodError(parsed.error));
      }

      const body = parsed.data;
      const actorScope = auth.fbUser?.uid || (auth.isAdmin ? 'admin' : 'anon');
      const rawIdempotencyKey = (body.idempotencyKey || '').trim().slice(0, 80);
      const scopedIdempotencyKey = rawIdempotencyKey ? `${actorScope}:${rawIdempotencyKey}` : '';

      if (scopedIdempotencyKey) {
        const cachedPayload = await getIdempotentSealResponse(env, scopedIdempotencyKey);
        if (cachedPayload && typeof cachedPayload === 'object') {
          return jsonOk(cachedPayload as Record<string, unknown>);
        }
      }

      const catalog = await getLiveCatalog(env, false);

      const orderType: OrderType = body.orderType === 'pickup' ? 'pickup' : 'delivery';
      const customerName = body.customerName.trim().slice(0, 120);
      const phone = body.phone.trim().slice(0, 32);
      const rawAddress = (body.address || '').trim().slice(0, 300);
      const address =
        orderType === 'pickup'
          ? rawAddress || 'استلام من المطعم — فرع ديروط ميدان أبو جيل'
          : rawAddress;
      const items = body.items;
      const orderNumber = Number(body.orderNumber);
      const orderId = body.orderId?.trim().slice(0, 80) || `ord_${Date.now()}`;

      if (!customerName || !phone || !address || items.length === 0 || !Number.isFinite(orderNumber)) {
        return jsonError(400, 'INVALID_ORDER_PAYLOAD', 'بيانات الطلب غير مكتملة.');
      }

      for (const line of items) {
        const catalogItem = catalog.menuItems.find((m) => m.id === line.menuItemId);
        if (!catalogItem) {
          return jsonError(400, 'INVALID_ORDER_ITEM', 'يحتوي الطلب على صنف غير معروف.');
        }
        if (catalogItem.available === false) {
          return jsonError(
            400,
            'ITEM_UNAVAILABLE',
            `الصنف "${catalogItem.name}" غير متوفر حالياً.`
          );
        }
      }

      const totals = calculateAuthoritativeOrderTotals(
        items,
        catalog.menuItems,
        SAVORY_TOPPINGS,
        catalog.categories,
        catalog.offers,
        orderType,
        DEFAULT_DELIVERY_FEE
      );

      const locationPayload = sanitizeLocationPayload(body.location);
      const deliveryCode = generateDeliveryCode(6);

      const piiPayload = {
        orderNumber: String(orderNumber),
        deliveryCode,
        orderType,
        customerName,
        phone,
        address,
        floorApartment: (body.floorApartment || '').trim().slice(0, 120),
        notes: (body.notes || '').trim().slice(0, 300),
        location: locationPayload,
        userEmail: auth.fbUser?.email || (body.userEmail ? body.userEmail.trim().slice(0, 160) : null),
        paymentDetails: body.paymentDetails || null,
        uid: auth.fbUser?.uid || null,
        sealedAt: new Date().toISOString(),
      };

      const [serverEnvelope, integrityHash] = await Promise.all([
        encryptAES256GCM(piiPayload, encryptionKeyMaterial, `order:${orderNumber}`),
        signHmacSha256(
          JSON.stringify({
            orderNumber,
            deliveryCode,
            orderType,
            subtotal: totals.subtotalAfterDiscount,
            discountTotal: totals.discountTotal,
            deliveryFee: totals.deliveryFee,
            grandTotal: totals.grandTotal,
            phoneMasked: maskPhone(phone),
          }),
          sessionSecretMaterial
        ),
      ]);

      const safeStatus: VaultOrderStatus = body.status || 'preparing';
      const statusHistory: OrderStatusHistoryEntry[] = [
        {
          status: safeStatus,
          timestamp: new Date().toISOString(),
          label: ORDER_STATUS_LABELS[safeStatus] || 'جاري التحضير',
        },
      ];

      const vaultRecord: ServerVaultOrder = {
        id: orderId,
        orderNumber,
        deliveryCode,
        uid: auth.fbUser?.uid || null,
        orderType,
        status: safeStatus,
        statusHistory,
        items: items.slice(0, 80),
        itemsCount: items.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0),
        subtotal: totals.subtotalAfterDiscount,
        discountTotal: totals.discountTotal,
        deliveryFee: totals.deliveryFee,
        grandTotal: totals.grandTotal,
        paymentMethod: (body.paymentMethod || 'الدفع نقداً عند الاستلام').slice(0, 80),
        paymentStatus: (body.paymentStatus || 'cash_on_delivery').slice(0, 40),
        location: locationPayload,
        createdAtIso: body.createdAtIso || new Date().toISOString(),
        formattedDate: body.formattedDate || '',
        clientTimestamp: Date.now(),
        serverEnvelope,
        integrityHash,
      };

      await saveSealedOrderToVault(env, vaultRecord);

      const responsePayload = {
        ok: true,
        verified: true,
        orderId,
        orderType,
        deliveryCode,
        location: locationPayload,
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

      if (scopedIdempotencyKey) {
        await saveIdempotentSealResponse(env, scopedIdempotencyKey, orderId, responsePayload);
      }

      return jsonOk(responsePayload);
    }

    if (pathname === '/api/orders/my' && method === 'GET') {
      const { encryptionKeyMaterial } = resolveSecretsFailClosed(env);
      const token = getBearerToken(request);
      const fbUser = await verifyFirebaseIdToken(token, env);
      if (!fbUser || !token) {
        return jsonError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول لعرض طلباتك.');
      }

      const orders = await listOrdersForUser(
        env,
        encryptionKeyMaterial,
        fbUser.uid,
        fbUser.email,
        token
      );
      return jsonOk({ ok: true, orders });
    }

    const statusMatch = pathname.match(/^\/api\/orders\/([^/]+)\/status$/);
    if (statusMatch && method === 'PATCH') {
      const auth = await resolveCallerAuth(request, env);
      if (!auth.isAdmin && !auth.fbUser) {
        return jsonError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول أولاً.');
      }

      const orderId = decodeURIComponent(statusMatch[1] || '').trim();
      const rawBody = await readJsonBody<Record<string, unknown>>(request, MAX_BYTES_DEFAULT);
      const parsed = OrderStatusUpdateSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonError(400, 'INVALID_ORDER_STATUS', formatZodError(parsed.error));
      }

      const nextStatus = parsed.data.status;
      if (!auth.isAdmin && nextStatus !== 'delivered') {
        return jsonError(400, 'INVALID_ORDER_STATUS', 'حالة الطلب غير صالحة.');
      }

      const typedStatus = nextStatus as VaultOrderStatus;
      const result = await updateOrderStatusInVaultAndFirestore(
        env,
        orderId,
        typedStatus,
        ORDER_STATUS_LABELS[typedStatus] || typedStatus,
        auth.isAdmin ? ADMIN_EMAIL : auth.fbUser?.uid || 'customer',
        auth.isAdmin,
        auth.fbUser?.uid,
        auth.firebaseIdToken
      );

      if (result.forbidden) {
        return jsonError(403, 'FORBIDDEN_ORDER_ACCESS', 'غير مصرح بتعديل هذا الطلب.');
      }

      return jsonOk({
        ok: true,
        updated: result.updated,
        status: result.status,
        statusHistory: result.statusHistory,
      });
    }

    const paymentMatch = pathname.match(/^\/api\/orders\/([^/]+)\/payment$/);
    if (paymentMatch && method === 'PATCH') {
      const { encryptionKeyMaterial } = resolveSecretsFailClosed(env);
      const auth = await resolveCallerAuth(request, env);
      if (!auth.isAdmin) {
        return jsonError(403, 'FORBIDDEN_ADMIN_ONLY', 'هذا الإجراء مخصص للإدارة فقط.');
      }

      const orderId = decodeURIComponent(paymentMatch[1] || '').trim();
      const rawBody = await readJsonBody<Record<string, unknown>>(request, MAX_BYTES_DEFAULT);
      const parsed = OrderPaymentUpdateSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonError(400, 'INVALID_PAYMENT_STATUS', formatZodError(parsed.error));
      }

      const cleanReason = (parsed.data.reason || '').trim().slice(0, 300);
      const result = await updateOrderPaymentInVaultAndFirestore(
        env,
        orderId,
        parsed.data.paymentStatus,
        cleanReason,
        encryptionKeyMaterial,
        auth.firebaseIdToken
      );

      return jsonOk({
        ok: true,
        updated: result.updated,
        paymentStatus: result.paymentStatus,
        paymentDetails: result.paymentDetails,
      });
    }

    if (pathname === '/api/orders/unseal' && method === 'POST') {
      const { encryptionKeyMaterial } = resolveSecretsFailClosed(env);
      const auth = await resolveCallerAuth(request, env);
      if (!auth.isAdmin && !auth.fbUser) {
        return jsonError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول أولاً.');
      }

      const rawBody = await readJsonBody<Record<string, unknown>>(request, MAX_BYTES_DEFAULT);
      const parsed = OrderUnsealSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonError(400, 'MISSING_ENVELOPE', 'الغلاف المشفر غير صالح أو مفقود.');
      }

      try {
        const decrypted = await decryptAES256GCM<Record<string, unknown>>(
          {
            ...parsed.data.envelope,
            v: 1,
          },
          encryptionKeyMaterial
        );
        if (!auth.isAdmin && auth.fbUser && decrypted.uid && decrypted.uid !== auth.fbUser.uid) {
          return jsonError(403, 'FORBIDDEN_ORDER_ACCESS', 'غير مصرح بفك تشفير هذا الطلب.');
        }
        return jsonOk({ ok: true, data: decrypted });
      } catch {
        return jsonError(422, 'DECRYPTION_FAILED', 'تعذر فك تشفير البيانات.');
      }
    }

    // 5. Generic Crypto Routes
    if (pathname === '/api/crypto/seal' && method === 'POST') {
      const { encryptionKeyMaterial } = resolveSecretsFailClosed(env);
      const auth = await resolveCallerAuth(request, env);
      if (!auth.isAdmin && !auth.fbUser) {
        return jsonError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول أولاً.');
      }

      const rawBody = await readJsonBody<Record<string, unknown>>(request, MAX_BYTES_DEFAULT);
      const parsed = CryptoSealSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonError(400, 'MISSING_PAYLOAD', formatZodError(parsed.error));
      }

      const context = (parsed.data.context || 'general').slice(0, 64);
      const envelope = await encryptAES256GCM(
        parsed.data.payload,
        encryptionKeyMaterial,
        `user:${auth.fbUser?.uid || 'admin'}:${context}`
      );
      return jsonOk({ ok: true, envelope });
    }

    if (pathname === '/api/crypto/unseal' && method === 'POST') {
      const { encryptionKeyMaterial } = resolveSecretsFailClosed(env);
      const auth = await resolveCallerAuth(request, env);
      if (!auth.isAdmin && !auth.fbUser) {
        return jsonError(401, 'UNAUTHORIZED', 'يرجى تسجيل الدخول أولاً.');
      }

      const rawBody = await readJsonBody<Record<string, unknown>>(request, MAX_BYTES_DEFAULT);
      const parsed = OrderUnsealSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonError(400, 'MISSING_ENVELOPE', 'الغلاف المشفر غير صالح أو مفقود.');
      }

      try {
        const envelope = { ...parsed.data.envelope, v: 1 as const };
        const data = await decryptAES256GCM(envelope, encryptionKeyMaterial);
        if (
          !auth.isAdmin &&
          auth.fbUser &&
          typeof envelope.aad === 'string' &&
          envelope.aad.startsWith('user:') &&
          !envelope.aad.startsWith(`user:${auth.fbUser.uid}:`)
        ) {
          return jsonError(403, 'FORBIDDEN_CONTEXT', 'غير مصرح بفك تشفير هذا السجل.');
        }
        return jsonOk({ ok: true, data });
      } catch {
        return jsonError(422, 'DECRYPTION_FAILED', 'تعذر فك تشفير البيانات.');
      }
    }

    // 6. Delivery Driver Access, Lookup & Status Routes
    if (pathname === '/api/delivery/verify-access' && method === 'POST') {
      resolveSecretsFailClosed(env);
      const rawBody = await readJsonBody<Record<string, unknown>>(request, MAX_BYTES_DEFAULT);
      const parsed = PasscodeSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonError(400, 'MISSING_PASSCODE', 'يرجى إدخال كلمة مرور الدليفري أولاً.');
      }

      const verified = await verifyDeliveryPasscodeCandidate(parsed.data.passcode, env);
      if (!verified) {
        return jsonError(401, 'INVALID_PASSCODE', 'كلمة مرور الدليفري غير صحيحة.');
      }

      return jsonOk({ ok: true });
    }

    if (pathname === '/api/delivery/lookup' && method === 'POST') {
      const { encryptionKeyMaterial } = resolveSecretsFailClosed(env);
      const rawBody = await readJsonBody<Record<string, unknown>>(request, MAX_BYTES_DEFAULT);
      const parsed = DeliveryLookupSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonError(400, 'MISSING_DELIVERY_CREDENTIALS', formatZodError(parsed.error));
      }

      const rawNum = Number(String(parsed.data.orderNumber).replace(/\D/g, ''));
      const rawPasscode = (parsed.data.deliveryPasscode || '').trim().slice(0, 64);
      const rawCode = (parsed.data.deliveryCode || '').trim().toUpperCase().slice(0, 24);

      if (!Number.isFinite(rawNum) || rawNum <= 0) {
        return jsonError(400, 'MISSING_DELIVERY_CREDENTIALS', 'رقم الطلب غير صالح.');
      }

      const passcodeVerified = rawPasscode
        ? await verifyDeliveryPasscodeCandidate(rawPasscode, env)
        : false;

      if (rawPasscode && !passcodeVerified && !rawCode) {
        return jsonError(401, 'INVALID_DELIVERY_CREDENTIALS', 'كلمة مرور الدليفري غير صحيحة.');
      }

      const lookup = await lookupOrderForDelivery(env, encryptionKeyMaterial, rawNum, {
        passcodeVerified,
        deliveryCode: rawCode,
      });

      if (lookup.status === 'not_found') {
        return jsonError(
          404,
          'DELIVERY_ORDER_NOT_FOUND',
          'لم يتم العثور على طلب بهذا الرقم، تأكد من رقم الطلب الصحيح.'
        );
      }

      if (lookup.status !== 'ok') {
        return jsonError(
          401,
          'INVALID_DELIVERY_CREDENTIALS',
          'كلمة مرور الدليفري أو رمز التحقق غير صحيح.'
        );
      }

      return jsonOk({ ok: true, order: lookup.order });
    }

    if (pathname === '/api/delivery/status' && method === 'POST') {
      const { encryptionKeyMaterial } = resolveSecretsFailClosed(env);
      const rawBody = await readJsonBody<Record<string, unknown>>(request, MAX_BYTES_DEFAULT);
      const parsed = DeliveryStatusSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonError(400, 'INVALID_DELIVERY_UPDATE', formatZodError(parsed.error));
      }

      const rawNum = Number(String(parsed.data.orderNumber).replace(/\D/g, ''));
      const rawPasscode = (parsed.data.deliveryPasscode || '').trim().slice(0, 64);
      const rawCode = (parsed.data.deliveryCode || '').trim().toUpperCase().slice(0, 24);
      const nextStatus = parsed.data.status;

      if (!Number.isFinite(rawNum) || rawNum <= 0) {
        return jsonError(400, 'INVALID_DELIVERY_UPDATE', 'بيانات تحديث التوصيل غير صالحة.');
      }

      const passcodeVerified = rawPasscode
        ? await verifyDeliveryPasscodeCandidate(rawPasscode, env)
        : false;

      if (rawPasscode && !passcodeVerified && !rawCode) {
        return jsonError(401, 'INVALID_DELIVERY_CREDENTIALS', 'كلمة مرور الدليفري غير صحيحة.');
      }

      const updated = await updateDeliveryOrderStatus(
        env,
        encryptionKeyMaterial,
        rawNum,
        { passcodeVerified, deliveryCode: rawCode },
        nextStatus,
        ORDER_STATUS_LABELS[nextStatus] || nextStatus
      );
      if (!updated.ok) {
        return jsonError(
          updated.reason === 'not_found' ? 404 : 401,
          updated.reason === 'not_found' ? 'DELIVERY_ORDER_NOT_FOUND' : 'INVALID_DELIVERY_CREDENTIALS',
          updated.reason === 'not_found'
            ? 'تعذر العثور على هذا الطلب لتحديث حالته.'
            : 'تعذر التحقق من صلاحية الدليفري.'
        );
      }

      return jsonOk({
        ok: true,
        status: updated.status,
        statusHistory: updated.statusHistory,
      });
    }

    return jsonError(404, 'ENDPOINT_NOT_FOUND', 'المسار المطلوب غير موجود.');
  } catch (err: unknown) {
    if (err instanceof AppConfigError) {
      return jsonError(503, err.code, 'الخدمة غير مهيأة حالياً، يرجى مراجعة إعدادات التشغيل.');
    }
    if (err instanceof PayloadTooLargeError) {
      return jsonError(413, err.code, 'حجم البيانات يتجاوز الحد المسموح.');
    }
    if (err instanceof BadJsonError) {
      return jsonError(400, err.code, 'صيغة البيانات المرسلة غير صالحة.');
    }
    return jsonError(500, 'INTERNAL_ERROR', 'حدث خطأ غير متوقع في الخادم.');
  }
}

export async function handleApiRequest(
  request: Request,
  env: BackendEnv
): Promise<Response> {
  if (request.method.toUpperCase() === 'OPTIONS') {
    return handleCorsPreflight(request, env);
  }

  const corsHeaders = resolveCorsHeaders(request, env);
  const response = await handleApiRequestInternal(request, env);
  return withCors(response, corsHeaders);
}
