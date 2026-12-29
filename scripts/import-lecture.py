"""Import one authorized spoken lecture. Local operator tool, never a public endpoint."""
import argparse
import hashlib
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
from urllib.parse import parse_qs, urlparse


def video_id(url):
    u = urlparse(url)
    if u.scheme != 'https':
        raise ValueError('Expected an HTTPS YouTube link')
    if u.netloc == 'youtu.be':
        value = u.path[1:]
    elif u.netloc in ('youtube.com', 'www.youtube.com', 'm.youtube.com'):
        if u.path == '/watch':
            value = parse_qs(u.query).get('v', [''])[0]
        elif u.path.startswith(('/live/', '/shorts/', '/embed/')):
            value = u.path.split('/')[-1]
        else:
            value = ''
    else:
        value = ''
    if not re.fullmatch(r'[a-zA-Z0-9_-]{11}', value):
        raise ValueError('Expected one YouTube video')
    return value


def convert(folder, args, url, private):
    if args.media:
        audio, image = args.media, args.cover
    else:
        env = dict(os.environ, PYTHONPATH=str(private / 'tools'))
        subprocess.run([sys.executable, '-m', 'yt_dlp', '--ignore-config', '--no-playlist',
                        '--no-progress', '--no-warnings', '--quiet', '--abort-on-error',
                        '--max-filesize', '512M', '--match-filter', '!is_live & duration <= 21600',
                        '-f', 'bestaudio/best', '--write-thumbnail', '--convert-thumbnails', 'jpg',
                        '-o', str(folder / 'input.%(ext)s'), '--', url],
                       env=env, check=True, timeout=1500)
        image = folder / 'input.jpg'
        audio, = [f for f in folder.glob('input.*') if f != image]
    out = folder / 'lecture.m4a'
    art = folder / 'cover.jpg'
    def ffmpeg(source, *options):
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file,pipe',
                        '-i', str(source), '-map_metadata', '-1', *options], check=True, timeout=1500)
    ffmpeg(audio, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'aac', '-b:a', '64k',
           '-movflags', '+faststart', str(out))
    ffmpeg(image, '-frames:v', '1', '-vf', "scale='min(iw,1280)':-2", '-q:v', '2', str(art))
    ffmpeg(out, '-f', 'null', '-')
    duration = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
                                              '-of', 'csv=p=0', str(out)]))
    if not (1 <= duration <= 21600 and 0 < out.stat().st_size <= 256000000 and art.stat().st_size > 0):
        raise ValueError('Invalid output')
    return out, art, round(duration * 1000)


def ingest(args, library):
    private = library / 'podcast-audio'
    media_root = library / 'site-audio/podcasts'
    identifier = video_id(args.link)
    url = 'https://youtu.be/' + identifier
    db = sqlite3.connect((private / 'library.sqlite3').as_uri() + '?mode=rw', uri=True)
    db.execute('PRAGMA foreign_keys=ON')
    if db.execute('SELECT 1 FROM lessons WHERE id=? OR source=?', (identifier, url)).fetchone():
        print('Already in library:', identifier)
        return
    if any(not s.strip() or len(s) > 500 for s in [args.title, args.author, args.topic, *args.tag]):
        raise ValueError('Empty or oversized metadata')
    with tempfile.TemporaryDirectory(dir=private) as tmp:
        audio, cover, duration = convert(Path(tmp), args, url, private)
        with audio.open('rb') as f:
            digest = hashlib.file_digest(f, 'sha256').hexdigest()
        if db.execute('SELECT 1 FROM lessons WHERE sha256=?', (digest,)).fetchone():
            raise ValueError('Duplicate recording')
        path = 'lessons/' + identifier + '.m4a'
        print(identifier, duration, 'ms', audio.stat().st_size, 'bytes')
        if not args.publish:
            print('Dry run. No files or database rows changed.')
            return
        backups = private / 'backups'
        backups.mkdir(exist_ok=True)
        with sqlite3.connect(backups / f'lecture-{time.time_ns()}.sqlite3') as backup:
            db.backup(backup)
        created = []
        try:
            with db:
                db.execute('BEGIN IMMEDIATE')
                db.execute('INSERT OR IGNORE INTO topics(name) VALUES (?)', (args.topic,))
                db.execute('''INSERT INTO lessons(id, title, author, topic, duration_ms, file, source, size_bytes, sha256)
                              VALUES (?,?,?,?,?,?,?,?,?)''',
                           (identifier, args.title, args.author, args.topic, duration, path, url, audio.stat().st_size, digest))
                db.executemany('INSERT INTO lesson_tags(lesson_id,tag) VALUES (?,?)',
                               [(identifier, t) for t in dict.fromkeys(args.tag)])
                for src, name in [(audio, path), (cover, 'covers/' + identifier + '.jpg')]:
                    dest = media_root / name
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    with dest.open('xb') as target:
                        created.append(dest)
                        with src.open('rb') as source:
                            shutil.copyfileobj(source, target)
        except Exception:
            for f in created:
                f.unlink(missing_ok=True)
            raise
    # A failed publication keeps the last live snapshot intact. Retry with export-podcasts.py.
    subprocess.run([sys.executable, str(Path(__file__).with_name('export-podcasts.py')),
                    str(library), '--publish'], check=True)


if __name__ == '__main__':
    os.umask(0o077)
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('link')
    for name in ['title', 'author', 'topic']:
        cli.add_argument('--' + name, required=True, type=str.strip)
    cli.add_argument('--tag', action='append', default=[], type=str.strip)
    cli.add_argument('--media', type=Path)
    cli.add_argument('--cover', type=Path)
    cli.add_argument('--publish', action='store_true')
    options = cli.parse_args()
    if bool(options.media) != bool(options.cover):
        cli.error('Use --media and --cover together for supplied originals')
    ingest(options, Path(__file__).resolve().parents[2])
