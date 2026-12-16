import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Check,
  Phone,
  MapPin,
  CreditCard,
  Banknote,
  Smartphone,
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
} from '../utils/orderStorage';
import { subscribeToLiveOrder, updateOrderStatusInFirestore } from '../lib/dbService';
import { DEFAULT_DELIVERY_FEE, DEFAULT_SITE_SETTINGS } from '../data/storeDefaults';
import PaymentGatewayModal from './PaymentGatewayModal';

type LiveOrderStage = 'preparing' | 'on_the_way' | 'delivered';

function normalizeOrderStatus(raw?: string): LiveOrderStage {
  if (raw === 'delivered') return 'delivered';
  if (raw === 'on_the_way') return 'on_the_way';
  return 'preparing';
}

export interface WalletProviderItem {
  id: 'vodafone' | 'orange' | 'etisalat' | 'fawry' | 'halan' | 'mashreq' | 'instapay';
  name: string;
  shortName: string;
  ussd?: string;
  color: string;
  instruction: string;
}

export const WALLET_PROVIDERS: WalletProviderItem[] = [
  {
    id: 'vodafone',
    name: 'فودافون كاش',
    shortName: 'Vodafone',
    ussd: '*9*7*01284423494*{amount}#',
    color: '#e60000',
    instruction: 'تحويل كاش مباشر إلى رقم 01284423494 أو عبر كود الاتصال السريع',
  },
  {
    id: 'orange',
    name: 'أورانج كاش',
    shortName: 'Orange',
    ussd: '*115*1*01284423494*{amount}#',
    color: '#ff6600',
    instruction: 'تحويل لمحفظة أورانج كاش على الرقم 01284423494',
  },
  {
    id: 'etisalat',
    name: 'اتصالات كاش',
    shortName: 'Etisalat',
    ussd: '*777*1*01284423494*{amount}#',
    color: '#76b900',
    instruction: 'تحويل لمحفظة اتصالات كاش على الرقم 01284423494',
  },
  {
    id: 'fawry',
    name: 'فوري / فوري باي',
    shortName: 'Fawry',
    color: '#fdb913',
    instruction: 'تحويل فوري لمحفظة فوري باي على الرقم 01284423494 أو كود الخدمة المعتمد',
  },
  {
    id: 'halan',
    name: 'حالاً (Halan)',
    shortName: 'Halan',
    color: '#2a52be',
    instruction: 'تحويل مباشر من تطبيق حالاً إلى رقم المحفظة 01284423494',
  },
  {
    id: 'mashreq',
    name: 'محفظة بنك المشرق',
    shortName: 'Mashreq',
    color: '#e65c00',
    instruction: 'تحويل مباشر من محفظة المشرق نيو إلى الرقم 01284423494',
  },
  {
    id: 'instapay',
    name: 'إنستاباي (InstaPay)',
    shortName: 'InstaPay',
    color: '#5b21b6',
    instruction: 'تحويل لحظي فوري ومجاني عبر تطبيق إنستاباي إلى رقم الهاتف 01284423494',
  },
];

