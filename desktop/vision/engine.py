"""Shared OCR and screenshot parsing, with honest inferred-field provenance."""
import json
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import nullcontext
from copy import copy
from functools import lru_cache, partial
import diagnostics
import numpy as np
import cv2
from .upstream.scanner.batch_processor import BatchProcessor
from .upstream.integrations.bundled_resources import bundled_config_dir, bundled_root
from .upstream.integrations.vision.equipment_state_detection import right_panel_button_state_from_image
from .upstream.features.drive_assembly.role_recognition import resolve_role_recognition
from .upstream.scanner.window_capture import crop_window_border_from_image
from .upstream.integrations.vision.screenshot_parser import process_single_image
from .stat_validation import validate_record


def same_detector_input(backend, region, previous):
    """Compare both detector scales on the same, already decoded image region."""
    if previous is None:
        return False
    # Use the installed OCR backend's own resize and padding rules. Small
    # regions often change scale on retry even when the full frame does not.
    try:
        prepared, _, _ = backend.preprocess(region)
        padded, _ = backend.maybe_add_letterbox(prepared, {})
        current = backend.text_det.get_preprocess(max(padded.shape[:2]))
        if type(current) is not type(previous) or not all(
            np.array_equal(getattr(previous, name), getattr(current, name))
            for name in ('mean', 'std', 'scale')
        ):
            return False
        # Both paths round the original height/width to multiples of 32
        # when neither side-limit applies. No need to allocate two large copies.
        size = padded.shape[:2]
        if (previous.limit_type == 'max' and current.limit_type == 'min'
                and max(size) <= previous.limit_side_len and min(size) >= current.limit_side_len):
            return True
        before, after = previous.resize(padded), current.resize(padded)
        return before is not None and after is not None and np.array_equal(before, after)
    except Exception:
        # This is only a reuse check. Even a backend-specific ResizeImgError
        # must fall back to the full retry, which handles its own exceptions.
        return False


_LEVELS = np.arange(256, dtype=np.uint8)[:, None, None].repeat(3, axis=2)


def index_pixels(detector):
    """Tabulate RapidOCR's exact per-channel transform before its float32 cast."""
    from rapidocr_onnxruntime.ch_ppocr_det.text_detect import TextDetector
    if type(detector) is not TextDetector:
        return

    def preprocess(longest):
        op = TextDetector.get_preprocess(detector, longest)
        original = op.normalize
        table = original(_LEVELS).astype(np.float32)

        def normalize(image):
            if image.dtype == np.uint8 and image.ndim == 3 and image.shape[2] == 3:
                try:
                    return cv2.LUT(image, table)
                except (cv2.error, TypeError, MemoryError):
                    pass
            return original(image)
        op.normalize = normalize
        return op

    detector.get_preprocess = preprocess


def independent_reader(reader):
    # RapidOCR updates per-call detector state. Share only the read-only
    # model sessions. Each task has independent preprocessing and recognition.
    task = copy(reader)
    task.ocr = copy(reader.ocr)
    task.ocr.text_det = copy(reader.ocr.text_det)
    task.ocr.text_rec = copy(reader.ocr.text_rec)
    index_pixels(task.ocr.text_det)
    return task


def needs_detail(row):
    return len(row.get('sub_attributes') or {}) < 4 or row.get('usable_for_calculation') is False


def resolved(job, fallback, *args):
    # A speculative task may fail while the ordinary serial path still works.
    if job is not None:
        try:
            return job.result()
        except Exception:
            pass
    return fallback(*args)


