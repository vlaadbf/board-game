"""Înregistrează replicile povestitorului în mafia/audio/.

Nevoie de: node, ffmpeg, `pip install piper-tts` și modelul ro_RO-mihai-medium
(huggingface.co/rhasspy/piper-voices, set de date CC0).

  python tools/voice.py ro_RO-mihai-medium.onnx [id-poveste ...]

Fără id-uri le reface pe toate. De rulat după orice schimbare în stories.js.
"""
import json
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from piper_tts import PiperVoice, SynthesisConfig

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'mafia' / 'audio'
PITCH = 0.88  # sub 1 = voce mai gravă
PAUSE = 0.55  # secunde între propoziții

voice = PiperVoice.load(sys.argv[1])
rate = voice.config.sample_rate
stories = json.loads(subprocess.check_output(
    ['node', '--input-type=module', '-e',
     f"import {{STORIES}} from '{(ROOT / 'mafia/stories.js').as_uri()}'; console.log(JSON.stringify(STORIES))"]))
only = set(sys.argv[2:])


def record(job):
    story, key, text = job
    pcm = b''
    for sentence in re.findall(r'[^.?!:]+[.?!:]*', text):
        for chunk in voice.synthesize(sentence.strip(), SynthesisConfig(length_scale=1.02, noise_scale=0.5, noise_w_scale=0.333)):
            pcm += chunk.audio_int16_bytes
        pcm += b'\0\0' * int(rate * PAUSE)
    path = OUT / story / f'{key}.mp3'
    path.parent.mkdir(parents=True, exist_ok=True)
    # citit mai rar și mai grav, cu un ecou scurt, ca într-o încăpere goală
    subprocess.run(
        ['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(int(rate * PITCH)), '-ac', '1', '-i', '-',
         '-af', 'highpass=f=60,bass=g=3:f=140,aecho=0.9:0.6:45|95|170:0.16|0.11|0.07,apad=pad_dur=0.4,'
                'loudnorm=I=-17:TP=-1.5,aresample=24000',
         '-b:a', '48k', str(path)], input=pcm, check=True)


jobs = [(s['id'], key, text) for s in stories if not only or s['id'] in only for key, text in s['lines'].items()]
with ThreadPoolExecutor(3) as pool:
    list(pool.map(record, jobs))
clips = sorted(str(p.relative_to(OUT).with_suffix('')) for p in OUT.glob('*/*.mp3'))
(OUT / 'manifest.json').write_text(json.dumps(clips, indent=0) + '\n')
print(len(jobs), 'înregistrate,', len(clips), 'în total')
