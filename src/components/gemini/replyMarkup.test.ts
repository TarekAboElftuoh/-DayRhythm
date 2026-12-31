import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ReplyText } from './ReplyText';
import { parseReply, parseRuns } from './replyMarkup';

const text = (runs: { text: string }[]) => runs.map((r) => r.text).join('');

describe('assistant reply marks', () => {
  it('turns timed bullets into rows and keeps the words around them', () => {
    const blocks = parseReply('أقترح:\n\n- **3:15 م** مراجعة العقد\n- **4:30 م**: مشي\n\nتحب أكمل؟');
    expect(blocks.map((b) => b.kind)).toEqual(['text', 'list', 'text']);
    const list = blocks[1];
    if (list.kind !== 'list') throw new Error('expected a list');
    expect(list.items.map((i) => [i.time, text(i.runs)])).toEqual([['03:15 م', 'مراجعة العقد'], ['04:30 م', 'مشي']]);
  });

  it('reads plain, bold-title and hour-only times, and leaves other numbers alone', () => {
    const items = (raw: string) => { const b = parseReply(raw)[0]; return b.kind === 'list' ? b.items : []; };
    expect(items('- 7 ص رياضة')[0]).toEqual({ time: '07:00 ص', runs: [{ text: 'رياضة', bold: false }] });
    expect(items('- **9:00 م نوم**')[0]).toEqual({ time: '09:00 م', runs: [{ text: 'نوم', bold: true }] });
    expect(items('- 45 مهمة')[0].time).toBeNull();
    expect(items('* 2 كوب ماء')[0].time).toBeNull();
    expect(items('- 3 مرات في اليوم')[0]).toEqual({ time: null, runs: [{ text: '3 مرات في اليوم', bold: false }] });
  });

  it('never shows a mark that is still open while the reply arrives', () => {
    const full = 'عندك **وقت** الآن\n- **3:15 م** عقد\n- **مهم** جدا';
    for (let i = 1; i <= full.length; i++) {
      const html = renderToStaticMarkup(createElement(ReplyText, { text: full.slice(0, i) }));
      expect(html.replace(/\*(?!\*)/g, ''), full.slice(0, i)).not.toContain('**');
      expect(html).not.toContain('**');
    }
    expect(parseRuns('أ **ب')).toEqual([{ text: 'أ ', bold: false }, { text: 'ب', bold: false }]);
  });

  it('does not lose text and escapes markup', () => {
    const raw = 'سطر أول\n\nسطر - ثاني\n5 * 3 = 15';
    expect(parseReply(raw)).toEqual([{ kind: 'text', runs: [{ text: raw, bold: false }] }]);
    expect(renderToStaticMarkup(createElement(ReplyText, { text: '- <img src=x>' }))).toContain('&lt;img');
  });
});
