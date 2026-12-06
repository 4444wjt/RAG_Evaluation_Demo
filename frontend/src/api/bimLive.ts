export type ModelSide = 'old' | 'new';
export type BimPreset = 'd1' | 'demo';

export interface BimExample {
  label: string;
  revision?: string;
}

export interface BimCapability {
  enabled: boolean;
  defaults?: Partial<Record<ModelSide, BimExample>>;
  presets?: Partial<Record<BimPreset, { label: string; samples: Record<ModelSide, BimExample> }>>;
}

interface SourceLine {
  step: string;
  text: string;
}

export interface LiveChange {
  element: string;
  kind: string;
  dimension: string;
  before_mm: number;
  after_mm: number;
  before_source: SourceLine;
  after_source: SourceLine;
}

export interface LiveBimResult {
  changes: LiveChange[];
  inputs: Record<ModelSide, { sha256: string }>;
  board: { arch: string; cpu_model: string };
  started_at: string;
  finished_at: string;
  elapsed_seconds: number;
  unresolved?: unknown[];
  summary?: { comparable_dimensions: number; unresolved_fields: number; unpaired_old: number; unpaired_new: number };
}

type ActiveJob = { id: string; status: 'queued' | 'running' };
export type LiveJob = ActiveJob
  | { id: string; status: 'done'; result: LiveBimResult; evidenceSha: string }
  | { id: string; status: 'error'; message: string };

const base = '/api/bim/live';
const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object';
const text = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const source = (v: unknown): v is SourceLine => isRecord(v) && text(v.step) && text(v.text);
const digest = (v: unknown): v is string => typeof v === 'string' && /^[a-f\d]{64}$/i.test(v);
const sha = (v: unknown) => isRecord(v) && digest(v.sha256);
const timestamp = (v: unknown): v is string => text(v) && /(?:Z|[+-]\d\d:\d\d)$/i.test(v) && Number.isFinite(Date.parse(v));

function change(v: unknown): v is LiveChange {
  return isRecord(v) && text(v.element) && text(v.kind) && text(v.dimension)
    && number(v.before_mm) && number(v.after_mm) && source(v.before_source) && source(v.after_source);
}

function result(v: unknown): v is LiveBimResult {
  return isRecord(v) && Array.isArray(v.changes) && v.changes.every(change)
    && isRecord(v.inputs) && sha(v.inputs.old) && sha(v.inputs.new)
    && isRecord(v.board) && v.board.arch === 'riscv64' && text(v.board.cpu_model)
    && number(v.elapsed_seconds) && v.elapsed_seconds >= 0
    && (v.summary === undefined || (isRecord(v.summary) &&
      ['comparable_dimensions', 'unresolved_fields', 'unpaired_old', 'unpaired_new'].every(k => {
        const count = (v.summary as Record<string, unknown>)[k];
        return number(count) && Number.isInteger(count) && count >= 0;
      })))
    && timestamp(v.started_at) && timestamp(v.finished_at) && Date.parse(v.started_at) <= Date.parse(v.finished_at);
}

// Only mapped user-facing hints reach the page. Transport diagnostics may include
// a cloud address or session token and stay in the local service logs.
function failureHint(message: unknown): string {
  if (text(message)) {
    if (/登录|工作台|连接|中断/.test(message)) return '连接暂时中断，请检查原 K1 工作台后重试。';
    if (/证据|校验失败/.test(message)) return '本次记录未通过完整性检查，请重新核验。';
    if (/模型|IFC|解析|文件/.test(message)) return '请检查两份 IFC 是否完整，再次核验。';
  }
  return '请检查所选文件和 K1 连接后重试。';
}

async function body(response: Response): Promise<unknown> {
  const value: unknown = await response.json().catch(() => null);
  if (response.ok) return value;
  if (response.status === 413) throw new Error('文件超过大小限制，请选择较小的 IFC。');
  if (response.status === 409 || response.status === 429) throw new Error('K1 正在处理其他任务，请稍后再试。');
  if (response.status === 404) throw new Error('未找到本次核验记录。');
  throw new Error(failureHint(isRecord(value) ? value.detail : null));
}

export async function probeBimLive(signal: AbortSignal): Promise<BimCapability> {
  const response = await fetch(base + '/capabilities', { signal, cache: 'no-store' });
  if ([403, 404, 423].includes(response.status)) return { enabled: false };
  const data = await body(response);
  if (!isRecord(data) || typeof data.enabled !== 'boolean') throw new Error('无法读取 K1 服务状态。');
  const defaults: BimCapability['defaults'] = {};
  if (isRecord(data.defaults)) {
    for (const side of ['old', 'new'] as const) {
      const entry = data.defaults[side];
      if (isRecord(entry) && text(entry.label)) defaults[side] = {
        label: entry.label, revision: text(entry.revision) ? entry.revision : undefined,
      };
    }
  }
  const presets: NonNullable<BimCapability['presets']> = {};
  if (isRecord(data.presets)) {
    for (const key of ['d1', 'demo'] as const) {
      const pair = data.presets[key];
      if (!isRecord(pair) || !text(pair.label) || !isRecord(pair.samples)) continue;
      const { old, new: newer } = pair.samples;
      if (!isRecord(old) || !isRecord(newer) || !text(old.revision) || !text(newer.revision)) continue;
      presets[key] = { label: pair.label, samples: {
        old: { label: 'Bastide', revision: old.revision }, new: { label: 'Bastide', revision: newer.revision },
      } };
    }
  }
  return { enabled: data.enabled, defaults, presets };
}

export async function submitBimRun(files: Record<ModelSide, File | null>, preset: BimPreset, signal: AbortSignal): Promise<ActiveJob> {
  const form = new FormData();
  for (const side of ['old', 'new'] as const) {
    const file = files[side];
    if (file) form.append(side, file, file.name);
  }
  const response = await fetch(base + '/runs?preset=' + preset, { method: 'POST', body: form, signal });
  const data = await body(response);
  if (response.status !== 202 || !isRecord(data) || !text(data.id) || (data.status !== 'queued' && data.status !== 'running')) {
    throw new Error('服务没有返回有效的任务编号，请检查连接后重试。');
  }
  return { id: data.id, status: data.status };
}

export async function getBimRun(id: string, signal: AbortSignal): Promise<LiveJob> {
  const response = await fetch(base + '/runs/' + encodeURIComponent(id), { signal, cache: 'no-store' });
  const data = await body(response);
  if (isRecord(data) && data.id === id) {
    if ((data.status === 'done' || data.status === 'completed') && result(data.result) && digest(data.evidence_sha256))
      return { id, status: 'done', result: data.result, evidenceSha: data.evidence_sha256 };
    if (data.status === 'running' || data.status === 'queued') return { id, status: data.status };
    if (data.status === 'error' || data.status === 'failed') return { id, status: 'error', message: failureHint(data.message) };
  }
  throw new Error('这项任务的返回记录不完整。');
}

export const bimEvidenceUrl = (id: string) => base + '/runs/' + encodeURIComponent(id) + '/evidence';
