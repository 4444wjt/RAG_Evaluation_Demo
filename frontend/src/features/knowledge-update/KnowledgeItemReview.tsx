import { useEffect, useRef, useState } from 'react';
import { KUError, reviewKUItem, saveKUZip as saveDownload } from '../../api/knowledgeUpdate';
import type { KUInput, KUItemReview, KUMode, KUQuantitySelection } from '../../api/knowledgeUpdate';

const ruleTitle = {
  findings: '条文规则检出问题', no_error_found: '当前条文规则未检出错误',
  review: '原文结构需要人工复核', invalid_input: '条文核对输入有误',
};
const quantityTitle = {
  difference_found: '稿件与新版原文的数量不同', no_difference_in_checked_scope: '所选片段的可核数量一致',
  review_required: '所选片段需要人工复核',
};
const reasonLabel: Record<string, string> = {
  REPORTED_BEHAVIOR: '实际情况需要独立事实依据', NO_UNIQUE_ALIGNMENT: '未找到可唯一对齐的原文',
  AMBIGUOUS_SOURCE_ALIGNMENT: '有多处原文可对应', NO_CHECKABLE_QUANTITY: '缺少可核数量',
};

function QuantityResult({ quantity }: { quantity: NonNullable<KUItemReview['quantity']> }) {
  return <div className="ku-quantity-result" role="status">
    {quantity.diagnostics.map(issue => <p key={issue.code}>数量核对未完成 · {issue.code}</p>)}
    {quantity.claims.map((claim, index) => <div key={index}>
      <strong>{quantityTitle[claim.status]}</strong>
      {claim.differences.map(difference => {
        const unit = claim.checkedSlots.find(slot => slot.slotIndex === difference.slotIndex)?.unit ?? '';
        return <p key={difference.slotIndex}>稿件 {difference.claimValue}{unit} · 原文 {difference.sourceValue}{unit}</p>;
      })}
      {claim.reasonCodes.length > 0 && <p>{claim.reasonCodes.map(code => reasonLabel[code] ?? code).join('、')}</p>}
      {claim.sourceCandidates.map((line, i) => <p key={i}>新版第 {line.line} 行 · {line.text}</p>)}
    </div>)}
  </div>;
}

type Props = { mode: KUMode; input: KUInput; itemId: string; fingerprint: string };

export function KnowledgeItemReview({ mode, input, itemId, fingerprint }: Props) {
  const [data, setData] = useState<KUItemReview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [article, setArticle] = useState(''), [fragment, setFragment] = useState('');
  const [kind, setKind] = useState<KUQuantitySelection['kind'] | ''>('');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function check(selection?: KUQuantitySelection) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    try {
      const next = await reviewKUItem(mode, input, itemId, fingerprint, selection, controller.signal);
      if (controller.signal.aborted) return;
      setData(next);
      if (!selection) {
        setArticle(next.articles.length === 1 ? String(next.articles[0]) : '');
        setFragment(next.fragments.length === 1 ? '0' : '');
      }
    } catch (cause) {
      if (controller.signal.aborted) return;
      const detail = cause instanceof KUError ? cause.diagnostic : null;
      const message = detail && typeof detail === 'object' && 'detail' in detail ? detail.detail : null;
      setError(typeof message === 'string' ? message : cause instanceof Error ? cause.message : '本次核对未完成。');
      if (!selection || (cause instanceof KUError && cause.status === 409)) setData(null);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  // A reported difference belongs only to the three choices sent with that request.
  function clearQuantity() {
    setError('');
    setData(current => current?.quantity ? { ...current, quantity: null } : current);
  }

  return <section className="ku-bound-review" aria-label={itemId + ' 新版原文核对'}>
    {!data && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void check()}>
      {busy ? '正在读取绑定原文…' : '用新版原文核对稿件'}</button>}
    {error && <p className="ku-error" role="alert">{error}</p>}
    {data && <>
      <h5>新版原文核对 · {data.source_id}</h5>
      <p>本条仍待人工复核。请先核对新版条号和分行，再查看规则结果。</p>
      <details className="ku-details" open><summary>本次有效稿件与新版原文</summary>
        <div className="ku-columns"><div><strong>有效稿件</strong><pre>{data.draft}</pre></div>
          <div><strong>新版原文</strong><pre>{data.new_text}</pre></div></div>
      </details>
      <details className="ku-details"><summary>版本与 SHA-256</summary>
        <p>来源 {data.source_id}</p><p>旧版 {data.old_version ?? '未标注版本名'} <code>{data.old_sha256}</code></p>
        <p>新版 {data.new_version ?? '未标注版本名'} <code>{data.new_sha256}</code></p><p>本次运行 <code>{data.run_fingerprint}</code></p>
      </details>
      {data.line_hints.map(hint => <div key={hint.citation_index} className="ku-readonly">
        <strong>{hint.text}</strong><p>旧版第 {hint.old.line} 行 · {hint.old.text}</p>
        <p>新版第 {hint.new.line} 行 · {hint.new.text}</p>
      </div>)}
      <label className="ku-checkbox"><input type="checkbox" checked={confirmed} disabled={busy}
        onChange={event => setConfirmed(event.target.checked)}/>已核对新版条款行结构，查看规则结果</label>
      {confirmed && <>
        <strong>{ruleTitle[data.rule.status]}</strong>
        {data.rule.result?.findings.map((finding, i) => <p key={i}>{finding.title} · {finding.text} · {finding.detail}</p>)}
        {data.rule.diagnostics.map((issue, i) => <p key={i}>{issue.message}</p>)}
        {data.articles.length > 0 && data.fragments.length > 0 && <fieldset className="ku-quantity-select" disabled={busy}>
          <legend>按条号核对数量引用（可选）</legend>
          <div className="ku-columns">
            <label className="ku-field"><span>新版条号</span><select value={article} onChange={e => { setArticle(e.target.value); clearQuantity(); }}>
              <option value="">请选择条号</option>{data.articles.map(n => <option key={n} value={n}>第 {n} 条</option>)}
            </select></label>
            <label className="ku-field"><span>有效稿件片段</span><select value={fragment} onChange={e => { setFragment(e.target.value); clearQuantity(); }}>
              <option value="">请选择片段</option>{data.fragments.map((value, i) => <option key={i} value={i}>{value}</option>)}
            </select></label>
            <label className="ku-field"><span>陈述类型</span><select value={kind} onChange={e => { setKind(e.target.value as typeof kind); clearQuantity(); }}>
              <option value="">请选择类型</option><option value="attributed-rule">引用原文规则</option><option value="reported-behavior">描述实际情况</option>
            </select></label>
          </div>
          <button type="button" className="btn btn-secondary" disabled={!article || fragment === '' || !kind || busy}
            onClick={() => kind && void check({ article: Number(article), fragment: Number(fragment), kind })}>
            {busy ? '正在核对数量…' : '核对所选数量'}</button>
          {data.quantity && <QuantityResult quantity={data.quantity}/>}
        </fieldset>}
        <div className="ku-actions"><button type="button" className="btn btn-ghost" disabled={busy}
          onClick={() => saveDownload(new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }),
            'item-review-' + encodeURIComponent(itemId).slice(0, 48) + '-' + data.run_fingerprint.slice(0, 12) + '.json')}>下载本条核对 JSON</button></div>
      </>}
    </>}
  </section>;
}
