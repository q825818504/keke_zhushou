"""Alternate two checkouts, keep each raw sample, and summarize per-run medians."""
from pathlib import Path
import json
import os
from statistics import median
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
reference = Path(sys.argv[1]).resolve()
rounds = int(sys.argv[2]) if len(sys.argv) > 2 else 5
assert reference != root and rounds > 0
out = Path(sys.argv[3]).resolve() if len(sys.argv) > 3 else root / 'build/refactor/benchmarks'
out.mkdir(exist_ok=True, parents=True)
tests = {
    'ui': ['node', 'scripts/benchmark_ui.cjs'],
    'inventory': ['node', 'scripts/benchmark_inventory.cjs'],
    'webview': [sys.executable, '-B', 'scripts/benchmark_webview.py']
}


def summarize(samples):
    first = samples[0]
    if isinstance(first, dict):
        return {key: summarize([s[key] for s in samples]) for key in first}
    if type(first) in (int, float):
        return round(median(samples), 3)
    assert all(s == first for s in samples), samples
    return first


samples = {'before': [], 'after': []}
for i in range(rounds):
    for label in (['before', 'after'] if i % 2 == 0 else ['after', 'before']):
        row = {}
        checkout = reference if label == 'before' else root
        for name, command in tests.items():
            raw = subprocess.check_output([*command, str(checkout)], cwd=root, timeout=210,
                                          env={**os.environ, 'PYTHONUTF8': '1', 'PYTHONDONTWRITEBYTECODE': '1'})
            row[name] = json.loads(raw)
        samples[label].append(row)
        (out / f'{label}-{i+1}.json').write_text(json.dumps(row, indent=2), encoding='utf-8')
        print(i+1, label, 'ms', row['ui']['startup']['loaded'], row['inventory']['pick']['withLayout'],
              round(row['webview']['windowToLoad']), flush=True)

summary = {label: summarize(rows) for label, rows in samples.items()}
(out / 'summary.json').write_text(json.dumps({'rounds': rounds, **summary}, indent=2), encoding='utf-8')
print(out / 'summary.json')