class VisionEngine:
    def __init__(self, directory):
        self.processor=BatchProcessor(str(directory),config_dir=bundled_config_dir(),ocr_backend_preference='cpu')
        self.ocr=self.processor.ocr_engine
        index_pixels(self.ocr.ocr.text_det)
        self.roles=[r['name_zh'] for r in json.loads((bundled_root()/'catalog.json').read_text(encoding='utf-8'))['characters']]

    def for_batch(self):
        # The lifetime of this cache is one worker in one batch. Full images,
        # account records, evidence and inferred items are never cached.
        @lru_cache(maxsize=16)
        def cropped(mode, shape, pixels):
            reader = independent_reader(self.ocr)
            reader.ocr.text_det.limit_type = mode
            image = np.frombuffer(pixels, dtype=np.uint8).reshape(shape)
            return tuple(reader.extract_text(image))
        return partial(self.parse, cropped=cropped)

    def parse(self, path, *, parallel=True, cropped=None):
        from .upstream.utils.image_io import imread_unicode
        started = time.perf_counter()
        detector = self.ocr.ocr.text_det
        original = detector.limit_type
        retrying = False
        try:
            image = imread_unicode(str(path))
            if image is None:
                raise ValueError('图片无法读取')
            image = crop_window_border_from_image(image)
            try:
                workers = ThreadPoolExecutor(2) if parallel and (os.cpu_count() or 1) >= 8 else nullcontext()
            except (RuntimeError, OSError, MemoryError):
                workers = nullcontext()
            with workers as pool:
                processor = copy(self.processor)
                processor.ocr_engine = copy(self.ocr)
                regions, retries, seen = [], [], {}
                left = int(image.shape[1] * .67)

                def submit(task, *args):
                    if pool:
                        try:
                            return pool.submit(task, *args)
                        except (RuntimeError, OSError, MemoryError):
                            return None

                def detect(region, background=False):
                    reader = independent_reader(self.ocr) if background else self.ocr
                    if background:
                        reader.ocr.text_det.limit_type = original
                    lines = reader.extract_lines(region)
                    return reader.ocr.text_det.preprocess_op, lines

                panel = submit(detect, image[:,left:], True) if left else None

                def read_lines(x=0):
                    nonlocal panel
                    region = image[:,x:] if x else image
                    if x in seen:
                        previous, lines = seen[x]
                        if same_detector_input(self.ocr.ocr, region, previous):
                            return [dict(line) for line in lines]
                    op, lines = resolved(panel if x else None, detect, region)
                    if x:
                        panel = None
                    seen[x] = op, [dict(line) for line in lines]
                    return lines

                def extract(region, enlarged=False):
                    mode = 'min' if enlarged else detector.limit_type
                    if cropped and region.dtype == np.uint8 and region.nbytes <= 512 * 1024:
                        try:
                            return list(cropped(mode, region.shape, region.tobytes()))
                        except Exception:
                            if enlarged:
                                raise
                    reader = independent_reader(self.ocr) if enlarged else self.ocr
                    if enlarged:
                        reader.ocr.text_det.limit_type = mode
                    return reader.extract_text(region)

                def begin_retry():
                    if not retries:
                        retries.extend((crop, submit(extract, crop, True)) for crop in regions)

                def text(region):
                    # Only the original parser selects crops and consumes text.
                    # Retry classification can change the requested region.
                    if retrying:
                        for source, job in retries:
                            if source.dtype == region.dtype and np.array_equal(source, region):
                                return list(resolved(job, extract, region))
                    elif pool and len(regions) < 3 and region.nbytes <= 1500000:
                        regions.append(region.copy())
                    return extract(region)

                if pool or cropped:
                    processor.ocr_engine.extract_text = text
                result = self._parse(processor, path, image, read_lines, begin_retry if pool else None)
                rows = result.get('records')
                if rows and not any(map(needs_detail, rows)):
                    return result
                retrying = True
                # An unused initial panel must never answer the enlarged pass.
                panel = None
                detector.limit_type = 'min'
                if len(regions) > 1:
                    begin_retry()
                retry = self._parse(processor, path, image, read_lines)
                def score(value):
                    items = value.get('records', [])
                    return (sum(row.get('usable_for_calculation') is not False for row in items),
                            sum(len(row.get('sub_attributes') or {}) for row in items))
                return retry if score(retry) >= score(result) else result
        finally:
            detector.limit_type = original
            diagnostics.event('OCR单图完成',elapsed_ms=round((time.perf_counter()-started)*1000),detail_retry=retrying)

    def _parse(self, processor, path, image, read_lines, begin_retry=None):
        full_lines=None
        def get_full_lines():
            nonlocal full_lines
            if full_lines is None:full_lines=read_lines()
            return full_lines
        primary_error=None
        try:
            items=[process_single_image(processor,str(path),image=image,full_lines=get_full_lines)]
        except Exception as primary:
            try:items=processor.parse_identify_items(str(path))
            except Exception:items=[]
            if not items:primary_error=str(primary)
        records = [self.normalize(item) for item in items]
        # Missing or invalid substats already require a retry regardless of
        # panel text. Validate the final records again after reading the panel.
        if begin_retry and any(needs_detail(validate_record(row)) for row in records):
            begin_retry()
        # Normal inventory captures need only the equipment panel. Keep the
        # full-scene path for unusual/offline images and reward parsing.
        if full_lines is not None or primary_error:
            lines=get_full_lines()
        else:
            left=int(image.shape[1]*.67)
            lines=read_lines(left)
            lines=[{**line,'box':(line['box'][0]+left,line['box'][1],line['box'][2]+left,line['box'][3])} for line in lines]
            # A missing panel anchor means this may be a nonstandard layout.
            texts={line['text'].strip() for line in lines}
            if not {'主属性','副属性'}.issubset(texts):lines=get_full_lines()
        role=resolve_role_recognition([line['text'] for line in lines],self.roles)
        if primary_error:
            return {'lines':lines,'role':vars(role),'state_candidate':right_panel_button_state_from_image(image),
                    'records':[],'error':primary_error}
        if len(records)==1:
            main,level=read_visible_panel_fields(lines,image.shape[1])
            records[0]['main_attributes']=main
            records[0]['level']=level
            records[0]['provenance']['main_attributes']='ocr' if main else 'unknown'
            records[0]['provenance']['level']='ocr' if level is not None else 'unknown'
        return {'lines':lines,'role':vars(role),'state_candidate':right_panel_button_state_from_image(image),
                'records':[validate_record(record) for record in records]}

    @staticmethod
    def normalize(item):
        raw=item.model_dump() if hasattr(item,'model_dump') else dict(item)
        for field in ('role_scores','max_score','is_mvp','pick_order'):raw.pop(field,None)
        return {'category':raw['item_type'],'name':raw.get('set_name') or raw.get('shape_id'),
                'shape':raw.get('shape_id'),'cell_count':raw.get('area'),'rarity_candidate':raw.get('quality'),
                'level':None,'is_locked':None,'is_discarded':None,'is_equipped':None,
                'main_attributes':None,'sub_attributes':raw.get('sub_stats',{}),
                'inferred_main_attributes':raw.get('main_stats'),
                'provenance':{'instance_identity':'scan-local','main_attributes':'upstream parser inference or label only',
                              'rarity':'upstream candidate','sub_attributes':'ocr'},'parser_result':raw}


