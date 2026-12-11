#!/usr/bin/env python3
"""Configure one clean ECS checkout; never fetch, start services or prune history."""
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
    # Even if an existing promisor repository lacks an object, this helper is
    # forbidden from lazy fetching it. The caller performs the filtered fetch.
    env = dict(os.environ, GIT_TERMINAL_PROMPT='0', GIT_NO_LAZY_FETCH='1', GIT_ALLOW_PROTOCOL='')
    result = subprocess.run(['git', *args], cwd=str(repo), env=env,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            input=kwargs.get('input'), encoding='utf-8', errors='replace')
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


def configure(args):
    patterns, protected = manifest_patterns(args.manifest)
    if args.print_patterns:
        print('\n'.join(patterns))
        return
    repo = args.repo.resolve(strict=True)
    # Check support before relying on subcommands that older Git lacks.
    version = capability_check(repo)
    top = Path(git(repo, 'rev-parse', '--show-toplevel').stdout.strip()).resolve()
    if top != repo or git(repo, 'rev-parse', '--is-bare-repository').stdout.strip() != 'false':
        raise ConfigurationError('必须指定已有工作仓库的根目录。')
    if git(repo, 'symbolic-ref', '--quiet', '--short', 'HEAD').stdout.strip() != 'main':
        raise ConfigurationError('ECS源码配置仅允许 main 分支。')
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
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--print-patterns', action='store_true')
    args = parser.parse_args()
    try:
        configure(args)
    except (ConfigurationError, OSError, ValueError, json.JSONDecodeError) as error:
        print('ECS源码配置失败：' + str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
