// Keeps the newest published releases and deletes older ones with their tags. Best-effort: never fails a publish.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const KEEP_RELEASES = 15;
// GitHub rate-limits the Actions token, so a large backlog is cleared over several releases.
const MAX_PRUNE_PER_RUN = 50;

/**
 * Tags to delete: published releases beyond the newest `keep` by created_at, never a protected tag.
 * @param {{ tag_name: string, created_at: string, draft?: boolean }[]} releases
 * @param {string[]} protectedTags
 * @param {number} [keep]
 * @returns {string[]}
 */
export function selectReleasesToPrune(releases, protectedTags, keep = KEEP_RELEASES) {
  return releases
    .filter((release) => !release.draft)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(keep)
    .map((release) => release.tag_name)
    .filter((tag) => !protectedTags.includes(tag));
}

const gh = (args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

function main(protectedTags) {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo || protectedTags.length === 0) throw new Error('GITHUB_REPOSITORY and protected tags are required.');
  // --jq prints one JSON object per line, so every page parses the same way.
  const releases = gh(['api', '--paginate', `repos/${repo}/releases?per_page=100`, '--jq', '.[] | {tag_name, created_at, draft}'])
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const latest = gh(['api', `repos/${repo}/releases/latest`, '--jq', '.tag_name']).trim();
  let failures = 0;
  const stale = selectReleasesToPrune(releases, [...protectedTags, latest]);
  const batch = stale.slice(-MAX_PRUNE_PER_RUN); // oldest first in line
  console.log(`Pruning ${batch.length} of ${stale.length} old releases.`);
  for (const tag of batch) {
    try {
      gh(['release', 'delete', tag, '--repo', repo, '--cleanup-tag', '--yes']);
      console.log(`Pruned old release ${tag}`);
      failures = 0;
    } catch (error) {
      console.log(`::warning::Could not prune release ${tag}: ${error.message}`);
      // Repeated failures mean a rate limit or outage; the next release picks up the rest.
      if (++failures === 3) break;
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2).filter(Boolean));
  } catch (error) {
    console.log(`::warning::Release pruning skipped: ${error.message}`);
  }
}
