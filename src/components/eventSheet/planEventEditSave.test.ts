import { describe, expect, it, vi } from 'vitest';
import { executeEventEditSavePlan, planEventEditSave } from './planEventEditSave';

const BASE = {
  editable: true,
  seedTitle: 'اجتماع الفريق',
  title: 'اجتماع الفريق',
  seedDescription: 'ملاحظات قديمة',
  description: 'ملاحظات قديمة',
  seedStartMin: 600,
  startMin: 600,
  seedDurationMin: 30,
  durationMin: 30,
};

describe('planEventEditSave', () => {
  it('plans close-only when neither details nor time changed', () => {
    const plan = planEventEditSave(BASE);
    expect(plan).toEqual({
      canSave: true,
      detailsPatch: null,
      saveTime: false,
      timeScope: 'today',
      closeOnly: true,
    });
  });

  it('keeps untouched description as undefined when only title changed', () => {
    const plan = planEventEditSave({ ...BASE, title: '  اجتماع جديد  ' });
    expect(plan.canSave).toBe(true);
    expect(plan.detailsPatch).toEqual({ title: 'اجتماع جديد', description: undefined });
    expect(plan.saveTime).toBe(false);
  });

  it('sends description when edited (including clearing to empty string)', () => {
    const plan = planEventEditSave({ ...BASE, description: '' });
    expect(plan.detailsPatch).toEqual({ title: 'اجتماع الفريق', description: '' });
  });

  it('rejects empty title when editable', () => {
    const plan = planEventEditSave({ ...BASE, title: '   ' });
    expect(plan.canSave).toBe(false);
    expect(plan.detailsPatch).toBeNull();
  });

  it('ignores details diff when not editable and saves time only', () => {
    const plan = planEventEditSave({
      ...BASE,
      editable: false,
      title: 'تغيير محظور',
      startMin: 630,
    });
    expect(plan.canSave).toBe(true);
    expect(plan.detailsPatch).toBeNull();
    expect(plan.saveTime).toBe(true);
  });
});

describe('executeEventEditSavePlan', () => {
  it('saves details first, then saves time with today scope', async () => {
    const order: string[] = [];
    const saveDetails = vi.fn(async () => {
      order.push('details');
      return true;
    });
    const saveTime = vi.fn(async (scope: 'today') => {
      order.push(`time:${scope}`);
    });
    const onClose = vi.fn(() => {
      order.push('close');
    });

    const plan = planEventEditSave({ ...BASE, title: 'عنوان محدث', durationMin: 60 });
    const outcome = await executeEventEditSavePlan(plan, { saveDetails, saveTime, onClose });

    expect(outcome).toBe('saved');
    expect(order).toEqual(['details', 'time:today']);
    expect(saveDetails).toHaveBeenCalledWith({ title: 'عنوان محدث', description: undefined });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('aborts and stays open if details save fails', async () => {
    const saveDetails = vi.fn(async () => false);
    const saveTime = vi.fn();
    const onClose = vi.fn();

    const plan = planEventEditSave({ ...BASE, title: 'عنوان محدث', startMin: 660 });
    const outcome = await executeEventEditSavePlan(plan, { saveDetails, saveTime, onClose });

    expect(outcome).toBe('aborted');
    expect(saveTime).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes directly when details-only save succeeds or nothing changed', async () => {
    const saveDetails = vi.fn(async () => true);
    const saveTime = vi.fn();
    const onClose = vi.fn();

    const detailsOnly = planEventEditSave({ ...BASE, description: 'وصف جديد' });
    expect(await executeEventEditSavePlan(detailsOnly, { saveDetails, saveTime, onClose })).toBe('saved');
    expect(saveTime).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);

    const noop = planEventEditSave(BASE);
    expect(await executeEventEditSavePlan(noop, { saveDetails, saveTime, onClose })).toBe('closed');
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
