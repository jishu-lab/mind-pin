import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UNCLASSIFIED } from '../src/constants';
import {
  classifyBranchChange,
  currentScope,
  selectRepository,
  shouldToastBranch,
  type RepoRef,
} from '../src/git/branch';

const repos: RepoRef[] = [
  { rootUri: 'file:///workspace/storefront', headName: 'feat/auth-flow' },
  { rootUri: 'file:///workspace/storefront/vendor', headName: 'main' },
  { rootUri: 'file:///other', headName: null },
];

test('the active editor picks the nearest repository, otherwise the first one', () => {
  assert.equal(selectRepository(repos, 'file:///workspace/storefront/src/auth.service.ts')?.headName, 'feat/auth-flow');
  assert.equal(selectRepository(repos, 'file:///workspace/storefront/vendor/lib.ts')?.headName, 'main');
  assert.equal(selectRepository(repos, 'file:///somewhere-else')?.rootUri, 'file:///workspace/storefront');
  assert.equal(selectRepository([], 'file:///workspace/storefront/src/auth.service.ts'), undefined);
});

test('a missing branch name defaults the scope to unclassified', () => {
  assert.equal(currentScope(undefined), UNCLASSIFIED);
  assert.equal(currentScope({ rootUri: 'file:///other', headName: null }), UNCLASSIFIED);
  assert.equal(currentScope({ rootUri: 'file:///other', headName: '  ' }), UNCLASSIFIED);
  assert.equal(currentScope({ rootUri: 'file:///workspace/storefront', headName: 'feat/auth-flow' }), 'feat/auth-flow');
});

test('branch switches are detected after the first observation and do not fire for detached HEAD', () => {
  const first = classifyBranchChange(false, UNCLASSIFIED, 'feat/auth-flow');
  assert.equal(first.switched, false);
  assert.equal(first.initialized, true);
  const changed = classifyBranchChange(true, 'feat/auth-flow', 'fix/cart-totals');
  assert.equal(changed.switched, true);
  const detached = classifyBranchChange(true, 'feat/auth-flow', UNCLASSIFIED);
  assert.equal(detached.switched, false);
  const same = classifyBranchChange(true, 'feat/auth-flow', 'feat/auth-flow');
  assert.equal(same.switched, false);

  assert.equal(shouldToastBranch({ switched: true, openCount: 2, lastToastAt: undefined, now: 1_000 }), true);
  assert.equal(shouldToastBranch({ switched: true, openCount: 0, lastToastAt: undefined, now: 1_000 }), false);
  assert.equal(shouldToastBranch({ switched: false, openCount: 2, lastToastAt: undefined, now: 1_000 }), false);
  assert.equal(shouldToastBranch({ switched: true, openCount: 2, lastToastAt: 1_000, now: 50_000 }), false);
  assert.equal(shouldToastBranch({ switched: true, openCount: 2, lastToastAt: 1_000, now: 100_000 }), true);
});
