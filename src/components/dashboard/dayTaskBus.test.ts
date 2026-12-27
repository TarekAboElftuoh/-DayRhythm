import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayTask } from '../../types/rhythm/dayTask';

const sendEntity = vi.fn((..._args: unknown[]) => true);
vi.mock('../../services/spircClient', () => ({ sendEntity: (...args: unknown[]) => sendEntity(...args) }));

type Bus = typeof import('./dayTaskBus');
let bus: Bus;

const task = (id: string): DayTask => ({
  id, title: id, completed: false, listId: 'عام', priority: 'medium', subtasks: [], createdAt: 1, updatedAtMs: 1,
});

const makeSink = (fields: ReturnType<Bus['dayTaskBackupFields']> | null = null) => ({
  applyRemote: vi.fn(),
  mergeBackup: vi.fn((rows: readonly unknown[]) => rows.length),
  backupFields: vi.fn(() => (fields && fields.dayTasks && fields.dayTaskLists
    ? { dayTasks: fields.dayTasks, dayTaskLists: fields.dayTaskLists } : null)),
});

beforeEach(async () => {
  vi.resetModules();
  sendEntity.mockClear();
  bus = await import('./dayTaskBus');
});

afterEach(() => vi.clearAllMocks());

describe('dayTaskBus', () => {
  it('applyRemoteDayTask returns true with no sink, and delegates once registered', () => {
    expect(bus.applyRemoteDayTask('t_1', { id: 't_1' }, false)).toBe(true);
    const sink = makeSink();
    bus.registerDayTaskSink(sink);
    expect(bus.applyRemoteDayTask('t_1', { id: 't_1' }, true)).toBe(true);
    expect(sink.applyRemote).toHaveBeenCalledWith('t_1', { id: 't_1' }, true);
  });

  it('applyRemoteDayTask forwards a provided timestamp', () => {
    const sink = makeSink();
    bus.registerDayTaskSink(sink);
    const timestampMs = 0;
    bus.applyRemoteDayTask('t_1', { id: 't_1' }, false, timestampMs);
    expect(sink.applyRemote).toHaveBeenCalledWith('t_1', { id: 't_1' }, false, timestampMs);
  });

  it('dayTaskBackupFields is {} before registration and before hydration', () => {
    expect(bus.dayTaskBackupFields()).toEqual({});
    bus.registerDayTaskSink(makeSink(null));
    expect(bus.dayTaskBackupFields()).toEqual({});
  });

  it('dayTaskBackupFields returns sink fields once hydrated', () => {
    bus.registerDayTaskSink(makeSink({ dayTasks: [task('t_1')], dayTaskLists: ['x'] }));
    expect(bus.dayTaskBackupFields()).toEqual({ dayTasks: [task('t_1')], dayTaskLists: ['x'] });
  });

  it('non-array rows return 0 and never queue', () => {
    expect(bus.mergeDayTasksFromBackup(undefined, ['x'])).toBe(0);
    expect(bus.mergeDayTasksFromBackup({}, undefined)).toBe(0);
    const sink = makeSink();
    bus.registerDayTaskSink(sink);
    expect(sink.mergeBackup).not.toHaveBeenCalled();
    expect(bus.mergeDayTasksFromBackup('nope', [])).toBe(0);
    expect(sink.mergeBackup).not.toHaveBeenCalled();
  });

  it('queues one pending merge (latest wins) and flushes it on register', () => {
    expect(bus.mergeDayTasksFromBackup([task('old')], ['a'])).toBe(0);
    expect(bus.mergeDayTasksFromBackup([task('t_1'), task('t_2')], 'bad-lists')).toBe(0);
    const sink = makeSink();
    bus.registerDayTaskSink(sink);
    expect(sink.mergeBackup).toHaveBeenCalledTimes(1);
    expect(sink.mergeBackup).toHaveBeenCalledWith([task('t_1'), task('t_2')], undefined);
    bus.registerDayTaskSink(makeSink());
    expect(sink.mergeBackup).toHaveBeenCalledTimes(1);
  });

  it('delegates merges directly when a sink is registered', () => {
    const sink = makeSink();
    bus.registerDayTaskSink(sink);
    expect(bus.mergeDayTasksFromBackup([task('t_1')], ['a'])).toBe(1);
    expect(sink.mergeBackup).toHaveBeenCalledWith([task('t_1')], ['a']);
  });

  it('unsubscribe detaches only its own sink', () => {
    const first = makeSink();
    const off = bus.registerDayTaskSink(first);
    off();
    bus.applyRemoteDayTask('t_1', {}, false);
    expect(first.applyRemote).not.toHaveBeenCalled();
  });

  it('publishDayTask refuses the signal id and publishes valid tasks', () => {
    expect(bus.publishDayTask(task(bus.TASK_SIGNAL_ID), task(bus.TASK_SIGNAL_ID))).toBe(false);
    expect(sendEntity).not.toHaveBeenCalled();
    const t = task('t_1');
    expect(bus.publishDayTask(t, t)).toBe(true);
    expect(sendEntity).toHaveBeenCalledWith('task', 't_1', t);
  });
});
