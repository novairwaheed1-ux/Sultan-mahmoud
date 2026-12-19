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
  ShoppingBag,
  MessageCircle,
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
} from 'lucide-react';
import type {
  CartItem,
  OrderRecord,
  OrderType,
  PaymentDetails,
  SiteSettings,
} from '../types';
import type { UserProfile } from './LoginModal';
import {
  saveOrderToHistory,
  getStoredOrders,
  updateStoredOrderStatus,
  updateStoredOrderPaymentStatus,
} from '../utils/orderStorage';
import { subscribeToLiveOrder, updateOrderStatusInFirestore } from '../lib/dbService';
import { DEFAULT_DELIVERY_FEE, DEFAULT_SITE_SETTINGS } from '../data/storeDefaults';
import { compressReceiptImage } from '../utils/imageFilter';

type LiveOrderStage = 'preparing' | 'on_the_way' | 'delivered';

function normalizeOrderStatus(raw?: string): LiveOrderStage {
  if (raw === 'delivered') return 'delivered';
  if (raw === 'on_the_way') return 'on_the_way';
  return 'preparing';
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
  initialStep?: 'checkout' | 'tracking';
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
  initialStep = 'checkout',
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

  useEffect(() => {
    if (isOpen) {
      setStep(initialStep);
      submitLockRef.current = false;
      setIsSubmitting(false);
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

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [floorApartment, setFloorApartment] = useState('');
  const [notes, setNotes] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'bank_transfer'>('cash');
  const [transferReference, setTransferReference] = useState('');
  const [receiptProofImage, setReceiptProofImage] = useState<string | null>(null);
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);

  const rawContact =
    settings.contactPhone && !settings.contactPhone.includes('01284423494')
      ? settings.contactPhone
      : DEFAULT_SITE_SETTINGS.contactPhone;
  const RESTAURANT_TRANSFER_PHONE = rawContact || '01097646318';

  const rawWhatsapp =
    settings.whatsappPhone && !settings.whatsappPhone.includes('01284423494')
      ? settings.whatsappPhone
      : DEFAULT_SITE_SETTINGS.whatsappPhone;
  const RESTAURANT_WHATSAPP_PHONE = (rawWhatsapp || '201097646318').replace(/\D/g, '');

  const [errors, setErrors] = useState<{
    customerName?: string;
    phone?: string;
    address?: string;
    receiptProof?: string;
  }>({});

  const [copiedNumber, setCopiedNumber] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderNumber] = useState(() => Math.floor(1000 + Math.random() * 9000));
  const [orderTimestamp, setOrderTimestamp] = useState('');

  useEffect(() => {
    if (
      currentUser?.name &&
      !customerName &&
      !currentUser.name.includes('@') &&
      !currentUser.name.includes('.com')
    ) {
      setCustomerName(currentUser.name);
    }
    if (currentUser?.phone && !phone) {
      setPhone(currentUser.phone);
    }
  }, [currentUser]);

  useEffect(() => {
    if (isOpen) {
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
  }, [isOpen]);

  const rawSubtotal = items.reduce(
    (sum, item) => sum + (item.originalPrice || item.price) * item.quantity,
    0
  );
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const discountTotal = Math.max(0, rawSubtotal - subtotal);
  const deliveryFee = orderType === 'pickup' ? 0 : subtotal > 0 ? DEFAULT_DELIVERY_FEE : 0;
  const grandTotal = subtotal + deliveryFee;

  const validateForm = () => {
    const newErrors: {
      customerName?: string;
      phone?: string;
      address?: string;
      receiptProof?: string;
    } = {};

    const trimmedName = customerName.trim();
    if (!trimmedName || trimmedName.length < 2) {
      newErrors.customerName = 'يرجى إدخال اسمك للمتابعة';
    }

    const normalizeDigits = (val: string) =>
      val
        .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
        .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));

    let cleanedPhone = normalizeDigits(phone)
      .replace(/[\s\-().+]/g, '')
      .trim();

    if (cleanedPhone.startsWith('0020')) {
      cleanedPhone = '0' + cleanedPhone.slice(4);
    } else if (cleanedPhone.startsWith('20') && cleanedPhone.length >= 12) {
      cleanedPhone = '0' + cleanedPhone.slice(2);
    } else if (/^1[0125][0-9]{8}$/.test(cleanedPhone)) {
      cleanedPhone = '0' + cleanedPhone;
    }

    if (!cleanedPhone) {
      newErrors.phone = 'يرجى إدخال رقم الهاتف للتواصل وتأكيد الطلب';
    } else if (!/^[0-9]{8,15}$/.test(cleanedPhone)) {
      newErrors.phone = 'يرجى إدخال رقم موبايل صحيح (من 8 إلى 15 رقماً)';
    }

    if (orderType === 'delivery') {
      const trimmedAddress = address.trim();
      if (!trimmedAddress || trimmedAddress.length < 8) {
        newErrors.address = 'يرجى كتابة عنوان التوصيل بالتفصيل (المنطقة والشارع وأقرب علامة)';
      }
    }

    if (paymentMethod === 'bank_transfer' && !receiptProofImage) {
      newErrors.receiptProof =
        'يرجى رفع صورة إيصال التحويل البنكي / الفيزا الخارجي لإتمام وتأكيد الطلب';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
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

  const createWhatsAppOrderUrl = () => {
    let paymentLabel = orderType === 'pickup' ? 'كاش عند الاستلام من المطعم' : 'كاش عند الاستلام';
    if (paymentMethod === 'bank_transfer') {
      paymentLabel = `فيزا / تحويل بنكي خارج الموقع (بانتظار مراجعة الإيصال المرفق)\n• الرقم / الحساب المحول إليه: ${RESTAURANT_TRANSFER_PHONE}`;
      if (transferReference.trim()) {
        paymentLabel += `\n• مرجع التحويل: ${transferReference.trim()}`;
      }
    }

    const resolvedAddress =
      orderType === 'pickup'
        ? `استلام مباشر من المطعم (${settings.address})`
        : address.trim();

    let msg = `*طلب رسمي معتمد من مطعم السلطان محمود السوري*\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `*رقم الفاتورة:* #SULTAN-${orderNumber}\n`;
    msg += `*نوع الطلب:* ${orderType === 'pickup' ? 'استلام من المطعم' : 'توصيل للمنزل'}\n`;
    msg += `*وقت الطلب:* ${orderTimestamp || 'الآن'}\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `*بيانات العميل:*\n`;
    msg += `• الاسم: *${customerName.trim()}*\n`;
    msg += `• رقم الموبايل: *${phone.trim()}*\n`;
    msg += `• العنوان: *${resolvedAddress}*\n`;
    if (orderType === 'delivery' && floorApartment.trim()) {
      msg += `• الدور / الشقة: ${floorApartment.trim()}\n`;
    }
    if (notes.trim()) {
      msg += `• ملاحظات خاصة: _${notes.trim()}_\n`;
    }
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `*طريقة الدفع:* ${paymentLabel}\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `*الأصناف المطلوبة (${items.length}):*\n`;
    items.forEach((item, idx) => {
      const toppingsText =
        item.toppings && item.toppings.length > 0 ? ` [إضافات: ${item.toppings.join('، ')}]` : '';
      msg += `${idx + 1}. *${item.name}* (${item.sizeName})${toppingsText}\n   الكمية: ${item.quantity} × ${item.price} ج.م = *${item.price * item.quantity} ج.م*\n`;
    });
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `حساب الأصناف: ${subtotal} ج.م\n`;
    if (discountTotal > 0) {
      msg += `قيمة الخصم: -${discountTotal} ج.م\n`;
    }
    msg +=
      orderType === 'pickup'
        ? `رسوم الاستلام من الفرع: مجاناً (0 ج.م)\n`
        : `خدمة التوصيل: ${deliveryFee} ج.م\n`;
    msg += `*الإجمالي المطلوب للدفع:* *${grandTotal} ج.م*\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `_مطعم السلطان محمود السوري (${settings.address})_`;

    return `https://wa.me/${RESTAURANT_WHATSAPP_PHONE}?text=${encodeURIComponent(msg)}`;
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
      status: 'preparing',
      statusHistory: [
        {
          status: 'preparing',
          timestamp: nowIso,
          label: 'جاري التحضير',
        },
      ],
      customerName: customerName.trim(),
      phone: phone.trim(),
      address:
        orderType === 'pickup'
          ? `استلام من المطعم — ${settings.address}`
          : address.trim(),
      floorApartment: floorApartment.trim() || undefined,
      notes: notes.trim() || undefined,
      paymentMethod: paymentLabel,
      paymentStatus: pStatus,
      paymentDetails: pDetails,
      userEmail: currentUser?.email || undefined,
      isGuest: !currentUser?.isLoggedIn,
    };
  };

  const handleConfirmOrder = () => {
    if (submitLockRef.current || isSubmitting) return;
    if (!validateForm()) return;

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
        paymentLabel = 'فيزا / تحويل بنكي خارج الموقع (تم إرفاق الإيصال)';
        pStatus = 'pending_verification';
        details = {
          type: 'bank_transfer',
          status: 'pending_verification',
          transferMethodLabel: 'فيزا / تحويل بنكي خارج الموقع',
          transferReference: transferReference.trim() || undefined,
          proofImage: receiptProofImage,
          uploadedAt: new Date().toISOString(),
          transactionId: transferReference.trim() || `TRF-${Date.now().toString().slice(-6)}`,
        };
      }

      const orderRecord = buildOrderRecord(paymentLabel, pStatus, details);
      setActiveOrderId(orderRecord.id);
      setLiveOrderStatus('preparing');
      setIsOrderReceived(false);
      saveOrderToHistory(orderRecord);
    } catch (e) {
      console.error('Error saving order record:', e);
    }

    try {
      window.open(createWhatsAppOrderUrl(), '_blank');
    } catch {}

    setTimeout(() => {
      setIsSubmitting(false);
      setStep('tracking');
      onOrderCompleted();
    }, 550);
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
            initial={{ y: '100%', opacity: 0.85 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 280, mass: 0.8 }}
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
                      {step === 'checkout' ? 'تأكيد واعتماد الطلب' : 'تتبع حالة طلبك مباشرة'}
                    </h2>
                    <span className="text-[10px] bg-[#23252C] text-red-300 font-bold px-2 py-0.5 rounded-md border border-red-500/30">
                      #SULTAN-{orderNumber}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#BDBDBD]">
                    {step === 'checkout'
                      ? 'مطعم السلطان محمود السوري · بيانات محمية ومشفرة'
                      : 'طلبك مسجل في النظام ويتحدث فورياً'}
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
                        <ShoppingBag className="w-3.5 h-3.5 text-red-400" />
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
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-bold text-[#E5E5E5] flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-red-400" />
                          <span>
                            الاسم <span className="text-red-400">*</span>
                          </span>
                        </label>
                        {currentUser?.isLoggedIn && (
                          <span className="text-[10px] text-emerald-300 font-bold bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-500/30">
                            عميل مسجل
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => {
                          setCustomerName(e.target.value);
                          if (errors.customerName)
                            setErrors((prev) => ({ ...prev, customerName: undefined }));
                        }}
                        placeholder="أدخل اسمك"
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
                      <input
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
                    </div>
                  </div>

                  {/* Address (if Delivery) or Pickup Info */}
                  {orderType === 'delivery' ? (
                    <div className="space-y-3">
                      <label className="text-xs font-bold text-[#E5E5E5] flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-red-400" />
                        <span>
                          عنوان التوصيل بالتفصيل <span className="text-red-400">*</span>
                        </span>
                      </label>
                      <textarea
                        rows={2}
                        value={address}
                        onChange={(e) => {
                          setAddress(e.target.value);
                          if (errors.address)
                            setErrors((prev) => ({ ...prev, address: undefined }));
                        }}
                        placeholder="ديروط - الشارع، المنطقة، بجوار علامة مميزة..."
                        className={`w-full px-4 py-3 bg-[#1B1C20] border rounded-xl text-sm font-semibold text-white placeholder:text-[#737373] focus:outline-none transition-all resize-none ${
                          errors.address
                            ? 'border-red-500'
                            : 'border-white/10 focus:border-[#D92B2B]'
                        }`}
                      />
                      {errors.address && (
                        <p className="text-[11px] text-red-400 font-semibold flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{errors.address}</span>
                        </p>
                      )}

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

                  {/* Payment Method (Cash vs External Visa / Bank Transfer with Mandatory Receipt Upload) */}
                  <div className="space-y-3 pt-1">
                    <label className="text-xs font-bold text-[#E5E5E5] flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Banknote className="w-3.5 h-3.5 text-red-400" />
                        <span>طريقة الدفع</span>
                      </div>
                      <span className="text-[10px] text-[#8C8C8C]">بدون إدخال بيانات بطاقات</span>
                    </label>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMethod('cash');
                          setErrors((prev) => ({ ...prev, receiptProof: undefined }));
                        }}
                        className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                          paymentMethod === 'cash'
                            ? 'border-[#D92B2B] bg-[#241315] text-white'
                            : 'border-white/10 bg-[#1B1C20] text-[#BDBDBD] hover:text-white'
                        }`}
                      >
                        <Banknote className="w-4 h-4 text-red-400" />
                        <span>{orderType === 'pickup' ? 'كاش بالفرع' : 'كاش عند الاستلام'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPaymentMethod('bank_transfer')}
                        className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                          paymentMethod === 'bank_transfer'
                            ? 'border-[#D92B2B] bg-[#241315] text-white'
                            : 'border-white/10 bg-[#1B1C20] text-[#BDBDBD] hover:text-white'
                        }`}
                      >
                        <CreditCard className="w-4 h-4 text-red-400" />
                        <span>فيزا / تحويل بنكي خارجي</span>
                      </button>
                    </div>

                    {paymentMethod === 'bank_transfer' && (
                      <div className="p-4 bg-[#1B1C20] border border-red-500/30 rounded-2xl text-xs space-y-3.5">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-red-300">
                              بيانات التحويل البنكي / إنستاباي خارج الموقع
                            </span>
                            <span className="text-[10px] bg-[#D92B2B]/15 text-red-300 font-bold px-2 py-0.5 rounded-md border border-red-500/30">
                              مطلوب صورة الإيصال
                            </span>
                          </div>
                          <p className="text-[11px] text-[#BDBDBD] leading-relaxed">
                            يرجى إتمام التحويل عبر تطبيق البنك أو InstaPay خارج الموقع بمبلغ{' '}
                            <strong className="text-white">{grandTotal} ج.م</strong> إلى الرقم التالي، ثم
                            رفع صورة إيصال الدفع بالأسفل لتأكيد طلبك:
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
                          <label className="text-[11px] font-semibold text-[#BDBDBD] mb-1 block">
                            رقم المرجع / اسم الحساب المحوِّل (اختياري):
                          </label>
                          <input
                            type="text"
                            placeholder="مثال: InstaPay Ref 984512"
                            value={transferReference}
                            onChange={(e) => setTransferReference(e.target.value)}
                            className="w-full px-3 py-2 bg-[#16171B] border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-[#D92B2B]"
                          />
                        </div>

                        {/* Mandatory Receipt Image Upload */}
                        <div className="space-y-2 pt-1 border-t border-white/[0.08]">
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
                                  <ImageIcon className="w-5 h-5 animate-pulse" />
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
                                لن يتم تأكيد الطلب بالتحويل قبل إرفاق صورة الإيصال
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
                          <ShoppingBag className="w-8 h-8" />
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
                  const stageIndex =
                    effectiveStage === 'preparing' ? 0 : effectiveStage === 'on_the_way' ? 1 : 2;
                  const progressPercent =
                    effectiveStage === 'preparing' ? 33 : effectiveStage === 'on_the_way' ? 67 : 100;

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

                  const stageMeta: Record<
                    LiveOrderStage,
                    { title: string; subtitle: string; barClass: string }
                  > = {
                    preparing: {
                      title: 'جاري التحضير',
                      subtitle: 'طلبك الآن داخل مطبخ السلطان محمود ويتم طهيه طازجاً',
                      barClass: 'bg-gradient-to-l from-red-400 to-[#D92B2B]',
                    },
                    on_the_way: {
                      title: 'في الطريق',
                      subtitle: 'مندوب التوصيل انطلق بالطلب وفي طريقه إلى عنوانك الآن',
                      barClass: 'bg-gradient-to-l from-sky-400 to-sky-600',
                    },
                    delivered: {
                      title: 'تم التوصيل',
                      subtitle: 'تم توصيل واستلام الأوردر بنجاح • بألف هنا وشفا!',
                      barClass: 'bg-gradient-to-l from-emerald-400 to-emerald-600',
                    },
                  };

                  const currentMeta = stageMeta[effectiveStage];
                  const stagesList: {
                    key: LiveOrderStage;
                    label: string;
                    desc: string;
                    icon: React.ReactNode;
                  }[] = [
                    {
                      key: 'preparing',
                      label: 'جاري التحضير',
                      desc: 'الشواء والطهي داخل مطبخ السلطان محمود',
                      icon: <ChefHat className="w-4 h-4" />,
                    },
                    {
                      key: 'on_the_way',
                      label: 'في الطريق',
                      desc: 'خرج الطلب ومتجه لعنوانك الآن',
                      icon: <Truck className="w-4 h-4" />,
                    },
                    {
                      key: 'delivered',
                      label: 'تم التوصيل',
                      desc: 'وصل الطلب وتم تأكيد الاستلام',
                      icon: <CheckCircle2 className="w-4 h-4" />,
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
                      <div className="text-center space-y-1.5">
                        <h3 className="text-lg font-bold text-white">{currentMeta.title}</h3>
                        <p className="text-xs text-[#BDBDBD] max-w-sm mx-auto leading-relaxed">
                          فاتورة رقم{' '}
                          <span className="font-mono font-bold text-white">
                            #SULTAN-{displayOrderNum}
                          </span>{' '}
                          • {currentMeta.subtitle}
                        </p>
                      </div>

                      {/* Real-time Firebase Progress Bar */}
                      <div className="bg-[#1B1C20] p-4 rounded-2xl border border-white/[0.08] space-y-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Radio className="w-3.5 h-3.5 text-emerald-400" />
                            <span className="text-xs font-bold text-white">
                              {isLiveSynced
                                ? 'تحديث فوري مباشر • Firebase'
                                : 'متزامن مع قاعدة البيانات'}
                            </span>
                          </div>
                          <span className="text-xs font-bold text-red-400 tabular-nums">
                            {progressPercent}%
                          </span>
                        </div>

                        <div className="w-full h-3 bg-[#111113] rounded-full overflow-hidden p-0.5 border border-white/10">
                          <motion.div
                            initial={false}
                            animate={{ width: `${progressPercent}%` }}
                            transition={{ type: 'spring', stiffness: 130, damping: 20 }}
                            className={`h-full rounded-full ${currentMeta.barClass}`}
                          />
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          {stagesList.map((st, idx) => {
                            const isCompleted = idx < stageIndex || effectiveStage === 'delivered';
                            const isCurrent =
                              idx === stageIndex && effectiveStage !== 'delivered';
                            return (
                              <div
                                key={st.key}
                                className={`flex flex-col items-center text-center gap-1.5 p-2 rounded-xl border ${
                                  isCompleted
                                    ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                                    : isCurrent
                                    ? 'bg-[#241315] border-red-500/60 text-white'
                                    : 'bg-[#16171B] border-white/[0.06] text-[#737373]'
                                }`}
                              >
                                <div
                                  className={`w-7 h-7 rounded-full flex items-center justify-center ${
                                    isCompleted
                                      ? 'bg-emerald-600 text-white'
                                      : isCurrent
                                      ? 'bg-[#D92B2B] text-white'
                                      : 'bg-[#23252C] text-[#737373]'
                                  }`}
                                >
                                  {isCompleted ? (
                                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                                  ) : (
                                    st.icon
                                  )}
                                </div>
                                <span className="text-[11px] font-bold leading-tight">
                                  {st.label}
                                </span>
                              </div>
                            );
                          })}
                        </div>

                        {lastSyncTime && (
                          <div className="text-[10px] text-[#8C8C8C] text-center">
                            آخر تحديث فوري الساعة {lastSyncTime}
                          </div>
                        )}
                      </div>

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
                                  <Clock className="w-4 h-4 text-red-400 shrink-0 animate-pulse" />
                                  <span>حالة الدفع: الإيصال قيد المراجعة من الإدارة</span>
                                </>
                              ) : (
                                <>
                                  <Banknote className="w-4 h-4 text-red-400 shrink-0" />
                                  <span>طريقة الدفع: الدفع نقداً عند الاستلام</span>
                                </>
                              )}
                            </span>
                          </div>

                          {effectivePaymentStatus === 'rejected' && (
                            <p className="text-[11px] text-red-200 leading-relaxed">
                              {effectiveRejectionReason
                                ? `السبب: ${effectiveRejectionReason} — يرجى التواصل عبر الواتساب أدناه لتأكيد التحويل.`
                                : 'يرجى التواصل معنا عبر الواتساب لإرسال صورة إيصال واضحة أو تأكيد الدفع عند الاستلام.'}
                            </p>
                          )}

                          {effectivePaymentStatus === 'pending_verification' && effectiveTransferRef && (
                            <p className="text-[11px] text-[#BDBDBD] font-mono" dir="ltr">
                              مرجع التحويل: {effectiveTransferRef}
                            </p>
                          )}
                        </div>
                      )}

                      {displayItems && displayItems.length > 0 && (
                        <div className="bg-[#1B1C20] p-3.5 rounded-2xl border border-white/[0.08] text-xs">
                          <div className="flex justify-between font-bold text-white mb-2 pb-1.5 border-b border-white/[0.08]">
                            <span>ملخص الوجبات ({displayItems.length} صنف)</span>
                            <span className="text-red-400 tabular-nums">{displayTotal} ج.م</span>
                          </div>
                          <div className="space-y-1 max-h-24 overflow-y-auto text-[11px] text-[#BDBDBD]">
                            {displayItems.map((it: any, idx: number) => (
                              <div key={idx} className="flex justify-between">
                                <span>
                                  {it.quantity}× {it.name}{' '}
                                  {it.sizeName ? `(${it.sizeName})` : ''}
                                </span>
                                <span className="font-bold text-white tabular-nums">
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
                              تم توصيل واستلام الأوردر رسمياً!
                            </div>
                            <div className="text-[11px] text-emerald-300">
                              بألف هنا وشفا • نسعد بخدمتكم دائماً
                            </div>
                          </div>
                        </div>
                      ) : (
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

                      <a
                        href={createWhatsAppOrderUrl()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full bg-[#25D366] hover:bg-[#20bd5a] text-white py-3 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>فتح محادثة الواتساب لتأكيد الطلب</span>
                      </a>
                    </div>
                  );
                })()
              )}
            </div>

            {/* Footer CTA */}
            <div className="p-5 border-t border-white/[0.08] bg-[#111113]">
              {step === 'checkout' ? (
                <button
                  type="button"
                  onClick={handleConfirmOrder}
                  disabled={isSubmitting || isUploadingReceipt}
                  className="w-full h-12 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <ShieldCheck className="w-5 h-5" />
                  <span>
                    {isSubmitting
                      ? 'جاري تسجيل الطلب...'
                      : `تأكيد واعتماد الطلب (${grandTotal} ج.م)`}
                  </span>
                </button>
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
