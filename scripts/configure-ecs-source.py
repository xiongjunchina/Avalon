#!/usr/bin/env python3
"""Configure ECS sources offline. Only --stage-revision can fetch runtime blobs."""
import argparse
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import subprocess
import sys
import tempfile


class ConfigurationError(RuntimeError):
    pass


def git(repo, *args, **kwargs):
    # Block implicit promisor requests even on Git versions predating
    # GIT_NO_LAZY_FETCH. Only the explicit batch fetch may use a transport.
    env = dict(os.environ, GIT_TERMINAL_PROMPT='0', GIT_NO_LAZY_FETCH='1')
    if not kwargs.get('download'):
        env['GIT_ALLOW_PROTOCOL'] = ''
    env.update(kwargs.get('env', {}))
    result = subprocess.run(['git', *args], cwd=str(repo), env=env,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            input=kwargs.get('input'), encoding='utf-8', errors='surrogateescape')
    if result.returncode and kwargs.get('check', True):
        raise ConfigurationError('Git操作失败：' + ' '.join(args[:3]) + '\n' + result.stderr.strip())
    return result


def manifest_patterns(path):
    manifest = json.loads(path.read_text(encoding='utf-8'))
    if manifest.get('version') != 1:
        raise ConfigurationError('不支持的源码清单版本。')
    def paths(key):
        values = manifest.get(key)
        if not isinstance(values, list) or not values:
            raise ConfigurationError('源码清单缺少：' + key)
        for value in values:
            if (not isinstance(value, str) or not re.fullmatch(r'[A-Za-z0-9_./-]+', value)
                    or value.startswith('/') or '..' in PurePosixPath(value).parts):
                raise ConfigurationError('源码清单包含无效路径。')
        return values
    files, directories, protected = paths('files'), paths('directories'), paths('protectedLocalPaths')
    forbidden = {'docs', 'skills', 'artwork', 'output', 'prototype', 'design', '备案素材'}
    if any(PurePosixPath(value).parts[0] in forbidden for value in files + directories):
        raise ConfigurationError('源码清单不得引入非运行资料目录。')
    excludes = manifest.get('excludePatterns')
    if excludes != ['**/test/**', '**/tests/**', '**/*.test.*']:
        raise ConfigurationError('源码清单的测试排除规则异常。')
    patterns = ['/' + value for value in files]
    patterns += ['/' + value.rstrip('/') + '/**' for value in directories]
    patterns += ['!' + value for value in excludes]
    return patterns, protected


def capability_check(repo):
    version = git(repo, 'version').stdout.strip()
    match = re.search(r'git version (\d+)\.(\d+)\.(\d+)', version)
    if not match or tuple(map(int, match.groups())) < (2, 25, 0):
        raise ConfigurationError('Git不支持所需操作；需要 Git 2.25 或更新版本，目标仓库未修改。')
    help_text = git(repo, 'fetch', '-h', check=False)
    if not re.search(r'--(?:\[no-\])?filter\b', help_text.stdout + help_text.stderr):
        raise ConfigurationError('Git不支持对象过滤，目标仓库未修改。')
    # Exercise this installed Git in an owned temporary repository before it
    # is allowed to change the real checkout. Include ignored-only folders.
    with tempfile.TemporaryDirectory(prefix='avalon-sparse-capability-') as folder:
        probe = Path(folder)
        git(probe, 'init', '--quiet')
        git(probe, 'config', 'core.hooksPath', '/dev/null')
        git(probe, 'config', 'user.name', 'Sparse capability probe')
        git(probe, 'config', 'user.email', 'sparse-probe@invalid')
        (probe / '.gitignore').write_text('*.local\n', encoding='utf-8')
        (probe / 'kept').mkdir()
        (probe / 'removed').mkdir()
        (probe / 'kept/code').write_text('runtime\n', encoding='utf-8')
        (probe / 'removed/tracked').write_text('tracked\n', encoding='utf-8')
        git(probe, 'add', '.')
        git(probe, '-c', 'commit.gpgSign=false', 'commit', '--quiet', '-m', 'capability probe')
        local = probe / 'removed/data.local'
        local.write_text('preserve\n', encoding='utf-8')
        git(probe, 'sparse-checkout', 'set', '--no-cone', '--stdin', input='/.gitignore\n/kept/**\n')
        if (not (probe / 'kept/code').is_file() or (probe / 'removed/tracked').exists()
                or not local.is_file() or local.read_text(encoding='utf-8') != 'preserve\n'):
            raise ConfigurationError('Git的稀疏检出能力未通过本地保留性检查；目标仓库未修改。')
    return version


def local_files(repo):
    names = set()
    for args in [('ls-files', '--others', '--exclude-standard', '-z'),
                 ('ls-files', '--others', '--ignored', '--exclude-standard', '-z')]:
        names.update(value for value in git(repo, *args).stdout.split('\0') if value)
    result = {}
    for name in names:
        path = repo / name
        info = path.lstat()
        if not stat.S_ISDIR(info.st_mode):
            result[name] = (info.st_mode, info.st_size, info.st_mtime_ns,
                            os.readlink(str(path)) if stat.S_ISLNK(info.st_mode) else None)
    return result


