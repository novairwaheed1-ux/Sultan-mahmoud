import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Lock,
  Shield,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle,
  ArrowRight,
  KeyRound,
  ChevronDown,
  ChevronUp,
  Home,
} from 'lucide-react';
import {
  getAdminAuthStatus,
  claimInitialAdminPassword,
  verifyAdminPassword,
  verifyAdminWithGoogleToken,
} from '../utils/adminAuth';
import { auth, googleProvider, signInWithPopup, fbSignOut } from '../lib/firebase';
import { ADMIN_EMAIL } from '../data/storeDefaults';

interface AdminAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  embeddedMode?: boolean;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  embeddedMode = false,
}) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showPasscodeForm, setShowPasscodeForm] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [passcodeUnavailable, setPasscodeUnavailable] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setIsCheckingStatus(true);
    setErrorMessage('');
    setPassword('');
    setConfirmPassword('');
    getAdminAuthStatus()
      .then((status) => {
        if (active) {
          setNeedsSetup(status.needsSetup);
          setPasscodeUnavailable(status.source === 'google_required');
        }
      })
      .finally(() => {
        if (active) setIsCheckingStatus(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleGoogleAdminLogin = async () => {
    setErrorMessage('');
    setIsGoogleLoading(true);

    try {
      const current = auth.currentUser;
      let targetUser = current;

      if (!targetUser || !targetUser.email || targetUser.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
        if (targetUser) {
          await fbSignOut(auth).catch(() => {});
        }
        const cred = await signInWithPopup(auth, googleProvider);
        targetUser = cred.user;
      }

      if (!targetUser) {
        setIsGoogleLoading(false);
        setErrorMessage('تعذر إتمام تسجيل الدخول بحساب Google.');
        return;
      }

      if (!targetUser.email || targetUser.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
        await fbSignOut(auth).catch(() => {});
        setIsGoogleLoading(false);
        setErrorMessage('هذا الحساب غير مصرح له بالدخول إلى لوحة الإدارة.');
        return;
      }

      const idToken = await targetUser.getIdToken(true);
      const res = await verifyAdminWithGoogleToken(idToken);
      if (res.ok) {
        setIsSuccess(true);
        setTimeout(() => {
          setIsGoogleLoading(false);
          setIsSuccess(false);
          onSuccess();
        }, 350);
      } else {
        setIsGoogleLoading(false);
        setErrorMessage(res.error || 'تعذر التحقق من صلاحيات الإدارة عبر الخادم.');
      }
    } catch (err: any) {
      setIsGoogleLoading(false);
      if (err?.code === 'auth/popup-closed-by-user') {
        setErrorMessage('تم إغلاق نافذة تسجيل الدخول قبل إتمام التحقق.');
      } else {
        setErrorMessage('تعذر الاتصال بخدمة Google، يرجى المحاولة مرة أخرى.');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setErrorMessage('يرجى إدخال كلمة المرور أولاً');
      return;
    }

    if (needsSetup) {
      if (password.trim().length < 8) {
        setErrorMessage('يجب أن تتكون كلمة مرور الإدارة من 8 أحرف على الأقل');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage('كلمتا المرور غير متطابقتين');
        return;
      }
    }

    setIsLoading(true);
    setErrorMessage('');

    try {
      const result = needsSetup
        ? await claimInitialAdminPassword(password.trim())
        : await verifyAdminPassword(password.trim());

      if (result.ok) {
        setIsSuccess(true);
        setTimeout(() => {
          setIsLoading(false);
          setIsSuccess(false);
          setPassword('');
          setConfirmPassword('');
          onSuccess();
        }, 400);
      } else {
        setIsLoading(false);
        if ('needsSetup' in result && result.needsSetup) {
          setNeedsSetup(true);
        }
        setErrorMessage(result.error || 'تعذر التحقق من كلمة المرور');
      }
    } catch {
      setIsLoading(false);
      setErrorMessage('حدث خطأ أثناء الاتصال بالخادم، يرجى المحاولة ثانية');
    }
  };

  const cardBody = (
    <motion.div
      initial={{ opacity: 0, scale: 0.96, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, y: 12 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="relative w-full max-w-md bg-[#16171B] border border-white/[0.1] rounded-3xl p-6 sm:p-7 shadow-[0_28px_70px_rgba(0,0,0,0.75)] text-white overflow-hidden"
    >
      <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-[#D92B2B] to-transparent" />

      <div className="flex flex-col items-center text-center mb-6">
        <div className="w-14 h-14 rounded-2xl bg-[#D92B2B]/15 border border-red-500/35 flex items-center justify-center text-red-400 mb-3">
          {needsSetup && showPasscodeForm ? (
            <KeyRound className="w-7 h-7 stroke-[2]" />
          ) : (
            <Shield className="w-7 h-7 stroke-[2]" />
          )}
        </div>
        <h2
          className="text-xl font-bold text-white tracking-tight"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          بوابة إدارة مطعم السلطان محمود
        </h2>
        <p className="text-xs text-[#BDBDBD] mt-1.5 max-w-xs leading-relaxed">
          الدخول مخصص لإدارة المطعم عبر حساب Google المصرح به أو رمز المرور المشفر على الخادم.
        </p>
      </div>

      {/* Primary Official Google Admin Login */}
      <div className="space-y-3">
        <button
          type="button"
          onClick={handleGoogleAdminLogin}
          disabled={isGoogleLoading || isLoading || isSuccess}
          className="w-full bg-white hover:bg-neutral-100 text-[#111111] font-bold py-3.5 px-4 rounded-xl transition-all active:scale-[0.99] cursor-pointer flex items-center justify-center gap-3 text-sm shadow-md disabled:opacity-60"
        >
          {isGoogleLoading ? (
            <div className="w-5 h-5 border-2 border-[#111111] border-t-transparent rounded-full animate-spin" />
          ) : isSuccess ? (
            <>
              <CheckCircle className="w-5 h-5 text-emerald-600" />
              <span>تم التوثيق بنجاح...</span>
            </>
          ) : (
            <>
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>الدخول بحساب Google للإدارة</span>
            </>
          )}
        </button>

        {/* Secondary Passcode Toggle */}
        <button
          type="button"
          onClick={() => setShowPasscodeForm((prev) => !prev)}
          className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#23252C] hover:bg-[#2C2E36] border border-white/[0.08] text-xs font-semibold text-[#BDBDBD] hover:text-white transition-colors cursor-pointer"
        >
          <span>أو الدخول برمز مرور الإدارة</span>
          {showPasscodeForm ? (
            <ChevronUp className="w-4 h-4 text-[#BDBDBD]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#BDBDBD]" />
          )}
        </button>
      </div>

      {/* Collapsible Passcode Form */}
      {showPasscodeForm && (
        <div className="mt-4 pt-4 border-t border-white/[0.08]">
          {isCheckingStatus ? (
            <div className="py-5 flex flex-col items-center justify-center gap-2.5 text-[#BDBDBD] text-xs">
              <div className="w-5 h-5 border-2 border-[#D92B2B] border-t-transparent rounded-full animate-spin" />
              <span>جاري التحقق من الخادم...</span>
            </div>
          ) : passcodeUnavailable ? (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xs leading-relaxed">
              الدخول برمز المرور غير مفعل حالياً على هذه البيئة السحابية. يرجى تسجيل الدخول بحساب Google للإدارة أعلاه أو ضبط متغير <code className="font-mono text-white">ADMIN_PASSCODE</code> في إعدادات Cloudflare Secrets.
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5 mr-1">
                  {needsSetup ? 'إنشاء كلمة مرور الإدارة (لأول مرة)' : 'كلمة مرور الإدارة'}
                </label>
                <div className="relative flex items-center">
                  <div className="absolute right-3 text-[#8E8E8E] pointer-events-none">
                    <Lock className="w-4 h-4 text-red-400" />
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMessage) setErrorMessage('');
                    }}
                    placeholder={needsSetup ? '8 أحرف أو أرقام على الأقل...' : 'أدخل كلمة مرور الإدارة...'}
                    className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] focus:ring-2 focus:ring-red-500/20 text-white placeholder-[#707070] rounded-xl pr-10 pl-11 py-3 text-sm transition-all outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute left-3 text-[#8E8E8E] hover:text-white transition-colors cursor-pointer p-1"
                    title={showPassword ? 'إخفاء' : 'إظهار'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {needsSetup && (
                <div>
                  <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5 mr-1">
                    تأكيد كلمة المرور
                  </label>
                  <div className="relative flex items-center">
                    <div className="absolute right-3 text-[#8E8E8E] pointer-events-none">
                      <Lock className="w-4 h-4 text-red-400" />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (errorMessage) setErrorMessage('');
                      }}
                      placeholder="أعد كتابة كلمة المرور..."
                      className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] focus:ring-2 focus:ring-red-500/20 text-white placeholder-[#707070] rounded-xl pr-10 pl-4 py-3 text-sm transition-all outline-none"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading || isSuccess}
                className="w-full bg-[#D92B2B] hover:bg-[#EF4444] text-white font-extrabold py-3 px-4 rounded-xl transition-all active:scale-[0.99] cursor-pointer flex items-center justify-center gap-2 text-sm disabled:opacity-60"
              >
                {isLoading ? (
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <span>{needsSetup ? 'حفظ والدخول للإدارة' : 'تحقق والدخول'}</span>
                    <ArrowRight className="w-4 h-4 rotate-180" />
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      )}

      {errorMessage && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-4 flex items-center gap-2 p-3 rounded-xl bg-red-500/15 border border-red-500/35 text-red-200 text-xs font-medium"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
          <span>{errorMessage}</span>
        </motion.div>
      )}

      <div className="mt-5 pt-4 border-t border-white/[0.06] flex items-center justify-between gap-2">
        <span className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1.5">
          <CheckCircle className="w-3.5 h-3.5" />
          حماية وتشفير AES-256-GCM
        </span>
        <button
          type="button"
          onClick={onClose}
          className="px-3.5 py-2 bg-[#23252C] hover:bg-[#2C2E36] border border-white/[0.08] text-[#BDBDBD] hover:text-white rounded-xl font-semibold text-xs transition-colors cursor-pointer flex items-center gap-1.5"
        >
          <Home className="w-3.5 h-3.5" />
          <span>{embeddedMode ? 'العودة للمتجر' : 'إلغاء'}</span>
        </button>
      </div>
    </motion.div>
  );

  if (embeddedMode) {
    return (
      <div
        className="min-h-screen bg-[#111113] flex items-center justify-center p-4"
        dir="rtl"
      >
        {cardBody}
      </div>
    );
  }

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
        dir="rtl"
      >
        {cardBody}
      </div>
    </AnimatePresence>
  );
};
