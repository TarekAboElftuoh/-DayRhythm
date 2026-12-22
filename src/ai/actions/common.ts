/** Shared parsing and schema helpers for the runtime action modules. */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export const intIn = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

/** Parses every item before the first write, so a bad list changes nothing. */
export function parseAll<T>(items: readonly unknown[], parse: (raw: unknown) => T | null, errorAr: string): T[] {
  return items.map((raw) => {
    const parsed = parse(raw);
    if (parsed === null) throw new Error(errorAr);
    return parsed;
  });
}

export function actionTool(name: string, description: string, listKey: string, properties: Record<string, unknown>) {
  return {
    name,
    description,
    parameters: {
      type: 'OBJECT',
      required: ['summaryAr', listKey],
      properties: {
        summaryAr: { type: 'STRING', description: 'ملخص عربي مختصر للإجراء المقترح.' },
        [listKey]: { type: 'ARRAY', items: { type: 'OBJECT', required: ['operation'], properties } },
      },
    },
  };
}
