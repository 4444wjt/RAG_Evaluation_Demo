import { Icon } from '../../components/Icon';
import { archive, beijingTime, caseSummary, evidenceUrl, fileName, megabytes } from './bimData';

const resultLabel: Record<string, string> = { '08-changes': '模型变化', '09-documents': '文档核对', '10-lookback': '原文回查' };

export function BimEvidence() {
  const results = Object.entries(caseSummary.results);
  return <section className="bim-section bim-evidence-pack" aria-labelledby="bim-pack-title">
    <header className="bim-section-head">
      <span className="bim-archive-label">归档 · 首轮文件</span>
      <h2 id="bim-pack-title" tabIndex={-1}>首轮证据包</h2>
      <p>压缩包内有首轮盲测的输入、输出、计分文件和 K1 日志。</p>
    </header>

    <div className="bim-pack">
      <dl className="bim-pack-facts">
        <div><dt>文件</dt><dd>{archive.file}</dd></div>
        <div><dt>大小</dt><dd>{megabytes(archive.bytes)}</dd></div>
        <div><dt>内含</dt><dd>{archive.payload_files} 个文件</dd></div>
        <div><dt>生成</dt><dd>{beijingTime(archive.created_utc)}（北京时间）</dd></div>
      </dl>
      <a className="btn btn-primary bim-pack-download" href={evidenceUrl} download={archive.file}><Icon name="file" size={16}/>下载 {archive.file}</a>
    </div>

    <details className="bim-more">
      <summary><Icon name="chevron" size={14}/>核对方法与指纹</summary>
      <div className="bim-more-body">
        <p>下载后计算压缩包的 SHA-256，应与下面第一行一致。</p>
        <pre className="bim-raw"><code>{`certutil -hashfile ${archive.file} SHA256\nsha256sum ${archive.file}\nshasum -a 256 ${archive.file}`}</code></pre>
        <p className="bim-more-hint">三条命令依次适用于 Windows、Linux 和 macOS。</p>
        <p className="bim-hashes-title">相关文件的 SHA-256</p>
        <dl className="bim-hashes">
          <div><dt>压缩包 {archive.file}</dt><dd><code>{archive.sha256}</code></dd></div>
          <div><dt>包内文件清单</dt><dd><code>{archive.manifest_sha256}</code></dd></div>
          <div><dt>判定前冻结的清单</dt><dd><code>{caseSummary.frozen_sha256}</code></dd></div>
          <div><dt>盲测计分</dt><dd><code>{caseSummary.blind_score_sha256}</code></dd></div>
          {results.map(([path, sha]) => {
            const step = path.split('/')[1] ?? path;
            return <div key={path}><dt>{resultLabel[step] ?? step} {fileName(path)}</dt><dd><code>{sha}</code></dd></div>;
          })}
        </dl>
      </div>
    </details>
  </section>;
}
