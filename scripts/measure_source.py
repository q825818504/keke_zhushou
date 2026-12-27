"""Compare first-party production code and a prepared Windows user bundle."""
from collections import Counter
import json
from pathlib import Path
import sys

CODE = {'.js', '.cjs', '.py', '.css', '.html', '.ps1'}


def count(files):
    summary = Counter()
    for path in files:
        if path.suffix not in CODE or not path.is_file():
            continue
        content = path.read_bytes().replace(b'\r\n', b'\n')
        summary.update(files=1, bytes=len(content), nonempty=sum(bool(line.strip()) for line in content.splitlines()))
    return dict(summary)


def measure(root):
    # Generated knowledge, third-party libraries, test and release artifacts
    # are not application source. The team rules are maintained by hand.
    source = [*root.iterdir(), root / 'data/knowledge/team_mechanics.js']
    source += [p for p in (root / 'desktop').rglob('*')
               if not {'node_modules', 'upstream'} & set(p.relative_to(root).parts)
               and not p.name.startswith('check_')]
    public = root / 'build/desktop/public'
    if not (public / 'public-manifest.json').is_file():
        raise FileNotFoundError('Prepare both public builds before comparing: ' + str(public))
    tools = [*(root / 'scripts').rglob('*'), *(root / 'desktop').glob('check_*.py')]
    return {'source': count(source), 'withChecksAndScripts': count(source+tools),
            'public': count(public.iterdir()), 'publicCSS': count(public.glob('*.css'))}


if __name__ == '__main__':
    original = measure(Path(sys.argv[1]).resolve())
    current = measure(Path(__file__).resolve().parents[1])
    savings = {k: {m: round(100 * (1-current[k][m]/v), 2)
                   for m, v in row.items() if m != 'files'} for k, row in original.items()}
    print(json.dumps({'before': original, 'after': current, 'reductionPercent': savings}, indent=2))
