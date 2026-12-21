// The Git window's Pull requests tab, end to end, against a fake gh (tests/e2e/fakes/gh.mjs): the open ones listed with
// what they wait for, one with its checks, comments and files, a comment and a merge sent through gh, and Check out
// opening it in a worktree.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/gitpulls.js js/gitpulltab.js js/gitpullview.js js/gitpullacts.js js/pulltext.js js/gitposts.js src/Termilly.App/GitHubPull*.cs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { openGit, tab, confirm, until } from './gitsteps.mjs';

const ROW = '.gw-list .gw-pull-row';
const NUMBER = 71;
const TITLE = 'Tray icon on KDE Plasma 6';

/** @param {string} head @param {string} base */
function scenario(head, base) {
  const shared = {
    number: NUMBER, title: TITLE, state: 'OPEN', isDraft: false, url: `https://github.com/acme/demo/pull/${NUMBER}`, createdAt: '2026-12-01T10:00:00Z',
    headRefName: 'fix-tray', baseRefName: 'main', isCrossRepository: true, author: { login: 'mkovac' }, headRepositoryOwner: { login: 'mkovac' },
    closingIssuesReferences: { nodes: [{ number: 70, url: 'https://github.com/acme/demo/issues/70', repository: { nameWithOwner: 'acme/demo' } }] },
  };
  const list = { data: { search: { issueCount: 1, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [{
    ...shared, comments: { totalCount: 1 }, viewerLatestReviewRequest: { id: 'r' }, commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
  }] } } };
  const one = { data: { repository: { mergeCommitAllowed: true, squashMergeAllowed: true, rebaseMergeAllowed: false, pullRequest: {
    ...shared, body: 'Shows the **tray** icon.', headRefOid: head, baseRefOid: base, mergeable: 'MERGEABLE', changedFiles: 1,
    comments: { nodes: [{ author: { login: 'rosa' }, body: 'Works here.', createdAt: '2026-12-02T10:00:00Z' }] }, reviews: { nodes: [] },
    commits: { totalCount: 1, nodes: [{ commit: { oid: head, messageHeadline: 'Fix the tray', committedDate: '2026-12-01T09:00:00Z', author: { name: 'M', user: { login: 'mkovac' } } } }] },
    checks: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS', contexts: { totalCount: 1, nodes: [{
      name: 'linux', conclusion: 'SUCCESS', status: 'COMPLETED', startedAt: '2026-12-01T10:00:00Z', completedAt: '2026-12-01T10:02:05Z', detailsUrl: 'https://github.com/acme/demo/actions/runs/1',
      checkSuite: { workflowRun: { workflow: { name: 'CI' } } },
    }] } } } }] },
  } } } };
  return { list, one };
}

let repo;
let app;
let head;
let failed = false;

/** A test that marks the run failed (with a screenshot of the moment) when it throws. @param {string} name @param {() => Promise<void>} run */
const step = (name, run) => test(name, async () => {
  try {
    await run();
  } catch (e) {
    failed = true;
    await app?.screenshot(name.replace(/\W+/g, '-')).catch(() => null);
    throw e;
  }
});

/** Whether gh was called with arguments starting with these. @param {string[]} start */
const called = async start => (await app.ghCalls()).some(args => start.every((a, i) => args[i] === a));

before(async () => {
  repo = await makeRepo({ files: { 'a.txt': 'a\n' } });
  await repo.git('remote', 'add', 'origin', 'https://github.com/acme/demo.git');
  const base = (await repo.git('rev-parse', 'HEAD')).trim();
  // The pull request's commit is in the repository, on no branch: as after a fetch, so nothing reaches for the network.
  const blob = (await repo.git('rev-parse', 'HEAD:a.txt')).trim();
  await repo.git('update-index', '--add', '--cacheinfo', `100644,${blob},tray.txt`);
  const tree = (await repo.git('write-tree')).trim();
  head = (await repo.git('commit-tree', tree, '-p', base, '-m', 'Fix the tray')).trim();
  await repo.git('reset', '-q', '--hard', base);
  const { list, one } = scenario(head, base);
  // The question is one long argument: which of the two it is shows in the one after it.
  const asks = (/** @type {string} */ query, /** @type {object} */ json) => ({ prefix: ['api', 'graphql', '-f', query], response: { json } });
  const source = readFileSync(new URL('../../src/Termilly.App/GitHubPullQuery.cs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const query = (/** @type {string} */ name) => `query=${/** @type {RegExpExecArray} */ (new RegExp(`${name} = """\\n([\\s\\S]*?)\\n {8}"""`).exec(source))[1].replace(/^ {8}/gm, '')}`;
  app = await startApp({ folder: repo.path, gh: [
    { prefix: ['auth', 'token'], response: 'gho_fake' },
    { prefix: ['repo', 'view'], response: { json: { nameWithOwner: 'acme/demo', defaultBranchRef: { name: 'main' }, isPrivate: false } } },
    { prefix: ['api', 'user'], response: 'tester' },
    asks(query('ListQuery'), list), asks(query('PullQuery'), one),
    { prefix: ['pr', 'comment', String(NUMBER)], response: '' },
    { prefix: ['pr', 'merge', String(NUMBER)], response: '' },
    { prefix: ['pr', 'list'], response: { json: [] } },
    { prefix: ['run', 'list'], response: { json: [] } },
  ] });
  await openGit(app);
});

after(async () => {
  await app?.stop({ failed });
  await repo?.dispose();
});

step('the open pull requests are listed with what they wait for', async () => {
  await app.waitFor('[data-gw-tab="pulls"]');
  await tab(app, 'Pull requests');
  await app.waitFor(ROW, { text: TITLE });
  await app.waitFor(ROW, { text: 'needs your review' });
  await app.waitFor('.gw-issue-states .on', { text: 'Open 1' });
});

step('one opens with its checks, its text and its comments', async () => {
  await app.waitFor('.gh-check-row', { text: 'CI / linux' });
  await app.waitFor('.gh-md strong', { text: 'tray' });
  await app.waitFor('.gh-post', { text: 'Works here.' });
});

step('Files shows its changes with a diff', async () => {
  await app.click('[data-pull-view="files"]');
  await app.waitFor('.gw-commit-files .gw-file', { text: 'tray.txt' });
  await app.waitFor('.gw-diff-path', { text: 'tray.txt' });
});

step('a comment goes to GitHub through gh', async () => {
  await app.click('[data-pull-view="conversation"]');
  await app.type('[data-pull-comment]', 'Trying it now.');
  await app.click('[data-pull="comment"]');
  await until(() => called(['pr', 'comment', String(NUMBER), '--body', 'Trying it now.']), 'gh pr comment');
});

step('Merge asks how, and merges the commit on show', async () => {
  await app.waitFor('[data-pull="merge"]');
  await app.click('[data-pull="merge"]');
  await confirm(app);
  await until(() => called(['pr', 'merge', String(NUMBER), '--merge', '--match-head-commit', head]), 'gh pr merge');
});

step('Check out opens it in a worktree at its newest commit', async () => {
  await app.waitFor('[data-pull="check-out"]');
  await app.click('[data-pull="check-out"]');
  await until(async () => (await repo.git('worktree', 'list', '--porcelain')).includes(`branch refs/heads/pr-${NUMBER}`), 'the worktree');
  assert.equal((await repo.git('rev-parse', `pr-${NUMBER}`)).trim(), head);
});
