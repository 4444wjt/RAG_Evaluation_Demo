import { useEffect, useRef, useState } from 'react';
import { BYOK, READ_ONLY, STATIC_SITE } from '../../config';
import { getBimRun, probeBimLive, submitBimRun } from '../../api/bimLive';
import type { BimCapability, BimPreset, LiveBimResult, ModelSide } from '../../api/bimLive';

type State =
  | { phase: 'idle' | 'submitting' | 'queued' | 'running' }
  | { phase: 'done'; id: string; result: LiveBimResult; evidenceSha: string }
  | { phase: 'error'; message: string; resumeId?: string };

const fileLimit = 64 * 1024 * 1024;
export function inputError(file: File | null): string {
  if (!file) return '';
  if (!/\.ifc$/i.test(file.name)) return '请选择 .ifc 模型文件。';
  if (file.size === 0) return '这个文件为空，请重新选择。';
  if (file.size > fileLimit) return '文件超过 64 MiB，请重新选择。';
  return '';
}

function nextPoll(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const cancel = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, 1000);
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) cancel();
  });
}

export function useBimLive() {
  const [capability, setCapability] = useState<BimCapability>({ enabled: false });
  const [probeFailed, setProbeFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [preset, setPreset] = useState<BimPreset>('d1');
  const [files, setFiles] = useState<Record<ModelSide, File | null>>({ old: null, new: null });
  const [state, setState] = useState<State>({ phase: 'idle' });
  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    if (STATIC_SITE || READ_ONLY || BYOK) return;
    const controller = new AbortController();
    probeBimLive(controller.signal).then(value => {
      if (!controller.signal.aborted) { setCapability(value); setProbeFailed(false); }
    }).catch(() => { if (!controller.signal.aborted) setProbeFailed(true); });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => () => active.current?.abort(), []);

  function clearRun() {
    active.current?.abort();
    active.current = null;
    setState({ phase: 'idle' });
  }

  function replace(side: ModelSide, file: File | null) {
    clearRun();
    setFiles(prev => ({ ...prev, [side]: file }));
  }

  function choosePreset(next: BimPreset) {
    if (next === preset || !capability.presets?.[next]) return;
    clearRun();
    setFiles({ old: null, new: null });
    setPreset(next);
  }

  const valid = !inputError(files.old) && !inputError(files.new);
  const busy = state.phase === 'submitting' || state.phase === 'queued' || state.phase === 'running';

  async function run(resumeId?: string) {
    if (!capability.enabled || !valid || active.current) return;
    const controller = new AbortController();
    const signal = controller.signal;
    active.current = controller;
    let id = resumeId;
    setState({ phase: id ? 'running' : 'submitting' });
    try {
      if (!id) {
        const submitted = await submitBimRun(files, preset, signal);
        if (signal.aborted) return;
        id = submitted.id;
        setState({ phase: submitted.status });
      }
      while (!signal.aborted) {
        const job = await getBimRun(id, signal);
        if (signal.aborted) return;
        if (job.status === 'done') { setState({ phase: 'done', id, result: job.result, evidenceSha: job.evidenceSha }); return; }
        if (job.status === 'error') { setState({ phase: 'error', message: job.message }); return; }
        setState({ phase: job.status });
        await nextPoll(signal);
      }
    } catch (error) {
      if (!signal.aborted) setState({ phase: 'error', resumeId: id, message:
        error instanceof Error && error.name !== 'TypeError' ? error.message : '连接中断，请检查桌面服务和 K1 连接。' });
    } finally {
      if (active.current === controller) active.current = null;
    }
  }

  return { capability, probeFailed, retryProbe: () => setAttempt(n => n + 1), preset, choosePreset, files, replace, state, busy, valid, run };
}
export type BimLive = ReturnType<typeof useBimLive>;
