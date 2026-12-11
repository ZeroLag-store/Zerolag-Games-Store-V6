/**
 * High-performance, client-side normalized search and indexing engine
 * for ZeroLag Games Store.
 * Supports English & Arabic normalization, typo tolerance, category & platform boosting.
 */

export interface SearchableProduct {
  id: string;
  name: string;
  category: string;
  platform: string;
  price?: number;
  discount?: number;
  imageUrl?: string;
  stockStatus?: string;
  tags?: string[];
  genre?: string;
  subcategory?: string;
  description?: string;
  [key: string]: any;
}

export interface SearchResult {
  product: SearchableProduct;
  score: number;
  matchedField: string;
}

/**
 * Normalizes Arabic text by standardizing alef variants, yaa/alef maqsura,
 * taa marbuta, and removing Arabic diacritical marks (Tashkeel).
 */
export function normalizeArabic(text: string): string {
  if (!text) return '';
  return text
    // Remove Tashkeel (diacritics)
    .replace(/[\u064B-\u065F\u0670]/g, '')
    // Standardize Alef variations (أ, إ, آ -> ا)
    .replace(/[أإآ]/g, 'ا')
    // Standardize Taa Marbuta (ة -> ه)
    .replace(/ة/g, 'ه')
    // Standardize Alef Maqsura / Yaa (ى -> ي)
    .replace(/ى/g, 'ي')
    // Standardize Persian/Urdu kaf/gaf/keheh if present
    .replace(/ك/g, 'ك');
}

/**
 * Unified text normalizer for search tokens
 */
export function normalizeSearchString(text: string): string {
  if (!text) return '';
  const lower = text.toLowerCase().trim();
  const normalizedAr = normalizeArabic(lower);
  // Remove extraneous punctuation but keep alphanumeric and Arabic characters
  return normalizedAr
    .replace(/[^\w\s\u0600-\u06FF\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Computes Levenshtein edit distance between two strings
 */
function levenshteinDistance(a: string, b: string): number {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const matrix: number[][] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        );
      }
    }
  }

  return matrix[b.length][a.length];
}

/**
 * Index a product into safe, searchable text representation
 */
export function buildProductSearchCorpus(product: SearchableProduct): {
  normalizedName: string;
  normalizedCategory: string;
  normalizedPlatform: string;
  keywords: string[];
} {
  const normName = normalizeSearchString(product.name || '');
  const normNameAr = normalizeSearchString(product.nameAr || product.titleAr || '');
  const normCat = normalizeSearchString(product.category || '');
  const normCatAr = normalizeSearchString(product.categoryAr || '');
  const normPlat = normalizeSearchString(product.platform || '');
  const normSub = normalizeSearchString(product.subcategory || '');
  const normGenre = normalizeSearchString(product.genre || '');
  const normEdition = normalizeSearchString(product.edition || product.version || '');
  const tagsStr = (product.tags || []).map(t => normalizeSearchString(t)).join(' ');

  // Common gaming aliases & transliterations
  const aliases: string[] = [];
  const lowerName = (product.name || '').toLowerCase();
  const lowerCat = (product.category || '').toLowerCase();

  // Football & Sports
  if (lowerName.includes('fifa') || lowerName.includes('fc 24') || lowerName.includes('fc 25') || lowerName.includes('ea sports')) {
    aliases.push('فيفا', 'كرة قدم', 'fc', 'ea sports', 'كوينز', 'نقاط fc', 'اف سي');
  }
  // Open World & Action
  if (lowerName.includes('gta') || lowerName.includes('grand theft auto')) {
    aliases.push('جراند', 'قراند', 'حرامي السيارات', 'gta v', 'gta 5', 'gta 6');
  }
  if (lowerName.includes('red dead') || lowerName.includes('rdr')) {
    aliases.push('ريد ديد', 'ريد ديد ردمبشن', 'rdr2');
  }
  if (lowerName.includes('cyberpunk')) {
    aliases.push('سايبر بانك', 'سايبربانك');
  }
  if (lowerName.includes('god of war')) {
    aliases.push('جود اوف وار', 'اله الحرب', 'راجناروك', 'ragnarok');
  }
  if (lowerName.includes('spider-man') || lowerName.includes('spiderman')) {
    aliases.push('سبايدرمان', 'سبايدر مان', 'الرجل العنكبوت');
  }
  if (lowerName.includes('assassin') || lowerName.includes('creed')) {
    aliases.push('اساسنز كريد', 'عقيدة القتلة');
  }
  if (lowerName.includes('resident evil')) {
    aliases.push('ريزدنت ايفل', 'الشر المقيم');
  }

  // Shooter & Battle Royale
  if (lowerName.includes('call of duty') || lowerName.includes('cod') || lowerName.includes('warzone') || lowerName.includes('black ops')) {
    aliases.push('كود', 'كول اوف ديوتي', 'وارزون', 'بلاك اوبس');
  }
  if (lowerName.includes('pubg')) {
    aliases.push('ببجي', 'شدات', 'uc', 'شحن ببجي');
  }
  if (lowerName.includes('free fire')) {
    aliases.push('فراي فاير', 'فري فاير', 'جواهر', 'شحن فري فاير');
  }
  if (lowerName.includes('valorant')) {
    aliases.push('فالورانت', 'vp', 'نقاط فالورانت');
  }
  if (lowerName.includes('fortnite')) {
    aliases.push('فورتنايت', 'فورت نايت', 'vbucks', 'فيبوكس');
  }
  if (lowerName.includes('roblox')) {
    aliases.push('روبلوكس', 'روبوكس', 'robux');
  }
  if (lowerName.includes('minecraft')) {
    aliases.push('ماينكرافت', 'ماين كرافت');
  }

  // Souls / RPG
  if (lowerName.includes('elden ring') || lowerName.includes('souls') || lowerName.includes('bloodborne')) {
    aliases.push('الدن رينج', 'سولز', 'دارك سولز', 'بلودبورن');
  }

  // Platforms & Subscriptions
  if (lowerName.includes('playstation') || lowerName.includes('ps5') || lowerName.includes('ps4') || lowerCat.includes('playstation')) {
    aliases.push('بلايستيشن', 'سوني', 'ps plus', 'بلس', 'اشتراك بلس', 'بلايستيشن 5', 'بلايستيشن 4');
  }
  if (lowerName.includes('xbox') || lowerName.includes('game pass')) {
    aliases.push('اكس بوكس', 'جيم باس', 'قيم باس');
  }
  if (lowerName.includes('steam')) {
    aliases.push('ستيم', 'محفظة ستيم');
  }
  if (lowerName.includes('razer gold')) {
    aliases.push('رازر جولد', 'ريزر جولد');
  }

  // Hardware terms
  if (lowerCat.includes('hardware') || lowerName.includes('headset') || lowerName.includes('mouse') || lowerName.includes('keyboard') || lowerName.includes('controller')) {
    aliases.push('أجهزة', 'ملحقات', 'سماعة', 'ماوس', 'كيبورد', 'دراع', 'كنترولر', 'يد تحكم', 'اكسسوارات');
  }

  const keywords = Array.from(new Set([
    ...normName.split(' '),
    ...normNameAr.split(' '),
    ...normCat.split(' '),
    ...normCatAr.split(' '),
    ...normPlat.split(' '),
    ...normSub.split(' '),
    ...normGenre.split(' '),
    ...normEdition.split(' '),
    ...tagsStr.split(' '),
    ...aliases.map(a => normalizeSearchString(a))
  ])).filter(k => k.length > 1);

  return {
    normalizedName: normName,
    normalizedCategory: normCat,
    normalizedPlatform: normPlat,
    keywords
  };
}

