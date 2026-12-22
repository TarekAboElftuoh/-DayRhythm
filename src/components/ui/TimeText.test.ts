import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TimeRange, TimeText } from './TimeText';

const range = (from: string, to: string) =>
  renderToStaticMarkup(React.createElement(TimeRange, { from, to }));
const single = (value: string) => renderToStaticMarkup(React.createElement(TimeText, { value }));

describe('TimeText / TimeRange', () => {
  it('keeps only digits in the LTR bdi, with ص/م after them', () => {
    expect(single('11:54 ص')).toBe('<span dir="rtl" class="whitespace-nowrap"><bdi dir="ltr">11:54</bdi> ص</span>');
    expect(single('7ص')).toContain('<bdi dir="ltr">7</bdi> ص');
  });

  it('writes both periods for a range crossing noon or midnight', () => {
    expect(range('11:54 ص', '12:14 م')).toContain('<bdi dir="ltr">11:54</bdi> ص – <bdi dir="ltr">12:14</bdi> م');
    expect(range('11:30 م', '05:00 ص')).toContain('<bdi dir="ltr">11:30</bdi> م – <bdi dir="ltr">05:00</bdi> ص');
  });

  it('writes a shared period once, at the end', () => {
    expect(range('04:58 ص', '05:43 ص')).toContain('<bdi dir="ltr">04:58</bdi> – <bdi dir="ltr">05:43</bdi> ص');
  });

  it('keeps a day prefix outside the digits', () => {
    expect(single('اليوم · 10:00 ص')).toContain('<bdi>اليوم</bdi> · <bdi dir="ltr">10:00</bdi> ص');
  });

  it('leaves English labels whole and LTR', () => {
    expect(range('11:54 AM', '12:14 PM')).toBe('<bdi dir="ltr">11:54 AM – 12:14 PM</bdi>');
  });
});
