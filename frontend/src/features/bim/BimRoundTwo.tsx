import { useState, type ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import score from '../../fixtures/bim-r2/score.json';
import timing from '../../fixtures/bim-r2/benchmark.json';
import scoreUrl from '../../fixtures/bim-r2/score.json?url&no-inline';
import csvUrl from '../../fixtures/bim-r2/score-breakdown.csv?url&no-inline';
import timingUrl from '../../fixtures/bim-r2/benchmark.json?url&no-inline';
import packUrl from '../../fixtures/bim-r2/bim-r2-with-rvv.tgz?url&no-inline';

const main = score.blind.overall.v3;
const wrong = main.rates.recall_wrong;
const models = Object.entries(score.blind.by_model);
const changes = score.change_extraction.blind;
const archiveSha = '2a10c7a6ffb5184f33b96d704597da49af45b136216ab78d573429a1a3a033fe';
const methods = [['v3', 'v3 主方法'], ['v2', 'v2 首轮方法'], ['direct', '直接比数字']] as const;
const categories: Record<string, string> = {
  C1: '常规毫米', C2: '以米为单位', C3: '以厘米为单位', C4: '中文数字', C5: '全角数字',
  C6: '千分位', C7: '同义说法', C8: '改后新值', W1: '数值写错', W2: '小数点错位',
  W3: '单位写错', W4: '宽高写反', W5: '张冠李戴', W6: '沿用旧值', W7: '旧值换了单位',
};
const groups = ['按方法', '按模型', '按题型'] as const;
type Group = typeof groups[number];
type Counts = Pick<typeof main, 'n' | 'detected_wrong' | 'correct_confirmed' | 'false_alarm' | 'review'> & {
  rates: { recall_wrong: { denominator: number; ci95: number[] | null } };
};
const seconds = (ns: number) => (ns / 1e9).toFixed(3);

export function RoundTwoHero({ children }: { children?: ReactNode }) {
  return <section className="bim-r2-hero" aria-labelledby="bim-r2-title">
    <p className="bim-round-label">归档 · 第二轮盲测 · {models.length} 个模型 · 原 K1 实测</p>
    <h2 id="bim-r2-title" tabIndex={-1}>{main.n} 句盲测，检出 <strong>{main.detected_wrong} / {wrong.denominator}</strong> 句错误</h2>
    <dl className="bim-r2-counts">
      <div><dt>确认正确</dt><dd>{main.correct_confirmed} <small>句</small></dd></div>
      <div><dt>误报</dt><dd>{main.false_alarm} <small>句</small></dd></div>
      <div><dt>转人工</dt><dd>{main.review} <small>句</small></dd></div>
    </dl>
    <p className="bim-r2-note">v3 对一道宽度来源冲突的错句转人工，计为 {main.missed_wrong} 次漏报。</p>
    {children}
  </section>;
}

export function RoundTwoScores() {
  const [group, setGroup] = useState<Group>('按方法');
  const rows: [string, Counts][] = group === '按方法'
    ? methods.map(([key, label]) => [label, score.blind.overall[key]])
    : group === '按模型'
      ? models.map(([name, arms]) => [name.replace(/\.ifc$/i, ''), arms.v3])
      : Object.entries(score.blind.by_type).map(([id, arms]) => [categories[id] ?? id, arms.v3]);
  return <section className="bim-section" aria-labelledby="bim-r2-scores">
    <header className="bim-section-head"><span className="bim-archive-label">归档 · 第二轮盲测</span><h2 id="bim-r2-scores" tabIndex={-1}>分项计分</h2>
      <p>与直接比数字相比，v3 检出同样多的错句，少转人工 {score.blind.overall.direct.review - main.review} 句。</p>
    </header>
    <div className="bim-filter" role="group" aria-label="第二轮计分分组">
      {groups.map(value => <button type="button" key={value} aria-pressed={value === group} aria-controls="bim-r2-score-table" onClick={() => setGroup(value)}>{value}</button>)}
    </div>
    <div className="bim-table-scroll" role="region" aria-label="第二轮分项表格" tabIndex={0}>
      <table className="bim-grid-table" id="bim-r2-score-table">
        <caption>{group === '按方法' ? '三种方法对照' : 'v3 ' + group + '计分'}</caption>
        <thead><tr>{[group.slice(1), '题数', '检出 / 错句', '确认正确', '误报', '转人工', '检出率 95% 区间'].map(x => <th scope="col" key={x}>{x}</th>)}</tr></thead>
        <tbody>{rows.map(([label, m]) => {
          const rate = m.rates.recall_wrong;
          return <tr key={label}><th scope="row">{label}</th><td>{m.n}</td>
            <td>{rate.denominator ? `${m.detected_wrong} / ${rate.denominator}` : '无错句'}</td>
            <td>{m.correct_confirmed}</td><td>{m.false_alarm}</td><td>{m.review}</td>
            <td>{rate.ci95 ? rate.ci95.map(x => (x * 100).toFixed(1) + '%').join('–') : '—'}</td></tr>;
        })}</tbody>
      </table>
    </div>
    <p className="bim-r2-note">R2-A 两版的 {changes.tp + changes.fn} 处尺寸修改中，找到 {changes.tp} 处，多报 {changes.fp} 处。</p>
    <a className="bim-source-link" href={csvUrl} download="score-breakdown.csv">下载全部分项计分 CSV</a>
  </section>;
}

export function RoundTwoTiming() {
  const { python, scalar, rvv } = timing.medians;
  const delta = rvv.end_to_end_ns - scalar.end_to_end_ns;
  return <section className="bim-section" aria-labelledby="bim-r2-timing">
    <header className="bim-section-head"><span className="bim-archive-label">归档 · 第二轮测速</span><h2 id="bim-r2-timing" tabIndex={-1}>K1 测速</h2>
      <p>标量 C 比 Python 节省 {seconds(python.end_to_end_ns - scalar.end_to_end_ns)} 秒。RVV 全流程比标量 C {delta >= 0 ? '慢' : '快'} {seconds(Math.abs(delta))} 秒。</p>
    </header>
    <div className="bim-table-scroll">
      <table className="bim-grid-table"><caption>最大开发模型 · 中位耗时（秒）</caption>
        <thead><tr><th scope="col">实现</th><th scope="col">记录筛选与属性解析</th><th scope="col">全流程</th></tr></thead>
        <tbody>{([['Python', python], ['标量 C', scalar], ['RVV C', rvv]] as const).map(([name, run]) =>
          <tr key={name}><th scope="row">{name}</th><td>{seconds(run.kernel_ns)}</td><td>{seconds(run.end_to_end_ns)}</td></tr>)}</tbody>
      </table>
    </div>
    <p className="bim-r2-note">固定 CPU {timing.core}，每种实现测 {timing.rows.filter(r => r.method === 'python').length} 次。8 个开发 IFC 和 4 个测试 IFC 的输出逐字节一致。</p>
    <a className="bim-source-link" href={timingUrl} download="benchmark.json">下载原始测速 JSON</a>
  </section>;
}

export function RoundTwoEvidence() {
  return <section className="bim-section" aria-labelledby="bim-r2-evidence">
    <header className="bim-section-head"><span className="bim-archive-label">归档 · 第二轮文件</span><h2 id="bim-r2-evidence" tabIndex={-1}>第二轮证据包</h2>
      <p>查看封存预测、逐题计分、模型变更和原 K1 日志。</p>
    </header>
    <div className="bim-pack">
      <a className="btn btn-primary" href={packUrl} download="bim-r2-with-rvv.tar.gz"><Icon name="file" size={16}/>下载第二轮证据包</a>
      <a className="bim-source-link" href={scoreUrl} download="score.json">下载逐题结果 JSON</a>
      <div className="bim-r2-hash"><span>证据包 SHA-256</span><code>{archiveSha}</code></div>
    </div>
  </section>;
}
