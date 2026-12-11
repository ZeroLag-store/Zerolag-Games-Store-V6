/**
 * ZeroLag High-Quality Product Search & Normalization Engine
 * Fast in-memory filtering with Arabic/English normalization, ranking, and typo tolerance.
 */

/**
 * Normalizes Arabic text by unifying character variants and stripping diacritics.
 */
export function normalizeArabic(text: string): string {
  if (!text) return '';
  return text
    // Remove Arabic diacritics (Tashkeel: Fatha, Damma, Kasra, Sukun, Shadda, etc.)
    .replace(/[\u064B-\u065F\u0670]/g, '')
    // Normalize Alef variants to bare Alef
    .replace(/[إأآا]/g, 'ا')
    // Normalize Taa Marbuta to Haa
    .replace(/ة/g, 'ه')
    // Normalize Yaa variants
    .replace(/[ىي]/g, 'ي')
    // Normalize Waw with Hamza
    .replace(/ؤ/g, 'و')
    // Normalize Yaa with Hamza
    .replace(/ئ/g, 'ي')
    // Remove Tatweel (Kashida)
    .replace(/ـ/g, '')
    .trim();
}

/**
 * Normalizes English and general text.
 */
export function normalizeText(text: string): string {
  if (!text) return '';
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Strip Latin accents
    .replace(/[\r\n\t]/g, ' ')
    .replace(/[^\w\s\u0600-\u06FF]/gi, ' ') // Keep alphanumeric and Arabic chars
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Unified normalization function supporting both English and Arabic.
 */
export function normalizeSearchString(text: string): string {
  if (!text) return '';
  const textNormalized = normalizeText(text);
  return normalizeArabic(textNormalized);
}

/**
 * Checks for a typo-tolerant fuzzy match (Levenshtein-based or subsequence with high threshold).
 */
export function fuzzyMatch(candidate: string, query: string, maxDistance = 1): boolean {
  if (!candidate || !query) return false;
  if (candidate.includes(query)) return true;

  // For very short queries, don't allow fuzzy matching to avoid noise
  if (query.length < 4) return false;

  // Subsequence check with high threshold (>80% ordered match)
  let queryIndex = 0;
  let matches = 0;
  for (let i = 0; i < candidate.length && queryIndex < query.length; i++) {
    if (candidate[i] === query[queryIndex]) {
      matches++;
      queryIndex++;
    }
  }

  if (matches / query.length >= 0.85) return true;

  // Levenshtein distance for individual words
  const cWords = candidate.split(/\s+/);
  const qWords = query.split(/\s+/);

  for (const qWord of qWords) {
    if (qWord.length < 4) continue;
    let foundCloseWord = false;
    for (const cWord of cWords) {
      if (Math.abs(cWord.length - qWord.length) <= maxDistance) {
        if (levenshteinDistance(cWord, qWord) <= maxDistance) {
          foundCloseWord = true;
          break;
        }
      }
    }
    if (!foundCloseWord) return false;
  }

  return true;
}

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

export interface SearchScoreResult<T> {
  item: T;
  score: number;
}

/**
 * Searches and scores a catalog of products against a search query.
 * Ranking Priority:
 * 1. Exact product name match (score: 100)
 * 2. Prefix match in product name (score: 80)
 * 3. Word match in product name / Arabic name (score: 60)
 * 4. Category / Platform match (score: 40)
 * 5. Description / Tags match (score: 20)
 * 6. Typo-tolerant fuzzy match (score: 10)
 */
export function searchAndRankProducts<T extends {
  name?: string;
  nameAr?: string;
  description?: string;
  category?: string;
  platform?: string;
  tags?: string[];
  edition?: string;
  publisher?: string;
  subcategory?: string;
}>(items: T[], rawQuery: string): T[] {
  const query = normalizeSearchString(rawQuery);
  if (!query) return items;

  const queryTerms = query.split(/\s+/).filter(t => t.length > 0);
  if (queryTerms.length === 0) return items;

  const scoredResults: SearchScoreResult<T>[] = [];

  for (const item of items) {
    const nameNorm = normalizeSearchString(item.name || '');
    const nameArNorm = normalizeSearchString(item.nameAr || '');
    const descNorm = normalizeSearchString(item.description || '');
    const catNorm = normalizeSearchString(item.category || '');
    const platNorm = normalizeSearchString(item.platform || '');
    const subcatNorm = normalizeSearchString(item.subcategory || '');
    const tagsNorm = (item.tags || []).map(t => normalizeSearchString(t));
    const pubNorm = normalizeSearchString(item.publisher || '');

    let totalScore = 0;
    let allTermsMatched = true;

    // Check full query exact match
    if (nameNorm === query || nameArNorm === query) {
      totalScore += 120;
    } else if (nameNorm.startsWith(query) || nameArNorm.startsWith(query)) {
      totalScore += 80;
    } else if (nameNorm.includes(query) || nameArNorm.includes(query)) {
      totalScore += 60;
    }

    // Check individual terms
    for (const term of queryTerms) {
      let termMatched = false;

      // 1. Name match
      if (nameNorm.includes(term) || nameArNorm.includes(term)) {
        totalScore += 30;
        termMatched = true;
      }
      // 2. Platform match (e.g. ps5, ps4, pc, xbox)
      else if (platNorm.includes(term)) {
        totalScore += 25;
        termMatched = true;
      }
      // 3. Category / Subcategory match
      else if (catNorm.includes(term) || subcatNorm.includes(term)) {
        totalScore += 20;
        termMatched = true;
      }
      // 4. Tags match
      else if (tagsNorm.some(t => t.includes(term))) {
        totalScore += 15;
        termMatched = true;
      }
      // 5. Publisher / Developer match
      else if (pubNorm.includes(term)) {
        totalScore += 15;
        termMatched = true;
      }
      // 6. Description match
      else if (descNorm.includes(term)) {
        totalScore += 10;
        termMatched = true;
      }
      // 7. Fuzzy typo check on name
      else if (fuzzyMatch(nameNorm, term) || fuzzyMatch(nameArNorm, term)) {
        totalScore += 8;
        termMatched = true;
      }

      if (!termMatched) {
        allTermsMatched = false;
        break;
      }
    }

    if (allTermsMatched && totalScore > 0) {
      scoredResults.push({ item, score: totalScore });
    }
  }

  // Sort descending by score
  scoredResults.sort((a, b) => b.score - a.score);

  return scoredResults.map(r => r.item);
}