def runtime_files(repo, patterns, env):
    # Use Git's own non-cone pattern matcher, including negative test patterns.
    entries = git(repo, 'ls-files', '-ci', '-t', '--stage', '-z',
                  '--exclude-from=' + str(patterns), env=env).stdout
    files = {}
    for row in entries.split('\0'):
        if not row:
            continue
        header, path = row.split('\t', 1)
        tag, mode, oid, stage = header.split()
        if stage != '0' or mode not in ('100644', '100755') or tag != 'H':
            raise ConfigurationError('运行源码有冲突、特殊文件或未检出：' + path)
        files[path] = oid
    if not files:
        raise ConfigurationError('运行源码清单未匹配任何文件。')
    return files


def missing_blobs(repo, files):
    ids = sorted(set(files.values()))
    result = git(repo, 'cat-file', '--batch-check=%(objecttype)', input='\n'.join(ids) + '\n',
                 check=False)
    if result.returncode:
        # Older Git tries to lazy-fetch even during batch-check. Enumerate the
        # local object database without following commit history or remote refs.
        local = git(repo, 'cat-file', '--batch-all-objects', '--unordered',
                    '--batch-check=%(objectname)').stdout.splitlines()
        return sorted(set(ids).difference(local))
    types = result.stdout.splitlines()
    if len(types) != len(ids):
        raise ConfigurationError('Git 对象检查结果不完整。')
    return [oid for oid, kind in zip(ids, types) if kind != 'blob']


def check_local_collisions(repo, index):
    # Some Git versions still overwrite ignored files in a sparse fast-forward
    # despite --no-overwrite-ignore. Check both kinds of file/directory swap.
    incoming = {PurePosixPath(name) for name in
                git(repo, 'ls-files', '-z', env=index).stdout.split('\0') if name}
    directories = {parent for path in incoming for parent in path.parents}
    for name in local_files(repo):
        path = PurePosixPath(name)
        if path in incoming or path in directories or any(p in incoming for p in path.parents):
            raise ConfigurationError('目标提交与本地文件冲突，保留原文件：' + name)


def repair_current(repo, patterns, folder):
    # A previously interrupted partial clone can lack even a skipped subtree.
    # A fresh index bypasses cache-tree entries which may themselves be stale.
    if git(repo, 'ls-tree', '-r', 'HEAD', check=False).returncode:
        expected = git(repo, 'cat-file', 'commit', 'HEAD').stdout.splitlines()[0]
        entries = git(repo, 'ls-files', '--stage', '-z').stdout
        env = {'GIT_INDEX_FILE': str(folder / 'repair-index')}
        options = ('-c', 'core.sparseCheckout=false')
        git(repo, *options, 'update-index', '-z', '--index-info', input=entries, env=env)
        tree = git(repo, *options, 'write-tree', '--missing-ok', env=env).stdout.strip()
        if 'tree ' + tree != expected:
            raise ConfigurationError('暂存内容与 HEAD 不一致，保留现场。')
        git(repo, 'ls-tree', '-r', 'HEAD')
        print('已从索引核对并补齐 HEAD 目录树。')
    if git(repo, 'status', '--porcelain').stdout:
        raise ConfigurationError('仓库存在未提交改动，保留原文件。')
    files = runtime_files(repo, patterns, {})
    missing = set(missing_blobs(repo, files))
    if not missing:
        return
    paths = [name for name, oid in files.items() if oid in missing]
    for name in paths:
        path = repo / name
        if '\n' in name or name.startswith('"') or path.resolve() != path or not path.is_file():
            raise ConfigurationError('无法安全核对源码：' + name)
    lines = '\n'.join(paths) + '\n'
    expected = [files[name] for name in paths]
    for flags in [(), ('-w',)]:
        actual = git(repo, 'hash-object', '--no-filters', '--stdin-paths', *flags, input=lines)
        if actual.stdout.splitlines() != expected:
            raise ConfigurationError('源码与已提交内容不符，保留工作区并停止。')
    print('已按原始内容核对并补齐 %d 个运行对象。' % len(missing))


