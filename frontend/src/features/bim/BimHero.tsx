import { Icon } from '../../components/Icon';
import { jumpToSection } from '../../components/SectionOutline';
import {
  adoptedArm, archive, armLabel, caseSummary, evidenceUrl, megabytes, otherArm, outcomeOf, score, truthTotals, type Arm,
} from './bimData';

const items = [...score.items].sort((a, b) => a.id.localeCompare(b.id));

const flippedOf = (arm: Arm) => score.summary[arm].false_alarm + score.summary[arm].truth_by_prediction.wrong.correct;

function StripRow({ arm }: { arm: Arm }) {
  const summary = score.summary[arm];
  const totals = truthTotals(arm);
  const flipped = flippedOf(arm);
  const adopted = arm === adoptedArm;
  return <div className={`bim-strip-row${adopted ? ' is-adopted' : ''}`}>
    <p className="bim-strip-label"><strong>{arm}</strong>{armLabel[arm]}{adopted ? '，已采用' : ''}</p>
    <div className="bim-strip-cells" aria-hidden="true">
      {items.map((item) => <span key={item.id} className={`bim-cell bim-cell--${outcomeOf(item.truth, item[arm])}`}/>)}
    </div>
    <p className="bim-strip-legend">
      {summary.detected_wrong > 0 && <span><i className="bim-cell bim-cell--caught" aria-hidden="true"/>找出错误 {summary.detected_wrong}/{totals.wrong}</span>}
      {summary.correct_confirmed > 0 && <span><i className="bim-cell bim-cell--cleared" aria-hidden="true"/>放行正确 {summary.correct_confirmed}/{totals.correct}</span>}
      {summary.review > 0 && <span><i className="bim-cell bim-cell--review" aria-hidden="true"/>转人工 {summary.review}</span>}
      {flipped > 0 && <span><i className="bim-cell bim-cell--false-alarm" aria-hidden="true"/>判反 {flipped}</span>}
    </p>
  </div>;
}

export function BimHero() {
  const summary = score.summary[adoptedArm];
  return <section className="bim-hero" aria-labelledby="bim-hero-title">
    <div className="bim-hero-main">
      <span className="bim-archive-label">归档 · 首轮盲测</span>
      <h2 id="bim-hero-title" tabIndex={-1}>首轮 {summary.n} 句，{adoptedArm} 找出 {summary.detected_wrong} 句错误</h2>
      <p className="bim-lede">K1 按新版模型核对门窗尺寸，确认 {summary.correct_confirmed} 句正确，误报 {summary.false_alarm} 句。</p>

      <div className="bim-hero-actions">
        <button type="button" className="btn btn-primary" onClick={() => jumpToSection('bim-blind-title')}>看逐题结果</button>
        <button type="button" className="btn btn-secondary" onClick={() => jumpToSection('bim-doors-title')}>查看门的变化</button>
        <a className="btn btn-secondary" href={evidenceUrl} download={archive.file}><Icon name="file" size={16}/>下载证据包<span className="bim-btn-note">{megabytes(archive.bytes)}</span></a>
      </div>

      <div className="bim-strip">
        <StripRow arm={adoptedArm}/>
        <StripRow arm={otherArm}/>
        <p className="bim-strip-note">每格一句，上下对照同一句。</p>
      </div>
    </div>

    <dl className="bim-titleblock" aria-label="核验信息">
      <div><dt>运行设备</dt><dd>国产 RISC-V 开发板 K1</dd></div>
      <div><dt>盲测样本</dt><dd>Bastide 门窗尺寸说明</dd></div>
      <div><dt>原文回查</dt><dd>两个案例，{caseSummary.fresh_lookback_rows} 条结果可查</dd></div>
      <div><dt>证据包</dt><dd>{archive.payload_files} 个文件</dd></div>
    </dl>
  </section>;
}
