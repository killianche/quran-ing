"""Generate the native catalog from the owner's library. Audio stays on the media host."""
from pathlib import Path
import json
import sqlite3
import sys
import hashlib
import re
import shutil
import subprocess
from array import array
from functools import lru_cache
from math import sqrt

root = Path(__file__).resolve().parent.parent
library = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root
db = sqlite3.connect((library / 'podcast-audio/library.sqlite3').as_uri() + '?mode=ro',uri=True)
db.row_factory = sqlite3.Row
if db.execute('PRAGMA integrity_check').fetchone()[0] != 'ok' or db.execute('PRAGMA foreign_key_check').fetchone():
    raise ValueError('Invalid podcast database')

@lru_cache(maxsize=None)
def waveform(media):
    """40 equal time bins. Decode once during export, never on the phone."""
    pcm = subprocess.run(
        ['ffmpeg', '-nostdin', '-v', 'error', '-threads', '1', '-i', str(media),
         '-vn', '-ac', '1', '-ar', '4000', '-f', 's16le', '-'],
        check=True, stdout=subprocess.PIPE,
    )
    samples = array('h', pcm.stdout)
    if sys.byteorder == 'big':
        samples.byteswap()
    if len(samples) < 40:
        raise ValueError(media)
    levels = []
    for i in range(40):
        # Sample across each interval to estimate relative speech energy.
        block = samples[i * len(samples) // 40:(i + 1) * len(samples) // 40:31]
        levels.append(sqrt(sum(x * x for x in block) / len(block)))
    low, high = min(levels), max(levels)
    return [round(1 + 9 * (value - low) / max(1, high - low)) for value in levels]


# An optional additional placement, independent of the ordered series links.
# Databases created before this feature have no individual_listings table.
individual_ids = set()
if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='individual_listings'").fetchone():
    individual_ids = {row[0] for row in db.execute('SELECT lesson_id FROM individual_listings')}

tags_by_id = {}
if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='lesson_tags'").fetchone():
    for lesson_id, tag in db.execute('SELECT lesson_id, tag FROM lesson_tags ORDER BY lesson_id, tag'):
        tags_by_id.setdefault(lesson_id, []).append(tag)


def export_lesson(item):
    path = Path(item['file'])
    if path.is_absolute() or '..' in path.parts or path.suffix != '.m4a':
        raise ValueError(path)
    media = library / 'site-audio/podcasts' / path
    if media.stat().st_size != item['size_bytes'] or hashlib.sha256(media.read_bytes()).hexdigest() != item['sha256']:
        raise ValueError(media)
    lesson = {k:item[k] for k in ('id','title','author','topic','source','narrator') if item[k]}
    if not re.fullmatch(r'[A-Za-z0-9_-]{11}',item['id']):
        raise ValueError(item['id'])
    if item['id'] in individual_ids:
        lesson['alsoStandalone'] = True
    if item['id'] in tags_by_id:
        lesson['tags'] = tags_by_id[item['id']]
    filename = item['id'] + '.jpg'
    source = library / 'site-audio/podcasts/covers' / filename
    if not source.read_bytes().startswith(b'\xff\xd8\xff'):
        raise ValueError(source)
    dest = root / 'public/podcasts/covers' / filename
    dest.parent.mkdir(exist_ok=True,parents=True)
    shutil.copyfile(source,dest)
    lesson.update(cover='/podcasts/covers/' + filename, seconds=item['duration_ms']/1000, bytes=item['size_bytes'],
                  src='https://quraning-audio.98-159-103-13.sslip.io/audio/podcasts/' + path.as_posix())
    lesson['wave'] = waveform(media)
    return lesson

def serialize(items):
    # Keep each waveform on a single line in the generated catalogue.
    pretty = json.dumps(items, ensure_ascii=False, indent=2)
    return re.sub(r'(?<="wave": )\[[0-9,\s]+\]', lambda m: json.dumps(json.loads(m[0])), pretty)


catalog = []
for podcast in db.execute('SELECT id, title, topic FROM podcasts ORDER BY rowid'):
    lessons = []
    for item in db.execute('''SELECT l.* FROM lessons l JOIN podcast_lessons pl ON pl.lesson_id=l.id
                            WHERE pl.podcast_id=? ORDER BY pl.position''', (podcast['id'],)):
        lessons.append(export_lesson(item))
    authors = list(dict.fromkeys(l['author'] for l in lessons))
    if not authors:
        raise ValueError('Empty podcast')
    cover = f"/podcasts/{podcast['id']}.png"
    if not (root / 'public' / cover.lstrip('/')).is_file():
        raise ValueError(cover)
    n = len(authors)
    suffix = 'автор' if n % 10 == 1 and n % 100 != 11 else (
        'автора' if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14 else 'авторов'
    )
    credit = authors[0] if n == 1 else f'{n} {suffix}'
    catalog.append(dict(podcast, author=credit, cover=cover, lessons=lessons))

# Only unlinked lessons are exported here. Linked placements reuse series metadata in buildCatalog.
lectures = [export_lesson(item) for item in db.execute('''SELECT l.* FROM lessons l
    WHERE NOT EXISTS (SELECT 1 FROM podcast_lessons pl WHERE pl.lesson_id=l.id)
    ORDER BY l.rowid DESC''')]
(root / 'src/content/podcasts.ts').write_text(
    "import type { Lesson, Podcast } from '../lib/podcastModel';\n\n// Generated by scripts/export-podcasts.py\nexport const podcasts: Podcast[] = "
    + serialize(catalog) + ';\n\nexport const lectures: Lesson[] = '
    + serialize(lectures) + ';\n')
print(len(catalog), 'podcasts,',sum(len(p['lessons']) for p in catalog),'lessons,',len(lectures),'standalone')
