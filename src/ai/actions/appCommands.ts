import type { AppCommandProposal } from '../../types/rhythm/aiActions';
import { actionTool, isRecord, parseAll } from './common';

type Command = Exclude<AppCommandProposal['operation'], 'open_screen'>;
const commands: Command[] = ['refresh_gps', 'backup_now', 'refresh_workspace', 'export_backup', 'check_update', 'ring_phone', 'clear_silent_inbox'];

export const APP_COMMAND_TOOL = actionTool('propose_app_commands', 'اقترح أمر تطبيق واحدًا بعد الموافقة.', 'appCommands', {
  operation: { type: 'STRING', enum: [...commands, 'open_screen'] },
  screen: { type: 'STRING', description: 'معرّف شاشة أو قسم إعدادات متاح' },
});

export function sanitizeAppCommand(raw: unknown): AppCommandProposal | null {
  if (!isRecord(raw)) return null;
  const { operation, screen } = raw;
  if (operation === 'open_screen') {
    return Object.keys(raw).length === 2 && typeof screen === 'string' && /^[a-zA-Z][\w-]*(?:[./:][\w-]+)?$/.test(screen)
      ? { operation, screen } : null;
  }
  const command = commands.find(c => c === operation);
  return command && Object.keys(raw).length === 1 ? { operation: command } : null;
}

type Handler = () => void | Promise<unknown>;
export type AppCommandDeps = Partial<Record<Command, Handler>> & { screens?: ReadonlyMap<string, Handler> };

/** Called by the confirmation handler. The host supplies only available commands and destinations. */
export async function executeAppCommands(items: readonly unknown[], deps: AppCommandDeps) {
  const actions = parseAll(items, sanitizeAppCommand, 'أمر غير صالح');
  if (actions.length !== 1) throw new Error('أمر واحد في كل مرة');
  const [action] = actions;
  const run = action.operation === 'open_screen' ? deps.screens?.get(action.screen) : deps[action.operation];
  if (!run) throw new Error('الأمر غير متاح الآن');
  await run();
}
