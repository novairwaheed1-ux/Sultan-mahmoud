import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Loader2,
  X,
  ShieldCheck,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Clock,
  ExternalLink,
  Phone,
} from 'lucide-react';
import {
  auth,
  googleProvider,
  signInWithPopup,
  fbSignOut,
  db,
} from '../lib/firebase';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { getStoredOrders, getUserOrderStats, syncUserOrdersFromCloud } from '../utils/orderStorage';
import { fetchUserSavedPhone } from '../lib/dbService';
import type { OrderRecord } from '../types';
import {
  encryptSensitiveObject,
  maskEmail,
  maskPhone,
} from '../utils/cryptoService';

export interface UserProfile {
  uid?: string;
  name: string;
  email: string;
  phone?: string;
  avatar?: string;
  provider?: 'google';
  isLoggedIn: boolean;
  rememberMe?: boolean;
}

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserProfile | null;
  onLoginSuccess: (user: UserProfile) => void;
  onLogout: () => void;
  mandatory?: boolean;
}

export default function LoginModal({
  isOpen,
  onClose,
  currentUser,
  onLoginSuccess,
  onLogout,
  mandatory = false,
}: LoginModalProps) {
  const isLocked = Boolean(mandatory && !currentUser?.isLoggedIn);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [profilePhone, setProfilePhone] = useState('');
  const [isSavingPhone, setIsSavingPhone] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setOrders(getStoredOrders());
      setErrorMessage('');
      setSuccessMessage('');
      setProfilePhone(currentUser?.phone || '');

      if (currentUser?.isLoggedIn && currentUser.uid) {
        syncUserOrdersFromCloud(currentUser.uid, currentUser.email)
          .then((cloudOrders) => {
            setOrders(cloudOrders);
          })
          .catch(() => {});

        if (!currentUser.phone) {
          fetchUserSavedPhone(currentUser.uid)
            .then((savedPhone) => {
              if (savedPhone) setProfilePhone(savedPhone);
            })
            .catch(() => {});
        }
      }
    }
  }, [isOpen, currentUser?.isLoggedIn, currentUser?.uid, currentUser?.email, currentUser?.phone]);

  const stats = getUserOrderStats(orders);

  const completeGoogleLogin = async (profile: UserProfile, uid: string) => {
    let hydratedPhone = profile.phone;
    try {
      const userDocRef = doc(db, 'users', uid);
      const encryptedProfile = await encryptSensitiveObject(
        {
          uid,
          name: profile.name,
          email: profile.email,
          avatar: profile.avatar || null,
        },
        `user:${uid}`
      );
      await setDoc(
        userDocRef,
        {
          uid,
          name: (profile.name || '').split(/\s+/)[0] || 'عميل',
          email: maskEmail(profile.email),
          provider: 'google',
          isEncrypted: Boolean(encryptedProfile),
          encryptionAlg: 'AES-256-GCM',
          encryptedProfileEnvelope: encryptedProfile || null,
          lastLogin: serverTimestamp(),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      const savedPhone = await fetchUserSavedPhone(uid);
      if (savedPhone) hydratedPhone = savedPhone;
      await syncUserOrdersFromCloud(uid, profile.email);
    } catch (e) {
      console.warn('Firestore user profile sync notice:', e);
    }

    onLoginSuccess({ ...profile, phone: hydratedPhone });
    setIsLoading(false);
  };

  // Official Google OAuth Sign-In ONLY via Firebase Auth
  const handleGoogleSignIn = async () => {
    if (isLoading) return;
    setErrorMessage('');
    setSuccessMessage('');
    setIsLoading(true);

    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;

      const displayName =
        user.displayName && !user.displayName.includes('@')
          ? user.displayName
          : user.email
          ? user.email.split('@')[0]
          : 'عميل Google';

      const profile: UserProfile = {
        uid: user.uid,
        name: displayName,
        email: user.email || '',
        avatar: user.photoURL || undefined,
        provider: 'google',
        isLoggedIn: true,
        rememberMe: true,
      };

      await completeGoogleLogin(profile, user.uid);
      setSuccessMessage(`مرحباً بك يا ${displayName}! تم تسجيل الدخول بحساب Google بنجاح.`);
    } catch (err: any) {
      setIsLoading(false);
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorMessage('تم إغلاق نافذة Google الرسمية قبل إتمام تسجيل الدخول.');
      } else if (code === 'auth/popup-blocked') {
        setErrorMessage(
          'قام المتصفح بحظر النافذة المنبثقة. يرجى السماح بالنوافذ المنبثقة (Popups) لهذا الموقع والمحاولة مرة أخرى.'
        );
      } else if (code === 'auth/unauthorized-domain') {
        setErrorMessage(
          'هذا النطاق غير مضاف في النطاقات المصرح بها داخل Firebase Console (Authentication ← Settings ← Authorized domains).'
        );
      } else {
        setErrorMessage(
          'تعذر فتح صفحة Google الرسمية حالياً. يرجى السماح بالنوافذ المنبثقة والمحاولة مرة أخرى.'
        );
      }
    }
  };

  const handleSaveProfilePhone = async () => {
    const normalized = profilePhone
      .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
      .replace(/[\s\-().+]/g, '')
      .trim();

    let finalPhone = normalized;
    if (finalPhone.startsWith('0020')) {
      finalPhone = '0' + finalPhone.slice(4);
    } else if (finalPhone.startsWith('20') && finalPhone.length >= 12) {
      finalPhone = '0' + finalPhone.slice(2);
    } else if (/^1[0125][0-9]{8}$/.test(finalPhone)) {
      finalPhone = '0' + finalPhone;
    }

    if (!finalPhone || !/^[0-9]{8,15}$/.test(finalPhone)) {
      setErrorMessage('يرجى إدخال رقم موبايل صحيح (من 8 إلى 15 رقماً).');
      return;
    }

    setErrorMessage('');
    setIsSavingPhone(true);
    try {
      setProfilePhone(finalPhone);
      if (currentUser?.uid) {
        const encryptedPhone = await encryptSensitiveObject(
          { phone: finalPhone },
          `user:${currentUser.uid}`
        );
        await setDoc(
          doc(db, 'users', currentUser.uid),
          {
            phone: maskPhone(finalPhone),
            encryptedPhoneEnvelope: encryptedPhone || null,
            encryptionAlg: 'AES-256-GCM',
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
        onLoginSuccess({ ...currentUser, phone: finalPhone });
      }
      setSuccessMessage('تم حفظ وتشفير رقم الموبايل في قاعدة البيانات بنجاح وسيتم تعبئته تلقائياً عند الطلب.');
    } catch {
      setErrorMessage('تعذر حفظ رقم الموبايل في قاعدة البيانات، يرجى المحاولة مرة أخرى.');
    } finally {
      setIsSavingPhone(false);
    }
  };

  const handleLogoutClick = async () => {
    try {
      await fbSignOut(auth);
    } catch {}
    onLogout();
    setSuccessMessage('تم تسجيل الخروج بنجاح.');
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="login-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[400] flex items-end sm:items-center justify-center p-0 sm:p-4"
          dir="rtl"
        >
          <div
            onClick={isLocked ? undefined : onClose}
            className={`fixed inset-0 bg-black/75 backdrop-blur-xs ${
              isLocked ? 'cursor-default' : 'cursor-pointer'
            }`}
          />

          <motion.div
            key="login-modal-card"
            initial={{ opacity: 0, scale: 0.96, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 24 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className="relative w-full max-w-md bg-[#16171B] text-white rounded-t-[28px] sm:rounded-[28px] shadow-2xl overflow-hidden z-10 border border-white/10 max-h-[92vh] flex flex-col"
          >
            {/* Header */}
            <div className="relative bg-[#111113] text-white pt-6 pb-6 px-6 border-b border-white/[0.08] overflow-hidden">
              {!isLocked && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="إغلاق"
                  className="absolute top-5 left-5 w-9 h-9 rounded-xl bg-[#23252C] border border-white/15 hover:bg-[#D92B2B] hover:border-[#D92B2B] flex items-center justify-center text-white transition-colors cursor-pointer z-20"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              <div className="relative z-10 text-right">
                <span className="text-[11px] font-bold text-red-400">
                  مطعم السلطان محمود السوري
                </span>
                <h2
                  className="text-xl sm:text-2xl font-bold text-white tracking-tight mt-0.5"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {currentUser?.isLoggedIn ? 'حسابي وطلباتي' : 'تسجيل الدخول'}
                </h2>
                <p className="text-xs text-[#BDBDBD] mt-1">
                  {currentUser?.isLoggedIn
                    ? `مرحباً بك، ${currentUser.name}`
                    : isLocked
                    ? 'يرجى تسجيل الدخول بحساب Google الرسمي أولاً للمتابعة'
                    : 'تسجيل الدخول الرسمي بحساب Google'}
                </p>
              </div>
            </div>

            {/* Body */}
            <div className="p-6 overflow-y-auto flex-1 space-y-4 no-scrollbar">
              {errorMessage && (
                <div className="p-3 bg-red-950/60 border border-red-500/40 text-red-200 text-xs font-semibold rounded-xl flex items-start gap-2 leading-relaxed">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {successMessage && (
                <div className="p-3 bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs font-semibold rounded-xl flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
                  <span>{successMessage}</span>
                </div>
              )}

              {currentUser?.isLoggedIn ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-[#23252C] border border-white/[0.08] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {currentUser.avatar ? (
                        <img
                          referrerPolicy="no-referrer"
                          src={currentUser.avatar}
                          alt={currentUser.name}
                          className="w-12 h-12 rounded-full border-2 border-[#D92B2B] object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-[#D92B2B] text-white flex items-center justify-center font-bold text-lg border-2 border-red-400/60 shrink-0">
                          {currentUser.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="text-right min-w-0">
                        <div className="font-bold text-white text-sm truncate">
                          {currentUser.name}
                        </div>
                        {currentUser.email && (
                          <div className="text-xs text-[#BDBDBD] font-mono truncate" dir="ltr">
                            {currentUser.email}
                          </div>
                        )}
                        <span className="text-[10px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold px-2 py-0.5 rounded-md inline-block mt-1">
                          موثق رسمياً عبر Google
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleLogoutClick}
                      className="px-3 py-2 rounded-xl bg-[#16171B] hover:bg-[#D92B2B] border border-red-500/35 text-red-300 hover:text-white font-bold text-xs flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>خروج</span>
                    </button>
                  </div>

                  <div className="p-4 rounded-2xl bg-[#23252C] border border-white/[0.08] space-y-2.5">
                    <label className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-red-400" />
                      <span>رقم الموبايل للتوصيل السريع</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="tel"
                        dir="ltr"
                        value={profilePhone}
                        onChange={(e) => {
                          const norm = e.target.value
                            .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
                            .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
                          setProfilePhone(norm);
                          if (errorMessage) setErrorMessage('');
                        }}
                        placeholder="01XXXXXXXXX"
                        className="flex-1 px-3 py-2 bg-[#16171B] border border-white/10 rounded-xl text-xs font-bold text-white placeholder:text-[#737373] focus:outline-none focus:border-[#D92B2B] text-right"
                      />
                      <button
                        type="button"
                        disabled={isSavingPhone}
                        onClick={handleSaveProfilePhone}
                        className="px-4 py-2 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-white text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {isSavingPhone ? 'جاري الحفظ...' : 'حفظ'}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-center">
                    <div className="p-3.5 bg-[#23252C] border border-white/[0.08] rounded-2xl">
                      <div className="text-xl font-bold text-white tabular-nums">
                        {stats.totalOrders}
                      </div>
                      <div className="text-[11px] text-[#BDBDBD] font-medium">إجمالي الطلبات</div>
                    </div>
                    <div className="p-3.5 bg-[#23252C] border border-white/[0.08] rounded-2xl">
                      <div className="text-xl font-bold text-red-400 tabular-nums">
                        {stats.totalSpent} <span className="text-xs">ج.م</span>
                      </div>
                      <div className="text-[11px] text-[#BDBDBD] font-medium">إجمالي المشتريات</div>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold text-white mb-2 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-red-400" />
                      <span>سجل طلباتك السابقة ({orders.length}):</span>
                    </h4>

                    {orders.length === 0 ? (
                      <div className="p-6 text-center bg-[#23252C] rounded-2xl border border-white/[0.08] text-[#8C8C8C] text-xs">
                        لا توجد طلبات مسجلة حتى الآن.
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-56 overflow-y-auto no-scrollbar">
                        {orders.map((ord) => (
                          <div
                            key={ord.id}
                            className="p-3 bg-[#23252C] border border-white/[0.08] rounded-2xl text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between font-bold">
                              <span className="text-white">
                                طلب {String(ord.orderNumber).replace(/^#?SULTAN-/i, '')}
                              </span>
                              <span className="text-red-400 tabular-nums">{ord.grandTotal} ج.م</span>
                            </div>
                            <div className="text-[11px] text-[#BDBDBD] flex items-center justify-between">
                              <span>{ord.formattedDate}</span>
                              <span className="text-emerald-400 font-semibold">{ord.paymentMethod}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-xs sm:text-sm text-[#BDBDBD] leading-relaxed text-right">
                    سجّل دخولك عبر صفحة Google الرسمية لحفظ رقم هاتفك ومفضلتك ومتابعة طلباتك وإضافة تقييماتك.
                  </p>

                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={handleGoogleSignIn}
                    className="w-full py-4 px-4 rounded-2xl bg-[#23252C] hover:bg-[#2C2E36] border border-white/15 hover:border-red-500/60 text-white font-bold text-sm transition-all flex items-center justify-between shadow-lg active:scale-[0.99] cursor-pointer disabled:opacity-60"
                  >
                    <div className="flex items-center gap-3">
                      {isLoading ? (
                        <Loader2 className="w-5 h-5 animate-spin text-red-400 shrink-0" />
                      ) : (
                        <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="#4285F4"
                            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.24 0-5.99-2.19-6.97-5.13H1.04v3.14C3.05 21.18 7.21 24 12 24Z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.03 14.04c-.25-.74-.39-1.54-.39-2.36 0-.82.14-1.62.39-2.36V6.18H1.04C.38 7.5 0 8.99 0 10.68c0 1.69.38 3.18 1.04 4.5l3.99-3.14Z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 4.75c1.79 0 3.4.62 4.67 1.82l3.5-3.5C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.82 1.04 6.82l3.99 3.14c.98-2.94 3.73-5.21 6.97-5.21Z"
                          />
                        </svg>
                      )}
                      <span>المتابعة بحساب Google الرسمي</span>
                    </div>
                    <ExternalLink className="w-4 h-4 text-[#8C8C8C] shrink-0" />
                  </button>

                  <div className="p-3.5 rounded-2xl bg-[#23252C] border border-white/[0.08] space-y-1 text-[11.5px] text-[#BDBDBD] leading-relaxed">
                    <div className="flex items-center gap-1.5 font-bold text-white">
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>مصادقة رسمية آمنة عبر Google</span>
                    </div>
                    <p>
                      يفتح هذا الزر صفحة Google الرسمية مباشرة لاختيار حسابك، ولا يطّلع الموقع أو يخزن كلمة المرور الخاصة بك إطلاقاً.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
