import { NumberScrub } from '../../ui/scrub/NumberScrub';

export function RefillAlertPicker({ value, onChange }: { value: number; onChange: (days: number) => void }) {
  return (
    <div className="grid gap-2">
      <span className="text-[13px] font-bold text-ink">تنبيه قبل نفاد المخزون</span>
      <NumberScrub value={value} min={1} max={14} unit={value >= 3 && value <= 10 ? 'أيام' : 'يوم'} label="أيام التنبيه" onChange={onChange} />
    </div>
  );
}
