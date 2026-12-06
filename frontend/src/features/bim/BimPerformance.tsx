import measurements from '../../fixtures/bim-performance/measurements.json';
import multicoreUrl from '../../fixtures/bim-performance/multicore.csv?url&no-inline';
import scanUrl from '../../fixtures/bim-performance/rvv-scan.csv?url&no-inline';
import bulkUrl from '../../fixtures/bim-performance/bulk.csv?url&no-inline';
import './bim-performance.css';

const { parallel: p, scan, bulk } = measurements;
const ratio = (before: number, after: number, digits = 2) => (before / after).toFixed(digits);
const time = (n: number, unit = '秒') => n.toFixed(3) + ' ' + unit;
const percentLess = (before: number, after: number) => ((before - after) / before * 100).toFixed(2) + '%';

const rows = [
  ['K1 多核', '1 核', time(p.k1SingleSeconds), p.k1Cores + ' 核', time(p.k1AllSeconds), ratio(p.k1SingleSeconds, p.k1AllSeconds)],
  [p.x86Model, '1 线程', time(p.x86SingleSeconds), p.x86Threads + ' 线程', time(p.x86AllSeconds), ratio(p.x86SingleSeconds, p.x86AllSeconds)],
  ['K1 结构扫描', '按字标量', time(scan.scalarMs, '毫秒'), '最佳 RVV · LMUL ' + scan.lmul, time(scan.rvvMs, '毫秒'), scan.rvvSpeedRatio.toFixed(3)],
  ['K1 对象构造', 'Python 逐条', time(bulk.oldScalarSeconds), 'C 批量', time(bulk.bulkScalarSeconds), ratio(bulk.oldScalarSeconds, bulk.bulkScalarSeconds)],
];

export function BimPerformance() {
  return <section className="bim-section bim-performance" aria-labelledby="bim-performance-title">
    <header className="bim-section-head">
      <h2 id="bim-performance-title" tabIndex={-1}>多核、x86 与 RVV（归档）</h2>
      <p>并行和对象构造均用 CampusScale 两版模型、{p.questions} 题，取 {p.repetitions} 次耗时中位数。结构扫描另测 {scan.files} 个 IFC、{scan.rounds} 轮。</p>
    </header>
    <div className="bim-table-scroll"><table className="bim-grid-table bim-perf-table">
      <caption className="sr-only">多核、扫描与对象构造的实测耗时</caption>
      <thead><tr><th scope="col">实测项目</th><th scope="col">基准耗时</th><th scope="col">对照耗时</th><th scope="col">速度比</th></tr></thead>
      <tbody>{rows.map(([name, beforeName, beforeTime, afterName, afterTime, speed]) => <tr key={name}>
        <th scope="row">{name}</th>
        <td><span>{beforeName}</span><strong>{beforeTime}</strong></td>
        <td><span>{afterName}</span><strong>{afterTime}</strong></td>
        <td><b>{speed}×</b></td>
      </tr>)}</tbody>
    </table></div>
    <dl className="bim-perf-notes">
      <div><dt>多核与 x86</dt><dd>同一并行程序，K1 单核耗时是 Ryzen 单线程的 {ratio(p.k1SingleSeconds, p.x86SingleSeconds, 1)} 倍，各自用满后是 {ratio(p.k1AllSeconds, p.x86AllSeconds, 1)} 倍。K1 的构件对齐仍串行，用时约 {p.k1AlignmentSeconds.toFixed(1)} 秒。</dd></div>
      <div><dt>RVV 扫描</dt><dd>GCC {scan.compilerVersion} 自动向量化了 {scan.autoVectorizedLoops} 个扫描循环。最佳 RVV 在 {scan.rvvSlowerRounds}/{scan.rounds} 轮中均慢于按字标量。标量吞吐为实测只读带宽的 {(scan.scalarReadFraction * 100).toFixed(2)}%，没有证据支持读带宽饱和。</dd></div>
      <div><dt>C 批量构造</dt><dd>记录选择器相同，改为 C 批量构造、整表回传后，端到端加速 {ratio(bulk.oldScalarSeconds, bulk.bulkScalarSeconds)}×。批量版换用 RVV 后，筛选与解析内核的耗时差为 {percentLess(bulk.bulkScalarKernelSeconds, bulk.bulkRvvKernelSeconds)}，端到端约 {percentLess(bulk.bulkScalarSeconds, bulk.bulkRvvSeconds)}。这两项差值未计为 RVV 收益。</dd></div>
    </dl>
    <div className="bim-perf-downloads" aria-label="原始测速表下载">
      <span>下载原表</span>
      <a className="bim-source-link" href={multicoreUrl} download="multicore.csv">多核与 x86 CSV</a>
      <a className="bim-source-link" href={scanUrl} download="rvv-scan.csv">RVV 扫描 CSV</a>
      <a className="bim-source-link" href={bulkUrl} download="bulk.csv">C 批量构造 CSV</a>
    </div>
  </section>;
}
