"""Stage the original Isa Barakhoev attachments for the Quran player, offline."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
INVENTORY = json.loads((PROJECT / 'src/content/isa.json').read_text())
BUNDLED = PROJECT / 'public/recitations/isa-37.m4a'


def inputs(source):
    wanted = {r['sourceBytes']: r for r in INVENTORY if not r.get('excluded') and r['slot'] != 37}
    found = {}
    for path in source.rglob('*'):
        if path.is_symlink() or not path.is_file():
            continue
        row = wanted.get(path.stat().st_size)
        if row:
            slot = row['slot']
            if slot in found and found[slot].read_bytes() != path.read_bytes():
                raise ValueError(f'Ambiguous input for #{slot}')
            found[slot] = path
    return found


def prepare(row, source, work):
    slot = row['slot']
    path = work / f'{slot}.m4a'
    if slot == 37:
        shutil.copyfile(BUNDLED, path)
    else:
        # Two original containers carry an extra MP3 tag outside their media.
        if slot in (33, 34):
            data = source.read_bytes()
            if data.startswith(b'ID3'):
                start = 10 + sum(v << (7 * (3-i)) for i, v in enumerate(data[6:10]))
                source = work / f'{slot}.media'
                source.write_bytes(data[start:-128] if data[-128:-125] == b'TAG' else data[start:])
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file',
                        '-i', source, '-map', '0:a:0', '-vn', '-map_metadata', '-1',
                        '-c:a', 'aac', '-ar', '48000', '-ac', '1', '-b:a', '64k',
                        '-movflags', '+faststart', path], check=True)
    info = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries',
        'format=duration:stream=codec_name,sample_rate,channels', '-of', 'json', path]))
    seconds = float(info['format']['duration'])
    if info['streams'] != [{'codec_name':'aac', 'sample_rate':'48000', 'channels':1}] or not (
            abs(seconds - row['seconds']) <= 1.5 and 0 < path.stat().st_size <= 12_000_000):
        raise ValueError(f'Unexpected format or duration for #{slot}')
    subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-i', path, '-f', 'null', '-'], check=True)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    return dict(slot=slot, bytes=path.stat().st_size, seconds=round(seconds, 3), sha256=digest)


def stage(source, dest):
    if not source.is_dir() or dest == source or source in dest.parents or dest in source.parents:
        raise ValueError('Use separate source and staging directories')
    found = inputs(source)
    dest.mkdir(parents=True, exist_ok=True)
    index = dest / 'v1.json'
    tracks = {}
    if index.exists():
        previous = json.loads(index.read_text())
        if previous['version'] != 1:
            raise ValueError('Unknown index version')
        tracks = {entry['slot']:entry for entry in previous['tracks']}
    with tempfile.TemporaryDirectory(dir=dest) as folder:
        work = Path(folder)
        ready = []
        for row in INVENTORY:
            slot = row['slot']
            if row.get('excluded'):
                continue
            if slot == 37 or slot in found:
                tracks[slot] = prepare(row, found.get(slot), work)
            elif slot in tracks:
                entry = tracks[slot]
                digest = entry['sha256']
                if len(digest) != 64 or any(c not in '0123456789abcdef' for c in digest):
                    raise ValueError(f'Invalid hash for #{slot}')
                file = dest / (digest + '.m4a')
                if file.stat().st_size != entry['bytes'] or hashlib.sha256(file.read_bytes()).hexdigest() != digest:
                    raise ValueError(f'Corrupt previous audio for #{slot}')
            else:
                continue
            ready.append(tracks[slot])
        (work / 'v1.json').write_text(json.dumps(dict(version=1, tracks=ready), indent=2) + '\n')
        for entry in ready:
            audio = work / (str(entry['slot']) + '.m4a')
            if audio.exists():
                audio.replace(dest / (entry['sha256'] + '.m4a'))
        (work / 'v1.json').replace(index)
    print('Ready:', len(ready), 'slots:', ', '.join(str(t['slot']) for t in ready))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('dest', type=Path)
    args = parser.parse_args()
    stage(args.source.resolve(), args.dest.resolve())