def stage_revision(repo, revision, patterns, protected, folder):
    if not re.fullmatch(r'[0-9a-f]{40}', revision):
        raise ConfigurationError('需要完整的目标提交编号。')
    # Never use the deployment index or worktree while the network is needed.
    index = {'GIT_INDEX_FILE': str(folder / 'target-index')}
    git(repo, '-c', 'core.sparseCheckout=false', 'read-tree', revision, env=index)
    if git(repo, 'ls-files', '-z', '--', *protected, env=index).stdout:
        raise ConfigurationError('目标提交跟踪了受保护的本地路径。')
    files = runtime_files(repo, patterns, index)
    missing = missing_blobs(repo, files)
    if missing:
        # The refs fetch already recorded the target commit without its blobs.
        # Advertising it as a "have" can make the server omit even explicit
        # blob wants. Like Git's promisor fetch, negotiate no common commits
        # for this batch only. The branch fetch must remain incremental.
        result = git(repo, '-c', 'fetch.negotiationAlgorithm=noop',
                     'fetch', '--ipv4', '--no-tags', '--recurse-submodules=no',
                     '--filter=blob:none', 'origin', '--stdin', input='\n'.join(missing) + '\n',
                     check=False, download=True)
        if result.returncode:
            print('预取运行对象失败：' + result.stderr.strip(), file=sys.stderr)
            return 75
        remaining = missing_blobs(repo, files)
        if remaining:
            print('预取后仍缺少 %d 个运行对象，停止检出。' % len(remaining), file=sys.stderr)
            return 75
    # Exercise Git's actual sparse checkout offline, including unchanged files.
    work = folder / 'checkout'
    work.mkdir()
    env = {'GIT_DIR': git(repo, 'rev-parse', '--absolute-git-dir').stdout.strip(),
           'GIT_WORK_TREE': str(work), 'GIT_INDEX_FILE': str(folder / 'checkout-index')}
    git(work, 'read-tree', '-mu', revision, env=env)
    actual = git(work, 'ls-files', '-t', '-z', env=env).stdout.split('\0')
    if {row[2:] for row in actual if row.startswith('H ')} != set(files) or any(
            not (work / name).is_file() for name in files):
        raise ConfigurationError('离线试检出与运行清单不符，停止切换。')
    check_local_collisions(repo, index)
    print('离线试检出通过，已核对 %d 个运行文件。' % len(files))
    return 0


def configure(args):
    patterns, protected = manifest_patterns(args.manifest)
    if args.print_patterns:
        print('\n'.join(patterns))
        return
    repo = args.repo.resolve(strict=True)
    # Check support before relying on subcommands that older Git lacks.
    if args.stage_revision is None:
        version = capability_check(repo)
    top = Path(git(repo, 'rev-parse', '--show-toplevel').stdout.strip()).resolve()
    if top != repo or git(repo, 'rev-parse', '--is-bare-repository').stdout.strip() != 'false':
        raise ConfigurationError('必须指定已有工作仓库的根目录。')
    if git(repo, 'symbolic-ref', '--quiet', '--short', 'HEAD').stdout.strip() != 'main':
        raise ConfigurationError('ECS源码配置仅允许 main 分支。')
    if args.prepare_update or args.stage_revision is not None:
        with tempfile.TemporaryDirectory(prefix='avalon-source-') as scratch:
            folder = Path(scratch).resolve()
            rules = folder / 'patterns'
            rules.write_text('\n'.join(patterns) + '\n', encoding='utf-8')
            if args.stage_revision is not None:
                return stage_revision(repo, args.stage_revision, rules, protected, folder)
            repair_current(repo, rules, folder)
    if git(repo, 'status', '--porcelain', '--untracked-files=no').stdout:
        raise ConfigurationError('仓库存在未提交的跟踪改动；保留原文件，不执行稀疏检出。')
    if not git(repo, 'config', '--get', 'remote.origin.url', check=False).stdout.strip():
        raise ConfigurationError('缺少origin地址。')
    for path in protected:
        if git(repo, 'ls-files', '--cached', '-z', '--', path).stdout:
            raise ConfigurationError('受保护本地路径被Git跟踪，停止配置：' + path)
    if args.dry_run:
        print(json.dumps({'mode': 'dry-run', 'repo': str(repo), 'git': version,
                          'filter': 'blob:none', 'patterns': patterns}, ensure_ascii=False, indent=2))
        return
    before = local_files(repo)
    git(repo, 'config', '--local', '--replace-all', 'remote.origin.promisor', 'true')
    git(repo, 'config', '--local', '--replace-all', 'remote.origin.partialCloneFilter', 'blob:none')
    # Old updaters also must not lazy-fetch media merely to print binary
    # diffstats or detect renames outside the sparse source checkout.
    for key in ('merge.stat', 'diff.renames', 'status.renames'):
        git(repo, 'config', '--local', '--replace-all', key, 'false')
    git(repo, 'sparse-checkout', 'set', '--no-cone', '--stdin', input='\n'.join(patterns) + '\n')
    after = local_files(repo)
    if any(after.get(name) != fingerprint for name, fingerprint in before.items()):
        raise ConfigurationError('本地未跟踪资料的保留性核验未通过，请保留现场。')
    print('ECS最小源码检出已配置：blob:none、非cone允许清单；未fetch、未运行服务、未改写历史。')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', type=Path, default=Path.cwd())
    parser.add_argument('--manifest', type=Path, default=Path(__file__).resolve().parent.parent / 'deploy/runtime-source-paths.json')
    action = parser.add_mutually_exclusive_group()
    action.add_argument('--dry-run', action='store_true')
    action.add_argument('--print-patterns', action='store_true')
    action.add_argument('--prepare-update', action='store_true')
    action.add_argument('--stage-revision', metavar='SHA')
    args = parser.parse_args()
    try:
        return configure(args) or 0
    except (ConfigurationError, OSError, ValueError, json.JSONDecodeError) as error:
        print('ECS源码配置失败：' + str(error), file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
