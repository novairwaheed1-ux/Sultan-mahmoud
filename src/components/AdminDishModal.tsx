import React, { useState, useRef, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Upload,
  Wand2,
  Sparkles,
  Check,
  Image as ImageIcon,
  Flame,
  Clock,
  Layers,
  Sliders,
  DollarSign,
  Percent,
} from 'lucide-react';
import type { Category, MenuItem, SizeOption } from '../types';
import { removeImageBackground, FOOD_PRESETS } from '../utils/imageFilter';
import { DEFAULT_CATEGORIES } from '../data/storeDefaults';

interface AdminDishModalProps {
  isOpen: boolean;
  dishToEdit?: MenuItem | null;
  categories?: Category[];
  onClose: () => void;
  onSave: (dish: MenuItem) => Promise<void>;
}

export const AdminDishModal: React.FC<AdminDishModalProps> = ({
  isOpen,
  dishToEdit,
  categories = DEFAULT_CATEGORIES,
  onClose,
  onSave,
}) => {
  const isEditing = Boolean(dishToEdit);
  const selectableCategories = categories.filter((c) => c.id !== 'all');

  const [name, setName] = useState(dishToEdit?.name || '');
  const [category, setCategory] = useState(
    dishToEdit?.category || selectableCategories[0]?.id || 'grilled-chicken'
  );
  const [description, setDescription] = useState(dishToEdit?.description || '');
  const [defaultPrice, setDefaultPrice] = useState<number>(dishToEdit?.defaultPrice || 100);
  const [discountPercent, setDiscountPercent] = useState<number>(
    Number(dishToEdit?.discountPercent || 0)
  );
  const [available, setAvailable] = useState<boolean>(dishToEdit?.available !== false);
  const [isFeatured, setIsFeatured] = useState<boolean>(Boolean(dishToEdit?.isFeatured));
  const [calories, setCalories] = useState<number>(dishToEdit?.calories || 450);
  const [prepTime, setPrepTime] = useState(dishToEdit?.prepTime || '15 دقيقة');
  const [image, setImage] = useState(
    dishToEdit?.image ||
      '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp'
  );

  const [sizes, setSizes] = useState<SizeOption[]>(
    dishToEdit?.sizes && dishToEdit.sizes.length > 0
      ? dishToEdit.sizes
      : [
          { id: 's', name: 'صغير', price: 80 },
          { id: 'm', name: 'وسط', price: 100 },
          { id: 'l', name: 'كبير', price: 135 },
        ]
  );

  const [rawImageSource, setRawImageSource] = useState<string | null>(null);
  const [filterTolerance, setFilterTolerance] = useState<number>(36);
  const [isFiltering, setIsFiltering] = useState(false);
  const [filterSuccess, setFilterSuccess] = useState(false);
  const [showPresetPicker, setShowPresetPicker] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setName(dishToEdit?.name || '');
    setCategory(dishToEdit?.category || selectableCategories[0]?.id || 'grilled-chicken');
    setDescription(dishToEdit?.description || '');
    const dp = dishToEdit?.defaultPrice || 100;
    setDefaultPrice(dp);
    setDiscountPercent(Number(dishToEdit?.discountPercent || 0));
    setAvailable(dishToEdit?.available !== false);
    setIsFeatured(Boolean(dishToEdit?.isFeatured));
    setCalories(dishToEdit?.calories || 450);
    setPrepTime(dishToEdit?.prepTime || '15 دقيقة');
    setImage(
      dishToEdit?.image ||
        '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp'
    );
    setSizes(
      dishToEdit?.sizes && dishToEdit.sizes.length > 0
        ? dishToEdit.sizes
        : [
            { id: 's', name: 'صغير', price: Math.round(dp * 0.8) },
            { id: 'm', name: 'وسط', price: dp },
            { id: 'l', name: 'كبير', price: Math.round(dp * 1.35) },
          ]
    );
    setRawImageSource(null);
    setFilterSuccess(false);
    setShowPresetPicker(false);
  }, [dishToEdit, isOpen]);

  if (!isOpen) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsFiltering(true);
      setFilterSuccess(false);

      const rawUrl = URL.createObjectURL(file);
      setRawImageSource(rawUrl);

      const transparentDataUrl = await removeImageBackground(file, {
        tolerance: filterTolerance,
      });

      setImage(transparentDataUrl);
      setIsFiltering(false);
      setFilterSuccess(true);
    } catch (err) {
      console.error('Error filtering uploaded image:', err);
      setIsFiltering(false);
    }
  };

  const handleApplyFilter = async () => {
    const srcToFilter = rawImageSource || image;
    if (!srcToFilter) return;

    try {
      setIsFiltering(true);
      setFilterSuccess(false);

      const transparentDataUrl = await removeImageBackground(srcToFilter, {
        tolerance: filterTolerance,
      });

      setImage(transparentDataUrl);
      setIsFiltering(false);
      setFilterSuccess(true);
    } catch (err) {
      console.error('Error re-applying transparency filter:', err);
      setIsFiltering(false);
    }
  };

  const handlePriceChange = (val: number) => {
    const newPrice = Math.max(0, val);
    setDefaultPrice(newPrice);
    if (!dishToEdit) {
      setSizes([
        { id: 's', name: 'صغير', price: Math.round(newPrice * 0.8) },
        { id: 'm', name: 'وسط', price: newPrice },
        { id: 'l', name: 'كبير', price: Math.round(newPrice * 1.35) },
      ]);
    }
  };

  const handleSizePriceChange = (idx: number, price: number) => {
    const copy = [...sizes];
    copy[idx] = { ...copy[idx], price: Math.max(0, price) };
    setSizes(copy);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setIsSaving(true);
    const dishId = dishToEdit?.id || `dish-${category}-${Date.now().toString(36)}`;

    const newDish: MenuItem = {
      id: dishId,
      name: name.trim(),
      category,
      description: description.trim() || 'صنف شهي وطازج يتم إعداده بأفضل المكونات',
      image:
        image ||
        '/assets/aistudio/create-an-ultra-realistic-premium-commercial-food_68579205.webp',
      rating: dishToEdit?.rating || 4.9,
      calories: Number(calories) || 400,
      prepTime: prepTime.trim() || '15 دقيقة',
      defaultPrice: Number(defaultPrice) || 100,
      discountPercent: (() => {
        const d = Math.max(0, Math.min(90, Math.round(Number(discountPercent) || 0)));
        return d === 1 ? 0 : d;
      })(),
      available,
      isFeatured,
      orderCount: dishToEdit?.orderCount || 0,
      sizes:
        sizes.length > 0
          ? sizes
          : [{ id: 'standard', name: 'قياسي', price: Number(defaultPrice) || 100 }],
    };

    try {
      await onSave(newDish);
      setIsSaving(false);
      onClose();
    } catch (err) {
      console.error('Failed to save dish:', err);
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[320] flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md overflow-y-auto"
      dir="rtl"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        className="relative w-full max-w-2xl bg-[#16171B] border border-white/[0.1] rounded-3xl shadow-2xl text-white overflow-hidden my-auto max-h-[92vh] flex flex-col"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08] bg-[#1B1C20] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#D92B2B]/15 text-red-400 border border-red-500/35 flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                {isEditing ? 'تعديل بيانات الصنف' : 'إضافة صنف جديد للقائمة'}
              </h2>
              <p className="text-[11px] text-[#BDBDBD]">
                {isEditing
                  ? `الصنف: ${dishToEdit?.name}`
                  : 'إدخال وجبة جديدة وتحديد الأسعار والخصم والصورة'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#23252C] hover:bg-[#2C2E36] text-[#BDBDBD] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                اسم الصنف / الوجبة *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: فرخة مشوية على الطريقة السورية"
                className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-[#707070] outline-none transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
                التصنيف *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none cursor-pointer"
              >
                {selectableCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Availability, Featured & Discount Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-2xl bg-[#1B1C20] border border-white/[0.08]">
            <label className="flex items-center justify-between gap-2 bg-[#131418] border border-white/[0.06] rounded-xl px-3 py-2.5 cursor-pointer">
              <span className="text-xs font-bold text-white">متاح للطلب</span>
              <input
                type="checkbox"
                checked={available}
                onChange={(e) => setAvailable(e.target.checked)}
                className="w-4 h-4 accent-[#D92B2B] cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-2 bg-[#131418] border border-white/[0.06] rounded-xl px-3 py-2.5 cursor-pointer">
              <span className="text-xs font-bold text-white">صنف مميز</span>
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
                className="w-4 h-4 accent-[#D92B2B] cursor-pointer"
              />
            </label>

            <div className="flex items-center justify-between gap-2 bg-[#131418] border border-white/[0.06] rounded-xl px-3 py-2">
              <span className="text-xs font-bold text-white flex items-center gap-1">
                <Percent className="w-3.5 h-3.5 text-red-400" />
                خصم %
              </span>
              <input
                type="number"
                min="0"
                max="90"
                value={discountPercent}
                onChange={(e) => setDiscountPercent(Math.max(0, Math.min(90, Number(e.target.value) || 0)))}
                onBlur={() =>
                  setDiscountPercent((prev) => {
                    const d = Math.max(0, Math.min(90, Math.round(Number(prev) || 0)));
                    return d === 1 ? 0 : d;
                  })
                }
                className="w-16 bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-lg px-2 py-1 text-xs text-white font-bold text-center outline-none"
              />
            </div>
          </div>

          {/* Image & Transparency Filter */}
          <div className="p-4 rounded-2xl bg-[#1B1C20] border border-white/[0.08] space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-red-400" />
                صورة الصنف وعزل الخلفية
              </span>
              <button
                type="button"
                onClick={() => setShowPresetPicker(!showPresetPicker)}
                className="text-[11px] text-red-400 hover:text-red-300 font-bold underline cursor-pointer"
              >
                {showPresetPicker ? 'إخفاء النماذج الجاهزة' : 'اختيار من النماذج الجاهزة'}
              </button>
            </div>

            {showPresetPicker && (
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 p-3 bg-[#111113] rounded-xl border border-white/[0.08] max-h-48 overflow-y-auto">
                {FOOD_PRESETS.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setImage(p.url);
                      setRawImageSource(null);
                      setShowPresetPicker(false);
                      setFilterSuccess(true);
                    }}
                    className={`flex flex-col items-center p-2 rounded-xl border transition-all cursor-pointer ${
                      image === p.url
                        ? 'border-[#D92B2B] bg-[#D92B2B]/15'
                        : 'border-white/[0.08] hover:border-white/[0.2] bg-[#1B1C20]'
                    }`}
                  >
                    <div className="w-11 h-11 relative flex items-center justify-center">
                      <img
                        src={p.url}
                        alt={p.name}
                        className="w-full h-full object-contain pointer-events-none"
                      />
                    </div>
                    <span className="text-[9px] text-[#BDBDBD] mt-1 line-clamp-1 text-center font-medium">
                      {p.name}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
              <div className="sm:col-span-4 flex flex-col items-center">
                <div className="w-36 h-28 rounded-2xl border-2 border-white/[0.12] relative flex items-center justify-center overflow-hidden bg-[#111113]">
                  {image ? (
                    <img
                      src={image}
                      alt="Food preview"
                      className={`w-full h-full select-none ${
                        image.includes('/dishes/drink_') || image.startsWith('data:image/png')
                          ? 'object-contain p-2 drop-shadow-[0_10px_20px_rgba(0,0,0,0.6)]'
                          : 'object-cover'
                      }`}
                    />
                  ) : (
                    <span className="text-xs text-[#707070] text-center px-2">لا توجد صورة</span>
                  )}

                  {isFiltering && (
                    <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center">
                      <div className="w-6 h-6 border-2 border-[#D92B2B] border-t-transparent rounded-full animate-spin mb-1" />
                      <span className="text-[10px] text-white font-bold">جاري المعالجة...</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="sm:col-span-8 space-y-2.5">
                <div className="flex gap-2">
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 flex items-center justify-center gap-1.5 bg-[#23252C] hover:bg-[#2C2E36] border border-white/[0.1] text-white py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-red-400" />
                    رفع صورة من جهازك
                  </button>

                  <button
                    type="button"
                    onClick={handleApplyFilter}
                    disabled={isFiltering || !image}
                    className="flex items-center justify-center gap-1.5 bg-[#D92B2B] hover:bg-[#EF4444] text-white font-extrabold py-2.5 px-4 rounded-xl text-xs transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Wand2 className="w-4 h-4" />
                    عزل الخلفية
                  </button>
                </div>

                <div className="bg-[#111113] p-2.5 rounded-xl border border-white/[0.08]">
                  <div className="flex items-center justify-between text-[11px] text-[#E0E0E0] font-bold mb-1">
                    <span className="flex items-center gap-1">
                      <Sliders className="w-3.5 h-3.5 text-red-400" />
                      حساسية العزل:
                    </span>
                    <span className="font-mono text-red-400">{filterTolerance}%</span>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="80"
                    value={filterTolerance}
                    onChange={(e) => setFilterTolerance(Number(e.target.value))}
                    className="w-full accent-[#D92B2B] cursor-pointer h-1.5 bg-[#262626] rounded-lg"
                  />
                </div>

                {filterSuccess && (
                  <div className="flex items-center gap-1.5 text-emerald-400 text-[11px] font-bold">
                    <Check className="w-3.5 h-3.5" />
                    <span>تمت تصفية الصورة بنجاح</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5">
              الوصف والمكونات
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="اكتب وصفاً جذاباً للوجبة والمكونات المرفقة..."
              className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2 text-sm text-white placeholder-[#707070] outline-none transition-all resize-none"
            />
          </div>

          {/* Price, PrepTime, Calories */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5 flex items-center gap-1">
                <DollarSign className="w-3.5 h-3.5 text-red-400" />
                السعر الأساسي (ج.م) *
              </label>
              <input
                type="number"
                min="1"
                required
                value={defaultPrice}
                onChange={(e) => handlePriceChange(Number(e.target.value))}
                className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white font-bold outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#BDBDBD]" />
                وقت التحضير
              </label>
              <input
                type="text"
                value={prepTime}
                onChange={(e) => setPrepTime(e.target.value)}
                placeholder="15 دقيقة"
                className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#E0E0E0] mb-1.5 flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 text-red-400" />
                السعرات الحرارية
              </label>
              <input
                type="number"
                min="0"
                value={calories}
                onChange={(e) => setCalories(Number(e.target.value))}
                placeholder="450"
                className="w-full bg-[#111113] border border-white/[0.1] focus:border-[#D92B2B] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
              />
            </div>
          </div>

          {/* Size Options */}
          <div className="p-3.5 rounded-2xl bg-[#1B1C20] border border-white/[0.08] space-y-2.5">
            <span className="text-xs font-bold text-[#E0E0E0] flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-red-400" />
              خيارات الأحجام وأسعارها:
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {sizes.map((s, idx) => (
                <div
                  key={s.id || idx}
                  className="bg-[#111113] p-2.5 rounded-xl border border-white/[0.08] flex items-center justify-between"
                >
                  <span className="text-xs font-bold text-[#E0E0E0]">{s.name}</span>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min="1"
                      value={s.price}
                      onChange={(e) => handleSizePriceChange(idx, Number(e.target.value))}
                      className="w-16 bg-[#1B1C20] border border-white/[0.1] focus:border-[#D92B2B] rounded-lg px-2 py-1 text-xs text-white font-bold text-center outline-none"
                    />
                    <span className="text-[10px] text-[#BDBDBD]">ج.م</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </form>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-white/[0.08] bg-[#1B1C20] flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-[#23252C] hover:bg-[#2C2E36] text-[#BDBDBD] hover:text-white font-bold text-xs transition-colors cursor-pointer"
          >
            إلغاء
          </button>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSaving}
            className="px-6 py-2.5 rounded-xl bg-[#D92B2B] hover:bg-[#EF4444] text-white font-extrabold text-xs transition-all cursor-pointer flex items-center gap-2 disabled:opacity-60"
          >
            {isSaving ? (
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>{isEditing ? 'حفظ التعديلات' : 'إضافة الصنف للقائمة'}</span>
              </>
            )}
          </button>
        </div>
      </motion.div>
    </div>
  );
};
