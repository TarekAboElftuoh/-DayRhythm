import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AlertCard } from './AlertCard';
import { alertNameKey, collapseRepeatedTitle, dedupeAlertBody, labelRepeatsTitle, sameAlertName } from './alertNameDedupe';
import { calendarAlertText } from '../app/calendarAlertText';

const SRC = path.resolve(process.cwd(), 'src');
const JAVA_DIR = path.resolve(process.cwd(), 'native/android-webkit/app/src/main/java/app/dayrhythm/mobile');
const readJava = (name: string) => fs.readFileSync(path.join(JAVA_DIR, name), 'utf8');
const readSrc = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');

describe('alertNameKey normalization', () => {
  it.each([
    ['🚶 المشي', 'المشي'],
    ['🚶️ المشي (06:00 م)', 'المشي'],
    ['المشي · 6:00 م', 'المشي'],
    ['المشي 06:00', 'المشي'],
    ['التالي: 🚶 المشي (06:00 م)', 'المشي'],
    ['الآن: المشي', 'المشي'],
    ['🌙 منبه السحور', 'السحور'],
    ['💊 موعد الجرعة: فيتامين د', 'فيتامين د'],
    ['تذكير متابعة: فيتامين د', 'فيتامين د'],
    ['جرعة فيتامين د', 'فيتامين د'],
    ['⁦المشي⁩', 'المشي'],
    ['المشي  —  اليوم', 'المشي اليوم'],
  ])('%s -> %s', (raw, key) => expect(alertNameKey(raw)).toBe(key));

  it('treats decorated variants as the same item, different items as different', () => {
    expect(sameAlertName('🚶 المشي (06:00 م)', 'المشي')).toBe(true);
    expect(sameAlertName('المشي', 'الجري')).toBe(false);
    expect(sameAlertName('', '')).toBe(false);
  });
});

describe('label / title / body repeats', () => {
  it('label equal to or inside the title is a repeat', () => {
    expect(labelRepeatsTitle('منبه السحور', 'منبه السحور')).toBe(true);
    expect(labelRepeatsTitle('منبه الاستيقاظ', 'منبه الاستيقاظ والسحور')).toBe(true);
    expect(labelRepeatsTitle('منبه النوم', 'حان وقت النوم')).toBe(true);
    expect(labelRepeatsTitle('عادات اليوم', 'المشي')).toBe(false);
    expect(labelRepeatsTitle('ماء', 'ماءان')).toBe(false);
  });

  it('collapses a title that names the item twice', () => {
    expect(collapseRepeatedTitle('المشي — المشي')).toBe('المشي');
    expect(collapseRepeatedTitle('🚶 المشي · المشي')).toBe('🚶 المشي');
    expect(collapseRepeatedTitle('موعد الجرعة: فيتامين د')).toBe('موعد الجرعة: فيتامين د');
  });

  it('drops body lines that restate the title and trims a leading echo', () => {
    expect(dedupeAlertBody('المشي — المشي', 'المشي')).toBe('');
    expect(dedupeAlertBody('بدأ وقت السحور\nمنبه السحور · 6:00 ص', 'منبه السحور')).toBe('بدأ وقت السحور');
    expect(dedupeAlertBody('غروب الشمس (6:00 م) — وقت المغرب', 'غروب الشمس')).toBe('وقت المغرب');
    expect(dedupeAlertBody('المشي 30 دقيقة', 'المشي')).toBe('30 دقيقة');
    expect(dedupeAlertBody('وقت المغرب', 'غروب الشمس')).toBe('وقت المغرب');
    expect(dedupeAlertBody(undefined, 'x')).toBe('');
  });

  it('does not cut a different word that merely starts the same way', () => {
    expect(dedupeAlertBody('المشيمة', 'المشي')).toBe('المشيمة');
  });
});

describe('cards draw each name once', () => {
  const render = (size: 'compact' | 'large', data: Record<string, unknown>) => renderToStaticMarkup(createElement(AlertCard, {
    size, data: { time12h: '06:00 م', ...data } as never, doneLabel: 'تم', onDone: vi.fn(), onClose: vi.fn(),
  } as never));
  it.each(['compact', 'large'] as const)('%s: title + body "name — name" + label inside title', (size) => {
    const html = render(size, { title: 'المشي — المشي', description: 'المشي — المشي', sourceLabel: 'المشي' });
    expect(html.split('المشي')).toHaveLength(2);
  });
  it.each(['compact', 'large'] as const)('%s: suhoor label contained in a longer title shows no chip', (size) => {
    const html = render(size, { title: 'منبه الاستيقاظ والسحور', sourceLabel: 'منبه الاستيقاظ', description: '' });
    expect(html.split('منبه الاستيقاظ')).toHaveLength(2);
  });
  it('compact: body starting with the title keeps only the extra detail', () => {
    const html = render('compact', { title: 'غروب الشمس', sourceLabel: 'مواقيت شمسية', description: 'غروب الشمس (6:00 م) — وقت المغرب' });
    expect(html.split('غروب الشمس')).toHaveLength(2);
    expect(html).toContain('وقت المغرب');
  });
});

describe('sources and native bridges', () => {
  it('calendar alert body never restates the event title mid-text', () => {
    const r = calendarAlertText({ categoryAr: '📅 اجتماع الفريق', emojiPair: '📅', description: 'غرفة 3\nاجتماع الفريق · 9:00 ص' });
    expect(r.description).toBe('غرفة 3');
  });
  it('sunset and red-sun copy no longer repeat their own title', () => {
    const src = readSrc('app/reminderCheckers/prayerSolarCheckers.ts');
    expect(src).not.toContain('description: `غروب الشمس (');
    expect(src).not.toContain('description: `الشمس الحمراء ·');
  });
  it('web -> Android native body drops the label when it repeats the title', () => {
    const src = readSrc('app/presentAudioAlert.ts');
    expect(src).toContain('labelRepeatsTitle(item.sourceLabel, item.title)');
    expect(src).toContain('dedupeAlertBody(item.description, item.title)');
  });
  it('sanctuary silent notification and unlocked native model use the shared dedupe', () => {
    expect(readSrc('app/handleSanctuaryAlert.ts')).toContain('dedupeAlertBody(');
    expect(readSrc('components/mobileAlertModel.ts')).toContain('dedupeAlertBody(');
  });
  it('Android: one AlertNames key feeds every notification surface', () => {
    const names = readJava('AlertNames.java');
    for (const tag of ['التالي', 'الآن', 'منبه', 'جرعة', 'uFE0F', 'withoutEcho', 'within']) expect(names).toContain(tag);
    expect(readJava('LiveStatusText.java')).toContain('AlertNames.key(text)');
    expect(readJava('AlarmNotifier.java')).toContain('AlertNames.within(kindLabelAr, displayTitle)');
    expect(readJava('AlarmScreenViewBuilder.java')).toContain('AlertNames.within(sourceLabel, cleanTitle)');
    expect(readJava('LiveStatusNotificationBuilder.java')).toContain('AlertNames.withoutEcho(');
  });
  it('Windows draws alerts through the web card only (no native alert text)', () => {
    const form = fs.readFileSync(path.resolve(process.cwd(), 'native/windows-dotnet/SecondaryScreenAlertForm.cs'), 'utf8');
    expect(form).not.toMatch(/\.Text\s*=\s*.*(title|description)/i);
  });
});
