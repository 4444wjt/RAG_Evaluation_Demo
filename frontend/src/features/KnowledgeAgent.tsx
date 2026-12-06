import { useEffect, useRef, useState } from 'react';
import type { KUInput } from '../api/knowledgeUpdate';
import { BYOK, READ_ONLY, STATIC_SITE } from '../config';

type Candidate = {
  id: string; draft: string; draft_sha256: string;
  model_call: { elapsed_seconds?: number; response_raw?: string; error?: string } | null;
  changeset: { task_status: string; transaction_state: string; agent_errors: Array<{ message: string }>;
    entries: Array<{ id: string; status: string; diff: string; checker_errors: string[] }> };
  recheck: { items: Array<{ new_checks: Array<{ status: string }> }> } | null;
  recheck_draft_sha256?: string | null;
  recheck_history?: Array<{ draft_sha256: string; report: { items: Array<{ new_checks: Array<{ status: string }> }> } }>;
};

export function KnowledgeAgent({ input }: { input: KUInput }) {
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<AbortController | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1; active.current?.abort(); setCandidate(null); setError(''); setBusy(false);
    return () => { generation.current += 1; active.current?.abort(); };
  }, [input]);
  const run = async (operation: string) => {
    const token = generation.current;
    const controller = new AbortController(); active.current = controller;
    setBusy(true); setError('');
    try {
      const path = operation === 'propose' ? '' : `/${candidate!.id}/${operation}`;
      const response = await fetch(`/api/knowledge-update/agent-candidates${path}`, {
        method: 'POST', signal: controller.signal,
        ...(operation === 'propose' ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) } : {}),
      });
      const body = await response.json();
      if (!response.ok) {
        // The original store can reject a stale proposal before returning 422.
        // Read that same candidate once so old approval buttons do not survive.
        if (operation !== 'propose' && candidate) {
          try {
            const refreshed = await fetch(`/api/knowledge-update/agent-candidates/${candidate.id}`, { signal: controller.signal });
            if (refreshed.ok) {
              const latest = await refreshed.json();
              if (generation.current === token && latest?.id === candidate.id && latest.changeset && typeof latest.draft === 'string') setCandidate(latest as Candidate);
            }
          } catch { /* Preserve the action failure when the refresh is unavailable. */ }
        }
        throw new Error(typeof body.detail === 'string' ? body.detail : `候选操作失败（${response.status}）。`);
      }
      if (!body || typeof body.id !== 'string' || !body.changeset || typeof body.draft !== 'string') throw new Error('候选响应不完整。');
      if (generation.current === token) setCandidate(body as Candidate);
    } catch (failure) {
      if (generation.current === token && !controller.signal.aborted) setError(failure instanceof Error ? failure.message : '候选未完成。');
    } finally { if (generation.current === token) { setBusy(false); active.current = null; } }
  };
  const entries = candidate?.changeset.entries ?? [];
  const state = candidate?.changeset.transaction_state;
  if (READ_ONLY || STATIC_SITE || BYOK) return null;
  return <section className="ku-panel-stack" aria-label="本机模型候选">
    <h3>本机模型有限修订</h3>
    <p>一次选择一个完整来源差异块，先核对变更单，再分别批准、应用到独立草稿副本和复查。支持一个条目的一条完整草稿引文。</p>
    <div className="ku-actions">
      <button className="btn btn-secondary" disabled={busy || READ_ONLY} onClick={() => { void run('propose'); }}>{busy ? '正在处理…' : '本机模型提出候选'}</button>
      <button className="btn btn-secondary" disabled={busy || !entries.some(e => e.status === 'proposed')} onClick={() => { void run('approve'); }}>批准此候选</button>
      <button className="btn btn-secondary" disabled={busy || !entries.some(e => e.status === 'approved')} onClick={() => { void run('apply'); }}>应用到候选副本</button>
      <button className="btn btn-secondary" disabled={busy || state !== 'applied'} onClick={() => { void run('recheck'); }}>复查候选</button>
      <button className="btn btn-secondary" disabled={busy || state !== 'applied'} onClick={() => { void run('rollback'); }}>撤销候选</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {candidate && <><p role="status">{`候选 ${candidate.id} · ${candidate.changeset.task_status} · ${state} · 有效提议 ${entries.filter(e => e.status !== 'checker_rejected').length}`}</p>
      {candidate.changeset.agent_errors.map((e, i) => <p role="alert" key={i}>{e.message}</p>)}
      {entries.map(e => <details key={e.id} open><summary>{`${e.id} · ${e.status}`}</summary><pre>{e.diff}</pre>{e.checker_errors.map((text, i) => <p key={i}>{text}</p>)}</details>)}
      <details><summary>模型原始响应</summary><pre>{candidate.model_call?.response_raw ?? candidate.model_call?.error ?? '未调用模型'}</pre></details>
      <details open><summary>当前候选草稿</summary><pre>{candidate.draft}</pre><p>{`SHA-256 ${candidate.draft_sha256}`}</p></details>
      {candidate.recheck && <p role="status">{`当前草稿复查：${candidate.recheck.items.flatMap(i => i.new_checks.map(c => c.status)).join('、')} · SHA-256 ${candidate.recheck_draft_sha256 ?? candidate.draft_sha256}`}</p>}
      {(candidate.recheck_history?.length ?? 0) > 0 && <details><summary>历史复查（对应当时草稿）</summary>{candidate.recheck_history!.map((check, index) => <p key={index}>{`第 ${index + 1} 次 · ${check.report.items.flatMap(i => i.new_checks.map(c => c.status)).join('、')} · 草稿 SHA-256 ${check.draft_sha256}`}</p>)}</details>}
      <p>原文件保留；MATCHED 只表示字面定位，语义未重新评分，发布未批准。</p>
    </>}
  </section>;
}
