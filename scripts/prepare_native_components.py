"""Build-time import of an exact, pinned native bundle for local previews."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
ROOT=Path(__file__).resolve().parents[1]

def source_name(name):
    """Map the installed bundle layout to the upstream release tree."""
    if name.startswith('data/'):
        return name
    if name.startswith('licenses/native-capture/'):
        return 'third_party/' + name.removeprefix('licenses/')
    if name == 'nte-core.exe':
        return 'third_party/native-capture/core/' + name
    return 'third_party/native-capture/capture/' + name


def prepare(source, output=None):
    identity=json.loads((ROOT/'desktop/native/component-identity.json').read_text(encoding='utf-8'))
    source=Path(source).resolve()
    if (source/'_internal/component-bundle.json').is_file():source=source/'_internal'
    upstream = (source/'third_party/native-capture/component-bundle.json').is_file()
    manifest_file = source/('third_party/native-capture/component-bundle.json' if upstream else 'component-bundle.json')
    manifest=json.loads(manifest_file.read_text(encoding='utf-8'))
    if manifest.get('layout')!=identity['layout']:raise ValueError('Native bundle layout mismatch')
    if (manifest.get('core_version',{}).get('core_version')!=identity['core_version']
            or manifest.get('protocol_version')!=1):
        raise ValueError('Native version or protocol mismatch')
    paths={}
    for name, expected in identity['files'].items():
        path=source/(source_name(name) if upstream else name)
        with path.open('rb') as stream:actual=hashlib.file_digest(stream,'sha256').hexdigest()
        if actual!=expected:raise ValueError('Pinned component mismatch: '+name)
        paths[name]=path
    output=Path(output or ROOT/'build/native-components')
    output.mkdir(parents=True,exist_ok=True)
    for name,path in paths.items():
        target=output/name
        target.parent.mkdir(parents=True,exist_ok=True)
        if path.resolve()!=target.resolve():
            shutil.copy2(path,target)
    # Ship only the selected read components. Source-tree paths and unrelated
    # optional executables from the upstream manifest are not installed.
    packaged={key:manifest[key] for key in ('layout','protocol_version','capture_protocol_version',
              'core_version','source_commits','input_digests','plugin_policy')}
    packaged['capabilities']=[cap for cap in manifest['capabilities'] if cap!='calc.quick_wheel.v2']
    packaged.update(roles=identity['roles'],files=identity['files'],
                    file_sizes={name:path.stat().st_size for name,path in paths.items()})
    (output/'component-bundle.json').write_text(json.dumps(packaged,indent=2)+'\n',encoding='utf-8')
    print('Verified native bundle: '+str(output))
    return output
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('source');prepare(parser.parse_args().source)
