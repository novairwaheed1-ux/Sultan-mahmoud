import React, { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  useApiLoadingStatus,
  useMap,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import {
  LocateFixed,
  MapPin,
  ExternalLink,
  Loader2,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import type { OrderLocation } from '../types';
import {
  RESTAURANT_DEFAULT_CENTER,
  buildGoogleMapsPlaceUrl,
  createOrderLocationPayload,
  requestBrowserGeolocation,
  reverseGeocodeCoords,
} from '../utils/geolocation';

interface LocationMapPickerProps {
  location: OrderLocation | null;
  onLocationChange?: (location: OrderLocation, formattedAddress?: string) => void;
  readOnly?: boolean;
  heightClass?: string;
  showGpsButton?: boolean;
  statusNote?: string | null;
}

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

function MapCameraSync({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  const lastCenteredRef = useRef<string>('');

  useEffect(() => {
    if (!map) return;
    const key = `${lat.toFixed(6)},${lng.toFixed(6)}`;
    if (lastCenteredRef.current !== key) {
      lastCenteredRef.current = key;
      map.panTo({ lat, lng });
    }
  }, [map, lat, lng]);

  return null;
}

function MapCanvasInner({
  lat,
  lng,
  readOnly,
  onPickCoords,
  mapsUrl,
}: {
  lat: number;
  lng: number;
  readOnly: boolean;
  onPickCoords: (nextLat: number, nextLng: number) => void;
  mapsUrl: string;
}) {
  const status = useApiLoadingStatus();

  if (
    !MAPS_API_KEY ||
    status === APILoadingStatus.FAILED ||
    status === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <div className="w-full h-full bg-[#111113] flex flex-col items-center justify-center p-4 text-center gap-2.5 border border-white/[0.08] rounded-xl">
        <div className="w-10 h-10 rounded-full bg-[#D92B2B]/15 text-red-400 flex items-center justify-center">
          <MapPin className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <p className="text-xs font-bold text-white">إحداثيات الموقع المسجلة بدقة GPS</p>
          <p dir="ltr" className="text-xs font-mono text-emerald-400 font-bold">
            {lat.toFixed(6)}, {lng.toFixed(6)}
          </p>
        </div>
        <a
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D92B2B] hover:bg-[#EF4444] text-white text-[11px] font-bold transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>فتح النقطة في خرائط جوجل</span>
        </a>
      </div>
    );
  }

  return (
    <GoogleMap
      mapId="DEMO_MAP_ID"
      internalUsageAttributionIds={ATTRIBUTION_IDS}
      defaultCenter={{ lat, lng }}
      defaultZoom={16}
      gestureHandling={readOnly ? 'cooperative' : 'greedy'}
      disableDefaultUI={readOnly}
      zoomControl
      streetViewControl={false}
      mapTypeControl={false}
      fullscreenControl={false}
      style={{ width: '100%', height: '100%' }}
      onClick={(e) => {
        if (readOnly) return;
        const latLng = e.detail?.latLng;
        if (latLng && typeof latLng.lat === 'number' && typeof latLng.lng === 'number') {
          onPickCoords(latLng.lat, latLng.lng);
        }
      }}
    >
      <MapCameraSync lat={lat} lng={lng} />
      <AdvancedMarker
        position={{ lat, lng }}
        draggable={!readOnly}
        title="موقع التوصيل"
        onDragEnd={(e) => {
          if (readOnly) return;
          const pos = e.latLng;
          if (pos) {
            onPickCoords(pos.lat(), pos.lng());
          }
        }}
      >
        <Pin background="#D92B2B" borderColor="#FFFFFF" glyphColor="#FFFFFF" scale={1.15} />
      </AdvancedMarker>
    </GoogleMap>
  );
}

export default function LocationMapPicker({
  location,
  onLocationChange,
  readOnly = false,
  heightClass = 'h-52 sm:h-60',
  showGpsButton = !readOnly,
  statusNote,
}: LocationMapPickerProps) {
  const [isLocating, setIsLocating] = useState(false);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const activeLat = location?.lat ?? RESTAURANT_DEFAULT_CENTER.lat;
  const activeLng = location?.lng ?? RESTAURANT_DEFAULT_CENTER.lng;
  const mapsUrl = location?.googleMapsUrl || buildGoogleMapsPlaceUrl(activeLat, activeLng);

  const handlePickedCoords = async (
    nextLat: number,
    nextLng: number,
    source: OrderLocation['source'],
    accuracy?: number
  ) => {
    const initialLoc = createOrderLocationPayload(
      nextLat,
      nextLng,
      source,
      accuracy,
      location?.formattedAddress
    );
    onLocationChange?.(initialLoc);

    setIsGeocoding(true);
    try {
      const geo = await reverseGeocodeCoords(nextLat, nextLng);
      const enriched = createOrderLocationPayload(
        nextLat,
        nextLng,
        source,
        accuracy,
        geo.formattedAddress
      );
      onLocationChange?.(enriched, geo.formattedAddress);
    } finally {
      setIsGeocoding(false);
    }
  };

  const handleUseCurrentGps = async () => {
    setLocalError(null);
    setIsLocating(true);
    try {
      const res = await requestBrowserGeolocation(10000);
      if (res.ok && typeof res.lat === 'number' && typeof res.lng === 'number') {
        await handlePickedCoords(res.lat, res.lng, 'gps', res.accuracy);
      } else {
        setLocalError(
          res.errorMessage || 'تعذر تحديد موقعك الآن، اضغط على الخريطة لتحديد نقطتك.'
        );
      }
    } finally {
      setIsLocating(false);
    }
  };

  return (
    <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#D92B2B]/15 border border-red-500/30 flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4 text-red-400" />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-bold text-white block">
              {readOnly ? 'الموقع الجغرافي الدقيق للطلب' : 'تحديد موقع التوصيل بدقة على الخريطة'}
            </span>
            <span className="text-[10.5px] text-[#BDBDBD] block truncate">
              {isGeocoding
                ? 'جاري تحويل الإحداثيات إلى عنوان واضح...'
                : location
                ? `${location.source === 'gps' ? 'GPS حقيقي' : 'محدد يدوياً على الخريطة'}${
                    location.accuracy ? ` · دقة ${location.accuracy}م` : ''
                  }`
                : statusNote || 'اضغط على الخريطة أو استخدم زر GPS لتحديد موقعك بدقة'}
            </span>
          </div>
        </div>

        {showGpsButton && !readOnly && (
          <button
            type="button"
            disabled={isLocating}
            onClick={handleUseCurrentGps}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] disabled:opacity-60 text-white text-[11px] font-extrabold transition-colors cursor-pointer shrink-0"
          >
            {isLocating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <LocateFixed className="w-3.5 h-3.5" />
            )}
            <span>{isLocating ? 'جاري التحديد...' : 'موقعي الحالي GPS'}</span>
          </button>
        )}
      </div>

      {localError && (
        <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-950/50 border border-amber-500/35 text-amber-200 text-[11px] font-semibold">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{localError}</span>
        </div>
      )}

      <div
        className={`w-full ${heightClass} rounded-xl overflow-hidden border border-white/10 bg-[#111113] relative`}
      >
        <APIProvider apiKey={MAPS_API_KEY} language="ar" region="EG" libraries={['marker']}>
          <MapCanvasInner
            lat={activeLat}
            lng={activeLng}
            readOnly={readOnly}
            onPickCoords={(nextLat, nextLng) =>
              void handlePickedCoords(nextLat, nextLng, 'map_pin')
            }
            mapsUrl={mapsUrl}
          />
        </APIProvider>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 text-[#BDBDBD]">
          {location ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span dir="ltr" className="font-mono text-emerald-300 font-bold">
                {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
              </span>
            </>
          ) : (
            <span>حرك الدبوس أو اضغط على أي مكان بالخريطة لتثبيت موقعك</span>
          )}
        </div>

        <a
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-red-300 hover:text-white font-bold transition-colors"
        >
          <ExternalLink className="w-3 h-3" />
          <span>فتح في خرائط جوجل</span>
        </a>
      </div>
    </div>
  );
}
