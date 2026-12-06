import archive from '../../fixtures/bim-v2/archive.json';
import caseSummary from '../../fixtures/bim-v2/case-summary.json';
import documentChecks from '../../fixtures/bim-v2/document-checks.json';
import lookback from '../../fixtures/bim-v2/lookback.json';
import modelChanges from '../../fixtures/bim-v2/model-changes.json';
import score from '../../fixtures/bim-v2/score.json';
import evidenceUrl from '../../fixtures/bim-v2/07-door-evidence.tgz?url&no-inline';
import scoreCsvUrl from '../../fixtures/bim-v2/score.csv?url&no-inline';

// Every figure on the page is read from the K1 output files above (byte-identical copies).
// This module only formats them; it never re-scores or recomputes a result.
export { archive, caseSummary, documentChecks, lookback, modelChanges, score, evidenceUrl, scoreCsvUrl };

export type Arm = 'v1' | 'v2';
export type Outcome = 'caught' | 'cleared' | 'review' | 'missed' | 'false-alarm';
export type StepRecord = { step: number; line_start: number; line_end: number; record_sha256: string; text: string };
export type BlindItem = (typeof score.items)[number];

export const adoptedArm: Arm = score.adopt === 'v1' ? 'v1' : 'v2';
export const otherArm: Arm = adoptedArm === 'v2' ? 'v1' : 'v2';
export const armLabel: Record<Arm, string> = { v1: '旧方法', v2: '新方法' };

/** Where one statement lands for one method, given the sealed answer. Display only. */
export function outcomeOf(truth: string, prediction: string): Outcome {
  if (prediction === 'review') return 'review';
  if (truth === 'wrong') return prediction === 'wrong' ? 'caught' : 'missed';
  return prediction === 'correct' ? 'cleared' : 'false-alarm';
}

export const predictionText: Record<string, string> = { wrong: '判为有错', correct: '判为正确', review: '转人工复核' };

/** Totals of true answers, taken from the scorer's own breakdown. */
export function truthTotals(arm: Arm) {
  const table = score.summary[arm].truth_by_prediction;
  const sum = (row: Record<string, number>) => Object.values(row).reduce((total, value) => total + value, 0);
  return { wrong: sum(table.wrong), correct: sum(table.correct) };
}

const categoryText: Record<string, string> = {
  '常规mm': '常规写法',
  m: '以米为单位',
  cm: '以厘米为单位',
  '中文数字': '中文数字',
  '同义词(通行净宽/门洞宽)': '同义说法',
  '千分位': '带千分位逗号',
  '全角数字': '全角数字',
  'stale(旧值)': '沿用旧值',
  'stale+换单位': '旧值换了单位',
  'unit-error': '单位写错',
  'decimal-shift': '小数点错位',
  'wrong-value-same-magnitude': '数字写错',
  'misattribution(张冠李戴)': '张冠李戴',
  'width-definition-confusion(净宽/洞口宽混淆)': '净宽与洞口宽混淆',
};
export const categoryLabel = (category: string) => categoryText[category] ?? category;

export const fieldLabel: Record<string, string> = { width_mm: '门洞宽', clear_width_mm: '净宽', overall_width_mm: '总宽' };
export const versionLabel: Record<string, string> = { before: '旧版', after: '新版', old: '旧版', new: '新版' };

/** "1150.000" -> "1150"; keeps the recorded value, only drops trailing zeros. */
export function mm(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === '') return '未记录';
  return String(Number(value));
}

export function megabytes(bytes: number) {
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export function beijingTime(iso: string) {
  const date = new Date(iso.replace(/(\.\d{3})\d+/, '$1'));
  return new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
}

export const fileName = (path: string) => path.split('/').pop() ?? path;
