import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorialReviewView } from '../features/editorial/EditorialReviewView';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { vi.restoreAllMocks(); });

async function downloadReport() {
  let downloaded: Blob | undefined;
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL(blob: Blob) { downloaded = blob; return 'blob:editorial'; }
    static revokeObjectURL() {}
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  fireEvent.click(screen.getByRole('button', { name: '导出复核记录' }));
  expect(downloaded).toBeDefined();
  const body = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(downloaded!);
  });
  return JSON.parse(body);
}

describe('editorial review', () => {
  it('keeps the original version with the historical decision across a reload and exports both dates', async () => {
    const first = render(<EditorialReviewView/>);
    fireEvent.click(screen.getByRole('button', { name: /回顾 2018 年的申请条件/ }));
    expect(screen.getByRole('link', { name: /打开旧版原文/ }).getAttribute('href')).toMatch(/#page=6$/);
    fireEvent.click(screen.getByRole('radio', { name: '保留' }));
    fireEvent.change(screen.getByLabelText('依据条文'), { target: { value: 'old' } });
    fireEvent.change(screen.getByLabelText(/复核意见/), { target: { value: '回顾 2018 年，按当时施行的条文保留二年。' } });
    fireEvent.click(screen.getByRole('button', { name: '保存本条' }));
    first.unmount();
    render(<EditorialReviewView/>);
    fireEvent.click(screen.getByRole('button', { name: /回顾 2018 年的申请条件/ }));
    expect(screen.getByRole('radio', { name: '保留' })).toBeChecked();
    expect(screen.getByLabelText('依据条文')).toHaveValue('old');
    const report = await downloadReport();
    expect(report.sources.new.effectiveDate).toBe('2024-09-05');
    expect(report.cases.find((entry: { id: string }) => entry.id === 'historical-fundraising').review).toMatchObject({
      decision: 'keep', note: '回顾 2018 年，按当时施行的条文保留二年。',
      source: { version: 'old', article: 22, effectiveDate: '2016-09-01', pages: [6, 7], provenance: '旧版原引', locatorRank: null },
    });
  });

  it('shows and exports a program-only article as a ranked candidate after the editor selects it', async () => {
    render(<EditorialReviewView/>);
    fireEvent.click(screen.getByRole('button', { name: /应急救助的条号/ }));
    fireEvent.click(screen.getByRole('radio', { name: '修改' }));
    expect(screen.getByRole('option', { name: /第70条.*修改决定核定.*K1 第 1 位/ })).toHaveValue('new:70');
    expect(screen.getByRole('option', { name: /第3条.*仅程序候选.*K1 第 2 位/ })).toHaveValue('new:3');
    fireEvent.change(screen.getByLabelText('依据条文'), { target: { value: 'new:3' } });
    fireEvent.change(screen.getByLabelText(/修订后的稿件陈述/), { target: { value: '新版第三条将救助突发事件造成的损害列入慈善活动。' } });
    fireEvent.click(screen.getByRole('button', { name: '保存本条' }));
    const report = await downloadReport();
    const item = report.cases.find((entry: { id: string }) => entry.id === 'emergency-reference');
    expect(item.review.source).toMatchObject({ key: 'new:3', version: 'new', article: 3, provenance: '仅程序候选', locatorRank: 2 });
  });

  it('requires an actual revision and sends an incomplete original to the pending list', () => {
    render(<EditorialReviewView/>);
    fireEvent.click(screen.getByRole('radio', { name: '修改' }));
    fireEvent.change(screen.getByLabelText('依据条文'), { target: { value: 'new:22' } });
    const revision = screen.getByLabelText(/修订后的稿件陈述/);
    fireEvent.change(revision, { target: { value: '按现行《慈善法》第二十二条，依法登记满二年的慈善组织，可以申请公开募捐资格。' } });
    fireEvent.click(screen.getByRole('button', { name: '保存本条' }));
    expect(screen.getByRole('alert')).toHaveTextContent('与原稿相同');
    fireEvent.change(revision, { target: { value: '依法登记满一年的慈善组织，可以申请公开募捐资格。' } });
    fireEvent.click(screen.getByRole('button', { name: '保存本条' }));
    expect(screen.getByRole('button', { name: /募捐申请年限.*已修改/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /只看待核/ }));
    expect(screen.queryByRole('button', { name: /募捐申请年限/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '稿件摘录缺字' })).toBeVisible();
    expect(screen.getByRole('radio', { name: '修改' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: '保留' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: '待核' })).toBeChecked();
    expect(screen.queryByRole('link', { name: /打开旧版原文/ })).not.toBeInTheDocument();
  });

  it('retains an exportable decision in the open page if browser storage refuses writes', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    render(<EditorialReviewView/>);
    fireEvent.click(screen.getByRole('button', { name: /只看待核/ }));
    fireEvent.change(screen.getByLabelText(/复核意见/), { target: { value: '向供稿方补取原页。' } });
    fireEvent.click(screen.getByRole('button', { name: '保存本条' }));
    expect(screen.getByRole('alert')).toHaveTextContent('仅保留在本页');
    expect(screen.getByRole('button', { name: '导出复核记录' })).toBeEnabled();
    expect(localStorage.length).toBe(0);
  });
});
