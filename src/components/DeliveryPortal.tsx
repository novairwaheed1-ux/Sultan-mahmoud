import React, { useState, useEffect, useCallback } from 'react';
import {
  Truck,
  KeyRound,
  Hash,
  Navigation,
  Phone,
  MapPin,
  CheckCircle2,
  Banknote,
  CreditCard,
  ArrowRight,
  AlertCircle,
  Loader2,
  Package,
  ExternalLink,
  Search,
  RefreshCw,
  Eye,
  EyeOff,
} from 'lucide-react';
import type { OrderLocation } from '../types';
import LocationMapPicker from './LocationMapPicker';
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsTextQueryUrl,
} from '../utils/geolocation';

interface DeliveryPortalProps {
  onBackHome: () => void;
}

interface DriverOrderView {
  id: string;
  orderNumber: number;
  deliveryCode: string;
  orderType: 'delivery' | 'pickup';
  status: 'received' | 'preparing' | 'on_the_way' | 'delivered' | 'cancelled';
  formattedDate?: string;
  createdAt?: string;
  customerName: string;
  phone: string;
  address: string;
  floorApartment?: string;
  notes?: string;
  location?: OrderLocation | null;
  items: Array<{
    name: string;
    quantity: number;
    price: number;
    sizeName?: string;
    toppings?: string[];
  }>;
  itemsCount?: number;
  grandTotal: number;
  paymentMethod?: string;
  paymentStatus?: string;
}

const STATUS_BADGE_MAP: Record<string, { label: string; cls: string }> = {
  received: {
    label: 'تم الاستلام',
    cls: 'bg-zinc-800 text-zinc-200 border-white/15',
  },
  preparing: {
    label: 'جاري التحضير بالمطبخ',
    cls: 'bg-amber-950/60 text-amber-300 border-amber-500/40',
  },
  on_the_way: {
    label: 'مع المندوب في الطريق',
    cls: 'bg-sky-950/60 text-sky-300 border-sky-500/40',
  },
  delivered: {
    label: 'تم التسليم للعميل',
    cls: 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40',
  },
  cancelled: {
    label: 'طلب ملغي',
    cls: 'bg-red-950/60 text-red-300 border-red-500/40',
  },
};

