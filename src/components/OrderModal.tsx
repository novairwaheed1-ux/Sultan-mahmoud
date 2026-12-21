import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Check,
  Phone,
  MapPin,
  CreditCard,
  Banknote,
  Truck,
  Store,
  AlertCircle,
  ShoppingCart,
  ShieldCheck,
  User,
  Copy,
  CheckCircle2,
  ChefHat,
  Radio,
  Upload,
  Image as ImageIcon,
  Trash2,
  Clock,
  XCircle,
  Mail,
  LogIn,
  Edit3,
  KeyRound,
  ExternalLink,
  Flame,
  PackageCheck,
  ClipboardCheck,
  Timer,
} from 'lucide-react';
import type {
  CartItem,
  OrderLocation,
  OrderRecord,
  OrderStatusHistoryEntry,
  OrderType,
  PaymentDetails,
  SiteSettings,
} from '../types';
import type { UserProfile } from './LoginModal';
import LocationMapPicker from './LocationMapPicker';
import {
  saveOrderToHistory,
  getStoredOrders,
  updateStoredOrderStatus,
  updateStoredOrderPaymentStatus,
} from '../utils/orderStorage';
import {
  subscribeToLiveOrder,
  updateOrderStatusInFirestore,
  saveUserSavedPhone,
} from '../lib/dbService';
import { DEFAULT_DELIVERY_FEE, DEFAULT_SITE_SETTINGS } from '../data/storeDefaults';
import { compressReceiptImage } from '../utils/imageFilter';

type LiveOrderStage = 'received' | 'preparing' | 'on_the_way' | 'delivered' | 'cancelled';

function normalizeOrderStatus(raw?: string): LiveOrderStage {
  if (raw === 'delivered') return 'delivered';
  if (raw === 'on_the_way') return 'on_the_way';
  if (raw === 'preparing') return 'preparing';
  if (raw === 'cancelled') return 'cancelled';
  return 'received';
}

