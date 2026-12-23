import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Release pipeline rules that no compiler checks. */
const read = (name: string) => readFileSync(`.github/workflows/${name}`, 'utf8').replace(/\r\n/g, '\n');
const release = read('build-apps.yml');

describe('CI workflows', () => {
  it.each(['ci.yml', 'build-apps.yml', 'android-tests.yml'])('%s pins every action to a commit', (name) => {
    const uses = [...read(name).matchAll(/uses: (.+)$/gm)].map((m) => m[1]).filter((ref) => !ref.startsWith('./'));
    expect(uses.length).toBeGreaterThan(0);
    expect(uses.filter((ref) => !/^[\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/.test(ref))).toEqual([]);
  });

  it('never pastes a manual input into a shell command', () => {
    const uses = release.split('\n').filter((line) => line.includes('inputs.'));
    expect(uses.length).toBeGreaterThan(0);
    expect(uses.filter((line) => !/^\s*(REMOTE_WS_URL|remote_ws_url): \$\{\{ inputs\.remote_ws_url[^}]*\}\}$/.test(line))).toEqual([]);
  });

  it('creates no release, web update included, before the Android safety tests pass', () => {
    const draft = release.slice(release.indexOf('\n  create-draft-release:'));
    expect(/needs: \[(.*)\]/.exec(draft)?.[1].split(', ')).toEqual(expect.arrayContaining(['check-inputs', 'android-safety-tests']));
    expect(release).toMatch(/android-safety-tests:\n.*\n {4}uses: \.\/\.github\/workflows\/android-tests\.yml/);
    expect(release).toContain("needs.create-draft-release.result == 'success'");
  });
});
