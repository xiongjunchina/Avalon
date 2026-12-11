import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { artifactDirectory, artifactRunDirectory, assertExternalArtifactPath } from './artifact-output.mjs';

test('artifacts use an external override, create directories and reject Git worktrees and symlink aliases', async () => {
  const root = await mkdtemp(join(tmpdir(), 'avalon-artifact-path-test-'));
  const previous = process.env.AVALON_ARTIFACTS_DIR;
  try {
    process.env.AVALON_ARTIFACTS_DIR = join(root, 'external');
    const directory = await artifactDirectory('web/check');
    assert.equal(directory, await assertExternalArtifactPath(join(root, 'external/web/check')));
    assert.equal((await stat(directory)).isDirectory(), true);
    assert.notEqual(await artifactRunDirectory('web/check'), await artifactRunDirectory('web/check'));
    await assert.rejects(artifactDirectory('../repo'), /NAME_INVALID/);
    await mkdir(join(root, 'other-worktree'));
    await writeFile(join(root, 'other-worktree/.git'), 'gitdir: /unrelated/git/worktrees/example\n');
    await assert.rejects(assertExternalArtifactPath(join(root, 'other-worktree/new/output')), /INSIDE_GIT_WORKTREE/);
    await symlink(join(root, 'other-worktree'), join(root, 'alias'));
    await assert.rejects(assertExternalArtifactPath(join(root, 'alias/new/output')), /INSIDE_GIT_WORKTREE/);
    await assert.rejects(assertExternalArtifactPath(new URL('../../docs/output', import.meta.url).pathname), /INSIDE_GIT_WORKTREE/);
    process.env.AVALON_ARTIFACTS_DIR = join(root, 'alias/output');
    await assert.rejects(artifactDirectory('check'), /INSIDE_GIT_WORKTREE/);
  } finally {
    if (previous === undefined) delete process.env.AVALON_ARTIFACTS_DIR;
    else process.env.AVALON_ARTIFACTS_DIR = previous;
    await rm(root, { recursive: true, force: true });
  }
});
