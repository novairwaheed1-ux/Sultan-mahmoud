/**
 * Smart Arabic Search Engine with Dialect Normalization, Prefix Stripping & Food Synonyms
 * Ensures searches like "فرخة" <-> "فراخ" <-> "دجاج" find every chicken item reliably.
 */

export function normalizeArabic(text: string): string {
  if (!text) return '';
  return text
    .toLowerCase()
    .trim()
    // Normalize Arabic/Persian digits to Western digits
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    // Remove Arabic tashkeel & tatweel
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    // Normalize Alefs
    .replace(/[أإآٱ]/g, 'ا')
    // Normalize Yaa & Alef Maqsoura
    .replace(/[ى]/g, 'ي')
    // Normalize Taa Marbouta to Haa
    .replace(/[ة]/g, 'ه')
    // Normalize Persian/Urdu keyboard variants
    .replace(/گ/g, 'ك')
    .replace(/چ/g, 'ج')
    .replace(/پ/g, 'ب')
    .replace(/ژ/g, 'ز')
    .replace(/ڤ/g, 'ف')
    // Replace punctuation with spaces
    .replace(/[-_.,!?:;'"`~()[\]{}/\\+]/g, ' ')
    .replace(/\s+/g, ' ');
}

function stripArabicPrefix(word: string): string {
  if (!word) return '';
  const prefixes = ['وال', 'بال', 'كال', 'فال', 'لل', 'ال'];
  for (const prefix of prefixes) {
    if (word.startsWith(prefix) && word.length - prefix.length >= 3) {
      return word.slice(prefix.length);
    }
  }
  return word;
}

function expandTokenForms(token: string): string[] {
  const forms = new Set<string>([token]);
  const stripped = stripArabicPrefix(token);
  if (stripped) forms.add(stripped);

  // Singular/plural ending cleanup (ه / ا / ي)
  for (const f of Array.from(forms)) {
    if (f.length >= 4 && /[اهي]$/.test(f)) {
      forms.add(f.slice(0, -1));
    }
  }
  return Array.from(forms);
}

// Bidirectional equivalent terms
const SYNONYM_GROUPS: string[][] = [
  ['فراخ', 'فرخه', 'فرخة', 'فراخا', 'دجاج', 'دجاجه', 'تشيكن', 'شيكن', 'فروج', 'chicken'],
  ['شاورما', 'شاورمه', 'شورما', 'شورمه', 'shawarma', 'shawerma'],
  ['بروستد', 'فرايد', 'مقرمش', 'مقرمشه', 'broasted', 'fried'],
  ['كرسبي', 'كريسبي', 'كرسبى', 'ستربس', 'استربس', 'crispy', 'strips'],
  ['زنجر', 'زنغر', 'زنقر', 'zinger'],
  ['مشوي', 'مشويه', 'مشويات', 'مشاوي', 'شوايه', 'شواية', 'فحم', 'grill', 'grilled'],
  ['كريب', 'كرب', 'كريبس', 'crepe'],
  ['برجر', 'برغر', 'برقر', 'بورجر', 'burger'],
  ['كفتة', 'كفته', 'كفتات', 'kofta'],
  ['كباب', 'كبابجى', 'kebab'],
  ['فتة', 'فته', 'fatta'],
  ['فطيرة', 'فطيره', 'فطير', 'feteera'],
  ['فتيلة', 'فتيله', 'قنابل', 'كيزر', 'fateela'],
  ['فاهيتا', 'فاهيته', 'فهيتا', 'فهيته', 'fajita'],
  ['مكسيكانو', 'مكسيكي', 'مكسيكى', 'mexicano', 'mexican'],
  ['شيش', 'طاووق', 'طاوق', 'shish', 'tawook'],
  ['بانيه', 'بانية', 'سكالوب', 'اسكالوب', 'pane', 'escalope'],
  ['لحم', 'لحمه', 'لحمة', 'بلدي', 'ضاني', 'بتلو', 'beef', 'meat'],
  ['بطاطس', 'بطاطا', 'فرايز', 'fries', 'potato'],
  ['تومية', 'توميه', 'ثومية', 'ثوميه', 'tomia', 'garlic'],
  ['مخلل', 'مخللات', 'طرشي', 'pickles'],
  ['كوكاكولا', 'كولا', 'بيبسي', 'مشروب', 'مشروبات', 'عصير', 'cola', 'drink'],
  ['مياه', 'ميه', 'معدنية', 'water'],
  ['سوري', 'سورية', 'سوريه', 'شامي', 'شاميه', 'syrian'],
];

// Query-only broader poultry expansion (searching chicken/فراخ/فرخة also surfaces fried/grilled poultry specialties)
const QUERY_BROAD_POULTRY_TERMS = [
  'فراخ',
  'فرخه',
  'دجاج',
  'تشيكن',
  'شيكن',
  'chicken',
];
const POULTRY_SPECIALTY_TARGETS = [
  'زنجر',
  'شيش',
  'طاووق',
  'كرسبي',
  'كريسبي',
  'استربس',
  'سكالوب',
  'بانيه',
  'بروستد',
  'شاورما',
];

const NORMALIZED_GROUPS = SYNONYM_GROUPS.map((group) =>
  group.map((term) => stripArabicPrefix(normalizeArabic(term)))
);

const NORMALIZED_BROAD_POULTRY_SET = new Set(
  QUERY_BROAD_POULTRY_TERMS.map((t) => stripArabicPrefix(normalizeArabic(t)))
);
const NORMALIZED_SPECIALTY_TARGETS = POULTRY_SPECIALTY_TARGETS.map((t) =>
  stripArabicPrefix(normalizeArabic(t))
);

function levenshteinDistance(a: string, b: string): number {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const matrix: number[][] = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

function getTokenMatchScore(qTokenRaw: string, targetWordsRaw: string[]): number {
  const qToken = stripArabicPrefix(qTokenRaw);
  const qForms = expandTokenForms(qToken);

  let bestScore = 0;

  for (const rawTWord of targetWordsRaw) {
    const tWord = stripArabicPrefix(rawTWord);

    // 1. Exact word match
    if (tWord === qToken || rawTWord === qTokenRaw) {
      bestScore = Math.max(bestScore, 100);
      continue;
    }

    // 2. Prefix / substring match (requires >= 2 chars)
    if (qToken.length >= 2 && (tWord.includes(qToken) || (tWord.length >= 3 && qToken.includes(tWord)))) {
      bestScore = Math.max(bestScore, 85);
      continue;
    }

    // 3. Root / ending stem match
    const tForms = expandTokenForms(tWord);
    if (
      qForms.some(
        (qf) =>
          qf.length >= 3 &&
          tForms.some((tf) => tf.length >= 3 && (tf === qf || tf.startsWith(qf) || qf.startsWith(tf)))
      )
    ) {
      bestScore = Math.max(bestScore, 75);
      continue;
    }

    // 4. Bidirectional synonym group match (e.g., فرخة <-> فراخ <-> دجاج)
    for (const group of NORMALIZED_GROUPS) {
      const qInGroup = group.some((g) => g === qToken || qForms.includes(g));
      if (!qInGroup) continue;
      const tInGroup = group.some((g) => g === tWord || tWord.includes(g) || tForms.includes(g));
      if (tInGroup) {
        bestScore = Math.max(bestScore, 70);
      }
    }

    // 5. Query-only poultry expansion (searching فراخ / فرخة also discovers زنجر / شيش طاووق / سكالوب etc.)
    if (NORMALIZED_BROAD_POULTRY_SET.has(qToken) || qForms.some((qf) => NORMALIZED_BROAD_POULTRY_SET.has(qf))) {
      // Exclude explicit red meat dishes from poultry fallback expansion handled at item-level,
      // simply detect poultry specialty word here with moderate weight:
      const isSpecialty = NORMALIZED_SPECIALTY_TARGETS.some(
        (sp) => tWord === sp || tWord.includes(sp)
      );
      if (isSpecialty) {
        bestScore = Math.max(bestScore, 45);
      }
    }

    // 6. Controlled typo tolerance (prevents noisy unrelated matches on short Arabic words)
    if (qToken.length >= 4 && Math.abs(qToken.length - tWord.length) <= 2) {
      const maxAllowed = qToken.length <= 6 ? 1 : 2;
      if (levenshteinDistance(qToken, tWord) <= maxAllowed) {
        bestScore = Math.max(bestScore, 35);
      }
    }
  }

  return bestScore;
}

export function getArabicSearchScore(
  query: string,
  itemName: string,
  itemDescription = '',
  categoryText = ''
): number {
  const rawQuery = (query || '').trim();
  if (!rawQuery) return 1;

  const normQuery = normalizeArabic(rawQuery);
  const queryTokens = normQuery.split(/\s+/).filter(Boolean);
  if (queryTokens.length === 0) return 1;

  const normName = normalizeArabic(itemName);
  const normDesc = normalizeArabic(itemDescription);
  const normCat = normalizeArabic(categoryText);

  const nameWords = normName.split(/\s+/).filter(Boolean);
  const allWords = `${normName} ${normDesc} ${normCat}`.split(/\s+/).filter(Boolean);

  // Guard: if user searches specifically for chicken/فراخ/فرخة and a dish is explicitly beef/hotdog only (e.g. "كفتة لحم", "شاورما لحم") without chicken words, don't force-match via "شاورما" unless chicken is in it
  const isPoultryQuery = queryTokens.some((qt) =>
    NORMALIZED_BROAD_POULTRY_SET.has(stripArabicPrefix(qt))
  );
  if (
    isPoultryQuery &&
    (normName.includes('لحم') || normName.includes('هوت دوج') || normName.includes('بطاطس')) &&
    !normName.includes('فراخ') &&
    !normName.includes('فرخه') &&
    !normDesc.includes('دجاج') &&
    !normDesc.includes('فراخ')
  ) {
    return 0;
  }

  let totalScore = 0;

  if (normName.includes(normQuery)) {
    totalScore += 200;
  } else if (`${normName} ${normDesc} ${normCat}`.includes(normQuery)) {
    totalScore += 120;
  }

  for (const qToken of queryTokens) {
    const nameMatch = getTokenMatchScore(qToken, nameWords);
    if (nameMatch > 0) {
      totalScore += nameMatch * 2;
      continue;
    }

    const fullMatch = getTokenMatchScore(qToken, allWords);
    if (fullMatch === 0) {
      return 0;
    }
    totalScore += fullMatch;
  }

  return totalScore;
}

export function matchesArabicSearch(query: string, targetText: string): boolean {
  if (!query || !query.trim()) return true;
  if (!targetText) return false;
  return getArabicSearchScore(query, targetText) > 0;
}