function formatArabicTime(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString('ar-EG', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface OrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  currentUser: UserProfile | null;
  orderType: OrderType;
  onOrderTypeChange: (type: OrderType) => void;
  settings?: SiteSettings;
  onOrderCompleted: () => void;
  onRequireLogin?: () => void;
  onPhoneSaved?: (phone: string) => void;
  initialStep?: 'checkout' | 'tracking';
  userLocation?: OrderLocation | null;
  onUpdateUserLocation?: (loc: OrderLocation) => void;
}

export default function OrderModal({
  isOpen,
  onClose,
  items,
  currentUser,
  orderType,
  onOrderTypeChange,
  settings = DEFAULT_SITE_SETTINGS,
  onOrderCompleted,
  onRequireLogin,
  onPhoneSaved,
  initialStep = 'checkout',
  userLocation = null,
  onUpdateUserLocation,
}: OrderModalProps) {
  const [step, setStep] = useState<'checkout' | 'tracking'>(initialStep);
  const [isOrderReceived, setIsOrderReceived] = useState(false);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [liveOrderStatus, setLiveOrderStatus] = useState<LiveOrderStage>('preparing');
  const [liveOrderSnapshot, setLiveOrderSnapshot] = useState<any | null>(null);
  const [isLiveSynced, setIsLiveSynced] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null);
  const [isConfirmingReceipt, setIsConfirmingReceipt] = useState(false);

  const submitLockRef = useRef(false);
  const receiptInputRef = useRef<HTMLInputElement>(null);
  const customerNameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const addressRef = useRef<HTMLTextAreaElement>(null);
  const transferRefInputRef = useRef<HTMLInputElement>(null);
  const receiptBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      setStep(initialStep);
      submitLockRef.current = false;
      setIsSubmitting(false);
      setSubmitError(null);
      setErrors({});
      if (initialStep === 'tracking') {
        const stored = getStoredOrders();
        const latest = stored.length > 0 ? stored[0] : null;
        setActiveOrderId(latest?.id || null);
        const normalized = normalizeOrderStatus(latest?.status);
        setLiveOrderStatus(normalized);
        setIsOrderReceived(normalized === 'delivered');
      } else {
        setIsOrderReceived(false);
      }
    }
  }, [isOpen, initialStep]);

  useEffect(() => {
    if (!isOpen || step !== 'tracking') return;

    const stored = getStoredOrders();
    const targetRecord = activeOrderId
      ? stored.find((o) => o.id === activeOrderId) || stored[0]
      : stored[0];
    const targetId = activeOrderId || targetRecord?.id || null;

    if (!targetId) {
      setIsLiveSynced(false);
      return;
    }

    if (targetRecord) {
      const initialNorm = normalizeOrderStatus(targetRecord.status);
      setLiveOrderStatus(initialNorm);
      setIsOrderReceived(initialNorm === 'delivered');
    }

    const unsubscribe = subscribeToLiveOrder(
      targetId,
      (liveData) => {
        const normalized = normalizeOrderStatus(liveData?.status);
        setLiveOrderStatus(normalized);
        setIsOrderReceived(normalized === 'delivered');
        setLiveOrderSnapshot(liveData);
        setIsLiveSynced(true);
        setLastSyncTime(
          new Date().toLocaleTimeString('ar-EG', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
        updateStoredOrderStatus(targetId, normalized);
        const livePaymentStatus =
          liveData?.paymentStatus || liveData?.paymentDetails?.status;
        if (
          livePaymentStatus === 'paid' ||
          livePaymentStatus === 'rejected' ||
          livePaymentStatus === 'pending_verification' ||
          livePaymentStatus === 'cash_on_delivery'
        ) {
          const liveRejectionReason =
            liveData?.paymentRejectionReason || liveData?.paymentDetails?.rejectionReason;
          updateStoredOrderPaymentStatus(targetId, livePaymentStatus, liveRejectionReason);
        }
      },
      () => {
        setIsLiveSynced(false);
      }
    );

    return () => unsubscribe();
  }, [isOpen, step, activeOrderId]);

  const savedPhone =
    currentUser?.phone && !currentUser.phone.includes('*') ? currentUser.phone.trim() : '';

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [isEditingPhone, setIsEditingPhone] = useState(false);
  const [address, setAddress] = useState('');
  const [orderLocation, setOrderLocation] = useState<OrderLocation | null>(userLocation);
  const [floorApartment, setFloorApartment] = useState('');
  const [notes, setNotes] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'bank_transfer'>('cash');
  const [transferReference, setTransferReference] = useState('');
  const [receiptProofImage, setReceiptProofImage] = useState<string | null>(null);
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const rawContact =
    settings.contactPhone && !settings.contactPhone.includes('01284423494')
      ? settings.contactPhone
      : DEFAULT_SITE_SETTINGS.contactPhone;
  const RESTAURANT_TRANSFER_PHONE = rawContact || '01097646318';

  const [errors, setErrors] = useState<{
    customerName?: string;
    phone?: string;
    address?: string;
    transferReference?: string;
    receiptProof?: string;
  }>({});

  const [copiedNumber, setCopiedNumber] = useState(false);
  const [copiedDeliveryCode, setCopiedDeliveryCode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderNumber, setOrderNumber] = useState(() => Math.floor(10000 + Math.random() * 90000));
  const [orderTimestamp, setOrderTimestamp] = useState('');

  useEffect(() => {
    if (userLocation) {
      setOrderLocation((prev) => prev || userLocation);
      setAddress((prev) => (prev.trim() ? prev : userLocation.formattedAddress || ''));
    }
  }, [userLocation]);

  useEffect(() => {
    if (
      currentUser?.name &&
      !customerName &&
      !currentUser.name.includes('@') &&
      !currentUser.name.includes('.com')
    ) {
      setCustomerName(currentUser.name);
    }
    if (savedPhone) {
      setPhone((prev) => prev || savedPhone);
      setIsEditingPhone(false);
    } else {
      setIsEditingPhone(true);
    }
  }, [currentUser, savedPhone]);

  useEffect(() => {
    if (isOpen) {
      if (initialStep === 'checkout') {
        setOrderNumber(Math.floor(10000 + Math.random() * 90000));
      }
      setOrderTimestamp(
        new Date().toLocaleString('ar-EG', {
          hour: '2-digit',
          minute: '2-digit',
          day: 'numeric',
          month: 'numeric',
          year: 'numeric',
        })
      );
    }
  }, [isOpen, initialStep]);

  const rawSubtotal = items.reduce(
    (sum, item) => sum + (item.originalPrice || item.price) * item.quantity,
    0
  );
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const discountTotal = Math.max(0, rawSubtotal - subtotal);
  const deliveryFee = orderType === 'pickup' ? 0 : subtotal > 0 ? DEFAULT_DELIVERY_FEE : 0;
  const grandTotal = subtotal + deliveryFee;

  const normalizePhoneValue = (rawPhone: string): string => {
    const digits = rawPhone
      .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
      .replace(/[\s\-().+]/g, '')
      .trim();

    if (digits.startsWith('0020')) return '0' + digits.slice(4);
    if (digits.startsWith('20') && digits.length >= 12) return '0' + digits.slice(2);
    if (/^1[0125][0-9]{8}$/.test(digits)) return '0' + digits;
    return digits;
  };

  const validateForm = (): { valid: boolean; cleanedPhone: string; firstMessage?: string } => {
    const newErrors: {
      customerName?: string;
      phone?: string;
      address?: string;
      transferReference?: string;
      receiptProof?: string;
    } = {};

    const trimmedName = customerName.trim();
    const nameWords = trimmedName.split(/\s+/).filter(Boolean);
    if (!trimmedName || trimmedName.length < 3 || nameWords.length < 2) {
      newErrors.customerName = 'يرجى إدخال الاسم كاملاً (الاسم واسم العائلة على الأقل)';
    }

    const effectivePhone = (phone || savedPhone).trim();
    const cleanedPhone = normalizePhoneValue(effectivePhone);

    if (!cleanedPhone) {
      newErrors.phone = 'يرجى إدخال رقم الهاتف للتواصل وتأكيد الطلب';
    } else if (!/^[0-9]{8,15}$/.test(cleanedPhone)) {
      newErrors.phone = 'يرجى إدخال رقم موبايل صحيح (من 8 إلى 15 رقماً)';
    }

    if (orderType === 'delivery') {
      const trimmedAddress = address.trim();
      if (!orderLocation && (!trimmedAddress || trimmedAddress.length < 5)) {
        newErrors.address =
          'يرجى تحديد موقعك على الخريطة (أو تفعيل GPS) أو كتابة عنوان التوصيل بالتفصيل';
      }
    }

    if (paymentMethod === 'bank_transfer') {
      const cleanRef = transferReference.trim();
      if (!cleanRef || cleanRef.length < 6) {
        newErrors.transferReference =
          'يرجى إدخال رقم المحفظة أو الحساب المحوَّل منه (6 أرقام/أحرف على الأقل)';
      }
      if (!receiptProofImage) {
        newErrors.receiptProof =
          'يرجى رفع صورة إيصال التحويل / الفيزا لإتمام وتأكيد الطلب';
      }
    }

    setErrors(newErrors);

    if (newErrors.customerName) {
      customerNameRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (newErrors.phone) {
      setIsEditingPhone(true);
      setTimeout(() => phoneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    } else if (newErrors.address) {
      addressRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (newErrors.transferReference) {
      transferRefInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (newErrors.receiptProof) {
      receiptBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    const firstMessage =
      newErrors.customerName ||
      newErrors.phone ||
      newErrors.address ||
      newErrors.transferReference ||
      newErrors.receiptProof;

    return {
      valid: Object.keys(newErrors).length === 0,
      cleanedPhone,
      firstMessage,
    };
  };

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingReceipt(true);
    setErrors((prev) => ({ ...prev, receiptProof: undefined }));
    try {
      const compressed = await compressReceiptImage(file, 900, 140000);
      setReceiptProofImage(compressed);
    } catch {
      setErrors((prev) => ({
        ...prev,
        receiptProof: 'تعذر قراءة الصورة، يرجى اختيار صورة واضحة بصيغة JPG أو PNG.',
      }));
    } finally {
      setIsUploadingReceipt(false);
    }
  };

  const copyTransferNumber = () => {
    navigator.clipboard.writeText(RESTAURANT_TRANSFER_PHONE);
    setCopiedNumber(true);
    setTimeout(() => setCopiedNumber(false), 2000);
  };

  const buildOrderRecord = (
    paymentLabel: string,
    pStatus: 'paid' | 'pending_verification' | 'cash_on_delivery',
    pDetails?: PaymentDetails
  ): OrderRecord => {
    const newOrderId = `ord_${Date.now()}`;
    const nowIso = new Date().toISOString();
    return {
      id: newOrderId,
      orderNumber,
      orderType,
      createdAt: nowIso,
      formattedDate: new Intl.DateTimeFormat('ar-EG', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date()),
      items: items.map((it) => ({
        menuItemId: it.menuItemId,
        name: it.name,
        quantity: it.quantity,
        price: it.price,
        sizeId: it.sizeId,
        sizeName: it.sizeName,
        toppings: it.toppings,
        toppingIds: it.toppingIds,
      })),
      itemsCount: items.reduce((s, it) => s + it.quantity, 0),
      subtotal,
      discountTotal,
      deliveryFee,
      grandTotal,
      status: 'received',
      statusHistory: [
        {
          status: 'received',
          timestamp: nowIso,
          label: 'تم استلام الطلب',
        },
      ],
      customerName: customerName.trim(),
      phone: phone.trim(),
      address:
        orderType === 'pickup'
          ? `استلام من المطعم — ${settings.address}`
          : address.trim() ||
            orderLocation?.formattedAddress ||
            (orderLocation
              ? `ديروط - أسيوط (${orderLocation.lat.toFixed(5)}, ${orderLocation.lng.toFixed(5)})`
              : ''),
      location: orderType === 'delivery' ? orderLocation : null,
      floorApartment: floorApartment.trim() || undefined,
      notes: notes.trim() || undefined,
      paymentMethod: paymentLabel,
      paymentStatus: pStatus,
      paymentDetails: pDetails,
      userEmail: currentUser?.email || undefined,
      isGuest: false,
    };
  };

  const handleConfirmOrder = async () => {
    if (!currentUser?.isLoggedIn) {
      onRequireLogin?.();
      return;
    }
    if (submitLockRef.current || isSubmitting) return;
    setSubmitError(null);

    const validation = validateForm();
    if (!validation.valid) {
      setSubmitError(validation.firstMessage || 'يرجى استكمال الحقول المطلوبة لإتمام الطلب.');
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);

    try {
      let paymentLabel =
        orderType === 'pickup' ? 'الدفع نقداً عند الاستلام من المطعم' : 'الدفع نقداً عند الاستلام';
      let pStatus: 'paid' | 'pending_verification' | 'cash_on_delivery' = 'cash_on_delivery';
      let details: PaymentDetails | undefined = {
        type: 'cash',
        status: 'cash_on_delivery',
      };

      if (paymentMethod === 'bank_transfer' && receiptProofImage) {
        paymentLabel = 'فيزا / محفظة إلكترونية (تم إرفاق الإيصال)';
        pStatus = 'pending_verification';
        details = {
          type: 'bank_transfer',
          status: 'pending_verification',
          transferMethodLabel: 'فيزا / محفظة إلكترونية',
          transferReference: transferReference.trim(),
          proofImage: receiptProofImage,
          uploadedAt: new Date().toISOString(),
          transactionId: transferReference.trim() || `TRF-${Date.now().toString().slice(-6)}`,
        };
      }

      const orderRecord = buildOrderRecord(paymentLabel, pStatus, details);
      orderRecord.phone = validation.cleanedPhone;
      setActiveOrderId(orderRecord.id);
      setLiveOrderStatus('received');
      setIsOrderReceived(false);

      await saveOrderToHistory(orderRecord);

      if (currentUser?.uid && validation.cleanedPhone && validation.cleanedPhone !== savedPhone) {
        saveUserSavedPhone(currentUser.uid, validation.cleanedPhone).catch(() => {});
        onPhoneSaved?.(validation.cleanedPhone);
      }

      setStep('tracking');
      onOrderCompleted();
    } catch (e) {
      console.error('Error saving order record:', e);
      setSubmitError(
        'تعذر إرسال الطلب إلى لوحة الإدارة حالياً. يرجى التأكد من اتصالك بالإنترنت والمحاولة مرة أخرى.'
      );
      submitLockRef.current = false;
    } finally {
      setIsSubmitting(false);
    }
  };

  const isVisible = Boolean(isOpen && (step === 'tracking' || (items && items.length > 0)));

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          key="order-modal-root"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[250] flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={onClose}
            className="absolute inset-0 bg-black/80 backdrop-blur-xs cursor-pointer"
          />

          <motion.div
            key="order-modal-card"
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="relative z-10 w-full max-w-[510px] bg-[#16171B] text-white rounded-t-[28px] sm:rounded-[28px] max-h-[94vh] flex flex-col overflow-hidden shadow-2xl border border-white/10"
            dir="rtl"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-white/[0.08] bg-[#111113] z-10">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#D92B2B]/15 border border-red-500/35 flex items-center justify-center text-red-400">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base sm:text-lg font-bold text-white">
                      {step === 'checkout' ? 'تأكيد واعتماد الطلب' : 'تتبع حالة طلبك'}
                    </h2>
                    <span className="text-[11px] bg-[#23252C] text-red-300 font-bold px-2 py-0.5 rounded-md border border-red-500/30 font-mono">
                      فاتورة {orderNumber}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#BDBDBD]">
                    {step === 'checkout'
                      ? 'مطعم السلطان محمود السوري · يصل طلبك مباشرة لإدارة المطعم'
                      : 'تم التوصيل إلى لوحة الإدارة'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-xl bg-[#23252C] hover:bg-[#D92B2B] hover:text-white flex items-center justify-center text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
              {step === 'checkout' ? (
                !currentUser?.isLoggedIn ? (
                  <div className="py-10 px-4 text-center space-y-4">
                    <div className="w-16 h-16 rounded-2xl bg-[#D92B2B]/15 border border-red-500/35 text-red-400 flex items-center justify-center mx-auto">
                      <LogIn className="w-8 h-8" />
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-base font-bold text-white">
                        تسجيل الدخول مطلوب لإتمام الطلب
                      </h3>
                      <p className="text-xs text-[#BDBDBD] max-w-xs mx-auto leading-relaxed">
                        يرجى تسجيل الدخول بحساب Google أولاً لتأكيد الطلب وربطه ببريدك الإلكتروني لمتابعة حالته مباشرة.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRequireLogin?.()}
                      className="inline-flex items-center justify-center gap-2 bg-[#D92B2B] hover:bg-[#EF4444] text-white font-extrabold text-xs px-6 py-3 rounded-xl transition-colors cursor-pointer"
                    >
                      <LogIn className="w-4 h-4" />
                      <span>سجل الدخول الآن بحساب Google</span>
                    </button>
                  </div>
                ) : (
                <>
                  {/* Delivery vs Pickup Switch */}
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#111113] border border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => onOrderTypeChange('delivery')}
                      className={`h-10 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        orderType === 'delivery'
                          ? 'bg-[#D92B2B] text-white font-extrabold shadow'
                          : 'text-[#BDBDBD] hover:text-white'
                      }`}
                    >
                      <Truck className="w-4 h-4" />
                      <span>توصيل للمنزل ({DEFAULT_DELIVERY_FEE} ج.م)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOrderTypeChange('pickup')}
                      className={`h-10 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        orderType === 'pickup'
                          ? 'bg-[#D92B2B] text-white font-extrabold shadow'
                          : 'text-[#BDBDBD] hover:text-white'
                      }`}
                    >
                      <Store className="w-4 h-4" />
                      <span>استلام من المطعم (مجاناً)</span>
                    </button>
                  </div>

                  {/* Order Summary */}
                  <div className="bg-[#1B1C20] p-4 rounded-2xl border border-white/[0.08]">
                    <div className="flex items-center justify-between mb-2.5">
                      <div className="text-xs font-bold text-white flex items-center gap-1.5">
                        <ShoppingCart className="w-3.5 h-3.5 text-red-400" />
                        <span>الأصناف المطلوبة ({items.length})</span>
                      </div>
                      <span className="text-xs font-bold text-red-400 tabular-nums">
                        الإجمالي: {grandTotal} ج.م
                      </span>
                    </div>

                    <div className="space-y-2 max-h-32 overflow-y-auto pr-1">
                      {items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between text-xs py-1 border-b border-white/[0.06] last:border-0"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-5 h-5 rounded-md bg-[#16171B] border border-white/10 text-white text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                              {item.quantity}×
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-white truncate">{item.name}</span>
                                <span className="text-[10px] text-[#8C8C8C] shrink-0">
                                  ({item.sizeName})
                                </span>
                              </div>
                              {item.toppings && item.toppings.length > 0 && (
                                <div className="text-[10px] text-red-300 font-medium truncate">
                                  + {item.toppings.join(' • ')}
                                </div>
                              )}
                            </div>
                          </div>
                          <span className="font-bold text-white shrink-0 tabular-nums">
                            {item.price * item.quantity} ج.م
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-white/[0.08] flex items-center justify-between text-xs font-semibold text-[#BDBDBD] tabular-nums">
                      <span>الأصناف: {subtotal} ج.م</span>
                      <span className="text-red-300">
                        {orderType === 'pickup'
                          ? 'الاستلام من الفرع: مجاناً'
                          : `+ التوصيل: ${deliveryFee} ج.م`}
                      </span>
                    </div>
                  </div>

                  {/* Customer Info */}
                  <div className="space-y-3.5">
                    {currentUser?.email && (
                      <div className="flex items-center justify-between gap-2 bg-[#1B1C20] border border-emerald-500/30 rounded-xl px-3.5 py-2.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <Mail className="w-4 h-4 text-emerald-400 shrink-0" />
                          <div className="min-w-0">
                            <span className="text-[10px] text-[#BDBDBD] block">
                              البريد الإلكتروني المسجل للطلب
                            </span>
                            <span dir="ltr" className="text-xs font-bold text-white truncate block">
                              {currentUser.email}
                            </span>
                          </div>
                        </div>
                        <span className="text-[10px] text-emerald-300 font-bold bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-500/30 shrink-0">
                          موثق
                        </span>
                      </div>
                    )}

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-bold text-[#E5E5E5] flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-red-400" />
                          <span>
                            الاسم الكامل <span className="text-red-400">*</span>
                          </span>
                        </label>
                        <span className="text-[10px] text-[#8E8E8E]">الاسم واسم العائلة</span>
                      </div>
                      <input
                        ref={customerNameRef}
                        type="text"
                        value={customerName}
                        onChange={(e) => {
                          setCustomerName(e.target.value);
                          setSubmitError(null);
                          if (errors.customerName)
                            setErrors((prev) => ({ ...prev, customerName: undefined }));
                        }}
                        placeholder="أدخل اسمك الكامل"
                        className={`w-full px-4 py-3 bg-[#1B1C20] border rounded-xl text-sm font-semibold text-white placeholder:text-[#737373] focus:outline-none transition-all ${
                          errors.customerName
                            ? 'border-red-500'
                            : 'border-white/10 focus:border-[#D92B2B]'
                        }`}
                      />
                      {errors.customerName && (
                        <p className="text-[11px] text-red-400 font-semibold flex items-center gap-1 mt-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{errors.customerName}</span>
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="text-xs font-bold text-[#E5E5E5] flex items-center gap-1.5 mb-1.5">
                        <Phone className="w-3.5 h-3.5 text-red-400" />
                        <span>
                          رقم الموبايل <span className="text-red-400">*</span>
                        </span>
                      </label>

                      {savedPhone && !isEditingPhone ? (
                        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#1B1C20] border border-emerald-500/35 rounded-xl">
                          <div className="flex items-center gap-2 min-w-0">
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                            <div className="min-w-0">
                              <span dir="ltr" className="text-sm font-bold text-white block">
                                {phone || savedPhone}
                              </span>
                              <span className="text-[10.5px] text-emerald-300/90 block">
                                تم حفظ رقمك تلقائياً من حسابك
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setIsEditingPhone(true)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#23252C] hover:bg-[#2C2E36] border border-white/10 text-[11px] font-bold text-white cursor-pointer shrink-0"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>تعديل</span>
                          </button>
                        </div>
                      ) : (
                        <>
                          <input
                            ref={phoneRef}
                            type="tel"
                            dir="ltr"
                            value={phone}
                            onChange={(e) => {
                              const normalized = e.target.value
                                .replace(/[\u0660-\u0669]/g, (d) =>
                                  String(d.charCodeAt(0) - 0x0660)
                                )
                                .replace(/[\u06F0-\u06F9]/g, (d) =>
                                  String(d.charCodeAt(0) - 0x06F0)
                                );
                              setPhone(normalized);
                              setSubmitError(null);
                              if (errors.phone) setErrors((prev) => ({ ...prev, phone: undefined }));
                            }}
                            placeholder="01XXXXXXXXX"
                            className={`w-full px-4 py-3 bg-[#1B1C20] border rounded-xl text-sm font-bold text-white placeholder:text-[#737373] focus:outline-none transition-all text-right ${
                              errors.phone
                                ? 'border-red-500'
                                : 'border-white/10 focus:border-[#D92B2B]'
                            }`}
                          />
                          {errors.phone && (
                            <p className="text-[11px] text-red-400 font-semibold flex items-center gap-1 mt-1">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>{errors.phone}</span>
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Address (if Delivery) or Pickup Info */}
                  {orderType === 'delivery' ? (
                    <div className="space-y-3">
                      <LocationMapPicker
                        location={orderLocation}
                        onLocationChange={(loc, formattedAddr) => {
                          setOrderLocation(loc);
                          onUpdateUserLocation?.(loc);
                          setSubmitError(null);
                          if (formattedAddr) {
                            setAddress(formattedAddr);
                            setErrors((prev) => ({ ...prev, address: undefined }));
                          } else {
                            setErrors((prev) => ({ ...prev, address: undefined }));
                          }
                        }}
                      />

                      <div>
                        <label className="text-xs font-bold text-[#E5E5E5] flex items-center justify-between gap-1.5 mb-1.5">
                          <span className="flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-red-400" />
                            <span>تفاصيل العنوان (يُملأ تلقائياً من الموقع)</span>
                          </span>
                          <span className="text-[10px] text-[#8E8E8E]">يمكنك إضافة علامة مميزة</span>
                        </label>
                        <textarea
                          ref={addressRef}
                          rows={2}
                          value={address}
                          onChange={(e) => {
                            setAddress(e.target.value);
                            setSubmitError(null);
                            if (errors.address)
                              setErrors((prev) => ({ ...prev, address: undefined }));
                          }}
                          placeholder="يُحدد تلقائياً من الخريطة أو اكتب الشارع وأقرب علامة مميزة..."
                          className={`w-full px-4 py-2.5 bg-[#1B1C20] border rounded-xl text-sm font-semibold text-white placeholder:text-[#737373] focus:outline-none transition-all resize-none ${
                            errors.address
                              ? 'border-red-500'
                              : 'border-white/10 focus:border-[#D92B2B]'
                          }`}
                        />
                        {errors.address && (
                          <p className="text-[11px] text-red-400 font-semibold flex items-center gap-1 mt-1">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{errors.address}</span>
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={floorApartment}
                          onChange={(e) => setFloorApartment(e.target.value)}
                          placeholder="الدور / رقم الشقة"
                          className="px-3 py-2.5 bg-[#1B1C20] border border-white/10 rounded-xl text-xs font-semibold text-white placeholder:text-[#737373] focus:outline-none focus:border-[#D92B2B]"
                        />
                        <input
                          type="text"
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="ملاحظات (مثلاً: بدون بصل)"
                          className="px-3 py-2.5 bg-[#1B1C20] border border-white/10 rounded-xl text-xs font-semibold text-white placeholder:text-[#737373] focus:outline-none focus:border-[#D92B2B]"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 bg-[#1B1C20] border border-red-500/30 rounded-2xl p-4">
                      <div className="flex items-start gap-2.5">
                        <Store className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                        <div>
                          <div className="text-xs font-bold text-white">
                            استلام مباشر من فرع المطعم
                          </div>
                          <div className="text-xs text-[#BDBDBD] mt-0.5">{settings.address}</div>
                          <div className="text-[11px] text-emerald-400 font-semibold mt-1">
                            {settings.pickupTimeEstimate}
                          </div>
                        </div>
                      </div>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="ملاحظات إضافية للطلب (اختياري)"
                        className="w-full px-3 py-2.5 bg-[#16171B] border border-white/10 rounded-xl text-xs font-semibold text-white placeholder:text-[#737373] focus:outline-none focus:border-[#D92B2B]"
                      />
                    </div>
                  )}

                  {/* Payment Method (Cash Primary + Optional Visa / Electronic Wallet Transfer) */}
                  <div className="space-y-3 pt-1">
                    <label className="text-xs font-bold text-[#E5E5E5] flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Banknote className="w-3.5 h-3.5 text-red-400" />
                        <span>طريقة الدفع</span>
                      </div>
                      <span className="text-[10px] text-[#8C8C8C]">الدفع الأساسي: كاش</span>
                    </label>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMethod('cash');
                          setSubmitError(null);
                          setErrors((prev) => ({
                            ...prev,
                            receiptProof: undefined,
                            transferReference: undefined,
                          }));
                        }}
                        className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                          paymentMethod === 'cash'
                            ? 'border-[#D92B2B] bg-[#241315] text-white'
                            : 'border-white/10 bg-[#1B1C20] text-[#BDBDBD] hover:text-white'
                        }`}
                      >
                        <Banknote className="w-4 h-4 text-red-400" />
                        <span>{orderType === 'pickup' ? 'الدفع نقداً بالفرع' : 'الدفع نقداً (الأساسي)'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMethod('bank_transfer');
                          setSubmitError(null);
                        }}
                        className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                          paymentMethod === 'bank_transfer'
                            ? 'border-[#D92B2B] bg-[#241315] text-white'
                            : 'border-white/10 bg-[#1B1C20] text-[#BDBDBD] hover:text-white'
                        }`}
                      >
                        <CreditCard className="w-4 h-4 text-red-400" />
                        <span>فيزا / محفظة إلكترونية (اختياري)</span>
                      </button>
                    </div>

                    {paymentMethod === 'bank_transfer' && (
                      <div className="p-4 bg-[#1B1C20] border border-red-500/30 rounded-2xl text-xs space-y-3.5">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-red-300">
                              بيانات التحويل بالفيزا / المحفظة الإلكترونية
                            </span>
                            <span className="text-[10px] bg-[#D92B2B]/15 text-red-300 font-bold px-2 py-0.5 rounded-md border border-red-500/30">
                              رقم المحفظة + الإيصال مطلوبان
                            </span>
                          </div>
                          <p className="text-[11px] text-[#BDBDBD] leading-relaxed">
                            يرجى تحويل مبلغ <strong className="text-white">{grandTotal} ج.م</strong> إلى الرقم التالي، ثم كتابة رقم المحفظة أو الحساب المحوَّل منه ورفع صورة إيصال الدفع بالأسفل:
                          </p>
                        </div>

                        <div className="p-3 bg-[#16171B] rounded-xl border border-white/10 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-[11px] text-[#BDBDBD]">
                              رقم المطعم المعتمد للتحويل:
                            </span>
                            <button
                              type="button"
                              onClick={copyTransferNumber}
                              className="flex items-center gap-1 text-[11px] bg-[#23252C] hover:bg-[#D92B2B] hover:text-white text-white font-bold px-2.5 py-1 rounded-lg border border-white/10 cursor-pointer transition-colors"
                            >
                              <Copy className="w-3 h-3" />
                              <span>{copiedNumber ? 'تم النسخ!' : 'نسخ الرقم'}</span>
                            </button>
                          </div>

                          <div
                            className="text-lg font-bold text-red-300 tracking-widest text-center bg-[#1B1C20] py-2 rounded-xl border border-red-500/25 select-all font-mono"
                            dir="ltr"
                          >
                            {RESTAURANT_TRANSFER_PHONE}
                          </div>
                        </div>

                        <div>
                          <label className="text-xs font-bold text-white mb-1.5 block">
                            رقم المحفظة / الحساب المحوَّل منه <span className="text-red-400">*</span>
                          </label>
                          <input
                            ref={transferRefInputRef}
                            type="text"
                            dir="ltr"
                            placeholder="010XXXXXXXX / InstaPay"
                            value={transferReference}
                            onChange={(e) => {
                              setTransferReference(e.target.value);
                              setSubmitError(null);
                              if (errors.transferReference)
                                setErrors((prev) => ({ ...prev, transferReference: undefined }));
                            }}
                            className={`w-full px-3 py-2.5 bg-[#16171B] border rounded-xl text-xs font-bold text-white placeholder:text-[#737373] focus:outline-none text-right ${
                              errors.transferReference
                                ? 'border-red-500'
                                : 'border-white/10 focus:border-[#D92B2B]'
                            }`}
                          />
                          {errors.transferReference && (
                            <p className="text-[11px] text-red-400 font-semibold flex items-center gap-1 mt-1">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>{errors.transferReference}</span>
                            </p>
                          )}
                        </div>

                        {/* Mandatory Receipt Image Upload */}
                        <div ref={receiptBoxRef} className="space-y-2 pt-1 border-t border-white/[0.08]">
                          <label className="text-xs font-bold text-white flex items-center justify-between">
                            <span>
                              صورة إيصال التحويل <span className="text-red-400">*</span>
                            </span>
                            <span className="text-[10px] text-[#8C8C8C]">JPG / PNG / WEBP</span>
                          </label>

                          <input
                            ref={receiptInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleReceiptUpload}
                            className="hidden"
                          />

                          {receiptProofImage ? (
                            <div className="bg-[#16171B] border border-emerald-500/40 rounded-xl p-3 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
                                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                                  <span>تم إرفاق إيصال الدفع بنجاح</span>
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => receiptInputRef.current?.click()}
                                    className="px-2.5 py-1 rounded-lg bg-[#23252C] hover:bg-[#2E313A] text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    تغيير الصورة
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setReceiptProofImage(null)}
                                    aria-label="حذف صورة الإيصال"
                                    className="p-1.5 rounded-lg bg-[#23252C] hover:bg-red-500/20 text-red-300 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                              <img
                                src={receiptProofImage}
                                alt="صورة إيصال التحويل"
                                className="w-full max-h-44 object-contain rounded-lg bg-black/50 border border-white/10"
                              />
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isUploadingReceipt}
                              onClick={() => receiptInputRef.current?.click()}
                              className={`w-full py-5 px-4 rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer ${
                                errors.receiptProof
                                  ? 'border-red-500 bg-red-950/25'
                                  : 'border-white/15 hover:border-[#D92B2B]/60 bg-[#16171B]'
                              }`}
                            >
                              <div className="w-10 h-10 rounded-full bg-[#D92B2B]/15 text-red-400 flex items-center justify-center">
                                {isUploadingReceipt ? (
                                  <ImageIcon className="w-5 h-5" />
                                ) : (
                                  <Upload className="w-5 h-5" />
                                )}
                              </div>
                              <span className="text-xs font-bold text-white">
                                {isUploadingReceipt
                                  ? 'جاري تجهيز وضغط صورة الإيصال...'
                                  : 'اضغط هنا لرفع صورة إيصال الدفع'}
                              </span>
                              <span className="text-[10.5px] text-[#8C8C8C]">
                                لن يتم تأكيد الطلب بالتحويل قبل كتابة رقم المحفظة وإرفاق الإيصال
                              </span>
                            </button>
                          )}

                          {errors.receiptProof && (
                            <p className="text-[11px] text-red-400 font-semibold flex items-center gap-1">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>{errors.receiptProof}</span>
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </>
                )
              ) : (
                /* TRACKING VIEW */
                (() => {
                  const storedOrders = getStoredOrders();
                  const activeRecord = activeOrderId
                    ? storedOrders.find((o) => o.id === activeOrderId) ||
                      (storedOrders.length > 0 ? storedOrders[0] : null)
                    : storedOrders.length > 0
                    ? storedOrders[0]
                    : null;
                  const resolvedOrderId =
                    activeOrderId || activeRecord?.id || liveOrderSnapshot?.id || null;
                  const displayOrderNum =
                    liveOrderSnapshot?.numericOrderNumber ||
                    activeRecord?.orderNumber ||
                    orderNumber;
                  const displayTotal =
                    liveOrderSnapshot?.grandTotal ?? activeRecord?.grandTotal ?? grandTotal;
                  const displayItems =
                    liveOrderSnapshot?.items && liveOrderSnapshot.items.length > 0
                      ? liveOrderSnapshot.items
                      : activeRecord?.items || items;

                  if (!activeRecord && !liveOrderSnapshot && (!items || items.length === 0)) {
                    return (
                      <div className="text-center py-8 space-y-4">
                        <div className="w-16 h-16 rounded-2xl bg-[#1B1C20] text-red-400 border border-white/10 flex items-center justify-center mx-auto">
                          <ShoppingCart className="w-8 h-8" />
                        </div>
                        <div>
                          <h3 className="text-base font-bold text-white mb-1">
                            لا توجد طلبات جارية حالياً
                          </h3>
                          <p className="text-xs text-[#BDBDBD] max-w-xs mx-auto leading-relaxed">
                            اختر وجبتك المفضلة من الأقسام، وستظهر هنا متابعة حالة طلبك لحظة بلحظة.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={onClose}
                          className="bg-[#D92B2B] hover:bg-[#EF4444] text-white text-xs font-extrabold px-6 py-2.5 rounded-xl cursor-pointer transition-colors"
                        >
                          تصفح قائمة الطعام
                        </button>
                      </div>
                    );
                  }

                  const effectiveStage: LiveOrderStage = isOrderReceived
                    ? 'delivered'
                    : liveOrderStatus;
                  const resolvedOrderType: OrderType =
                    liveOrderSnapshot?.orderType || activeRecord?.orderType || orderType || 'delivery';
                  const isPickupOrder = resolvedOrderType === 'pickup';
                  const isCancelled = effectiveStage === 'cancelled';

                  const stageIndex =
                    effectiveStage === 'received'
                      ? 0
                      : effectiveStage === 'preparing'
                      ? 1
                      : effectiveStage === 'on_the_way'
                      ? 2
                      : effectiveStage === 'delivered'
                      ? 3
                      : 0;

                  const progressPercent = isCancelled
                    ? 100
                    : effectiveStage === 'received'
                    ? 25
                    : effectiveStage === 'preparing'
                    ? 55
                    : effectiveStage === 'on_the_way'
                    ? 85
                    : 100;

                  const statusHistory: OrderStatusHistoryEntry[] = Array.isArray(
                    liveOrderSnapshot?.statusHistory
                  )
                    ? liveOrderSnapshot.statusHistory
                    : Array.isArray(activeRecord?.statusHistory)
                    ? activeRecord.statusHistory
                    : [];

                  const findStageTime = (target: LiveOrderStage): string | null => {
                    const match = [...statusHistory]
                      .reverse()
                      .find((entry) => entry?.status === target);
                    if (match?.timestamp) return formatArabicTime(match.timestamp);
                    if (target === 'received') {
                      return formatArabicTime(
                        liveOrderSnapshot?.createdAtIso || activeRecord?.createdAt
                      );
                    }
                    return null;
                  };

                  const effectivePaymentStatus =
                    liveOrderSnapshot?.paymentStatus ||
                    liveOrderSnapshot?.paymentDetails?.status ||
                    activeRecord?.paymentStatus ||
                    activeRecord?.paymentDetails?.status;
                  const effectiveRejectionReason =
                    liveOrderSnapshot?.paymentRejectionReason ||
                    liveOrderSnapshot?.paymentDetails?.rejectionReason ||
                    activeRecord?.paymentRejectionReason ||
                    activeRecord?.paymentDetails?.rejectionReason;
                  const effectiveTransferRef =
                    liveOrderSnapshot?.paymentDetails?.transferReference ||
                    activeRecord?.paymentDetails?.transferReference;

                  const displayDeliveryCode =
                    liveOrderSnapshot?.deliveryCode || activeRecord?.deliveryCode || '';
                  const displayLocation: OrderLocation | null =
                    liveOrderSnapshot?.location || activeRecord?.location || null;
                  const displayAddress =
                    liveOrderSnapshot?.address ||
                    activeRecord?.address ||
                    displayLocation?.formattedAddress ||
                    '';
                  const totalQuantity = Array.isArray(displayItems)
                    ? displayItems.reduce((s: number, it: any) => s + (Number(it.quantity) || 1), 0)
                    : 0;

                  const stageMeta: Record<
                    LiveOrderStage,
                    { title: string; subtitle: string; barClass: string; etaLabel: string }
                  > = {
                    received: {
                      title: 'تم استلام وتأكيد الطلب',
                      subtitle: 'تم تسجيل طلبك في نظام المطعم وجاري مراجعته للبدء في التحضير',
                      barClass: 'bg-gradient-to-l from-amber-400 to-amber-600',
                      etaLabel: isPickupOrder ? '15 - 20 دقيقة للاستلام' : '25 - 40 دقيقة للتوصيل',
                    },
                    preparing: {
                      title: 'جاري التجهيز والطهي بالمطبخ',
                      subtitle: 'الشيف يجهز طلبك الآن طازجاً على الفحم مع التغليف الحراري',
                      barClass: 'bg-gradient-to-l from-red-400 to-[#D92B2B]',
                      etaLabel: isPickupOrder ? '10 - 15 دقيقة متبقية' : '20 - 30 دقيقة متبقية',
                    },
                    on_the_way: {
                      title: isPickupOrder ? 'جاهز للاستلام من المطعم' : 'المندوب في الطريق إليك',
                      subtitle: isPickupOrder
                        ? 'وجبتك ساخنة ومغلفة وجاهزة الآن في شباك الاستلام السريع بفرع ديروط'
                        : 'مندوب التوصيل انطلق من الفرع ومتجه مباشرة إلى موقعك الآن',
                      barClass: 'bg-gradient-to-l from-sky-400 to-sky-600',
                      etaLabel: isPickupOrder ? 'جاهز الآن للاستلام' : 'خلال دقائق قليلة',
                    },
                    delivered: {
                      title: isPickupOrder ? 'تم استلام الطلب بنجاح' : 'تم التوصيل بنجاح',
                      subtitle: 'تم تسليم واستلام الأوردر بنجاح • بألف هنا وشفا!',
                      barClass: 'bg-gradient-to-l from-emerald-400 to-emerald-600',
                      etaLabel: 'مكتمل',
                    },
                    cancelled: {
                      title: 'تم إلغاء الطلب',
                      subtitle: 'تم إلغاء هذا الطلب من الإدارة، يمكنك التواصل معنا لأي استفسار.',
                      barClass: 'bg-gradient-to-l from-red-500 to-red-700',
                      etaLabel: 'ملغي',
                    },
                  };

                  const currentMeta = stageMeta[effectiveStage];

                  const stagesList: {
                    key: 'received' | 'preparing' | 'on_the_way' | 'delivered';
                    label: string;
                    desc: string;
                    time: string | null;
                    icon: React.ReactNode;
                    subSteps?: { text: string; activeOrDone: boolean }[];
                  }[] = [
                    {
                      key: 'received',
                      label: 'استلام وتأكيد الطلب',
                      desc: `استلمت إدارة المطعم الفاتورة (${totalQuantity} وجبة/صنف)`,
                      time: findStageTime('received'),
                      icon: <ClipboardCheck className="w-4 h-4" />,
                      subSteps: [
                        { text: 'تسجيل الطلب وإصدار فاتورة رسمية', activeOrDone: true },
                        {
                          text:
                            effectivePaymentStatus === 'paid'
                              ? 'تأكيد استلام الدفع بنجاح'
                              : effectivePaymentStatus === 'pending_verification'
                              ? 'مراجعة إيصال التحويل المرفق'
                              : 'الدفع نقداً عند الاستلام',
                          activeOrDone: stageIndex >= 0,
                        },
                      ],
                    },
                    {
                      key: 'preparing',
                      label: 'التجهيز والطهي في المطبخ',
                      desc: 'تتبيل وشواء طازج على يد شيفات السلطان محمود',
                      time: findStageTime('preparing'),
                      icon: <Flame className="w-4 h-4" />,
                      subSteps: [
                        {
                          text: 'تحضير وطهي الأصناف طازجة عند الطلب',
                          activeOrDone: stageIndex >= 1,
                        },
                        {
                          text: 'فحص الجودة والتغليف الحراري لحفظ السخونة',
                          activeOrDone: stageIndex >= 2 || effectiveStage === 'preparing',
                        },
                      ],
                    },
                    {
                      key: 'on_the_way',
                      label: isPickupOrder ? 'جاهز للاستلام من الفرع' : 'في الطريق إليك',
                      desc: isPickupOrder
                        ? `جاهز بشباك الاستلام السريع — ${settings.address}`
                        : 'استلم المندوب الطلب وخرج للتوصيل نحو عنوانك',
                      time: findStageTime('on_the_way'),
                      icon: isPickupOrder ? <Store className="w-4 h-4" /> : <Truck className="w-4 h-4" />,
                      subSteps: isPickupOrder
                        ? [
                            {
                              text: 'الوجبة مغلفة وساخنة على كاونتر التسليم',
                              activeOrDone: stageIndex >= 2,
                            },
                          ]
                        : [
                            {
                              text: displayAddress
                                ? `الوجهة: ${displayAddress}`
                                : 'متجه إلى موقع العميل المحدد',
                              activeOrDone: stageIndex >= 2,
                            },
                          ],
                    },
                    {
                      key: 'delivered',
                      label: isPickupOrder ? 'تم الاستلام' : 'تم التوصيل',
                      desc: 'وصل الطلب وتم تأكيد الاستلام بألف هنا',
                      time: findStageTime('delivered'),
                      icon: <PackageCheck className="w-4 h-4" />,
                    },
                  ];

                  const handleConfirmDeliveryClick = async () => {
                    setIsConfirmingReceipt(true);
                    setLiveOrderStatus('delivered');
                    setIsOrderReceived(true);
                    if (resolvedOrderId) {
                      updateStoredOrderStatus(resolvedOrderId, 'delivered');
                      await updateOrderStatusInFirestore(
                        resolvedOrderId,
                        'delivered',
                        activeRecord
                      );
                    }
                    setIsConfirmingReceipt(false);
                  };

                  return (
                    <div className="space-y-4 py-1">
                      {/* Header Status Banner */}
                      <div
                        className={`rounded-2xl p-4 border text-center space-y-2 ${
                          isCancelled
                            ? 'bg-red-950/35 border-red-500/40'
                            : effectiveStage === 'delivered'
                            ? 'bg-emerald-950/30 border-emerald-500/35'
                            : 'bg-[#1B1C20] border-white/[0.08]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                              isCancelled
                                ? 'bg-red-950/70 border-red-500/40 text-red-200'
                                : 'bg-emerald-950/50 border-emerald-500/35 text-emerald-300'
                            }`}
                          >
                            <Radio className="w-3.5 h-3.5 animate-pulse" />
                            <span>
                              {isLiveSynced
                                ? 'متابعة حية ومباشرة مع المطبخ'
                                : 'مسجل في نظام المطعم'}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#23252C] border border-white/10 text-[11px] font-bold text-white">
                            {isPickupOrder ? (
                              <Store className="w-3.5 h-3.5 text-red-400" />
                            ) : (
                              <Truck className="w-3.5 h-3.5 text-red-400" />
                            )}
                            <span>{isPickupOrder ? 'استلام من الفرع' : 'توصيل منزلي'}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#111113] border border-white/10 text-[11px] font-bold text-amber-300">
                            <Timer className="w-3.5 h-3.5" />
                            <span>{currentMeta.etaLabel}</span>
                          </span>
                        </div>

                        <h3 className="text-lg font-extrabold text-white pt-0.5">
                          {currentMeta.title}
                        </h3>
                        <p className="text-xs text-[#BDBDBD] max-w-sm mx-auto leading-relaxed">
                          فاتورة رقم{' '}
                          <span className="font-mono font-bold text-white">
                            {String(displayOrderNum).replace(/^#?SULTAN-/i, '')}
                          </span>{' '}
                          • {currentMeta.subtitle}
                        </p>
                      </div>

                      {/* Order Cipher + Location Verification Card */}
                      {(displayDeliveryCode || displayLocation) && (
                        <div className="bg-[#1B1C20] border border-red-500/30 rounded-2xl p-3.5 space-y-2.5">
                          {displayDeliveryCode && (
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <div className="w-8 h-8 rounded-xl bg-[#D92B2B]/15 border border-red-500/35 flex items-center justify-center text-red-400 shrink-0">
                                  <KeyRound className="w-4 h-4" />
                                </div>
                                <div>
                                  <span className="text-[10.5px] text-[#BDBDBD] block">
                                    شفرة تسليم الطلب الخاصة بك
                                  </span>
                                  <span
                                    dir="ltr"
                                    className="text-sm font-mono font-extrabold text-white tracking-widest block"
                                  >
                                    {displayDeliveryCode}
                                  </span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(displayDeliveryCode);
                                  setCopiedDeliveryCode(true);
                                  setTimeout(() => setCopiedDeliveryCode(false), 2000);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#23252C] hover:bg-[#D92B2B] text-white text-[11px] font-bold border border-white/10 transition-colors cursor-pointer shrink-0"
                              >
                                <Copy className="w-3 h-3" />
                                <span>{copiedDeliveryCode ? 'تم النسخ!' : 'نسخ الشفرة'}</span>
                              </button>
                            </div>
                          )}

                          {displayLocation && (
                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-[11px]">
                              <span className="text-emerald-300 font-semibold flex items-center gap-1.5 truncate">
                                <MapPin className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
                                  {displayLocation.formattedAddress || 'موقع التوصيل محدد بدقة GPS'}
                                </span>
                              </span>
                              <a
                                href={displayLocation.googleMapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-red-300 hover:text-white font-bold shrink-0"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>الخريطة</span>
                              </a>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Detailed Visual Stages Timeline */}
                      {!isCancelled && (
                        <div className="bg-[#1B1C20] p-4 rounded-2xl border border-white/[0.08] space-y-4">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-white">
                                خطوات تجهيز وتوصيل طلبك
                              </span>
                              <span className="text-xs font-extrabold text-red-400 tabular-nums">
                                {progressPercent}% مكتمل
                              </span>
                            </div>
                            <div className="w-full h-2.5 bg-[#111113] rounded-full overflow-hidden p-0.5 border border-white/10">
                              <motion.div
                                initial={false}
                                animate={{ width: `${progressPercent}%` }}
                                transition={{ duration: 0.4, ease: 'easeOut' }}
                                className={`h-full rounded-full ${currentMeta.barClass}`}
                              />
                            </div>
                          </div>

                          {/* Visual Step-by-Step Vertical Rail */}
                          <div className="space-y-2.5">
                            {stagesList.map((st, idx) => {
                              const isCompleted =
                                idx < stageIndex || effectiveStage === 'delivered';
                              const isCurrent =
                                idx === stageIndex && effectiveStage !== 'delivered';
                              const isPending = !isCompleted && !isCurrent;

                              return (
                                <div
                                  key={st.key}
                                  className={`relative rounded-xl p-3 border transition-all ${
                                    isCompleted
                                      ? 'bg-emerald-950/25 border-emerald-500/35'
                                      : isCurrent
                                      ? 'bg-[#241315] border-red-500/60 shadow-[0_0_20px_rgba(217,43,43,0.14)]'
                                      : 'bg-[#141519] border-white/[0.06] opacity-70'
                                  }`}
                                >
                                  <div className="flex items-start gap-3">
                                    <div
                                      className={`relative w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                                        isCompleted
                                          ? 'bg-emerald-600 text-white'
                                          : isCurrent
                                          ? 'bg-[#D92B2B] text-white'
                                          : 'bg-[#23252C] text-[#737373]'
                                      }`}
                                    >
                                      {isCurrent && (
                                        <span className="absolute -inset-1 rounded-xl border border-red-400/60 animate-ping opacity-45 pointer-events-none" />
                                      )}
                                      {isCompleted ? (
                                        <Check className="w-4 h-4 stroke-[3]" />
                                      ) : (
                                        st.icon
                                      )}
                                    </div>

                                    <div className="flex-1 min-w-0 space-y-1">
                                      <div className="flex items-center justify-between gap-2">
                                        <span
                                          className={`text-xs font-extrabold ${
                                            isCompleted
                                              ? 'text-emerald-300'
                                              : isCurrent
                                              ? 'text-white'
                                              : 'text-[#8C8C8C]'
                                          }`}
                                        >
                                          {idx + 1}. {st.label}
                                        </span>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                          {isCurrent && (
                                            <span className="px-2 py-0.5 rounded-md bg-[#D92B2B] text-white text-[10px] font-extrabold">
                                              المرحلة الحالية
                                            </span>
                                          )}
                                          {isCompleted && (
                                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                                              تم ✓
                                            </span>
                                          )}
                                          {st.time && (
                                            <span className="text-[10px] font-mono text-[#BDBDBD]">
                                              {st.time}
                                            </span>
                                          )}
                                        </div>
                                      </div>

                                      <p
                                        className={`text-[11px] leading-relaxed ${
                                          isPending ? 'text-[#737373]' : 'text-[#CCCCCC]'
                                        }`}
                                      >
                                        {st.desc}
                                      </p>

                                      {st.subSteps && (isCurrent || isCompleted) && (
                                        <div className="pt-1.5 space-y-1 border-t border-white/[0.06] mt-1.5">
                                          {st.subSteps.map((sub, subIdx) => (
                                            <div
                                              key={subIdx}
                                              className="flex items-center gap-1.5 text-[10.5px]"
                                            >
                                              <span
                                                className={`w-3.5 h-3.5 rounded-full flex items-center justify-center shrink-0 ${
                                                  sub.activeOrDone
                                                    ? isCompleted
                                                      ? 'bg-emerald-500/25 text-emerald-300'
                                                      : 'bg-red-500/25 text-red-300'
                                                    : 'bg-white/5 text-[#666]'
                                                }`}
                                              >
                                                <Check className="w-2.5 h-2.5" />
                                              </span>
                                              <span
                                                className={`truncate ${
                                                  sub.activeOrDone ? 'text-[#E0E0E0]' : 'text-[#777]'
                                                }`}
                                              >
                                                {sub.text}
                                              </span>
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {lastSyncTime && (
                            <div className="text-[10px] text-[#8C8C8C] text-center pt-1">
                              آخر تحديث فوري من المطبخ الساعة {lastSyncTime}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Live Payment Verification Status */}
                      {effectivePaymentStatus && (
                        <div
                          className={`p-3.5 rounded-2xl border text-xs space-y-1.5 ${
                            effectivePaymentStatus === 'paid'
                              ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
                              : effectivePaymentStatus === 'rejected'
                              ? 'bg-red-950/45 border-red-500/50 text-red-100'
                              : effectivePaymentStatus === 'pending_verification'
                              ? 'bg-[#241315] border-red-500/35 text-red-100'
                              : 'bg-[#1B1C20] border-white/[0.08] text-[#E5E5E5]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold flex items-center gap-1.5">
                              {effectivePaymentStatus === 'paid' ? (
                                <>
                                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                  <span>حالة الدفع: تم تأكيد استلام التحويل بنجاح</span>
                                </>
                              ) : effectivePaymentStatus === 'rejected' ? (
                                <>
                                  <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                                  <span>حالة الدفع: تم رفض إيصال التحويل</span>
                                </>
                              ) : effectivePaymentStatus === 'pending_verification' ? (
                                <>
                                  <Clock className="w-4 h-4 text-red-400 shrink-0" />
                                  <span>حالة الدفع: الإيصال قيد المراجعة من الإدارة</span>
                                </>
                              ) : (
                                <>
                                  <Banknote className="w-4 h-4 text-red-400 shrink-0" />
                                  <span>
                                    طريقة الدفع:{' '}
                                    {isPickupOrder
                                      ? 'الدفع نقداً عند الاستلام من المطعم'
                                      : 'الدفع نقداً عند الاستلام'}
                                  </span>
                                </>
                              )}
                            </span>
                          </div>

                          {effectivePaymentStatus === 'rejected' && (
                            <p className="text-[11px] text-red-200 leading-relaxed">
                              {effectiveRejectionReason
                                ? `السبب: ${effectiveRejectionReason} — يرجى مراجعة الإدارة لتأكيد التحويل.`
                                : 'يرجى مراجعة الإدارة لإرسال صورة إيصال واضحة أو تأكيد الدفع عند الاستلام.'}
                            </p>
                          )}

                          {effectivePaymentStatus === 'pending_verification' && effectiveTransferRef && (
                            <p className="text-[11px] text-[#BDBDBD] font-mono" dir="ltr">
                              رقم المحفظة / التحويل: {effectiveTransferRef}
                            </p>
                          )}
                        </div>
                      )}

                      {displayItems && displayItems.length > 0 && (
                        <div className="bg-[#1B1C20] p-3.5 rounded-2xl border border-white/[0.08] text-xs space-y-2">
                          <div className="flex justify-between font-bold text-white pb-1.5 border-b border-white/[0.08]">
                            <span>ملخص الوجبات ({displayItems.length} صنف)</span>
                            <span className="text-red-400 tabular-nums">{displayTotal} ج.م</span>
                          </div>
                          <div className="space-y-1.5 max-h-28 overflow-y-auto text-[11px] text-[#BDBDBD]">
                            {displayItems.map((it: any, idx: number) => (
                              <div key={idx} className="flex justify-between gap-2">
                                <span className="truncate">
                                  {it.quantity}× {it.name}{' '}
                                  {it.sizeName ? `(${it.sizeName})` : ''}
                                  {Array.isArray(it.toppings) && it.toppings.length > 0
                                    ? ` + ${it.toppings.join('، ')}`
                                    : ''}
                                </span>
                                <span className="font-bold text-white tabular-nums shrink-0">
                                  {it.price * it.quantity} ج.م
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {effectiveStage === 'delivered' ? (
                        <div className="p-3.5 bg-emerald-950/50 border border-emerald-500/40 rounded-2xl flex items-center justify-center gap-3 text-emerald-200">
                          <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                          <div className="text-right">
                            <div className="text-xs font-bold">
                              {isPickupOrder
                                ? 'تم استلام الأوردر من الفرع رسمياً!'
                                : 'تم توصيل واستلام الأوردر رسمياً!'}
                            </div>
                            <div className="text-[11px] text-emerald-300">
                              بألف هنا وشفا • نسعد بخدمتكم دائماً
                            </div>
                          </div>
                        </div>
                      ) : isCancelled ? null : (
                        <button
                          type="button"
                          disabled={isConfirmingReceipt}
                          onClick={handleConfirmDeliveryClick}
                          className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white py-3 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>
                            {isConfirmingReceipt ? 'جاري التحديث...' : 'تأكيد استلام الأوردر الآن'}
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })()
              )}
            </div>

            {/* Footer CTA */}
            <div className="p-5 border-t border-white/[0.08] bg-[#111113] space-y-2.5">
              {step === 'checkout' && submitError && (
                <div className="px-3.5 py-2.5 rounded-xl bg-red-950/70 border border-red-500/45 text-red-200 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              {step === 'checkout' ? (
                !currentUser?.isLoggedIn ? (
                  <button
                    type="button"
                    onClick={() => onRequireLogin?.()}
                    className="w-full h-12 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-white font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <LogIn className="w-5 h-5" />
                    <span>سجل الدخول الآن لإتمام الطلب</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleConfirmOrder}
                    disabled={isSubmitting || isUploadingReceipt}
                    className="w-full h-12 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <ShieldCheck className="w-5 h-5" />
                    <span>
                      {isSubmitting
                        ? 'جاري الإرسال إلى لوحة الإدارة...'
                        : `تأكيد وإرسال الطلب (${grandTotal} ج.م)`}
                    </span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full h-12 rounded-xl bg-[#23252C] hover:bg-[#2E313A] border border-white/10 text-white font-bold text-sm cursor-pointer transition-colors"
                >
                  العودة لقائمة الطعام
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
