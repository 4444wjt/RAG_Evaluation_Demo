import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { saveKUZip as downloadBlob } from '../../api/knowledgeUpdate';
import { articleLink, decisionLabels, dossier, hasEvidence, problemWith, readEntry, reviewReport, serializeReview, sourceOptions, startingDraft, statusOf, storageKey } from './review';
import type { Draft, EditorialCase, Entry, Review } from './review';
import './editorial-review.css';

type Feedback = { text: string; error?: boolean };
type Entries = Record<string, Entry>;

function Evidence({ item }: { item: EditorialCase }) {
  const { old, new: current, decision } = dossier.sources;
  const pages = item.sourcePages ?? (item.sourcePage ? [item.sourcePage] : []);
  const incomplete = item.availability === 'incomplete';
  const program = item.locatorCandidates ?? [];
  return <section className="ed-evidence" aria-labelledby="ed-evidence-heading">
    <div className="ed-section-head"><h3 id="ed-evidence-heading">条文出处</h3><span>归档原文摘录</span></div>
    <div className="ed-versions">
      <div className="ed-version" id="ed-old-source">
        <h4>{incomplete ? '供稿摘录' : '旧版原文'}{item.oldArticle !== null && <small>第{item.oldArticle}条</small>}</h4>
        {!incomplete && <p className="ed-source-meta">{old.title} · {old.effectiveDate} 施行</p>}
        <blockquote>{item.oldText || '原文待补。'}</blockquote>
        {incomplete ? <span className="ed-source-meta">供稿原页待补</span> :
          <a className="ed-link" href={articleLink(old.url, item.oldText, item.sourcePage)} target="_blank" rel="noreferrer">
            打开旧版原文{pages.length > 0 && '（PDF 第 ' + pages.join('、') + ' 页）'}<Icon name="link" size={13}/>
          </a>}
      </div>
      <div className="ed-version ed-version-new" id="ed-new-source">
        <h4>新版条文{item.candidates.length === 1 && <small>第{item.candidates[0].article}条</small>}</h4>
        <p className="ed-source-meta">{current.title} · {current.effectiveDate} 施行</p>
        {item.candidates.length > 0 ? item.candidates.map(candidate => <div className="ed-candidate" key={candidate.article}>
          {item.candidates.length > 1 && <strong>第{candidate.article}条</strong>}
          <blockquote>{candidate.text}</blockquote>
          <a className="ed-link" href={candidate.url || articleLink(current.url, candidate.text)} target="_blank" rel="noreferrer">
            打开新版第{candidate.article}条原文<Icon name="link" size={13}/>
          </a>
        </div>) : <p>本条暂无可与原稿核对的新版条文。</p>}
      </div>
    </div>
    {(item.candidateBasis || item.archivedRange) && <div className="ed-provenance">
      {item.candidateBasis && <span>{item.candidateBasis}。<a className="ed-link" href={decision.url} title={decision.title} target="_blank" rel="noreferrer">查看修改决定<Icon name="link" size={13}/></a></span>}
      {item.archivedRange && <span>原归档的程序候选范围为{item.archivedRange}。</span>}
    </div>}
    {(program.length > 0 || item.locatorNote) && <details className="ed-program">
      <summary>程序定位结果{program.length > 0 && ' · ' + program.map(candidate => '第' + candidate.article + '条').join('、')}</summary>
      {item.locatorNote && <p>{item.locatorNote}</p>}
      {program.map(candidate => <div className="ed-program-item" key={candidate.article}>
        <a className="ed-link" href={candidate.url || articleLink(current.url, candidate.text)} target="_blank" rel="noreferrer">新版第{candidate.article}条<Icon name="link" size={13}/></a>
        <blockquote>{candidate.text}</blockquote>
        {candidate.evidence && <p>{Array.isArray(candidate.evidence) ? candidate.evidence.join('；') : candidate.evidence}</p>}
      </div>)}
    </details>}
  </section>;
}

