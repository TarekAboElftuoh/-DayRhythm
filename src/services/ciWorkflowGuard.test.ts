import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Release pipeline rules that no compiler checks. */
const read = (name: string) => readFileSync(`.github/workflows/${name}`, 'utf8').replace(/\r\n/g, '\n');
const release = read('build-apps.yml');

describe('CI workflows', () => {
  it.each(['ci.yml', 'build-apps.yml', 'build-windows.yml', 'android-tests.yml'])('%s pins every action to a commit', (name) => {
    const uses = [...read(name).matchAll(/uses: (.+)$/gm)].map((m) => m[1]).filter((ref) => !ref.startsWith('./'));
    expect(uses.length).toBeGreaterThan(0);
    expect(uses.filter((ref) => !/^[\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/.test(ref))).toEqual([]);
  });

  it('never pastes a manual input into a shell command', () => {
    const uses = release.split('\n').filter((line) => line.includes('inputs.'));
    expect(uses.length).toBeGreaterThan(0);
    expect(uses.filter((line) => !/^\s*(REMOTE_WS_URL|remote_ws_url): \$\{\{ inputs\.remote_ws_url[^}]*\}\}$/.test(line))).toEqual([]);
  });

  const job = (name: string) => release.split(`\n  ${name}:\n`)[1].split(/\n {2}[\w-]+:\n/)[0];
  const needs = (name: string) => /needs: \[(.*)\]/.exec(job(name))?.[1].split(', ');

  it('creates no release, web update included, before the tests and both native builds pass', () => {
    for (const name of ['build-android-apk', 'build-windows-exe']) {
      expect(needs(name)).toEqual(expect.arrayContaining(['check-inputs', 'android-safety-tests']));
    }
    expect(needs('sign-and-publish-release')).toEqual(expect.arrayContaining(['build-android-apk', 'build-windows-exe']));
    expect(job('sign-and-publish-release')).not.toMatch(/^ {4}if:/m);
    expect(release).toMatch(/android-safety-tests:\n.*\n {4}uses: \.\/\.github\/workflows\/android-tests\.yml/);
  });

  it('lets only the publish job write to the repository', () => {
    expect(release.match(/contents: write/g)).toHaveLength(1);
    expect(job('sign-and-publish-release')).toContain('contents: write');
    expect(read('build-windows.yml')).not.toContain('contents: write');
  });
});
