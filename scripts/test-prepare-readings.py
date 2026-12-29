"""Exercise the real staging command with a packaged recording and invalid input."""
import json
from pathlib import Path
import subprocess
import tempfile
import wave

with tempfile.TemporaryDirectory() as folder:
    root = Path(folder)
    source = root / "input"
    source.mkdir()
    dest = root / "stage"
    command = ["python3", "scripts/prepare-selected-readings.py", str(source), str(dest)]
    # The four excluded Al-Baqarah attachments should never reach a decoder.
    for size in [1253172, 1267572, 3160692, 2725812]:
        (source / str(size)).write_bytes(bytes(size))
    subprocess.run(command, check=True)
    raw = (dest / 'v1.json').read_bytes()
    tracks = json.loads(raw)['tracks']
    assert [item["slot"] for item in tracks] == [37]
    assert (dest / (tracks[0]['sha256'] + '.m4a')).read_bytes() == Path('public/recitations/isa-37.m4a').read_bytes()
    (source / 'invalid').write_bytes(bytes(5841012))
    assert subprocess.run(command, capture_output=True).returncode != 0
    assert (dest / 'v1.json').read_bytes() == raw
    # A synthetic sample (never exported outside the temporary test folder).
    fixture = source / 'invalid'
    with wave.open(str(fixture), 'wb') as audio:
        audio.setparams((1, 2, 16000, 0, 'NONE', 'NONE'))
        audio.writeframes(bytes(146 * 16000 * 2))
    with fixture.open('ab') as f:
        f.truncate(5841012)
    subprocess.run(command, check=True)
    both = json.loads((dest / 'v1.json').read_bytes())['tracks']
    assert [item['slot'] for item in both] == [3, 37]
    assert abs(both[0]['seconds'] - 146) < 0.1
    fixture.unlink()
    subprocess.run(command, check=True)
    assert json.loads((dest / 'v1.json').read_bytes())['tracks'] == both
print("PASS staging, exclusion, transcoding, incremental and atomic validation")
