import type { OrderLocation } from '../types/index';
import { apiUrl, getStorefrontUrl } from './apiClient';

export const RESTAURANT_DEFAULT_CENTER = {
  lat: 27.5567,
  lng: 30.8075,
};

export const DAYRUT_DEFAULT_CENTER = RESTAURANT_DEFAULT_CENTER;

export interface BrowserGeoResult {
  ok: boolean;
  lat?: number;
  lng?: number;
  accuracy?: number;
  errorCode?:
    | 'unsupported'
    | 'permission_denied'
    | 'policy_blocked'
    | 'timeout'
    | 'unavailable';
  errorMessage?: string;
}

export interface ReverseGeocodeResult {
  ok: boolean;
  formattedAddress: string;
  shortAddress: string;
  googleMapsUrl: string;
  fallback?: boolean;
  quotaExceeded?: boolean;
}

const reverseGeocodeCache = new Map<string, ReverseGeocodeResult>();

export function buildGoogleMapsPlaceUrl(lat: number, lng: number): string {
  const cleanLat = Number(lat.toFixed(6));
  const cleanLng = Number(lng.toFixed(6));
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${cleanLat},${cleanLng}`
  )}`;
}

export const buildGoogleMapsLink = buildGoogleMapsPlaceUrl;

export function buildGoogleMapsDirectionsUrl(lat: number, lng: number): string {
  const cleanLat = Number(lat.toFixed(6));
  const cleanLng = Number(lng.toFixed(6));
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    `${cleanLat},${cleanLng}`
  )}&travelmode=driving`;
}

export const buildGoogleMapsDirectionsLink = buildGoogleMapsDirectionsUrl;

export function buildGoogleMapsTextQueryUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

export function buildDeliveryPortalUrl(
  orderNumber?: string | number,
  deliveryCode?: string
): string {
  const origin =
    getStorefrontUrl() || (typeof window !== 'undefined' ? window.location.origin : '');
  const params = new URLSearchParams();
  if (orderNumber !== undefined && orderNumber !== '') {
    params.set('order', String(orderNumber).replace(/\D/g, '') || String(orderNumber));
  }
  if (deliveryCode) {
    params.set('code', deliveryCode.trim().toUpperCase());
  }
  const qs = params.toString();
  return `${origin}/delivery${qs ? `?${qs}` : ''}`;
}

export async function getGeolocationPermissionState(): Promise<
  'granted' | 'prompt' | 'denied' | 'unknown'
> {
  if (typeof window === 'undefined' || !navigator?.permissions?.query) {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({
      name: 'geolocation' as PermissionName,
    });
    if (status.state === 'granted' || status.state === 'prompt' || status.state === 'denied') {
      return status.state;
    }
  } catch {
    // Safari / older browsers
  }
  return 'unknown';
}

export const getGeoPermissionState = getGeolocationPermissionState;

function getPositionOnce(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

export async function requestBrowserGeolocation(timeoutMs = 10000): Promise<BrowserGeoResult> {
  if (typeof window === 'undefined' || !navigator?.geolocation) {
    return {
      ok: false,
      errorCode: 'unsupported',
      errorMessage: 'المتصفح لا يدعم تحديد الموقع الجغرافي التلقائي.',
    };
  }

  try {
    const pos = await getPositionOnce({
      enableHighAccuracy: true,
      timeout: Math.min(timeoutMs, 6500),
      maximumAge: 60_000,
    });
    return {
      ok: true,
      lat: Number(pos.coords.latitude.toFixed(6)),
      lng: Number(pos.coords.longitude.toFixed(6)),
      accuracy: Math.round(pos.coords.accuracy || 0),
    };
  } catch (err: any) {
    const code = Number(err?.code);
    const msg = String(err?.message || '').toLowerCase();

    if (code === 1) {
      if (msg.includes('permissions policy') || msg.includes('feature policy')) {
        return {
          ok: false,
          errorCode: 'policy_blocked',
          errorMessage:
            'المتصفح المدمج يمنع GPS التلقائي — افتح الموقع في نافذة مستقلة أو حدد نقطتك على الخريطة عند الطلب.',
        };
      }
      return {
        ok: false,
        errorCode: 'permission_denied',
        errorMessage:
          'تم رفض إذن الموقع من المتصفح، يمكنك كتابة عنوانك أو التحديد على الخريطة عند الطلب.',
      };
    }

    try {
      const fallbackPos = await getPositionOnce({
        enableHighAccuracy: false,
        timeout: Math.max(timeoutMs, 9000),
        maximumAge: 300_000,
      });
      return {
        ok: true,
        lat: Number(fallbackPos.coords.latitude.toFixed(6)),
        lng: Number(fallbackPos.coords.longitude.toFixed(6)),
        accuracy: Math.round(fallbackPos.coords.accuracy || 0),
      };
    } catch (fallbackErr: any) {
      const fbCode = Number(fallbackErr?.code);
      if (fbCode === 1) {
        return {
          ok: false,
          errorCode: 'permission_denied',
          errorMessage: 'تم رفض إذن الموقع من المتصفح.',
        };
      }
      if (fbCode === 3) {
        return {
          ok: false,
          errorCode: 'timeout',
          errorMessage:
            'استغرق تحديد الموقع وقتاً طويلاً — تأكد من تفعيل خدمة الموقع (GPS) أو اختر نقطتك على الخريطة.',
        };
      }
      return {
        ok: false,
        errorCode: 'unavailable',
        errorMessage:
          'تعذر التقاط إشارة الموقع من الجهاز حالياً، يمكنك تثبيت نقطتك مباشرة على الخريطة.',
      };
    }
  }
}

export function getNavigatorLocation(timeoutMs = 15000): Promise<OrderLocation> {
  return requestBrowserGeolocation(timeoutMs).then((res) => {
    if (!res.ok || typeof res.lat !== 'number' || typeof res.lng !== 'number') {
      throw new Error(res.errorCode || 'GEO_UNAVAILABLE');
    }
    return createOrderLocationPayload(res.lat, res.lng, 'gps', res.accuracy);
  });
}

export async function reverseGeocodeCoords(
  lat: number,
  lng: number
): Promise<ReverseGeocodeResult> {
  const safeLat = Number(lat.toFixed(5));
  const safeLng = Number(lng.toFixed(5));
  const cacheKey = `${safeLat},${safeLng}`;
  const cached = reverseGeocodeCache.get(cacheKey);
  if (cached) return cached;

  const fallbackMapsUrl = buildGoogleMapsPlaceUrl(lat, lng);
  const fallbackCoordString = `ديروط - أسيوط (إحداثيات GPS: ${lat.toFixed(5)}, ${lng.toFixed(5)})`;

  try {
    const res = await fetch(apiUrl('/api/maps/reverse-geocode'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ lat, lng }),
    });

    let data: Record<string, any> | null = null;
    try {
      data = (await res.json()) as Record<string, any>;
    } catch {
      data = null;
    }

    if (
      res.status === 429 ||
      data?.status === 'RESOURCE_EXHAUSTED' ||
      data?.error?.status === 'RESOURCE_EXHAUSTED' ||
      data?.status === 'OVER_QUERY_LIMIT' ||
      data?.code === 'QUOTA_EXHAUSTED'
    ) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      return {
        ok: false,
        formattedAddress: fallbackCoordString,
        shortAddress: 'تم تحديد الإحداثيات الجغرافية',
        googleMapsUrl: fallbackMapsUrl,
        fallback: true,
        quotaExceeded: true,
      };
    }

    if (res.ok && data?.ok) {
      const result: ReverseGeocodeResult = {
        ok: true,
        formattedAddress:
          typeof data.formattedAddress === 'string' && data.formattedAddress.trim()
            ? data.formattedAddress.trim()
            : fallbackCoordString,
        shortAddress:
          typeof data.shortAddress === 'string' && data.shortAddress.trim()
            ? data.shortAddress.trim()
            : 'موقع محدد على الخريطة',
        googleMapsUrl:
          typeof data.googleMapsUrl === 'string' && data.googleMapsUrl.trim()
            ? data.googleMapsUrl.trim()
            : fallbackMapsUrl,
        fallback: Boolean(data.fallback),
      };
      if (!result.fallback) {
        if (reverseGeocodeCache.size >= 80) {
          const oldest = reverseGeocodeCache.keys().next().value;
          if (oldest) reverseGeocodeCache.delete(oldest);
        }
        reverseGeocodeCache.set(cacheKey, result);
      }
      return result;
    }
  } catch {
    // Offline / transient fallback
  }

  return {
    ok: true,
    formattedAddress: fallbackCoordString,
    shortAddress: 'موقع محدد على الخريطة',
    googleMapsUrl: fallbackMapsUrl,
    fallback: true,
  };
}

export function createOrderLocationPayload(
  lat: number,
  lng: number,
  source: OrderLocation['source'],
  accuracy?: number,
  formattedAddress?: string
): OrderLocation {
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    accuracy:
      typeof accuracy === 'number' && Number.isFinite(accuracy)
        ? Math.round(accuracy)
        : undefined,
    formattedAddress: formattedAddress?.trim() || undefined,
    googleMapsUrl: buildGoogleMapsPlaceUrl(lat, lng),
    source,
    capturedAt: new Date().toISOString(),
  };
}
