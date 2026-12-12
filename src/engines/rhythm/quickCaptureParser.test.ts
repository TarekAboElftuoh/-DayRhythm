import { describe, expect, it } from 'vitest';
import {
  buildUnplacedCaptureTask,
  parseQuickCapture,
  removeCaptureChip,
} from './quickCaptureParser';

const TODAY = '2026-12-12';
const TOMORROW = '2026-12-13';

describe('quickCaptureParser (2A1)', () => {
  it('parses Arabic duration, tomorrow date, and priority without mangling the title', () => {
    const res = parseQuickCapture('مراجعة تقرير المبيعات 30 د بكرة !عاجل', TODAY);
    expect(res.title).toBe('مراجعة تقرير المبيعات');
    expect(res.durationMin).toBe(30);
    expect(res.dateIso).toBe(TOMORROW);
    expect(res.dateKind).toBe('tomorrow');
    expect(res.priority).toBe('high');
    expect(res.chips.map((c) => [c.kind, c.labelAr])).toEqual([
      ['duration', '30 د'],
      ['date', 'غداً'],
      ['priority', 'عاجل'],
    ]);
  });

  it('parses English tokens (45m, 1h, today, tomorrow, !high, !low)', () => {
    const a = parseQuickCapture('Ship release notes 45m tomorrow !high', TODAY);
    expect(a.title).toBe('Ship release notes');
    expect(a.durationMin).toBe(45);
    expect(a.dateIso).toBe(TOMORROW);
    expect(a.priority).toBe('high');

    const b = parseQuickCapture('Deep reading 1h today !low', TODAY);
    expect(b.title).toBe('Deep reading');
    expect(b.durationMin).toBe(60);
    expect(b.dateIso).toBe(TODAY);
    expect(b.dateKind).toBe('today');
    expect(b.priority).toBe('low');
    expect(b.chips.find((c) => c.kind === 'duration')?.labelAr).toBe('ساعة');
  });

  it('supports Arabic-Indic digits, fractional hours, and Arabic date/duration phrases', () => {
    const a = parseQuickCapture('قراءة ٣٠ دقيقة اليوم !متوسط', TODAY);
    expect(a.title).toBe('قراءة');
    expect(a.durationMin).toBe(30);
    expect(a.dateIso).toBe(TODAY);
    expect(a.priority).toBe('medium');

    const b = parseQuickCapture('مشي نصف ساعة غداً', TODAY);
    expect(b.title).toBe('مشي');
    expect(b.durationMin).toBe(30);
    expect(b.dateIso).toBe(TOMORROW);

    const c = parseQuickCapture('ورشة عمل 1.5h', TODAY);
    expect(c.title).toBe('ورشة عمل');
    expect(c.durationMin).toBe(90);
    expect(c.chips[0].labelAr).toBe('1 س 30 د');
  });

  it('preserves URLs and normal numbers inside the task title untouched', () => {
    const res = parseQuickCapture('شراء 2 كيلو تفاح وفتح https://example.com/today/1h 15 د !low', TODAY);
    expect(res.title).toBe('شراء 2 كيلو تفاح وفتح https://example.com/today/1h');
    expect(res.durationMin).toBe(15);
    expect(res.dateIso).toBeUndefined();
    expect(res.priority).toBe('low');
  });

  it('removes a parsed chip smoothly from the draft and re-parses cleanly', () => {
    const draft = 'اتصال بالمورد 30 د بكرة !high';
    const first = parseQuickCapture(draft, TODAY);
    const dateChip = first.chips.find((c) => c.kind === 'date')!;
    const afterDateRemoved = removeCaptureChip(draft, dateChip);
    expect(afterDateRemoved).toBe('اتصال بالمورد 30 د !high');

    const second = parseQuickCapture(afterDateRemoved, TODAY);
    expect(second.title).toBe('اتصال بالمورد');
    expect(second.dateIso).toBeUndefined();
    expect(second.durationMin).toBe(30);
    expect(second.priority).toBe('high');

    const durChip = second.chips.find((c) => c.kind === 'duration')!;
    const afterDurRemoved = removeCaptureChip(afterDateRemoved, durChip);
    expect(afterDurRemoved).toBe('اتصال بالمورد !high');

    const prioChip = parseQuickCapture(afterDurRemoved, TODAY).chips[0];
    expect(removeCaptureChip(afterDurRemoved, prioChip)).toBe('اتصال بالمورد');
  });

  it('builds an untimed DayTask that always lands in the unplaced tray, never on the live timeline', () => {
    const parsed = parseQuickCapture('كتابة الخطة 45m بكرة !high', TODAY);
    const task = buildUnplacedCaptureTask(parsed, { defaultDateIso: TODAY, nowMs: 1_700_000_000_000 });
    expect(task).not.toBeNull();
    expect(task!.title).toBe('كتابة الخطة');
    expect(task!.scheduledDate).toBe(TOMORROW);
    expect(task!.dueDate).toBe(TOMORROW);
    expect(task!.scheduledTime).toBeUndefined();
    expect(task!.durationMin).toBe(45);
    expect(task!.priority).toBe('high');
    expect(task!.completed).toBe(false);

    // Rejects rule-only input with empty remaining title
    const empty = parseQuickCapture('30 د !high', TODAY);
    expect(buildUnplacedCaptureTask(empty, { defaultDateIso: TODAY, nowMs: 1_700_000_000_000 })).toBeNull();
  });
});