def read_visible_panel_fields(lines, width):
    """Pair visible main-stat labels and values only inside the right panel.

    Separate OCR boxes are matched by their row. Never substitute the source
    parser's maximum-level values for the values visible in the screenshot.
    """
    panel=[line for line in lines if line.get('box') and line['box'][0]>=width*.67]
    mains=[line for line in panel if line['text'].strip()=='主属性']
    subs=[line for line in panel if line['text'].strip()=='副属性']
    if len(mains)!=1 or len(subs)!=1:return None,None
    top,bottom=mains[0]['box'][3],subs[0]['box'][1]
    if top>=bottom:return None,None
    rows=[line for line in panel if top<=line['box'][1] and line['box'][3]<=bottom]
    from .upstream.domain.stat_catalog import StatCatalog
    catalog=StatCatalog.from_config_dir(bundled_config_dir())
    attributes={}
    numeric=re.compile(r'\d+(?:\.\d+)?%?')
    for line in rows:
        text=line['text'].strip()
        if numeric.fullmatch(text):continue
        label=catalog.normalize_stat_name(text,cutoff=1.0)
        if label is None:continue
        box=line['box'];center=(box[1]+box[3])/2
        values=[other for other in rows if other['box'][0]>=box[2]
                and abs((other['box'][1]+other['box'][3])/2-center)<=max(5,(box[3]-box[1])/2)
                and numeric.fullmatch(other['text'].strip())]
        if len(values)!=1:continue
        value=values[0]['text'].strip()
        key=catalog.normalize_stat_name(text,is_percent=value.endswith('%'),cutoff=1.0)
        if key:attributes[key]=float(value.rstrip('%'))
    levels=[int(line['text'].strip()[1:]) for line in panel
            if line['box'][3]<mains[0]['box'][1] and re.fullmatch(r'\+\d{1,2}',line['text'].strip())]
    level=levels[0] if len(levels)==1 and 0<=levels[0]<=20 else None
    return attributes or None,level
