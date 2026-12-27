"""Exercise identity/encoded responses, config updates and the public build boundary."""
import gzip
import hashlib
import json
import os
import re
import shutil
import sys
import tempfile
import threading
from pathlib import Path
from urllib.request import Request, urlopen

from runtime import public_server

public = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(__file__).resolve().parents[1] / 'build/desktop/public'
manifest = json.loads((public / 'public-manifest.json').read_text(encoding='utf-8'))
assert not {'editor.css', 'team_manager.js', 'terminal_editor.js', 'admin_bridge.js'} & manifest['files'].keys()
packed = set(manifest.get('gzip', []))
assert packed <= manifest['files'].keys()
def original_bytes(name):
    if name in packed:
        assert not (public / name).exists()
        return gzip.decompress((public / (name+'.gz')).read_bytes())
    return (public / name).read_bytes()

for name, expected in manifest['files'].items():
    assert hashlib.sha256(original_bytes(name)).hexdigest() == expected, name
with tempfile.TemporaryDirectory() as folder:
    directory = Path(folder)
    config = directory / 'config.json'
    shutil.copyfile(public / 'config.json', config)
    original = json.loads(config.read_text(encoding='utf-8'))
    with public_server(public, 0, configuration=directory) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()

        def get(name, encoding, compressed=False):
            req = Request(f'http://127.0.0.1:{server.server_port}/{name}', headers={'Accept-Encoding': encoding})
            with urlopen(req, timeout=10) as response:
                data = response.read()
                assert response.headers['Cache-Control'] == 'no-store'
                assert int(response.headers['Content-Length']) == len(data)
                assert response.headers.get('Content-Encoding') == ('gzip' if compressed else None)
                if compressed:
                    assert response.headers['Vary'] == 'Accept-Encoding'
                    return gzip.decompress(data)
                return data

        def bindings(indexed=False):
            javascript = get('public-config.js', 'gzip', True)
            assert javascript == get('public-config.js', 'identity')
            loaded = {}
            for line in javascript.decode().split('\n'):
                match = re.fullmatch(r'window\[(.+?)\]=JSON.parse\((.*)\);', line)
                assert match
                key, data = match.groups()
                loaded[json.loads(key)] = json.loads(json.loads(data))
            hints = loaded.pop('kekeTeamRatings', None)
            if indexed:
                assert hints == manifest['team_ratings']
                teams = loaded['teamTemplateKnowledge']['teams']
                assert len(hints) == len(teams)
                assert all(not rank or rank[0] == t['id'] for t,rank in zip(teams,hints))
            else:
                assert hints is None, 'stale team ratings for replaced data'
            return loaded

        try:
            warmup = threading.Thread(target=server.prepare_config)
            warmup.start()
            assert bindings(indexed=True) == original['bindings']
            warmup.join(5)
            assert not warmup.is_alive()
            for name in packed | {'styles.css', 'app.js', 'desktop.css', 'role_build_view.js'}:
                raw = original_bytes(name)
                assert get(name, 'br, gzip, deflate', True) == raw
                assert get(name, 'gzip;q=0, identity') == raw
            for marker in ('甲', '乙'):
                original['bindings']['characterKnowledge']['sample'] = {
                    'name': marker, '__proto__': {'value': 'data'}, 'copy': '中文 " \n\\ </script> \u2028🍀'
                }
                modified = config.with_suffix('.tmp')
                modified.write_text(json.dumps(original, ensure_ascii=False), encoding='utf-8')
                os.replace(modified, config)
                assert bindings() == original['bindings']
        finally:
            server.shutdown()
            thread.join(5)
print('Public assets passed:', len(manifest['files']), 'hashes, isolated editor, encoding negotiation and live JSON replacement.')