export default function DeliveryPortal({ onBackHome }: DeliveryPortalProps) {
  const [orderNumberInput, setOrderNumberInput] = useState('');
  const [deliveryPasscodeInput, setDeliveryPasscodeInput] = useState('');
  const [urlDeliveryCode, setUrlDeliveryCode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [order, setOrder] = useState<DriverOrderView | null>(null);

  const performLookup = useCallback(
    async (numRaw: string, passcodeRaw: string, fallbackCodeRaw = '') => {
      const cleanNum = numRaw.replace(/\D/g, '').trim();
      const cleanPasscode = passcodeRaw.trim();
      const cleanCode = fallbackCodeRaw.trim().toUpperCase();
      if (!cleanNum || (!cleanPasscode && !cleanCode)) {
        setErrorMsg('يرجى إدخال رقم الطلب وكلمة مرور الدليفري.');
        return;
      }

      setErrorMsg(null);
      setStatusNotice(null);
      setIsLoading(true);
      try {
        const res = await fetch('/api/delivery/lookup', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({
            orderNumber: cleanNum,
            ...(cleanPasscode ? { deliveryPasscode: cleanPasscode } : {}),
            ...(cleanCode ? { deliveryCode: cleanCode } : {}),
          }),
        });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          order?: DriverOrderView;
          error?: string;
          message?: string;
        } | null;

        if (!res.ok || !json?.ok || !json.order) {
          setOrder(null);
          setErrorMsg(
            json?.error ||
              json?.message ||
              'رقم الطلب أو كلمة مرور الدليفري غير صحيحة، يرجى مراجعة الإدارة.'
          );
          return;
        }

        setOrder(json.order);
      } catch {
        setErrorMsg('تعذر الاتصال بالخادم، يرجى التأكد من اتصال الإنترنت والمحاولة مرة أخرى.');
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const paramOrder = (params.get('order') || '').replace(/\D/g, '');
    const paramCode = (params.get('code') || '').trim().toUpperCase();
    if (paramOrder) setOrderNumberInput(paramOrder);
    if (paramCode) setUrlDeliveryCode(paramCode);
    if (paramOrder && paramCode) {
      void performLookup(paramOrder, '', paramCode);
    }
  }, [performLookup]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performLookup(orderNumberInput, deliveryPasscodeInput, urlDeliveryCode);
  };

  const handleUpdateStatus = async (nextStatus: 'on_the_way' | 'delivered') => {
    if (!order) return;
    setIsUpdatingStatus(true);
    setStatusNotice(null);
    setErrorMsg(null);
    try {
      const cleanPasscode = deliveryPasscodeInput.trim();
      const res = await fetch('/api/delivery/status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          orderNumber: order.orderNumber,
          ...(cleanPasscode ? { deliveryPasscode: cleanPasscode } : {}),
          ...(order.deliveryCode ? { deliveryCode: order.deliveryCode } : {}),
          status: nextStatus,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        status?: DriverOrderView['status'];
        error?: string;
        message?: string;
      } | null;

      if (res.ok && json?.ok && json.status) {
        setOrder((prev) => (prev ? { ...prev, status: json.status! } : prev));
        setStatusNotice(
          nextStatus === 'on_the_way'
            ? 'تم تحديث حالة الطلب إلى: في الطريق للعميل'
            : 'تم تأكيد تسليم الطلب للعميل بنجاح'
        );
      } else {
        setErrorMsg(json?.error || json?.message || 'تعذر تحديث حالة الطلب.');
      }
    } catch {
      setErrorMsg('تعذر تحديث حالة الطلب حالياً.');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const hasExactCoords =
    typeof order?.location?.lat === 'number' && typeof order?.location?.lng === 'number';
  const directionsUrl = order
    ? hasExactCoords && order.location
      ? buildGoogleMapsDirectionsUrl(order.location.lat, order.location.lng)
      : buildGoogleMapsTextQueryUrl(order.address || 'ديروط أسيوط')
    : '#';

  const statusMeta = order ? STATUS_BADGE_MAP[order.status] || STATUS_BADGE_MAP.preparing : null;
  const isCashDue =
    order?.paymentStatus === 'cash_on_delivery' || order?.paymentStatus === 'pending';

  return (
    <div
      className="min-h-screen bg-[#111113] text-white flex flex-col font-sans"
      dir="rtl"
    >
      {/* Top Driver Header */}
      <header className="sticky top-0 z-30 bg-[#16171B]/95 backdrop-blur-md border-b border-white/[0.08] px-4 py-3.5">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#D92B2B]/15 border border-red-500/35 flex items-center justify-center text-red-400 shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h1
                className="text-sm sm:text-base font-bold text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                بوابة مناديب الدليفري
              </h1>
              <p className="text-[11px] text-[#BDBDBD]">
                مطعم السلطان محمود السوري · خرائط التوصيل المباشرة
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#23252C] hover:bg-[#D92B2B] border border-white/10 text-xs font-bold text-white transition-colors cursor-pointer shrink-0"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>المتجر</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-6 space-y-5">
        {/* Lookup Card */}
        <form
          onSubmit={handleSubmit}
          className="bg-[#16171B] border border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-4 shadow-xl"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white">
                فتح بيانات وموقع الطلب للدليفري
              </h2>
              <p className="text-xs text-[#BDBDBD] mt-0.5">
                أدخل رقم الطلب وكلمة مرور الدليفري لعرض عنوان العميل والاتجاهات على Google Maps
              </p>
            </div>
            {order && (
              <button
                type="button"
                onClick={() =>
                  void performLookup(
                    String(order.orderNumber),
                    deliveryPasscodeInput,
                    urlDeliveryCode || order.deliveryCode
                  )
                }
                aria-label="تحديث بيانات الطلب"
                className="p-2 rounded-xl bg-[#23252C] hover:bg-[#2E313A] border border-white/10 text-[#BDBDBD] hover:text-white cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#E5E5E5] flex items-center gap-1.5 mb-1.5">
                <Hash className="w-3.5 h-3.5 text-red-400" />
                <span>رقم الطلب (5 أرقام)</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                dir="ltr"
                value={orderNumberInput}
                onChange={(e) => {
                  setOrderNumberInput(e.target.value.replace(/\D/g, '').slice(0, 8));
                  setErrorMsg(null);
                }}
                placeholder="مثال: 48291"
                className="w-full px-3.5 py-3 bg-[#111113] border border-white/10 focus:border-[#D92B2B] rounded-xl text-sm font-mono font-bold text-white placeholder-[#6E6E6E] outline-none text-center tracking-widest"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#E5E5E5] flex items-center gap-1.5 mb-1.5">
                <KeyRound className="w-3.5 h-3.5 text-red-400" />
                <span>كلمة مرور الدليفري</span>
              </label>
              <div className="relative flex items-center">
                <input
                  type={showPasscode ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="current-password"
                  dir="ltr"
                  value={deliveryPasscodeInput}
                  onChange={(e) => {
                    setDeliveryPasscodeInput(e.target.value.slice(0, 32));
                    setErrorMsg(null);
                  }}
                  placeholder="أدخل كلمة مرور الدليفري..."
                  className="w-full pl-10 pr-3.5 py-3 bg-[#111113] border border-white/10 focus:border-[#D92B2B] rounded-xl text-sm font-mono font-bold text-white placeholder-[#6E6E6E] outline-none text-center tracking-widest"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode((prev) => !prev)}
                  aria-label={showPasscode ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  className="absolute left-3 text-[#8E8E8E] hover:text-white cursor-pointer p-1"
                >
                  {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-red-950/60 border border-red-500/45 text-red-200 text-xs font-bold">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="w-full h-12 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] disabled:opacity-60 text-white font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
            <span>{isLoading ? 'جاري التحقق وجلب الموقع...' : 'عرض عنوان وموقع العميل'}</span>
          </button>
        </form>

        {/* Active Verified Order Details */}
        {order && (
          <div className="space-y-4">
            {statusNotice && (
              <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-emerald-950/60 border border-emerald-500/45 text-emerald-200 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{statusNotice}</span>
              </div>
            )}

            {/* Header & Primary Google Maps Navigation CTA */}
            <div className="bg-[#16171B] border border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-extrabold text-red-400 font-mono">
                    طلب {order.orderNumber}
                  </span>
                  <span
                    dir="ltr"
                    className="text-xs font-mono font-extrabold px-2.5 py-1 rounded-lg bg-[#23252C] border border-red-500/35 text-white"
                  >
                    {order.deliveryCode}
                  </span>
                </div>
                {statusMeta && (
                  <span
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${statusMeta.cls}`}
                  >
                    {statusMeta.label}
                  </span>
                )}
              </div>

              {/* Customer Details + Quick Call */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-[#1B1C20] border border-white/[0.06] rounded-xl p-3 space-y-1">
                  <span className="text-[11px] text-[#8E8E8E] block">اسم العميل</span>
                  <span className="text-sm font-bold text-white block">{order.customerName}</span>
                  {order.formattedDate && (
                    <span className="text-[10.5px] text-[#8E8E8E] block">{order.formattedDate}</span>
                  )}
                </div>

                <a
                  href={`tel:${order.phone}`}
                  className="bg-emerald-950/35 hover:bg-emerald-900/45 border border-emerald-500/40 rounded-xl p-3 flex items-center justify-between gap-2 transition-colors"
                >
                  <div>
                    <span className="text-[11px] text-emerald-300 block font-bold">
                      اتصال مباشر بالعميل
                    </span>
                    <span dir="ltr" className="text-sm font-mono font-extrabold text-white block">
                      {order.phone}
                    </span>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <Phone className="w-4 h-4" />
                  </div>
                </a>
              </div>

              {/* Payment Collection Box */}
              <div
                className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                  isCashDue
                    ? 'bg-amber-950/35 border-amber-500/40 text-amber-100'
                    : 'bg-emerald-950/30 border-emerald-500/35 text-emerald-100'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {isCashDue ? (
                    <Banknote className="w-5 h-5 text-amber-400 shrink-0" />
                  ) : (
                    <CreditCard className="w-5 h-5 text-emerald-400 shrink-0" />
                  )}
                  <div>
                    <span className="text-xs font-bold block">
                      {isCashDue
                        ? 'مطلوب تحصيل المبلغ نقداً (كاش) عند التسليم'
                        : order.paymentStatus === 'paid'
                        ? 'تم دفع وتأكيد الطلب إلكترونياً'
                        : order.paymentMethod || 'تحويل إلكتروني'}
                    </span>
                    <span className="text-[11px] opacity-80 block">
                      {order.orderType === 'pickup' ? 'استلام من المطعم' : 'توصيل لباب المنزل'}
                    </span>
                  </div>
                </div>
                <span className="text-lg font-extrabold tabular-nums shrink-0">
                  {order.grandTotal} ج.م
                </span>
              </div>

              {/* Full Text Address & Notes */}
              <div className="bg-[#1B1C20] border border-white/[0.06] rounded-xl p-3.5 space-y-2 text-xs">
                <div className="flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <span className="font-bold text-white block leading-relaxed">
                      {order.address}
                    </span>
                    {order.floorApartment && (
                      <span className="text-[#BDBDBD] block">
                        الدور / الشقة: {order.floorApartment}
                      </span>
                    )}
                  </div>
                </div>
                {order.notes && (
                  <div className="bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2 text-red-200 font-semibold">
                    ملاحظات: {order.notes}
                  </div>
                )}
              </div>

              {/* Interactive Map & Navigation Launch Button */}
              {hasExactCoords && order.location ? (
                <LocationMapPicker
                  location={order.location}
                  readOnly
                  showGpsButton={false}
                  heightClass="h-60 sm:h-72"
                />
              ) : (
                <div className="bg-[#1B1C20] border border-white/[0.08] rounded-xl p-4 text-center space-y-2">
                  <p className="text-xs text-[#BDBDBD]">
                    العميل كتب العنوان نصياً بدون إحداثيات GPS — يمكنك البحث بالعنوان في خرائط جوجل مباشرة:
                  </p>
                </div>
              )}

              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-14 rounded-2xl bg-[#D92B2B] hover:bg-[#EF4444] text-white font-extrabold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-[0_12px_28px_rgba(217,43,43,0.3)] transition-colors"
              >
                <Navigation className="w-5 h-5" />
                <span>افتح الاتجاهات في خرائط جوجل الآن</span>
                <ExternalLink className="w-4 h-4 opacity-80" />
              </a>

              {/* Driver Status Controls */}
              {order.status !== 'cancelled' && (
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isUpdatingStatus || order.status === 'on_the_way' || order.status === 'delivered'}
                    onClick={() => void handleUpdateStatus('on_the_way')}
                    className={`py-3 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                      order.status === 'on_the_way'
                        ? 'bg-sky-600/30 border-sky-400/50 text-sky-200 cursor-default'
                        : 'bg-[#23252C] hover:bg-sky-600 border-white/10 text-white disabled:opacity-50'
                    }`}
                  >
                    <Truck className="w-4 h-4" />
                    <span>خرجت بالطلب (في الطريق)</span>
                  </button>

                  <button
                    type="button"
                    disabled={isUpdatingStatus || order.status === 'delivered'}
                    onClick={() => void handleUpdateStatus('delivered')}
                    className={`py-3 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                      order.status === 'delivered'
                        ? 'bg-emerald-600/30 border-emerald-400/50 text-emerald-200 cursor-default'
                        : 'bg-emerald-600 hover:bg-emerald-700 border-emerald-400/40 text-white disabled:opacity-50'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{order.status === 'delivered' ? 'تم التسليم ✓' : 'تأكيد تسليم الطلب'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Order Items List */}
            {Array.isArray(order.items) && order.items.length > 0 && (
              <div className="bg-[#16171B] border border-white/[0.08] rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-white border-b border-white/[0.08] pb-2">
                  <span className="flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-red-400" />
                    <span>محتويات الطلب ({order.items.length} صنف)</span>
                  </span>
                  <span className="text-emerald-400 font-extrabold">{order.grandTotal} ج.م</span>
                </div>
                <div className="space-y-1.5 text-xs text-[#BDBDBD]">
                  {order.items.map((it, idx) => (
                    <div key={idx} className="flex justify-between gap-2">
                      <span>
                        {it.quantity}× {it.name} {it.sizeName ? `(${it.sizeName})` : ''}
                        {Array.isArray(it.toppings) && it.toppings.length > 0
                          ? ` + ${it.toppings.join('، ')}`
                          : ''}
                      </span>
                      <span className="text-white font-bold shrink-0">
                        {it.price * it.quantity} ج.م
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
