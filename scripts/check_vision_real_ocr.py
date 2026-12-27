"""Real CPU OCR on synthetic Chinese equipment screenshots and public templates."""
import sys,json,time,tempfile
from pathlib import Path
from unittest.mock import patch
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'desktop'))
from vision.engine import VisionEngine
from vision.service import VisionService
from vision.upstream.integrations.bundled_resources import bundled_config_dir
from vision.smoke import sample_image
result={'samples':[]}
with tempfile.TemporaryDirectory() as tmp:
    engine=VisionEngine(Path(tmp)/'parser')
    for kind in ('drive','tape'):
        path=Path('build/ocr-real-fixtures')/(kind+'.png')
        if not path.is_file():path=sample_image(Path(tmp),kind)
        start=time.monotonic();data=engine.parse(path)
        assert len(data['records'])==1,(kind,data.get('error'))
        row=data['records'][0];assert row['category']==kind,(kind,row)
        assert row['sub_attributes'].get('攻击力')==48,row
        assert row['sub_attributes'].get('暴击率%')==2.4,row
        assert row['main_attributes'] is None,row
        assert data['role']['role_name']=='娜娜莉',data['role']
        result['samples'].append({'kind':kind,'shape':row['shape'],'sub_attributes':row['sub_attributes'],'role':data['role']['role_name'],'seconds':round(time.monotonic()-start,2)})
        # Compare all fields, including raw OCR boxes, scores and provenance.
        # At lower resolutions the retry may use a different detector scale.
        small=Path(tmp)/(kind+'-small.png')
        with Image.open(path) as original:
            original.resize((1280,720)).save(small)
        reduced=engine.parse(small)
        with patch('vision.engine.same_detector_input',return_value=False):
            assert data==engine.parse(path),kind+' full-size retry changed'
            assert reduced==engine.parse(small),kind+' small retry changed'
    result['full_retry_equivalence']=4
    recognizer=engine.processor.shape_recognizer
    for name in recognizer.templates:
        match=recognizer.recognize(str(bundled_config_dir()/'templates'/(name+'.png')))
        assert match['shape_id']==name,match
    result['shape_templates']=len(recognizer.templates)
    # Invoke the actual scanner classes in a fail-closed guard, without game input.
    for mode in ('mouse','new','gamepad'):
        service=VisionService(Path(tmp)/mode)
        def deny(capability):raise PermissionError('fixture denies live input')
        service.guard=deny
        scanner=None
        try:
            scanner=service.make_scanner(mode,str(Path(tmp)/('capture-'+mode)))
            (scanner._input.operation_guard if mode=='mouse' else scanner.operation_guard)('interface_input')
            raise AssertionError('scanner bypassed input guard')
        except PermissionError:pass
    result['scan_input_guard']='all modes deny unauthorized input'
Path('build/vision-real-ocr-report.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(result,ensure_ascii=False))
