// @ts-check
// When end-to-end runs start by themselves, and which of those waiting on the test machine gives way: a merge starts one
// (a team's task accepted, a branch merged), a plain commit none, and a waiting run goes when its branch has a newer one.
// Each commit used to start its own, and they waited for each other for hours.
import { createHash } from 'node:crypto';

/** Marks a hook as this one, the one from when each commit started a run too, so another kind is never touched. */
export const HOOK_MARK = '# termilly: e2e after';
/** git runs post-merge when it commits the merge itself, post-commit when you do (after a conflict). */
export const HOOK_NAMES = Object.freeze(['post-merge', 'post-commit']);
/** The same for both: only a merge commit starts a run. The commit is read now, before the next one. */
export const HOOK_TEXT = `#!/bin/sh
${HOOK_MARK} each merge (scripts/e2e-hook.mjs). Runs in the background: the merge doesn't wait.
# post-merge says 1 for a squash, which commits nothing.
[ "$1" = 1 ] && exit 0
git rev-parse -q --verify 'HEAD^2' > /dev/null || exit 0
mkdir -p tests/e2e/runs
head=$(git rev-parse HEAD)
branch=$(git rev-parse --abbrev-ref HEAD)
( node scripts/e2e-run.mjs --head "$head" --branch "$branch" >> tests/e2e/runs/hook.log 2>&1 & )
`;

/** What the test machine's script ends with when a newer run of the branch took this one's place. */
export const REPLACED_STATUS = 6;
/** Where the test machine keeps each branch's newest run. */
const NEWEST_FOLDER = '~/e2e-runs/newest';

/**
 * The parts of a run's script on the test machine that let it give way: `enter` before it waits for its turn, `giveWay`
 * once it has it. A run's id starts with its time, so the newest is the last in order, whichever was heard of first.
 * A run with no branch (started by hand) neither gives way nor replaces another.
 * @param {{ branch: string | null, runId: string, folder?: string }} run
 */
export function queueScripts({ branch, runId, folder = NEWEST_FOLDER }) {
  if (!branch) return { enter: '', giveWay: '' };
  const file = `${folder}/${createHash('sha256').update(branch).digest('hex')}`;
  return {
    enter: `mkdir -p ${folder}
{ cat ${file} 2>/dev/null || true; echo ${runId}; } | LC_ALL=C sort | tail -n 1 > ${file}.$$
mv ${file}.$$ ${file}`,
    giveWay: `[ "$(cat ${file})" = ${runId} ] || exit ${REPLACED_STATUS}`,
  };
}
