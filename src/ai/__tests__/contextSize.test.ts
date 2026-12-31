import { describe, expect, it } from 'vitest';
import { buildChatSystemInstruction } from '../../services/gemini/chatPromptBuilder';
import { ADVISOR_PROMPT_AR } from '../advisorPrompt';
import { getLiveSnapshotObject } from '../liveSnapshot';
import { runDirectAction } from '../registry';
import '../snapshotSlices';
import { busyPayload, NOW, TODAY } from './fixtures';

type Day = { tasks: Array<{ id: string }>; openTasks: Array<Record<string, unknown>> };
const readDay = async () => (await runDirectAction(
  { name: 'get_day', args: { dateIso: TODAY } }, { payload: busyPayload(), now: NOW })) as Day;

describe('context compactness', () => {
  it('lists each task once, without repeated list titles or status', async () => {
    const { tasks, openTasks } = await readDay();
    const ids = [...tasks, ...openTasks as Day['tasks']].map((task) => task.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(10);
    expect(openTasks.every((task) => !('status' in task) && !('taskListTitle' in task))).toBe(true);
    // The same day was 2278 characters before the overlap was removed.
    expect(JSON.stringify(await readDay()).length).toBeLessThan(1300);
  });

  it('leaves null sync and coordinate noise out of the snapshot', () => {
    const snapshot = getLiveSnapshotObject(busyPayload(), { now: NOW, todayIso: TODAY });
    expect(snapshot.sync).toEqual({ status: 'online' });
    expect(snapshot.location).toEqual({ city: expect.any(String) });
    expect(snapshot).not.toHaveProperty('weather');
    expect(snapshot).not.toHaveProperty('meds');
  });

  it('sends the Egyptian rules once, in normal and lean prompts', () => {
    for (const lean of [false, true]) {
      const { systemInstruction } = buildChatSystemInstruction(busyPayload(), { lean });
      expect(systemInstruction.split('فهم العامية')).toHaveLength(2);
    }
    expect(ADVISOR_PROMPT_AR.length).toBeLessThan(1600);
  });
});