export function EditorialReviewView() {
  const [entries, setEntries] = useState<Entries>(() => Object.fromEntries(dossier.cases.map(item => [item.id, readEntry(item)])));
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [selected, setSelected] = useState(dossier.cases[0]?.id);
  const [pendingOnly, setPendingOnly] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const pending = dossier.cases.filter(item => statusOf(item, entries[item.id]?.review) === '待核');
  const list = pendingOnly ? pending : dossier.cases;
  const item = list.find(candidate => candidate.id === selected) ?? list[0];
  const entry = item && entries[item.id];
  const draft = item && (drafts[item.id] ?? startingDraft(item, entry?.review));
  const dirtyCount = Object.keys(drafts).length;
  const temporary = Object.values(entries).filter(value => value.temporary).length;
  const recorded = Object.values(entries).filter(value => value.review).length;

  function discard(id: string) {
    setDrafts(previous => {
      const next = { ...previous };
      delete next[id];
      return next;
    });
    setFeedback(null);
  }

  function edit(patch: Partial<Draft>) {
    if (!item || !draft) return;
    const next = { ...draft, ...patch };
    if (JSON.stringify(next) === JSON.stringify(startingDraft(item, entry?.review))) discard(item.id);
    else { setDrafts(previous => ({ ...previous, [item.id]: next })); setFeedback(null); }
  }

  function save() {
    if (!item || !draft) return;
    const problem = problemWith(item, draft);
    if (problem) { setFeedback({ error: true, text: problem }); return; }
    const review: Review = {
      decision: draft.decision, basis: draft.decision === 'pending' ? '' : draft.basis,
      revisedClaim: draft.decision === 'revise' ? draft.revisedClaim.trim() : '',
      note: draft.note.trim(), reviewedAt: new Date().toISOString(),
    };
    const raw = serializeReview(item, review);
    let saved: Entry;
    try {
      if (window.localStorage.getItem(storageKey(item)) !== entry.raw) {
        const latest = readEntry(item);
        setEntries(previous => ({ ...previous, [item.id]: latest }));
        setFeedback({ error: true, text: '本条已在其他页面更新。可撤回本条编辑查看已存意见，或再次保存当前决定。' });
        return;
      }
      window.localStorage.setItem(storageKey(item), raw);
      saved = { raw, review };
    } catch {
      saved = { raw: entry.raw, review, temporary: true };
    }
    setEntries(previous => ({ ...previous, [item.id]: saved }));
    discard(item.id);
    setFeedback(saved.temporary ? { error: true, text: '浏览器未能写入本地存储，决定仅保留在本页。请在关闭或刷新前导出复核记录。' }
      : { text: '「' + item.label + '」的复核决定已保存到此浏览器。' });
  }

  function download() {
    try {
      const report = reviewReport(entries);
      const body = JSON.stringify(report, null, 2) + '\n';
      downloadBlob(new Blob([body], { type: 'application/json;charset=utf-8' }), '政策稿复核-' + report.exportedAt.slice(0, 10) + '.json');
      setFeedback({ text: '已发起 JSON 下载，含全部 ' + dossier.cases.length + ' 条稿件及已记录的编辑决定。' });
    } catch {
      setFeedback({ error: true, text: '浏览器未能发起下载，请检查下载权限后重试。' });
    }
  }

  function select(id: string) { setSelected(id); setFeedback(null); }
  function filter(value: boolean) { setPendingOnly(value); setFeedback(null); }

  return <div className="ed-workbench">
    <section className="ed-dossier" aria-label="复核稿件">
      <div><span className="ed-eyebrow">归档案例</span><h2>{dossier.title}</h2>
        <p>已记录 {recorded} / {dossier.cases.length} 条 · 待核 {pending.length} 条</p></div>
      <div className="ed-export"><button className="btn btn-secondary" type="button" disabled={dirtyCount > 0} onClick={download}><Icon name="file" size={16}/>导出复核记录</button>
        <span>{dirtyCount > 0 ? '有 ' + dirtyCount + ' 条编辑尚未保存' : temporary ? temporary + ' 条决定仅保留在本页' : 'JSON · 含来源版本'}</span></div>
    </section>
    <div className="ed-desk">
      <nav className="ed-queue" aria-label="稿件条目">
        <h3>稿件条目</h3>
        <div className="ed-filters" aria-label="筛选条目">
          <button type="button" aria-pressed={!pendingOnly} onClick={() => filter(false)}>全部 {dossier.cases.length}</button>
          <button type="button" aria-pressed={pendingOnly} onClick={() => filter(true)}>只看待核 {pending.length}</button>
        </div>
        <ul>{list.map(candidate => {
          const status = statusOf(candidate, entries[candidate.id]?.review);
          return <li key={candidate.id}><button type="button" aria-current={item?.id === candidate.id ? 'true' : undefined}
            className="ed-case-button" onClick={() => select(candidate.id)}>
            <strong>{candidate.label}</strong><span><time>{candidate.date}</time>
              <small data-state={status}>{drafts[candidate.id] ? '编辑中' : status}</small></span>
          </button></li>;
        })}</ul>
      </nav>
      {item && draft ? <article className="ed-case" aria-labelledby="ed-case-heading" key={item.id}>
        <header className="ed-claim">
          <div className="ed-section-head"><h2 id="ed-case-heading">{item.label}</h2><span>{statusOf(item, entry.review)}</span></div>
          <p className="ed-context"><time dateTime={item.date}>{item.date}</time><span>{item.context}</span></p>
          <h3>稿件陈述</h3><blockquote>{item.claim}</blockquote>
        </header>
        {!hasEvidence(item) && <p className="ed-missing"><Icon name="alert" size={17}/>{item.missingReason || '缺少可核对的来源或新版候选，需补齐后复核。'}</p>}
        <Evidence item={item}/>
        <section className="ed-review" aria-labelledby="ed-review-heading">
          <div className="ed-section-head"><h3 id="ed-review-heading">编辑决定</h3>{entry.review && <span>{entry.temporary ? '本页记录' : '已存于本浏览器'} · <time dateTime={entry.review.reviewedAt}>{new Date(entry.review.reviewedAt).toLocaleString('zh-CN', { hour12: false })}</time></span>}</div>
          {entry.warning && <p className="ed-message ed-warning" role="alert">{entry.warning}</p>}
          <fieldset className="ed-decisions"><legend>选择编辑决定</legend>
            {(Object.keys(decisionLabels) as (keyof typeof decisionLabels)[]).map(decision => <label key={decision}>
              <input type="radio" name="ed-decision" value={decision} checked={draft.decision === decision}
                disabled={decision !== 'pending' && !hasEvidence(item)} onChange={() => edit({ decision })}/>
              {decisionLabels[decision]}
            </label>)}
          </fieldset>
          {(draft.decision === 'revise' || draft.decision === 'keep') && <label className="ed-field">
            <span>依据条文</span><select value={draft.basis} onChange={event => edit({ basis: event.target.value })}>
              <option value="">选择依据版本和条号</option>
              {sourceOptions(item).map(source => <option key={source.key} value={source.key}>
                {source.version === 'old' ? '旧版' : '新版'} · 第{source.article}条 · {source.provenance}{source.locatorRank !== null && ' · K1 第 ' + source.locatorRank + ' 位'} · {source.effectiveDate} 施行
              </option>)}
            </select>
          </label>}
          {draft.decision === 'revise' && <label className="ed-field"><span>修订后的稿件陈述</span>
            <textarea rows={3} value={draft.revisedClaim} onChange={event => edit({ revisedClaim: event.target.value })} placeholder="填写供稿件采用的完整句子"/></label>}
          <label className="ed-field"><span>复核意见{draft.decision === 'revise' && '（可选）'}</span>
            <textarea rows={2} value={draft.note} onChange={event => edit({ note: event.target.value })}
              placeholder={draft.decision === 'pending' ? '写明需要补取的原件或还需核对的问题' : '记录采用这一决定的理由'}/></label>
          <div className="ed-actions"><button className="btn btn-primary" type="button" onClick={save}><Icon name="check" size={15}/>保存本条</button>
            {drafts[item.id] && <button className="btn btn-ghost" type="button" onClick={() => discard(item.id)}>撤回本条编辑</button>}
          </div>
        </section>
      </article> : <div className="ed-empty"><h2>{pendingOnly ? '没有待核条目' : '暂无归档案例'}</h2>
        {pendingOnly && <button className="btn btn-secondary" type="button" onClick={() => filter(false)}>查看全部条目</button>}</div>}
    </div>
    {feedback && <p className={'ed-message' + (feedback.error ? ' ed-warning' : '')} role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
  </div>;
}
