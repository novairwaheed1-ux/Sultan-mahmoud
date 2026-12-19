import React from 'react';
import { motion } from 'motion/react';
import { Flame, Award, Truck, ShieldCheck } from 'lucide-react';
import { WHY_CHOOSE_US_ITEMS } from '../data/storeDefaults';

const ICON_MAP: Record<string, React.ReactNode> = {
  fresh: <Flame className="w-5 h-5 text-red-400" />,
  'syrian-chef': <Award className="w-5 h-5 text-red-400" />,
  'fast-delivery': <Truck className="w-5 h-5 text-red-400" />,
  'secure-pay': <ShieldCheck className="w-5 h-5 text-red-400" />,
};

export default function WhyChooseUsSection() {
  return (
    <motion.section
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      id="why-choose-us-section"
      className="w-full bg-[#111113] border-t border-white/[0.06] py-12"
      dir="rtl"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        <div className="mb-7">
          <span className="text-xs font-semibold text-red-400">جودة تستحق ثقتكم</span>
          <h2
            className="text-xl sm:text-2xl font-bold text-white mt-0.5"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            لماذا مطعم السلطان محمود؟
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {WHY_CHOOSE_US_ITEMS.map((item, idx) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              whileHover={{ y: -4 }}
              transition={{
                duration: 0.3,
                delay: idx * 0.06,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="bg-[#1B1C20] hover:bg-[#23252C] border border-white/[0.08] hover:border-red-500/35 rounded-2xl p-5 space-y-3 transition-colors group"
            >
              <div className="w-10 h-10 rounded-xl bg-[#23252C] border border-red-500/25 flex items-center justify-center transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3">
                {ICON_MAP[item.id] || <Award className="w-5 h-5 text-red-400" />}
              </div>
              <h3 className="text-base font-bold text-white">{item.title}</h3>
              <p className="text-xs sm:text-sm text-[#BDBDBD] leading-relaxed">
                {item.description}
              </p>
            </motion.div>
          ))}
        </div>
      </div>
    </motion.section>
  );
}