/**
 * Searches a list of products with ranking, typo tolerance, and category/platform awareness.
 */
export function searchProducts(
  products: SearchableProduct[],
  rawQuery: string,
  limit: number = 8
): SearchResult[] {
  const query = normalizeSearchString(rawQuery);
  if (!query) return [];

  const queryTerms = query.split(' ').filter(t => t.length > 0);
  const scoredResults: SearchResult[] = [];

  for (const product of products) {
    if (product.isDeleted || product.isHidden) continue;

    const corpus = buildProductSearchCorpus(product);
    let totalScore = 0;
    let primaryMatchField = 'name';

    // 1. Exact match on whole product name
    if (corpus.normalizedName === query) {
      totalScore += 200;
      primaryMatchField = 'Exact Match';
    } 
    // 2. Starts with query
    else if (corpus.normalizedName.startsWith(query)) {
      totalScore += 120;
      primaryMatchField = 'Title Prefix';
    } 
    // 3. Name contains query phrase
    else if (corpus.normalizedName.includes(query)) {
      totalScore += 80;
      primaryMatchField = 'Title Match';
    }

    // 4. Token-level matching
    let allTermsMatched = true;

    for (const term of queryTerms) {
      let termScore = 0;

      // In name
      if (corpus.normalizedName.includes(term)) {
        termScore = Math.max(termScore, 40);
      }
      // In platform
      else if (corpus.normalizedPlatform.includes(term)) {
        termScore = Math.max(termScore, 30);
        primaryMatchField = 'Platform';
      }
      // In category
      else if (corpus.normalizedCategory.includes(term)) {
        termScore = Math.max(termScore, 25);
        primaryMatchField = 'Category';
      }
      // In keywords / tags / aliases
      else if (corpus.keywords.some(k => k.includes(term))) {
        termScore = Math.max(termScore, 20);
        primaryMatchField = 'Keywords';
      } 
      // Typo tolerance (only for terms with 4+ characters)
      else if (term.length >= 4) {
        let bestDistance = 999;
        for (const kw of corpus.keywords) {
          if (Math.abs(kw.length - term.length) <= 2) {
            const dist = levenshteinDistance(term, kw);
            if (dist < bestDistance) {
              bestDistance = dist;
            }
          }
        }
        if (bestDistance <= 1) {
          termScore = Math.max(termScore, 15);
          primaryMatchField = 'Approximate Match';
        } else if (bestDistance <= 2 && term.length >= 6) {
          termScore = Math.max(termScore, 10);
          primaryMatchField = 'Approximate Match';
        }
      }

      if (termScore > 0) {
        totalScore += termScore;
      } else {
        allTermsMatched = false;
      }
    }

    // Penalize if some terms didn't match at all
    if (!allTermsMatched) {
      totalScore *= 0.5;
    }

    // Slight bonus for in-stock and discounted items
    if (product.stockStatus !== 'Out of Stock') {
      totalScore += 5;
    }
    if (product.discount && product.discount > 0) {
      totalScore += 3;
    }

    if (totalScore >= 15) {
      scoredResults.push({
        product,
        score: totalScore,
        matchedField: primaryMatchField
      });
    }
  }

  // Sort descending by score
  scoredResults.sort((a, b) => b.score - a.score);

  return scoredResults.slice(0, limit);
}
