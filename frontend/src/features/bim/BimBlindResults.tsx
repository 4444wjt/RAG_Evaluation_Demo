import { useState } from 'react';
import { Icon } from '../../components/Icon';
import {
  adoptedArm, armLabel, categoryLabel, otherArm, outcomeOf, predictionText, score, scoreCsvUrl, truthTotals, type Arm, type BlindItem,
} from './bimData';

type Filter = 'all' | 'wrong' | 'correct';
const items = [...score.items].sort((a, b) => a.id.localeCompare(b.id));
const totals = truthTotals(adoptedArm);
const previewCount = 3;
const inputLabels: [keyof typeof score.inputs, string][] = [
  ['questions', '题目'], ['answers', '标准答案'], ['prereg', '预登记'], ['frozen', '冻结清单'], ['seal', '预测封存记录'], ['v2', 'v2 预测'], ['v1', 'v1 预测'],
];

function Verdict({ arm, item }: { arm: Arm; item: BlindItem }) {
  const prediction = item[arm];
  const outcome = outcomeOf(item.truth, prediction);
  const agrees = outcome === 'caught' || outcome === 'cleared';
  return <p className={`bim-verdict bim-verdict--${outcome}`}>
    <span className="bim-verdict-arm">{arm}</span>
    <span>{predictionText[prediction] ?? prediction}</span>
    {outcome !== 'review' && <span className="bim-verdict-tag"><Icon name={agrees ? 'check' : 'alert'} size={14}/>{agrees ? '与答案一致' : '与答案相反'}</span>}
  </p>;
}

export function BimBlindResults() {
  const [filter, setFilter] = useState<Filter>('all');
  const [expanded, setExpanded] = useState(false);
  const matching = filter === 'all' ? items : items.filter((item) => item.truth === filter);
  const visible = expanded ? matching : matching.slice(0, previewCount);
  const options: [Filter, string, number][] = [['all', '全部', items.length], ['wrong', '有错的句子', totals.wrong], ['correct', '正确的句子', totals.correct]];
  return <section className="bim-section" aria-labelledby="bim-blind-title">
    <header className="bim-section-head">
      <span className="bim-archive-label">归档 · 首轮盲测</span>
      <h2 id="bim-blind-title" tabIndex={-1}>逐题结果</h2>
      <p>这 {items.length} 句都给出了门窗编号和一个尺寸。可按标准答案筛选，比较新旧方法的判断。</p>
    </header>

    <div className="bim-filter-bar">
      <div className="bim-filter" role="group" aria-label="按标准答案筛选">
        {options.map(([key, label, count]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => { setFilter(key); setExpanded(false); }}>{label}<span className="bim-filter-n">{count}</span></button>)}
      </div>
      <div className="bim-list-controls">
        <p className="bim-filter-count" aria-live="polite">显示 {visible.length} / {matching.length} 句</p>
        {matching.length > previewCount && <button type="button" className="btn btn-secondary" aria-expanded={expanded} aria-controls="bim-questions" onClick={() => setExpanded(open => !open)}>
          {expanded ? '收起列表' : `展开全部 ${matching.length} 句`}
        </button>}
      </div>
    </div>

    <ol className="bim-qlist" id="bim-questions">
      {visible.map((item) => <li key={item.id} className="bim-q">
        <span className="bim-q-id">{item.id}</span>
        <div className="bim-q-body">
          <div className="bim-q-line">
            <p className="bim-q-text">{item.text}</p>
            <p className="bim-q-topic">考点：{categoryLabel(item.category)}</p>
          </div>
          <div className="bim-q-verdicts"><Verdict arm={adoptedArm} item={item}/><Verdict arm={otherArm} item={item}/></div>
        </div>
        <div className="bim-q-answer">
          <p className="bim-q-truth">标准答案<strong className={`bim-truth bim-truth--${item.truth}`}>{item.truth === 'wrong' ? '有错' : '正确'}</strong></p>
          <p className="bim-q-model">新版模型中 {item.opening} {item.attribute} {item.after_value_mm} mm</p>
        </div>
      </li>)}
    </ol>

    <div className="bim-section-foot">
      <a className="btn btn-secondary" href={scoreCsvUrl} download="逐题计分.csv"><Icon name="file" size={16}/>下载逐题表格 CSV</a>
      <details className="bim-more">
        <summary><Icon name="chevron" size={14}/>计分方法与文件指纹</summary>
        <div className="bim-more-body">
          <p>有错的句子若转人工，计入漏报。正确句子若被判错，计入误报。</p>
          <p>两版方法先冻结，预测封存后才公开答案。收题后新增的输入脚本为两版接入了同一份门窗表和模型属性。</p>
          <div className="bim-table-scroll">
            <table className="bim-grid-table">
              <caption>两种方法的计分</caption>
              <thead><tr><th scope="col">方法</th><th scope="col">找出错误</th><th scope="col">漏报</th><th scope="col">误报</th><th scope="col">放行正确</th><th scope="col">转人工</th></tr></thead>
              <tbody>{([adoptedArm, otherArm] as Arm[]).map((arm) => {
                const summary = score.summary[arm];
                return <tr key={arm}>
                  <th scope="row">{arm} {armLabel[arm]}</th>
                  <td>{summary.detected_wrong}</td><td>{summary.missed_wrong}</td><td>{summary.false_alarm}</td><td>{summary.correct_confirmed}</td><td>{summary.review}</td>
                </tr>;
              })}</tbody>
            </table>
          </div>
          <p className="bim-hashes-title">盲测文件的 SHA-256</p>
          <dl className="bim-hashes">
            {inputLabels.map(([key, label]) => <div key={key}><dt>{label}</dt><dd><code>{score.inputs[key]}</code></dd></div>)}
          </dl>
        </div>
      </details>
    </div>
  </section>;
}