export type WalletType = WalletProviderItem['id'];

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

  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'wallet' | 'card'>('cash');
  const [selectedWallet, setSelectedWallet] = useState<WalletType>('vodafone');
  const [walletSenderNumber, setWalletSenderNumber] = useState('');
  const [walletRefCode, setWalletRefCode] = useState('');
  const [isPaymentGatewayOpen, setIsPaymentGatewayOpen] = useState(false);
  const [electronicPaymentResult, setElectronicPaymentResult] = useState<PaymentDetails | null>(
    null
  );

  const RESTAURANT_TRANSFER_PHONE = settings.secondaryPhone || '01284423494';
  const RESTAURANT_WHATSAPP_PHONE = (settings.whatsappPhone || '201284423494').replace(/\D/g, '');

  const [errors, setErrors] = useState<{
    customerName?: string;
    phone?: string;
    address?: string;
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
    const newErrors: { customerName?: string; phone?: string; address?: string } = {};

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

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const copyTransferNumber = () => {
    navigator.clipboard.writeText(RESTAURANT_TRANSFER_PHONE);
    setCopiedNumber(true);
    setTimeout(() => setCopiedNumber(false), 2000);
  };

  const createWhatsAppOrderUrl = (payment?: PaymentDetails) => {
    let paymentLabel = orderType === 'pickup' ? 'كاش عند الاستلام من المطعم' : 'كاش عند الاستلام';
    if (paymentMethod === 'card') {
      const p = payment || electronicPaymentResult;
      paymentLabel = p
        ? `مدفوع إلكترونياً بالفيزا (${p.bankName || 'البنك المعتمد'} - مرجع: ${p.transactionId})`
        : 'فيزا / بطاقة بنكية';
    } else if (paymentMethod === 'wallet') {
      const wObj = WALLET_PROVIDERS.find((w) => w.id === selectedWallet);
      paymentLabel = `تحويل محفظة إلكترونية (${wObj?.name || 'كاش'})\n• الرقم المحول إليه: ${RESTAURANT_TRANSFER_PHONE}`;
      if (walletSenderNumber.trim()) {
        paymentLabel += `\n• رقم المحفظة المحول منها: ${walletSenderNumber.trim()}`;
      }
      if (walletRefCode.trim()) {
        paymentLabel += `\n• رقم العملية / المرجع: ${walletRefCode.trim()}`;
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
    pStatus: 'paid' | 'pending' | 'cash_on_delivery',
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

  const handleOpenCardGateway = () => {
    if (!validateForm()) return;
    setIsPaymentGatewayOpen(true);
  };

  const handlePaymentGatewaySuccess = (paymentDetails: PaymentDetails) => {
    setElectronicPaymentResult(paymentDetails);
    setIsPaymentGatewayOpen(false);
    if (submitLockRef.current) return;
    submitLockRef.current = true;

    try {
      const orderRecord = buildOrderRecord(
        `فيزا إلكترونية (${paymentDetails.bankName || 'البنك المعتمد'})`,
        'paid',
        paymentDetails
      );
      setActiveOrderId(orderRecord.id);
      setLiveOrderStatus('preparing');
      setIsOrderReceived(false);
      saveOrderToHistory(orderRecord);
    } catch (e) {
      console.error('Error saving paid order record:', e);
    }

    try {
      window.open(createWhatsAppOrderUrl(paymentDetails), '_blank');
    } catch {}

    setStep('tracking');
    onOrderCompleted();
  };

  const handleConfirmOrder = () => {
    if (submitLockRef.current || isSubmitting) return;
    if (!validateForm()) return;

    if (paymentMethod === 'card' && !electronicPaymentResult) {
      setIsPaymentGatewayOpen(true);
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);

    try {
      let paymentLabel =
        orderType === 'pickup' ? 'الدفع نقداً عند الاستلام من المطعم' : 'الدفع نقداً عند الاستلام';
      let pStatus: 'paid' | 'pending' | 'cash_on_delivery' = 'cash_on_delivery';

      if (paymentMethod === 'wallet') {
        const wObj = WALLET_PROVIDERS.find((w) => w.id === selectedWallet);
        paymentLabel = `تحويل محفظة إلكترونية (${wObj?.name || 'كاش'})`;
        pStatus = 'paid';
      } else if (paymentMethod === 'card') {
        paymentLabel = `فيزا إلكترونية (${electronicPaymentResult?.bankName || 'البنك المعتمد'})`;
        pStatus = 'paid';
      }

      const details: PaymentDetails | undefined =
        electronicPaymentResult ||
        (paymentMethod === 'wallet'
          ? {
              type: 'wallet',
              status: 'paid',
              walletProvider: selectedWallet,
              walletSenderNumber: walletSenderNumber.trim() || undefined,
              walletReceiverNumber: RESTAURANT_TRANSFER_PHONE,
              transactionId: walletRefCode.trim() || `WAL-${Date.now().toString().slice(-6)}`,
              paidAt: new Date().toISOString(),
            }
          : undefined);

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
            className="relative z-10 w-full max-w-[510px] bg-[#161616] text-white rounded-t-[28px] sm:rounded-[28px] max-h-[94vh] flex flex-col overflow-hidden shadow-2xl border border-white/10"
            dir="rtl"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-white/[0.08] bg-[#101010] z-10">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#991B1B]/25 border border-red-500/30 flex items-center justify-center text-red-400">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base sm:text-lg font-bold text-white">
                      {step === 'checkout' ? 'تأكيد واعتماد الطلب' : 'تتبع حالة طلبك مباشرة'}
                    </h2>
                    <span className="text-[10px] bg-[#202020] text-red-300 font-bold px-2 py-0.5 rounded-md border border-red-500/30">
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
                className="w-8 h-8 rounded-xl bg-[#202020] hover:bg-[#991B1B] flex items-center justify-center text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
              {step === 'checkout' ? (
                <>
                  {/* Delivery vs Pickup Switch */}
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#101010] border border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => onOrderTypeChange('delivery')}
                      className={`h-10 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        orderType === 'delivery'
                          ? 'bg-[#991B1B] text-white shadow'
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
                          ? 'bg-[#991B1B] text-white shadow'
                          : 'text-[#BDBDBD] hover:text-white'
                      }`}
                    >
                      <Store className="w-4 h-4" />
                      <span>استلام من المطعم (مجاناً)</span>
                    </button>
                  </div>

                  {/* Order Summary */}
                  <div className="bg-[#202020] p-4 rounded-2xl border border-white/[0.08]">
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
                            <span className="w-5 h-5 rounded-md bg-[#141414] border border-white/10 text-white text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums">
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
                        className={`w-full px-4 py-3 bg-[#202020] border rounded-xl text-sm font-semibold text-white placeholder:text-[#737373] focus:outline-none transition-all ${
                          errors.customerName
                            ? 'border-red-500'
                            : 'border-white/10 focus:border-red-500'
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
                        className={`w-full px-4 py-3 bg-[#202020] border rounded-xl text-sm font-bold text-white placeholder:text-[#737373] focus:outline-none transition-all text-right ${
                          errors.phone
                            ? 'border-red-500'
                            : 'border-white/10 focus:border-red-500'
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
                        className={`w-full px-4 py-3 bg-[#202020] border rounded-xl text-sm font-semibold text-white placeholder:text-[#737373] focus:outline-none transition-all resize-none ${
                          errors.address
                            ? 'border-red-500'
                            : 'border-white/10 focus:border-red-500'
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
                          className="px-3 py-2.5 bg-[#202020] border border-white/10 rounded-xl text-xs font-semibold text-white placeholder:text-[#737373] focus:outline-none focus:border-red-500"
                        />
                        <input
                          type="text"
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="ملاحظات (مثلاً: بدون بصل)"
                          className="px-3 py-2.5 bg-[#202020] border border-white/10 rounded-xl text-xs font-semibold text-white placeholder:text-[#737373] focus:outline-none focus:border-red-500"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 bg-[#202020] border border-red-500/30 rounded-2xl p-4">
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
                        className="w-full px-3 py-2.5 bg-[#141414] border border-white/10 rounded-xl text-xs font-semibold text-white placeholder:text-[#737373] focus:outline-none focus:border-red-500"
                      />
                    </div>
                  )}

                  {/* Payment Method */}
                  <div className="space-y-3 pt-1">
                    <label className="text-xs font-bold text-[#E5E5E5] flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Banknote className="w-3.5 h-3.5 text-red-400" />
                        <span>طريقة الدفع</span>
                      </div>
                      <span className="text-[10px] text-[#8C8C8C]">اختر الطريقة الأنسب لك</span>
                    </label>

                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('cash')}
                        className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                          paymentMethod === 'cash'
                            ? 'border-red-500 bg-[#261214] text-white'
                            : 'border-white/10 bg-[#202020] text-[#BDBDBD] hover:text-white'
                        }`}
                      >
                        <Banknote className="w-4 h-4" />
                        <span>{orderType === 'pickup' ? 'كاش بالفرع' : 'كاش استلام'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPaymentMethod('wallet')}
                        className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                          paymentMethod === 'wallet'
                            ? 'border-red-500 bg-[#261214] text-white'
                            : 'border-white/10 bg-[#202020] text-[#BDBDBD] hover:text-white'
                        }`}
                      >
                        <Smartphone className="w-4 h-4" />
                        <span>محفظة كاش</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPaymentMethod('card')}
                        className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                          paymentMethod === 'card'
                            ? 'border-red-500 bg-[#261214] text-white'
                            : 'border-white/10 bg-[#202020] text-[#BDBDBD] hover:text-white'
                        }`}
                      >
                        <CreditCard className="w-4 h-4" />
                        <span>فيزا وبنوك</span>
                      </button>
                    </div>

                    {paymentMethod === 'wallet' && (
                      <div className="p-4 bg-[#202020] border border-white/10 rounded-2xl text-xs space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-white">اختر المحفظة الإلكترونية:</span>
                          <span className="text-[10px] text-emerald-300 font-bold bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-500/30">
                            تحويل معتمد
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                          {WALLET_PROVIDERS.map((w) => (
                            <button
                              type="button"
                              key={w.id}
                              onClick={() => setSelectedWallet(w.id)}
                              className={`p-2 rounded-xl border text-right transition-all cursor-pointer flex flex-col justify-between ${
                                selectedWallet === w.id
                                  ? 'border-red-500 bg-[#991B1B] text-white'
                                  : 'border-white/10 bg-[#141414] text-[#E5E5E5] hover:border-white/20'
                              }`}
                            >
                              <span className="font-bold text-[11px] leading-tight">{w.name}</span>
                              <span className="text-[9px] font-mono mt-0.5 opacity-80">
                                {w.shortName}
                              </span>
                            </button>
                          ))}
                        </div>

                        {(() => {
                          const currentWallet =
                            WALLET_PROVIDERS.find((w) => w.id === selectedWallet) ||
                            WALLET_PROVIDERS[0];
                          return (
                            <div className="p-3 bg-[#141414] rounded-xl border border-white/10 space-y-2.5">
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-[11px] text-[#BDBDBD]">
                                  رقم المحفظة لاستلام التحويل:
                                </span>
                                <button
                                  type="button"
                                  onClick={copyTransferNumber}
                                  className="flex items-center gap-1 text-[11px] bg-[#202020] hover:bg-[#991B1B] text-white font-bold px-2.5 py-1 rounded-lg border border-white/10 cursor-pointer transition-colors"
                                >
                                  <Copy className="w-3 h-3" />
                                  <span>{copiedNumber ? 'تم النسخ!' : 'نسخ الرقم'}</span>
                                </button>
                              </div>

                              <div
                                className="text-lg font-bold text-white tracking-widest text-center bg-[#202020] py-2 rounded-xl border border-white/10 select-all font-mono"
                                dir="ltr"
                              >
                                {RESTAURANT_TRANSFER_PHONE}
                              </div>

                              <p className="text-[11px] text-[#BDBDBD] leading-relaxed">
                                {currentWallet.instruction}
                              </p>

                              {currentWallet.ussd && (
                                <div className="flex items-center justify-between p-2 bg-[#202020] rounded-xl border border-dashed border-white/15 text-[11px]">
                                  <span className="text-[#BDBDBD] font-semibold">كود الاتصال:</span>
                                  <a
                                    href={`tel:${encodeURIComponent(
                                      currentWallet.ussd.replace('{amount}', grandTotal.toString())
                                    )}`}
                                    className="font-mono font-bold text-red-300 bg-red-950/60 px-2 py-0.5 rounded-md"
                                    dir="ltr"
                                  >
                                    {currentWallet.ussd.replace('{amount}', grandTotal.toString())}
                                  </a>
                                </div>
                              )}

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-white/[0.08]">
                                <div>
                                  <label className="text-[10.5px] font-semibold text-[#BDBDBD] mb-1 block">
                                    رقم المحفظة المحول منها:
                                  </label>
                                  <input
                                    type="tel"
                                    placeholder="010XXXXXXXX"
                                    value={walletSenderNumber}
                                    onChange={(e) => setWalletSenderNumber(e.target.value)}
                                    className="w-full px-3 py-1.5 bg-[#202020] border border-white/10 rounded-lg text-xs font-mono text-white"
                                    dir="ltr"
                                  />
                                </div>

                                <div>
                                  <label className="text-[10.5px] font-semibold text-[#BDBDBD] mb-1 block">
                                    رقم العملية / المرجع:
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="مثال: 98452174"
                                    value={walletRefCode}
                                    onChange={(e) => setWalletRefCode(e.target.value)}
                                    className="w-full px-3 py-1.5 bg-[#202020] border border-white/10 rounded-lg text-xs font-mono text-white"
                                    dir="ltr"
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {paymentMethod === 'card' && (
                      <div className="p-4 bg-[#202020] border border-white/10 rounded-2xl text-xs space-y-3">
                        {electronicPaymentResult ? (
                          <div className="p-3 bg-emerald-950/60 border border-emerald-500/40 rounded-xl text-emerald-200 space-y-1">
                            <div className="flex items-center gap-2 font-bold text-xs">
                              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                              <span>تم الدفع وتفويض البطاقة بنجاح!</span>
                            </div>
                            <p className="text-[11px]">
                              البنك: {electronicPaymentResult.bankName} · المرجع:{' '}
                              <span className="font-mono">{electronicPaymentResult.transactionId}</span>
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            <p className="text-xs text-[#BDBDBD] leading-relaxed">
                              ادفع بأمان ببطاقة الفيزا أو ماستر كارد أو ميزة الصادرة من جميع البنوك المصرية.
                            </p>
                            <button
                              type="button"
                              onClick={handleOpenCardGateway}
                              className="w-full py-3 px-4 rounded-xl bg-[#991B1B] hover:bg-[#B91C1C] text-white font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
                            >
                              <CreditCard className="w-4 h-4" />
                              <span>فتح بوابة الدفع الإلكتروني ({grandTotal} ج.م)</span>
                            </button>
                          </div>
                        )}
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
                        <div className="w-16 h-16 rounded-2xl bg-[#202020] text-red-400 border border-white/10 flex items-center justify-center mx-auto">
                          <ShoppingBag className="w-8 h-8" />
                        </div>
                        <div>
                          <h3 className="text-base font-bold text-white mb-1">
                            لا توجد طلبات جارية حالياً
                          </h3>
                          <p className="text-xs text-[#BDBDBD] max-w-xs mx-auto leading-relaxed">
                            اختر وجبتك المفضلة من قائمة الطعام، وستظهر هنا متابعة حالة طلبك لحظة بلحظة.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={onClose}
                          className="bg-[#991B1B] hover:bg-[#B91C1C] text-white text-xs font-bold px-6 py-2.5 rounded-xl cursor-pointer"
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

                  const stageMeta: Record<
                    LiveOrderStage,
                    { title: string; subtitle: string; barClass: string }
                  > = {
                    preparing: {
                      title: 'جاري التحضير',
                      subtitle: 'طلبك الآن داخل مطبخ السلطان محمود ويتم طهيه طازجاً',
                      barClass: 'bg-gradient-to-l from-amber-400 to-amber-500',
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
                      <div className="bg-[#202020] p-4 rounded-2xl border border-white/[0.08] space-y-3.5">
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

                        <div className="w-full h-3 bg-[#101010] rounded-full overflow-hidden p-0.5 border border-white/10">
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
                                    ? 'bg-[#261214] border-red-500/60 text-white'
                                    : 'bg-[#141414] border-white/[0.06] text-[#737373]'
                                }`}
                              >
                                <div
                                  className={`w-7 h-7 rounded-full flex items-center justify-center ${
                                    isCompleted
                                      ? 'bg-emerald-600 text-white'
                                      : isCurrent
                                      ? 'bg-[#DC2626] text-white'
                                      : 'bg-[#202020] text-[#737373]'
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

                      {displayItems && displayItems.length > 0 && (
                        <div className="bg-[#202020] p-3.5 rounded-2xl border border-white/[0.08] text-xs">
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
            <div className="p-5 border-t border-white/[0.08] bg-[#101010]">
              {step === 'checkout' ? (
                paymentMethod === 'card' && !electronicPaymentResult ? (
                  <button
                    type="button"
                    onClick={handleOpenCardGateway}
                    className="w-full h-12 rounded-xl bg-[#991B1B] hover:bg-[#B91C1C] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <CreditCard className="w-5 h-5" />
                    <span>المتابعة إلى بوابة الدفع ({grandTotal} ج.م)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleConfirmOrder}
                    disabled={isSubmitting}
                    className="w-full h-12 rounded-xl bg-[#991B1B] hover:bg-[#B91C1C] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <ShieldCheck className="w-5 h-5" />
                    <span>
                      {isSubmitting
                        ? 'جاري تسجيل الطلب...'
                        : `تأكيد واعتماد الطلب (${grandTotal} ج.م)`}
                    </span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full h-12 rounded-xl bg-[#202020] hover:bg-[#2A2A2A] border border-white/10 text-white font-bold text-sm cursor-pointer transition-colors"
                >
                  العودة لقائمة الطعام
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}

      {isPaymentGatewayOpen && (
        <PaymentGatewayModal
          isOpen={isPaymentGatewayOpen}
          amount={grandTotal}
          orderNumber={orderNumber}
          customerName={customerName}
          customerPhone={phone}
          onClose={() => setIsPaymentGatewayOpen(false)}
          onSuccess={handlePaymentGatewaySuccess}
        />
      )}
    </AnimatePresence>
  );
}
