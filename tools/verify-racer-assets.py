#!/usr/bin/env python3
"""Strict asset gate for Turbo Race; install Pillow in QA only, not runtime."""
import argparse, hashlib, json, math
from pathlib import Path
from PIL import Image

IDS = ('electric', 'fire', 'nature', 'water')
CLIPS = {'idle': (6, 6, True), 'run': (8, 12, True), 'boost': (8, 16, True),
         'jump': (8, 12, False), 'victory': (10, 10, False),
         'hit': (6, 10, False), 'defeat': (8, 8, False)}
SIZE, COLS, PAD = 384, 4, 12


def verify(root, posters_only=False):
    base = Path(root) / 'assets/racers'
    errors, warnings, posters, atlases = [], [], [], []
    manifest = {}
    if not posters_only:
        try:
            manifest = json.loads((base / 'manifest.json').read_text(encoding='utf-8'))
        except (OSError, ValueError) as e:
            errors.append(f'manifest: {e}')
        if manifest.get('schemaVersion') != 1 or set(manifest.get('racers', {})) != set(IDS):
            errors.append('manifest: schema or racer IDs invalid')
        if manifest.get('completion') == 'incomplete':
            errors.append('manifest: completion is incomplete')

    def load(path, dims, fmt):
        try:
            with Image.open(path) as raw:
                raw.load()
                if raw.size != dims or raw.format != fmt or raw.mode != 'RGBA':
                    errors.append(f'{path.relative_to(base)}: expected {fmt} RGBA {dims}; got {raw.format} {raw.mode} {raw.size}')
                    return None
                return raw.copy()
        except (OSError, ValueError) as e:
            errors.append(f'{path.relative_to(base)}: missing or undecodable ({e})')
            return None

    def inspect_frame(image, label):
        alpha = image.getchannel('A')
        bbox = alpha.getbbox()
        if not bbox:
            errors.append(f'{label}: empty frame')
            return None
        if min(bbox[0], bbox[1], SIZE - bbox[2], SIZE - bbox[3]) < PAD:
            errors.append(f'{label}: unsafe alpha bounds {bbox}')
        if alpha.getextrema()[0] != 0:
            errors.append(f'{label}: no transparent pixels')
        # Ignore invisible RGB (but preserve straight alpha and partially transparent RGB).
        visible = Image.new('RGBA', image.size)
        visible.paste(image, (0, 0), alpha.point(lambda a: 255 if a else 0))
        return hashlib.sha256(visible.tobytes()).hexdigest()

    for rid in IDS:
        poster = base / rid / 'poster.png'
        image = load(poster, (SIZE, SIZE), 'PNG')
        if image is not None:
            inspect_frame(image, f'{rid}/poster.png')
            posters.append({'id': rid, 'bytes': poster.stat().st_size, 'sha256': hashlib.sha256(poster.read_bytes()).hexdigest()})
        if posters_only:
            continue
        r = manifest.get('racers', {}).get(rid, {})
        if (r.get('poster'), r.get('frameWidth'), r.get('frameHeight'), r.get('pivot')) != (f'{rid}/poster.png', SIZE, SIZE, {'x': 192, 'y': 336}):
            errors.append(f'{rid}: invalid poster/geometry/pivot metadata')
        if set(r.get('clips', {})) != set(CLIPS):
            errors.append(f'{rid}: unexpected clip IDs')
        seen = {}
        for name, (frames, fps, loop) in CLIPS.items():
            c = r.get('clips', {}).get(name, {})
            label = f'{rid}/{name}'
            expected_end = None if loop else ('hold' if name in ('victory', 'defeat') else 'idle')
            if (c.get('src'), c.get('frames'), c.get('columns'), c.get('fps'), c.get('loop'), c.get('end')) != (label + '.webp', frames, COLS, fps, loop, expected_end):
                errors.append(f'{label}: invalid clip metadata')
            if c.get('available') is not True:
                errors.append(f'{label}: not accepted/available')
            path = base / (label + '.webp')
            rows = math.ceil(frames / COLS)
            atlas = load(path, (SIZE * COLS, SIZE * rows), 'WEBP')
            if atlas is None:
                continue
            before = len(errors)
            for i in range(rows * COLS):
                x, y = i % COLS * SIZE, i // COLS * SIZE
                cell = atlas.crop((x, y, x + SIZE, y + SIZE))
                if i >= frames:
                    if cell.getchannel('A').getbbox():
                        errors.append(f'{label}: unused cell {i} not transparent')
                    continue
                digest = inspect_frame(cell, f'{label}[{i}]')
                if digest in seen:
                    errors.append(f'{label}[{i}]: duplicate visible pixels of {seen[digest]}')
                elif digest:
                    seen[digest] = f'{label}[{i}]'
            atlases.append({'clip': label, 'frames': frames, 'bytes': path.stat().st_size,
                            'frame_checks_ok': len(errors) == before})
    poster_bytes = sum(p['bytes'] for p in posters)
    atlas_bytes = sum(a['bytes'] for a in atlases)
    initial_bytes = poster_bytes + sum(a['bytes'] for a in atlases if a['clip'].endswith(('/idle', '/run')))
    if initial_bytes > 4 * 1024**2:
        warnings.append('initial budget exceeds 4 MiB; document exception')
    if atlas_bytes > 12 * 1024**2:
        warnings.append('atlas budget exceeds 12 MiB; document exception')
    return {'mode': 'posters-only' if posters_only else 'strict-release', 'ok': not errors,
            'poster_count': len(posters), 'decoded_atlases': len(atlases),
            'decoded_frame_slots': sum(a['frames'] for a in atlases), 'poster_bytes': poster_bytes,
            'atlas_bytes': atlas_bytes, 'initial_bytes': initial_bytes, 'posters': posters,
            'atlases': atlases, 'errors': errors, 'warnings': warnings,
            'note': 'Geometry/alpha/metadata checks only; visual and browser approval remain separate.'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--posters-only', action='store_true')
    args = parser.parse_args()
    report = verify(args.root, args.posters_only)
    print(json.dumps(report, indent=2, ensure_ascii=False))
    raise SystemExit(0 if report['ok'] else 1)
