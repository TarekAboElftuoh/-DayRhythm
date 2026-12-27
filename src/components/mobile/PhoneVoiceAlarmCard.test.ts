import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { VoiceAlarmState } from '../../services/voiceAlarmBridge';
import { PhoneVoiceAlarmCard } from './PhoneVoiceAlarmCard';

function render(patch: Partial<VoiceAlarmState> = {}): string {
  const state: VoiceAlarmState = { v: 1, supported: true, mic: 'granted', ...patch };
  return renderToStaticMarkup(createElement(PhoneVoiceAlarmCard, { state }));
}

describe('PhoneVoiceAlarmCard', () => {
  it('stays hidden without a bridge state or when speech is unsupported', () => {
    expect(renderToStaticMarkup(createElement(PhoneVoiceAlarmCard))).toBe('');
    expect(render({ supported: false })).toBe('');
  });

  it('shows the granted state with no button and no voiceprint controls', () => {
    const html = render();
    expect(html).toContain('المايك مسموح');
    expect(html).not.toContain('<button');
    expect(html).not.toContain('بصمة');
    expect(html).toContain('الأدوية يدوي فقط');
  });

  it('offers the permission prompt or the system settings', () => {
    expect(render({ mic: 'denied' })).toContain('السماح بالمايك');
    expect(render({ mic: 'blocked' })).toContain('فتح إعدادات التطبيق');
  });

  it('says it is a trial unless testMode is explicitly false', () => {
    expect(render()).toContain('تجربة فقط');
    expect(render({ testMode: false })).not.toContain('تجربة فقط');
  });
});
