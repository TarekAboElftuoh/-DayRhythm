import { magnetLabelAr } from '../../engines/rhythm/habitMagnet';
import type { HabitMagnet } from '../../types/rhythm/habits';

export function HabitAnchorLabel({ link }: { link: HabitMagnet }) {
  return <>
    {magnetLabelAr(link)}
    {!link.untilPeriod && link.offsetMin ? <> بـ <bdi dir="ltr">{link.offsetMin}</bdi> د</> : null}
  </>;
}
