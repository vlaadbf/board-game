"""Înregistrează replicile povestitorului în folderul audio/ al unui joc.

Nevoie de: node, ffmpeg, `pip install piper-tts` și modelul ro_RO-mihai-medium
(huggingface.co/rhasspy/piper-voices, set de date CC0).

  python tools/voice.py ro_RO-mihai-medium.onnx mafia [id-poveste ...]
  python tools/voice.py ro_RO-mihai-medium.onnx impostor
  python tools/voice.py ro_RO-mihai-medium.onnx frunte

Fără id-uri le reface pe toate. De rulat după orice schimbare în
mafia/stories.js, impostor/lines.js sau frunte/lines.js.
"""
import json
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from piper_tts import PiperVoice, SynthesisConfig

ROOT = Path(__file__).resolve().parent.parent
GAME = sys.argv[2]
OUT = ROOT / GAME / 'audio'
PITCH = 0.83  # sub 1 = voce mai gravă
PAUSE = 0.8  # secunde între propoziții

voice = PiperVoice.load(sys.argv[1])
rate = voice.config.sample_rate


def exported(path, name):
    code = f"import {{{name}}} from '{(ROOT / path).as_uri()}'; console.log(JSON.stringify({name}))"
    return json.loads(subprocess.check_output(['node', '--input-type=module', '-e', code]))


if GAME == 'mafia':
    lines = {f"{s['id']}/{key}": text for s in exported('mafia/stories.js', 'STORIES') for key, text in s['lines'].items()}
else:
    lines = exported(f'{GAME}/lines.js', 'LINES')
only = set(sys.argv[3:])


def record(job):
    clip, text = job
    pcm = b''
    for sentence in re.findall(r'[^.?!:]+[.?!:]*', text):
        for chunk in voice.synthesize(sentence.strip(), SynthesisConfig(length_scale=0.98, noise_scale=0.5, noise_w_scale=0.333)):
            pcm += chunk.audio_int16_bytes
        pcm += b'\0\0' * int(rate * PAUSE)
    path = OUT / f'{clip}.mp3'
    path.parent.mkdir(parents=True, exist_ok=True)
    # citit rar și grav, cu ecou de încăpere goală; dedesubt, abia auzită,
    # aceeași voce cu o octavă mai jos, puțin în urmă
    subprocess.run(
        ['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(int(rate * PITCH)), '-ac', '1', '-i', '-',
         '-filter_complex',
         f'aresample={rate},apad=pad_dur=0.8,asplit[a][b];'
         f'[b]asetrate={rate // 2},atempo=2,aresample={rate},adelay=70,volume=0.2[low];'
         '[a][low]amix=inputs=2:duration=first:normalize=0,highpass=f=55,bass=g=3:f=130,'
         'aecho=0.9:0.65:55|120|230:0.18|0.13|0.09,loudnorm=I=-17:TP=-1.5,aresample=24000',
         '-b:a', '48k', str(path)], input=pcm, check=True)


jobs = [(clip, text) for clip, text in lines.items() if not only or clip.split('/')[0] in only]
with ThreadPoolExecutor(3) as pool:
    list(pool.map(record, jobs))
clips = sorted(str(p.relative_to(OUT).with_suffix('')) for p in OUT.rglob('*.mp3'))
(OUT / 'manifest.json').write_text(json.dumps(clips, indent=0) + '\n')
print(len(jobs), 'înregistrate,', len(clips), 'în total')
