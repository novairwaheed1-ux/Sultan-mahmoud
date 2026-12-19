import React from 'react';
import { motion } from 'motion/react';
import { Phone, MapPin, Clock, MessageCircle } from 'lucide-react';
import type { SiteSettings } from '../types';

interface ContactFooterSectionProps {
  settings: SiteSettings;
  onScrollToSection: (id: string) => void;
}

export default function ContactFooterSection({
  settings,
  onScrollToSection,
}: ContactFooterSectionProps) {
  const whatsappUrl = `https://wa.me/${settings.whatsappPhone.replace(/\D/g, '')}`;

  return (
    <>
      {/* Contact Us Section */}
      <motion.section
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 'some' }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        id="contact-section"
        className="w-full bg-[#16171B] border-t border-white/[0.08] py-12"
        dir="rtl"
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="mb-7">
            <span className="text-xs font-semibold text-red-400">خدمة الطلبات والاستفسارات</span>
            <h2
              className="text-xl sm:text-2xl font-bold text-white mt-0.5"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              تواصل معنا
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              whileHover={{ y: -3 }}
              transition={{ duration: 0.3, delay: 0.04 }}
              className="bg-[#1B1C20] border border-white/[0.08] hover:border-white/15 rounded-2xl p-5 flex items-start gap-3.5 transition-colors group"
            >
              <div className="w-10 h-10 rounded-xl bg-[#D92B2B]/15 border border-red-500/30 flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110">
                <MapPin className="w-5 h-5 text-red-400" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">موقع المطعم</h3>
                <p className="text-xs sm:text-sm text-[#BDBDBD] mt-1 leading-relaxed">
                  {settings.address}
                </p>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              whileHover={{ y: -3 }}
              transition={{ duration: 0.3, delay: 0.09 }}
              className="bg-[#1B1C20] border border-white/[0.08] hover:border-white/15 rounded-2xl p-5 flex items-start gap-3.5 transition-colors group"
            >
              <div className="w-10 h-10 rounded-xl bg-[#D92B2B]/15 border border-red-500/30 flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110">
                <Clock className="w-5 h-5 text-red-400" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">ساعات العمل</h3>
                <p className="text-xs sm:text-sm text-[#BDBDBD] mt-1 leading-relaxed">
                  {settings.workingHours}
                </p>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              whileHover={{ y: -3 }}
              transition={{ duration: 0.3, delay: 0.14 }}
              className="bg-[#1B1C20] border border-white/[0.08] hover:border-white/15 rounded-2xl p-5 flex flex-col justify-between gap-3 transition-colors group"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-[#D92B2B]/15 border border-red-500/30 flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110">
                  <Phone className="w-5 h-5 text-red-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">أرقام الهاتف والواتساب</h3>
                  <div className="flex flex-wrap gap-3 mt-1 text-sm font-bold text-white tabular-nums" dir="ltr">
                    <a
                      href={`tel:${settings.contactPhone}`}
                      className="hover:text-red-300 transition-colors"
                    >
                      {settings.contactPhone}
                    </a>
                    {settings.secondaryPhone && (
                      <a
                        href={`tel:${settings.secondaryPhone}`}
                        className="hover:text-red-300 transition-colors"
                      >
                        {settings.secondaryPhone}
                      </a>
                    )}
                  </div>
                </div>
              </div>

              <motion.a
                whileTap={{ scale: 0.97 }}
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-10 rounded-xl bg-[#25D366]/15 hover:bg-[#25D366]/25 border border-[#25D366]/40 text-[#4ADE80] text-xs font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>تواصل مباشرة عبر واتساب</span>
              </motion.a>
            </motion.div>
          </div>
        </div>
      </motion.section>

      {/* Footer */}
      <footer
        className="w-full bg-[#0B0C0E] border-t border-white/[0.08] pt-10 pb-24 sm:pb-10"
        dir="rtl"
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pb-8 border-b border-white/[0.06]">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl overflow-hidden border border-[#D92B2B]/40 bg-[#1B1C20] shrink-0 shadow">
                  <img
                    src="/assets/aistudio/932873399_122260757570286646_1428221399778995486_n_8b8fc586.jpg"
                    alt="شعار مطعم السلطان محمود السوري"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <span
                    className="block text-base font-bold text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    مطعم السلطان محمود السوري
                  </span>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-[#BDBDBD] leading-relaxed">
                {settings.footerAbout}
              </p>
            </div>

            <div className="space-y-2.5">
              <h4 className="text-sm font-bold text-white">روابط سريعة</h4>
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs sm:text-sm text-[#BDBDBD]">
                <button
                  type="button"
                  onClick={() => onScrollToSection('hero-section')}
                  className="hover:text-white cursor-pointer"
                >
                  الرئيسية
                </button>
                <button
                  type="button"
                  onClick={() => onScrollToSection('categories-section')}
                  className="hover:text-white cursor-pointer"
                >
                  الأقسام
                </button>
                <button
                  type="button"
                  onClick={() => onScrollToSection('products-section')}
                  className="hover:text-white cursor-pointer"
                >
                  قائمة الطعام
                </button>
                <button
                  type="button"
                  onClick={() => onScrollToSection('customer-reviews')}
                  className="hover:text-white cursor-pointer"
                >
                  آراء العملاء
                </button>
                <button
                  type="button"
                  onClick={() => onScrollToSection('contact-section')}
                  className="hover:text-white cursor-pointer"
                >
                  تواصل معنا
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              <h4 className="text-sm font-bold text-white">العنوان والطلب السريع</h4>
              <p className="text-xs sm:text-sm text-[#BDBDBD]">{settings.address}</p>
              <p className="text-xs sm:text-sm text-[#BDBDBD]" dir="ltr">
                {settings.contactPhone}
                {settings.secondaryPhone ? ` · ${settings.secondaryPhone}` : ''}
              </p>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#8C8C8C]">
            <span>
              © {new Date().getFullYear()} مطعم السلطان محمود السوري. جميع الحقوق محفوظة.
            </span>
            <span>ديروط - ميدان أبو جيل - أسيوط</span>
          </div>
        </div>
      </footer>
    </>
  );
}
