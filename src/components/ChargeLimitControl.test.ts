import { Children, createElement, isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ChargeLimitButtons } from './ChargeLimitControl';
import { BatteryTelemetryCard } from './overlay/BatteryTelemetryCard';

interface ButtonProps {
  children?: ReactNode;
  onClick?: () => void;
}

function nodeText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return Children.toArray(node).map(nodeText).join('');
  if (isValidElement<ButtonProps>(node)) return nodeText(node.props.children);
  return '';
}

function click(node: ReactNode, label: string): void {
  if (!findAndClick(node, label)) throw new Error(`Button not found: ${label}`);
}

function findAndClick(node: ReactNode, label: string): boolean {
  for (const child of Children.toArray(node)) {
    if (!isValidElement<ButtonProps>(child)) continue;
    if (child.type === 'button' && nodeText(child.props.children) === label && child.props.onClick) {
      child.props.onClick();
      return true;
    }
    if (findAndClick(child.props.children, label)) return true;
  }
  return false;
}

function desktopCard(value: number, hasStaleLimit: boolean): string {
  return renderToStaticMarkup(createElement(BatteryTelemetryCard, {
    phoneChargeLimitPct: value,
    onChangeChargeLimit: vi.fn(),
    batteryFresh: hasStaleLimit,
    batteryAtLimit: false,
    batteryEtaLabel: '',
    phoneBattery: hasStaleLimit
      ? { levelPct: 75, charging: true, chargeLimitPct: 90, chargeTimeRemainingMin: 20, deviceLabel: 'OnePlus 12R', updatedAtMs: 1 }
      : null,
  }));
}

describe('phone battery limit controls', () => {
  it.each([80, 85, 90, 95])('selects %i percent with offline or stale telemetry', (percent) => {
    let value = percent === 90 ? 85 : 90;
    const onChange = vi.fn((next: number) => { value = next; });
    const buttons = ChargeLimitButtons({
      value, confirming: false, setConfirming: vi.fn(), confirmationId: 'confirm', trigger: { current: null }, onChange,
    });

    click(buttons, `${percent}%`);

    expect(onChange).toHaveBeenCalledExactlyOnceWith(percent);
    for (const stale of [false, true]) {
      const html = desktopCard(value, stale);
      const selected = Array.from(html.matchAll(/<button[^>]*aria-pressed="true"[^>]*><bdi dir="ltr">(\d+)%<\/bdi>/g));
      expect(selected.map((match) => match[1])).toEqual([String(percent)]);
      expect(html).toContain(`تنبيه الشحن عند <bdi dir="ltr">${percent}%</bdi>`);
      expect(html).not.toContain('تأكيد حد تنبيه الشحن');
    }
  });

  it('keeps the current limit on cancel and applies 100% only on confirmation', () => {
    let confirming = false;
    let value = 85;
    const onChange = vi.fn((next: number) => { value = next; });
    const buttons = () => ChargeLimitButtons({
      value, confirming, setConfirming: (open) => { confirming = open; },
      confirmationId: 'confirm', trigger: { current: null }, onChange,
    });

    click(buttons(), '100%');
    expect(confirming).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    expect(renderToStaticMarkup(buttons())).toContain('ضبط تنبيه الشحن عند <bdi dir="ltr">100%</bdi>');
    click(buttons(), 'إلغاء');
    expect(confirming).toBe(false);
    expect(value).toBe(85);
    expect(onChange).not.toHaveBeenCalled();

    click(buttons(), '100%');
    click(buttons(), 'تأكيد');
    expect(confirming).toBe(false);
    expect(onChange).toHaveBeenCalledExactlyOnceWith(100);
    expect(value).toBe(100);
  });
});
