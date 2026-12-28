"""Reproducible Windows EXE build. Public and private targets are separate."""
import argparse
import gzip
import json
from pathlib import Path
import subprocess
import sys
from prepare_public import prepare_public, ROOT


def ssl_runtime_asset():
    """Keep vendor-specific CA policy data next to PyInstaller's frozen ssl.py."""
    import ssl
    policy = Path(ssl.__file__).with_name("codex-rejected-cas.pem")
    return str(policy) + ";." if policy.is_file() else None


def make_icon(directory):
    import shutil
    directory.mkdir(parents=True,exist_ok=True)
    icon=directory/'keke.ico'
    shutil.copyfile(ROOT/'desktop/assets/mint-avatar.ico',icon)
    return icon


def portable_assets(public):
    """Prepare static text for direct serving. Keep the developer tree intact."""
    cache = public.parent / 'precompressed'
    cache.mkdir(exist_ok=True)
    manifest = json.loads((public / 'public-manifest.json').read_bytes())
    packed = manifest['gzip'] = []
    data = [str(public / 'data') + ';public/data']
    for path in sorted(public.iterdir()):
        if not path.is_file() or path.name == 'public-manifest.json':
            continue
        if path.suffix in ('.js','.css') and path.stat().st_size >= 1024:
            packed.append(path.name)
            encoded = cache / (path.name + '.gz')
            encoded.write_bytes(gzip.compress(path.read_bytes(), compresslevel=9, mtime=0))
            path = encoded
        data.append(str(path) + ';public')
    index = cache / 'public-manifest.json'
    index.write_text(json.dumps(manifest, ensure_ascii=False, separators=(',',':')),encoding='utf-8')
    return [*data, str(index) + ';public']


