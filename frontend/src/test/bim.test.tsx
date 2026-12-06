import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BuildingVerificationView } from '../features/BuildingVerificationView';
import rawResult from '../fixtures/bastide/D1.json?raw';
import { labHash, parseLabHash } from '../labRoute';

describe('Bastide K1 建筑变更核验', () => {
  it('exposes the case deep link and the original archived bytes', () => {
    expect(parseLabHash(labHash('bim', false))).toEqual({ target: 'lab', view: 'bim' });
    expect(createHash('sha256').update(rawResult).digest('hex')).toBe('27c42f8f95599be5f7fd4a83a72caa9fcd971dd194dc007e34bda6277d8dd9ff');
  });

  it('jumps to each outline heading and opens the original D1 table without leaving the case', () => {
    render(<BuildingVerificationView/>);
    const nav = within(screen.getByRole('navigation', { name: '本页目录' }));
    const originalHash = window.location.hash;
    const targets = [
      ['第二轮结果', 'bim-r2-title'], ['分项计分', 'bim-r2-scores'], ['K1 测速', 'bim-r2-timing'],
      ['多核、x86 与 RVV', 'bim-performance-title'],
      ['证据包', 'bim-r2-evidence'], ['首轮对照', 'bim-hero-title'], ['首轮逐题结果', 'bim-blind-title'], ['门的变化', 'bim-doors-title'],
      ['Duplex 门 A/B', 'bim-case-duplex'], ['Bastide D1 净宽', 'bim-case-bastide'],
      ['D1 原表', 'bim-original-title'], ['首轮证据包', 'bim-pack-title'],
    ];
    expect(nav.getAllByRole('button')).toHaveLength(targets.length);
    for (const [label, id] of targets) {
      const item = nav.getByRole('button', { name: label });
      fireEvent.click(item);
      expect(document.getElementById(id)).toHaveFocus();
      expect(item).toHaveAttribute('aria-current', 'location');
    }
    expect(document.querySelector('details.bim-legacy')).toHaveAttribute('open');
    expect(window.location.hash).toBe(originalHash);
  });

  it('shows the verified multicore, x86 and RVV observations with the three original CSV downloads', () => {
    render(<BuildingVerificationView/>);
    const result = within(screen.getByRole('region', { name: '多核、x86 与 RVV（归档）' }));
    const rows = within(result.getByRole('table')).getAllByRole('row');
    expect(rows[1]).toHaveTextContent(/K1 多核.*106\.056 秒.*51\.976 秒.*2\.04×/);
    expect(rows[2]).toHaveTextContent(/Ryzen 7 8745HS.*12\.803 秒.*7\.035 秒/);
    expect(rows[3]).toHaveTextContent(/575\.829 毫秒.*644\.846 毫秒.*0\.893×/);
    expect(rows[4]).toHaveTextContent(/72\.738 秒.*49\.194 秒.*1\.48×/);
    expect(result.getByText(/8\.3 倍.*7\.4 倍.*12\.3 秒/)).toBeVisible();
    expect(result.getByText(/GCC 13\.2\.0.*0 个扫描循环.*9\/9.*2\.41%/)).toBeVisible();
    expect(result.getByText(/2\.28%.*0\.25%.*未计为 RVV 收益/)).toBeVisible();
    for (const [name, file, sha] of [
      ['多核与 x86 CSV', 'multicore.csv', 'bc38e5e6989b888428bcd29653024a4bbf3b2b4a5f8ea6c7b56ae03e4269c787'],
      ['RVV 扫描 CSV', 'rvv-scan.csv', '515d1f553ba60817f22a677dd078abf725a6d7e1bf144b7f128491cc49b73038'],
      ['C 批量构造 CSV', 'bulk.csv', 'e0741f397e48a7af889e247a29889f609c244ce0e2b18b612c26666b962838c3'],
    ]) {
      expect(result.getByRole('link', { name })).toHaveAttribute('download', file);
      expect(createHash('sha256').update(readFileSync(resolve(import.meta.dirname, '../fixtures/bim-performance', file))).digest('hex')).toBe(sha);
    }
  });

  it('leads with the second round, switches score groups and retains the first-round comparison', () => {
    render(<BuildingVerificationView/>);
    const titles = screen.getAllByRole('heading', { level: 2 });
    expect(titles[0]).toHaveTextContent('100 句盲测，检出 54 / 55 句错误');
    expect(screen.getByRole('heading', { name: /首轮 20 句/ })).toBeVisible();
    const section = within(screen.getByRole('region', { name: '分项计分' }));
    expect(section.getByRole('row', { name: /v3 主方法 100 54 \/ 55 45 0 1/ })).toBeVisible();
    fireEvent.click(section.getByRole('button', { name: '按模型' }));
    expect(section.getByRole('row', { name: /R2-A-new 35 24 \/ 25/ })).toBeVisible();
    fireEvent.click(section.getByRole('button', { name: '按题型' }));
    expect(section.getAllByRole('row')).toHaveLength(16);
    expect(section.getByRole('row', { name: /数值写错 12 11 \/ 12/ })).toBeVisible();
    expect(section.getByRole('row', { name: /常规毫米 9 无错句/ })).toBeVisible();
    const speed = within(screen.getByRole('region', { name: 'K1 测速' }));
    expect(speed.getByText(/比标量 C 慢 0\.236 秒/)).toBeVisible();
    expect(speed.getByRole('row', { name: /RVV C 24\.453 72\.774/ })).toBeVisible();
    expect(screen.getByRole('link', { name: '下载第二轮证据包' })).toHaveAttribute('download', 'bim-r2-with-rvv.tar.gz');
  });

  it('previews the blind results and exposes every sealed judgment by answer', () => {
    render(<BuildingVerificationView/>);
    const results = within(screen.getByRole('region', { name: '逐题结果' }));
    const rows = () => within(results.getByRole('list')).getAllByRole('listitem');
    expect(rows()).toHaveLength(3);
    fireEvent.click(results.getByRole('button', { name: '展开全部 20 句' }));
    expect(rows()).toHaveLength(20);
    fireEvent.click(results.getByRole('button', { name: /有错的句子/ }));
    expect(rows()).toHaveLength(3);
    fireEvent.click(results.getByRole('button', { name: '展开全部 12 句' }));
    expect(rows()).toHaveLength(12);
    for (const row of rows()) {
      expect(within(row).getByText('判为有错')).toBeVisible();
      expect(within(row).getByText('转人工复核')).toBeVisible();
    }
    fireEvent.click(results.getByRole('button', { name: /正确的句子/ }));
    fireEvent.click(results.getByRole('button', { name: '展开全部 8 句' }));
    expect(rows()).toHaveLength(8);
    fireEvent.click(results.getByRole('button', { name: '收起列表' }));
    expect(rows()).toHaveLength(3);
  });

  it('keeps each IFC field beside its schedule value and exposes the two exact source revisions', () => {
    render(<BuildingVerificationView/>);
    fireEvent.click(screen.getByText('查看 D1 门原始对照表和下载'));
    const table = within(screen.getByRole('table', { name: /模型与门窗表对照/ }));
    expect(within(table.getByRole('row', { name: /^门洞宽/ })).getAllByRole('cell').map(cell => cell.textContent))
      .toEqual(['1900', '1900', '1900', '1900', '0']);
    expect(within(table.getByRole('row', { name: /^净宽/ })).getAllByRole('cell').map(cell => cell.textContent))
      .toEqual(['830', '830', '860', '860', '+30']);
    expect(screen.getByRole('link', { name: '下载板端原始 JSON' })).toHaveAttribute('download', 'D1.json');
    fireEvent.click(screen.getByText('查看构件与版本依据'));
    for (const [label, revision] of [['旧版', '181dcc2d404902d55092852d7b89d770e9c9ebdc'], ['新版', 'ff44456a25565eb271db92cf8848229dd21cd313']]) {
      const source = within(screen.getByRole('region', { name: `${label}来源` }));
      expect(source.getByText('未填写')).toBeVisible();
      expect(source.getByRole('link', { name: '门窗表第 2 行' }).getAttribute('href')).toContain(revision);
    }
  });
});
