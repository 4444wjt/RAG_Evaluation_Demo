import archive from './editorial-cases.json';

type DocumentSource = { title: string; url: string; effectiveDate: string };
type Candidate = { article: number; text: string; url?: string; evidence?: string | string[] };
export type EditorialCase = {
  id: string;
  label: string;
  context: string;
  date: string;
  claim: string;
  oldArticle: number | null;
  oldText: string;
  sourcePage: number | null;
  sourcePages?: number[];
  candidates: Candidate[];
  availability: 'available' | 'incomplete';
  missingReason?: string;
  candidateBasis?: string;
  archivedRange?: string;
  locatorCandidates?: Candidate[];
  locatorNote?: string;
};
type EditorialArchive = {
  title: string;
  sources: { old: DocumentSource; new: DocumentSource; decision: { title: string; url: string } };
  cases: EditorialCase[];
};
export const dossier = archive as EditorialArchive;
export const decisionLabels = { revise: '修改', keep: '保留', pending: '待核' } as const;
export type Draft = { decision: keyof typeof decisionLabels | ''; basis: string; note: string; revisedClaim: string };
export type Review = Draft & { reviewedAt: string };
export type Entry = { raw: string | null; review?: Review; temporary?: boolean; warning?: string };

export function hasEvidence(item: EditorialCase) {
  const sourced = [dossier.sources.old, dossier.sources.new].every(source => source.title && source.url && source.effectiveDate);
  return item.availability === 'available' && sourced && item.oldArticle !== null && Boolean(item.oldText.trim())
    && item.candidates.some(candidate => candidate.text.trim());
}

export function statusOf(item: EditorialCase, review?: Review) {
  if (!hasEvidence(item) || review?.decision === 'pending') return '待核';
  if (review?.decision === 'keep') return '已保留';
  if (review?.decision === 'revise') return '已修改';
  return '未复核';
}

export function startingDraft(item: EditorialCase, review?: Review): Draft {
  if (review) return { decision: review.decision, basis: review.basis, note: review.note, revisedClaim: review.revisedClaim };
  return { decision: hasEvidence(item) ? '' : 'pending', basis: '', note: '', revisedClaim: '' };
}

export function articleLink(url: string, text: string, page?: number | null) {
  if (page) return url.split('#')[0] + '#page=' + page;
  // A short exact phrase avoids spacing differences after the article number in the official HTML.
  const phrase = text.replace(/^第[〇零一二三四五六七八九十百千万\d]+条\s*/u, '').split(/[。！？]/u)[0].trim();
  return phrase ? url.split('#')[0] + '#:~:text=' + encodeURIComponent(phrase).replace(/-/g, '%2D') : url;
}

export function sourceOptions(item: EditorialCase) {
  const old = dossier.sources.old;
  const current = dossier.sources.new;
  const options = [];
  if (item.oldArticle !== null && item.oldText.trim()) {
    options.push({ key: 'old', version: 'old', article: item.oldArticle, ...old, text: item.oldText, provenance: '旧版原引', locatorRank: null,
      pages: item.sourcePages ?? (item.sourcePage ? [item.sourcePage] : []),
      locatorUrl: articleLink(old.url, item.oldText, item.sourcePage) });
  }
  const program = item.locatorCandidates ?? [];
  const archiveProvenance = item.candidateBasis ? '修改决定核定' : '归档条文';
  const seen = new Set<number>();
  for (const candidate of [...item.candidates, ...program]) {
    if (seen.has(candidate.article) || !candidate.text.trim()) continue;
    seen.add(candidate.article);
    const rankIndex = program.findIndex(hit => hit.article === candidate.article);
    const provenance = item.candidates.includes(candidate) ? archiveProvenance : '仅程序候选';
    options.push({ key: 'new:' + candidate.article, version: 'new', article: candidate.article, ...current, text: candidate.text,
      provenance, locatorRank: rankIndex < 0 ? null : rankIndex + 1,
      pages: [], locatorUrl: candidate.url || articleLink(current.url, candidate.text) });
  }
  return options;
}

export function problemWith(item: EditorialCase, draft: Draft): string | undefined {
  if (!draft.decision) return '请选择本条的编辑决定。';
  if (draft.decision !== 'pending') {
    if (!hasEvidence(item)) return '本条缺少可核对的出处，请保留为待核。';
    if (!sourceOptions(item).some(option => option.key === draft.basis)) return '请选择作出本次决定所依据的条文。';
  }
  if (draft.decision === 'revise') {
    if (!draft.revisedClaim.trim()) return '请填写修订后的稿件陈述。';
    if (draft.revisedClaim.trim() === item.claim.trim()) return '修订文字与原稿相同。请写入实际改动，或选择保留。';
  } else if (!draft.note.trim()) {
    return draft.decision === 'pending' ? '请在复核意见中写明需要补核什么。' : '请在复核意见中写明保留原稿的理由。';
  }
}

export function storageKey(item: EditorialCase) {
  return 'veriscope.editorial.v1.' + item.id;
}

function sourceBinding(item: EditorialCase) {
  // A decision on an earlier quote or version must not silently apply to a different one after an archive update.
  return JSON.stringify([dossier.sources, item.date, item.context, item.claim, item.oldArticle, item.oldText,
    item.sourcePage, item.sourcePages, item.candidates, item.availability, item.locatorCandidates]);
}

export function serializeReview(item: EditorialCase, review: Review) {
  return JSON.stringify({ sourceBinding: sourceBinding(item), review });
}

export function readEntry(item: EditorialCase): Entry {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(storageKey(item));
  } catch {
    return { raw, warning: '浏览器无法读取本地记录。可在本页复核后导出。' };
  }
  if (raw === null) return { raw };
  try {
    const saved = JSON.parse(raw);
    const review = saved?.review;
    if (saved.sourceBinding !== sourceBinding(item)) return { raw, warning: '来源版本或条目已经变化，请按当前归档重新复核。' };
    if (review && Object.hasOwn(decisionLabels, review.decision) && typeof review.basis === 'string' &&
        typeof review.note === 'string' && typeof review.revisedClaim === 'string' &&
        typeof review.reviewedAt === 'string' && Number.isFinite(Date.parse(review.reviewedAt)) && !problemWith(item, review)) {
      return { raw, review };
    }
  } catch { /* Report the unreadable entry and keep other decisions available. */ }
  return { raw, warning: '本条的本地记录无法恢复，请核对原文后重新保存。' };
}

export function reviewReport(entries: Record<string, Entry>) {
  return {
    schemaVersion: 'editorial-review/v1', title: dossier.title, exportedAt: new Date().toISOString(),
    sources: dossier.sources,
    cases: dossier.cases.map(item => {
      const entry = entries[item.id];
      const review = entry?.review;
      const source = review?.basis ? sourceOptions(item).find(option => option.key === review.basis) : null;
      return { ...item, status: statusOf(item, review), review: review ? {
        decision: review.decision, note: review.note, revisedClaim: review.revisedClaim || null,
        reviewedAt: review.reviewedAt, source: source ?? null, storage: entry.temporary ? 'session' : 'browser',
      } : null };
    }),
  };
}
