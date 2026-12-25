/** Saves JSON text as a file. No imports: the crash screen uses it too. */
export async function saveJsonFile(fileName: string, jsonText: string): Promise<boolean> {
  try {
    const native = (window as Window & {
      DayRhythmNative?: { exportBackupJson?: (name: string, text: string) => boolean | Promise<boolean> };
    }).DayRhythmNative;
    if (native) {
      if (typeof native.exportBackupJson === 'function') {
        return Boolean(await native.exportBackupJson(fileName, jsonText));
      }
      return false;
    }
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}
