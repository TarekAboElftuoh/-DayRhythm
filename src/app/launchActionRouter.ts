import {
  NATIVE_LAUNCH_ROUTES,
  NATIVE_LAUNCH_TASK_PREFIX,
  type NativeLaunchRoute,
} from '../services/nativeBridgeTypes';
import { parseWidgetDeepLink, type WidgetDeepLink } from '../services/widgetDeepLinkBus';

const STATIC_LAUNCH_SET = new Set<string>(NATIVE_LAUNCH_ROUTES);

export type ParsedLaunchAction =
  | { kind: 'chat' }
  | { kind: 'voice' }
  | { kind: 'meeting' }
  | WidgetDeepLink;

/** True when `raw` is a locked native launch route (`water`, `focus`, `next_dose`, `chat`, `voice`, `add_task`, `open_habits`, `open_schedule`, `open_task:<id>`). */
export function isNativeLaunchRoute(raw: string | null | undefined): raw is NativeLaunchRoute {
  const value = (raw ?? '').trim();
  if (!value) return false;
  if (STATIC_LAUNCH_SET.has(value)) return true;
  if (value.startsWith(NATIVE_LAUNCH_TASK_PREFIX)) {
    return value.slice(NATIVE_LAUNCH_TASK_PREFIX.length).trim().length > 0;
  }
  return false;
}

/** Parses both cold-start `?action=` and warm-start `dayrhythm:widget-action` values. */
export function parseLaunchAction(raw: string | null | undefined): ParsedLaunchAction | null {
  const value = (raw ?? '').trim();
  if (!value) return null;
  if (value === 'chat') return { kind: 'chat' };
  if (value === 'voice') return { kind: 'voice' };
  if (value === 'meeting') return { kind: 'meeting' };
  return parseWidgetDeepLink(value);
}

export interface LaunchActionHandlers {
  openDashboard: () => void;
  openAssistant: (autoVoice: boolean) => void;
  logWaterShortcut: () => void;
  enableMeetingQuiet: () => void;
  openFocus?: () => void;
  publishDeepLink: (link: WidgetDeepLink) => void;
}

export function dispatchLaunchAction(
  raw: string | null | undefined,
  handlers: LaunchActionHandlers,
): ParsedLaunchAction | null {
  const parsed = parseLaunchAction(raw);
  if (!parsed) return null;
  if (parsed.kind === 'chat') {
    handlers.openAssistant(false);
    return parsed;
  }
  if (parsed.kind === 'voice') {
    handlers.openAssistant(true);
    return parsed;
  }
  handlers.openDashboard();
  if (parsed.kind === 'water') {
    handlers.logWaterShortcut();
    return parsed;
  }
  if (parsed.kind === 'meeting') {
    handlers.enableMeetingQuiet();
    return parsed;
  }
  if (parsed.kind === 'focus') {
    handlers.openFocus?.();
    handlers.publishDeepLink(parsed);
    return parsed;
  }
  handlers.publishDeepLink(parsed);
  return parsed;
}