def build(target, dist=None, layout='onefile', app_version='1.0',app_revision=0):
    # Both local preview layouts run the same client. Only the existing
    # release layout embeds the signed channel's startup metadata.
    onedir = layout in ('directory', 'portable')
    default_dist = ROOT / ("dist/windows/admin" if target == "admin" else "dist/windows")
    dist = Path(dist or default_dist).resolve()
    if not dist.is_relative_to((ROOT / "dist").resolve()):
        raise ValueError("Desktop output must stay within this project's dist directory")
    if target == "admin":
        try:
            import requests  # noqa: F401
        except ImportError as error:
            raise RuntimeError("Admin EXE builds require requests from desktop/requirements.txt") from error
    if target == "user":
        required = ('cv2', 'numpy', 'mss', 'rapidocr_onnxruntime', 'onnxruntime')
        missing = []
        for module in required:
            try:
                __import__(module)
            except ImportError:
                missing.append(module)
        if missing:
            raise RuntimeError('用户端构建环境缺少依赖：' + ', '.join(missing) + '。请先安装 desktop/requirements-ocr.txt')
        model_root = ROOT / 'desktop/vision/resources/models'
        required_models = ('ch_PP-OCRv4_det_infer.onnx', 'ch_PP-OCRv4_rec_infer.onnx', 'ch_ppocr_mobile_v2.0_cls_infer.onnx')
        missing_models = [name for name in required_models if not (model_root / name).is_file()]
        if missing_models:
            raise RuntimeError('用户端构建环境缺少 OCR 模型：' + ', '.join(missing_models) + '。请先运行 scripts/prepare_vision_models.py')
    directory = ROOT / "build/desktop"
    directory.mkdir(parents=True, exist_ok=True)
    icon = make_icon(directory)
    if target == "user":
        from native.components import ComponentManager
        manager=ComponentManager(ROOT/'build/native-build-check')
        manager.component_root()
        public = prepare_public(app_version,app_revision)
        data = portable_assets(public) if layout == "portable" else [str(public) + ";public"]
        data += [str(ROOT / "desktop/inventory/component-identity.json") + ";inventory", str(ROOT / "desktop/vision/resources") + ";vision/resources", str(ROOT / "desktop/vision/upstream/LICENSE") + ";vision/upstream", str(ROOT / "desktop/vision/upstream/NOTICE.md") + ";vision/upstream", str(ROOT / "desktop/vision/upstream/source-manifest.json") + ";vision/upstream"]
        data += [str(ROOT / 'build/native-components') + ';native-components', str(ROOT / 'desktop/native/component-identity.json') + ';native', str(ROOT / 'desktop/native/NOTICE.md') + ';native']
        # The public directory already supplies the PNG used by the Tk header.
        data.append(str(ROOT/'desktop/assets/mint-avatar.ico')+';assets')
        # Frozen OCR always uses vision/resources/models after validating all
        # three model hashes. The library itself needs only its YAML defaults.
        from importlib.util import find_spec
        defaults = Path(find_spec('rapidocr_onnxruntime').origin).with_name('config.yaml')
        data.append(str(defaults)+';rapidocr_onnxruntime')
        data += [str(ROOT/'desktop/inventory'/name)+';inventory'
                 for name in ('equipment-layouts.json', 'equipment-projection-catalog.json')]
        name = "KekeAssistant"
        if layout=='directory':
            trust=json.loads((ROOT/'desktop/update-trust.json').read_text())
            (directory/'release-info.json').write_text(json.dumps({'version':app_version,'revision':app_revision,'public_key':trust['public_key']}),encoding='utf-8')
            data += [str(directory/'release-info.json')+';.']
            name='KekeAssistantApp'
    else:
        data = [str(ROOT / "desktop/desktop.css") + ";desktop", str(ROOT / "desktop/desktop.js") + ";desktop"]
        name = "KekeAssistantAdmin"
    ssl_asset = ssl_runtime_asset()
    if ssl_asset:
        data.append(ssl_asset)
    args = [sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean", '--onedir' if onedir else '--onefile', "--windowed",
            "--name", name, "--icon", str(icon), "--paths", str(ROOT / "scripts"),
            "--distpath", str(dist), "--workpath", str(directory / "pyinstaller"),
            "--specpath", str(directory), "--exclude-module", "pytest"]
    if target=="user":
        args += ['--collect-data','onnxruntime','--collect-binaries','onnxruntime',
                 '--collect-submodules','rapidocr_onnxruntime','--collect-all','vgamepad']
    for asset in data:
        args += ["--add-data", asset]
    args += [str(ROOT / ("desktop/" + target + "_entry.py"))]
    subprocess.run(args, check=True)
    exe = dist / (name + ".exe")
    if onedir: exe=dist/name/(name+'.exe')
    if ssl_asset:
        if onedir:
            bundled_policy = dist/name/'_internal'/'codex-rejected-cas.pem'
            if not bundled_policy.is_file():
                raise RuntimeError("Frozen SSL policy data is missing from the application bundle")
        else:
            from PyInstaller.archive.readers import CArchiveReader
            archive = CArchiveReader(str(exe))
            if not any("codex-rejected-cas.pem" in entry for entry in archive.toc):
                raise RuntimeError("Frozen SSL policy data is missing from the application EXE")
    if target == "user":
        from PyInstaller.archive.readers import CArchiveReader
        archive = CArchiveReader(str(exe))
        identity_path = ROOT / "desktop/native/component-identity.json"
        try:
            if onedir:
                identity_file = exe.parent / "_internal/native/component-identity.json"
                if not identity_file.is_file():
                    raise RuntimeError("Native component identity is missing from the user bundle")
                embedded_identity = json.loads(identity_file.read_text(encoding="utf-8"))
            else:
                identity_entry = next((entry for entry in archive.toc
                                       if entry.replace("\\", "/") == "native/component-identity.json"), None)
                if identity_entry is None:
                    raise RuntimeError("Native component identity is missing from the user EXE")
                embedded_identity = json.loads(archive.extract(identity_entry).decode("utf-8"))
            source_identity = json.loads(identity_path.read_text(encoding="utf-8"))
        except (UnicodeError, OSError, ValueError) as error:
            raise RuntimeError("Native component identity cannot be read from the user EXE") from error
        if embedded_identity != source_identity:
            raise RuntimeError("Native component identity in the user EXE differs from the source")
        if not embedded_identity.get("previous_deployments"):
            raise RuntimeError("Native component identity has no historical deployment map")
        modules = archive.open_embedded_archive("PYZ.pyz").toc
        forbidden = {"admin_server", "admin_entry", "build_character_overrides_bundle", "build_team_templates_bundle",
                     'release_publish','release_credentials','build_release'}
        if forbidden.intersection(modules):
            raise RuntimeError("Admin Python module entered user EXE")
        if any("admin_bridge" in entry or "team_manager" in entry or ".git/" in entry for entry in archive.toc):
            raise RuntimeError("Private files entered user EXE")
        if "inventory.account_uid_reader" not in modules:
            raise RuntimeError("UID reader module is missing from user EXE")
        if not {"native.runtime_check","pefile"}.issubset(modules):
            raise RuntimeError("Native runtime compatibility check is missing from user EXE")
        if not {"launch_report","startup_evidence","startup_check","support_info"}.issubset(modules):
            raise RuntimeError("Game startup diagnostics are missing from user EXE")
        legacy_uid_modules = {
            "inventory.account_uid_reader.probe",
            "inventory.account_uid_reader.process_reader",
            "inventory.account_uid_reader.reader_api",
            "inventory.account_uid_reader.discover_runtime_objects",
            "inventory.account_uid_reader.discover_runtime_names",
            "inventory.account_uid_reader.pe_section_reader",
            "inventory.account_uid_reader.runtime_profile",
            "inventory.account_uid_reader.runtime_fast_profile",
        }
        leaked_uid = legacy_uid_modules.intersection(modules)
        if leaked_uid:
            raise RuntimeError("Legacy UID process-memory modules entered user EXE: " + ", ".join(sorted(leaked_uid)))
        normalized_entries = [entry.replace("\\", "/").lower() for entry in archive.toc]
        if onedir:
            bundle_root = exe.parent / "_internal"
            normalized_entries += [
                path.relative_to(bundle_root).as_posix().lower()
                for path in bundle_root.rglob("*") if path.is_file()
            ]
        if any(entry.startswith("rapidocr_onnxruntime/") and entry.endswith(".onnx") for entry in normalized_entries):
            raise RuntimeError("Duplicate OCR model in application bundle")
        if any(entry.endswith("kekenativereader.dll") for entry in normalized_entries):
            raise RuntimeError("Legacy UID reader library entered user EXE")
        if "native-components/d3d12.dll" not in normalized_entries:
            raise RuntimeError("Native adapter host is missing from user EXE")
    print("Built and audited: " + str(exe))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("target", choices=["all", "user", "admin"], nargs="?", default="all")
    parser.add_argument("--dist-dir")
    args = parser.parse_args()
    for target in (["user","admin"] if args.target == "all" else [args.target]):
        build(target, args.dist_dir)
