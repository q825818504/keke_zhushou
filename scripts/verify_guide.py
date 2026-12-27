"""Build and verify the local user-guide preview. Does not install or publish."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / 'build'
PUBLIC = BUILD / 'desktop/public'
REPORT = ROOT / 'artifacts/user-guide'
CONTROL = ROOT / 'dist/windows/releases/v1.18/program/KekeAssistantApp/_internal/public'
SIZES = ['1380x900', '960x680', '1280x720', '1024x645', '1366x768', '944x641',
         '768x544', '1536x864', '1152x648', '1920x1080', '800x600', '1100x700']


def run(label, script, *args, expected=(0,)):
    runner = [sys.executable, '-B'] if script.endswith('.py') else ['node']
    command = runner + [script, *map(str, args)]
    log = BUILD / f'guide-{label}.log'
    with TemporaryDirectory(dir=BUILD, prefix='guide-qa-', ignore_cleanup_errors=True) as profile:
        env = dict(os.environ, PYTHONUTF8='1', PYTHONDONTWRITEBYTECODE='1', LOCALAPPDATA=profile)
        with log.open('wb') as fp:
            result = subprocess.run(command, cwd=ROOT, env=env, stdout=fp, stderr=subprocess.STDOUT)
    print(f'{label}: {result.returncode}    {log}', flush=True)
    if result.returncode not in expected:
        raise subprocess.CalledProcessError(result.returncode, command)
    return {'check': label, 'code': result.returncode}


def simulate(source, name):
    dest = REPORT / f'{name}.json'
    pending = dest.with_suffix('.pending.json')
    pending.unlink(missing_ok=True)
    # v1.18 returns 1 for the known repeated-Esc and layout regressions.
    run(name, 'scripts/simulate_guide_users.cjs', source, pending, 100,
        expected=(0, 1) if name == 'control' else (0,))
    result = json.loads(pending.read_text(encoding='utf-8'))
    totals = result['summary']
    if totals['attempts'] != 100 or totals['blocked'] or totals['unsafe']:
        raise ValueError(f'{name}: {totals}')
    if name != 'control' and any(totals[key] != 100 for key in
                                 ['single', 'completed', 'reopened', 'replay', 'walked', 'topThree']):
        raise ValueError(f'Guide coverage regressed: {totals}')
    pending.replace(dest)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--control-dir', type=Path, default=CONTROL)
    parser.add_argument('--reuse-sessions', action='store_true',
                        help='Use the last pair of complete session files. Report generation checks their hashes.')
    args = parser.parse_args()
    BUILD.mkdir(exist_ok=True)
    REPORT.mkdir(parents=True, exist_ok=True)
    if not args.reuse_sessions and not (args.control_dir / 'user_guide.js').is_file():
        parser.error('Supply --control-dir with the original v1.18 public directory.')
    sys.path.insert(0, str(ROOT / 'desktop'))
    from prepare_public import prepare_public
    release = json.loads((ROOT / 'desktop/release-state.json').read_text(encoding='utf-8'))
    prepare_public(release['last_published'], release.get('app_revision', 0))
    run('export', 'scripts/export_guide_preview.py')
    run('audit', 'scripts/check_guide_examples.cjs', *SIZES)
    checks = [
        ('lifecycle', 'desktop/check_user_guide.py'),
        ('smoke', 'scripts/smoke_check_app.js'),
        ('user-browser', 'scripts/check_user_guide_browser.cjs'),
        ('webview', 'scripts/check_guide_webview.py'),
        ('walk-through', 'scripts/check_guide_workflows.cjs'),
        ('file-preview', 'scripts/check_guide_preview.cjs')
    ]
    for name in ['dual_team', 'role_build_standard', 'role_build_ultra', 'inventory',
                 'native_risk', 'vision', 'game_directory']:
        checks.append((name.replace('_', '-'), f'scripts/check_{name}_browser.cjs'))
    rows = [run(label, script) for label, script in checks]
    (BUILD / 'guide-regression-final.json').write_text(json.dumps(rows, indent=2), encoding='utf-8')
    if not args.reuse_sessions:
        simulate(args.control_dir.resolve(), 'control')
        simulate(PUBLIC, 'optimized')
    run('report', 'scripts/report_guide_users.cjs')
    run('report-links', 'scripts/check_guide_report.cjs')
    print(REPORT / 'report.html')


if __name__ == '__main__':
    main()
