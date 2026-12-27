"""Run both parsers on the same synthetic screenshots with the same CPU models."""
import importlib.util
import json
import os
from pathlib import Path
from statistics import median
import sys
import tempfile
from time import perf_counter

root = Path(__file__).resolve().parents[1]
original = Path(sys.argv[1]).resolve() / 'desktop/vision/engine.py'
assert original != root / 'desktop/vision/engine.py'
sys.path.insert(0, str(root / 'desktop'))
with tempfile.TemporaryDirectory() as tmp:
    os.environ['LOCALAPPDATA'] = tmp
    from vision.engine import VisionEngine
    from vision.smoke import sample_image

    spec = importlib.util.spec_from_file_location('vision.reference_engine', original)
    reference = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(reference)
    engines = [reference.VisionEngine(Path(tmp) / 'before'), VisionEngine(Path(tmp) / 'after')]
    results = {}
    paths = {kind: sample_image(Path(tmp), kind) for kind in ('drive', 'tape')}
    for n in range(3):
        for kind, path in paths.items():
            parsed = [None, None]
            samples = results.setdefault(kind, {'before': [], 'after': []})
            for i in (n % 2, 1 - n % 2):
                start = perf_counter()
                parsed[i] = engines[i].parse(path)
                duration = round(perf_counter() - start, 4)
                samples[('before', 'after')[i]].append(duration)
            assert parsed[0] == parsed[1] and parsed[0]['records'][0]['category'] == kind, (kind,n)
            print('matched', kind, n+1, file=sys.stderr, flush=True)
    for group in results.values():
        group['medianSeconds'] = [median(group['before']), median(group['after'])]
    print(json.dumps(results, indent=2))
