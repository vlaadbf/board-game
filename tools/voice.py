"""Înregistrează replicile unui joc în folderul lui audio/.

Fiecare joc are vocea lui, dată de o mostră din tools/voices/ (voci generate,
nu ale unor oameni). OmniVoice rostește replica, wav2vec2 găsește unde se
termină cuvintele, apoi se pun pauze la virgule și puncte și efectele de groază.
Modelul OmniVoice (k2-fsa/OmniVoice) permite doar folosire necomercială.

Nevoie de node, ffmpeg și:
  pip install omnivoice transformers torchaudio faster-whisper \\
    praat-parselmouth scipy soundfile

  python tools/voice.py mafia                 toate replicile jocului
  python tools/voice.py mafia priveghi/vote   doar unele

De rulat după orice schimbare de text. Merge și fără placă video, dar încet:
cam 20 de secunde de replică.
"""
import json
import re
import subprocess
import sys
import tempfile
import unicodedata
from difflib import SequenceMatcher
from pathlib import Path

import numpy as np
import parselmouth
import soundfile as sf
import torch
import torchaudio
from faster_whisper import WhisperModel
from omnivoice import OmniVoice
from parselmouth.praat import call
from scipy.ndimage import gaussian_filter1d
from scipy.signal import butter, fftconvolve, istft, resample_poly, sosfilt, stft
from transformers import Wav2Vec2ForCTC, Wav2Vec2Processor

ROOT = Path(__file__).resolve().parent.parent
VOICES = ROOT / 'tools' / 'voices'
SR = 24000
TAKES = 4  # de câte ori încearcă o replică neclară

# speed: cât de repede vorbește; low: cât coboară vocea; breath: șoapta de
# dedesubt; echo; swell: ecoul care vine înaintea cuvântului; slow: întinderea
# (tot, ultima silabă); pause: secunde (virgulă, punct, înaintea ultimei propoziții)
STYLE = {
    'mafia': dict(speed=.88, low=.96, breath=.42, echo=.18, swell=.28, slow=(1.06, 1.4), pause=(.75, 1.2, 1.9)),
    'impostor': dict(speed=.95, low=.88, breath=.75, echo=.24, swell=.35, slow=(1.12, 1.8), pause=(.75, 1.2, 1.8)),
    'frunte': dict(speed=1.0, low=.86, breath=.45, echo=.18, swell=.25, slow=(1.06, 1.5), pause=(.6, .95, 1.4)),
    'apel': dict(speed=.88, low=.89, breath=.35, echo=.03, swell=.10, slow=(1.08, 1.45), pause=(.8, 1.3, 2.0)),
}
rng = np.random.default_rng(3)


def exported(path, name):
    code = f"import {{{name}}} from '{(ROOT / path).as_uri()}'; console.log(JSON.stringify({name}))"
    return json.loads(subprocess.check_output(['node', '--input-type=module', '-e', code]))


def lines_of(game):
    if game == 'mafia':
        return {f"{s['id']}/{key}": text for s in exported('mafia/stories.js', 'STORIES') for key, text in s['lines'].items()}
    return exported(f'{game}/lines.js', 'LINES')


# --- rostirea

class Speaker:
    def __init__(self, game):
        self.speed = STYLE[game]['speed']
        self.model = OmniVoice.from_pretrained('k2-fsa/OmniVoice', device_map='cpu', dtype=torch.bfloat16)
        said = json.loads((VOICES / 'spoken.json').read_text())[game]
        self.prompt = self.model.create_voice_clone_prompt(ref_audio=str(VOICES / f'{game}.flac'), ref_text=said)
        self.ear = WhisperModel('large-v3-turbo', device='cpu', compute_type='int8')

    def clarity(self, x, text):
        """Cât din text înțelege un program care ascultă, de la 0 la 1."""
        parts, _ = self.ear.transcribe(resample_poly(x, 2, 3).astype(np.float32), language='ro', beam_size=1)
        plain = lambda s: re.findall(r'\w+', unicodedata.normalize('NFD', s.lower()).encode('ascii', 'ignore').decode())
        heard = ' '.join(p.text for p in parts)
        return max(SequenceMatcher(None, plain(t), plain(heard), False).ratio() for t in (text, text.replace('treizeci', '30')))

    def say(self, text):
        best = (-1, None)
        for take in range(1, TAKES + 1):
            torch.manual_seed(take * 100 + 7)
            with torch.inference_mode():
                x = self.model.generate(text=re.sub('[„”]', '', text), language='Romanian', voice_clone_prompt=self.prompt, speed=self.speed, num_step=16)[0]
            x = np.asarray(x, dtype=np.float64)
            best = max(best, (self.clarity(x, text), x), key=lambda b: b[0])
            if best[0] >= .93:
                break
        return best


# --- unde se termină cuvintele

class Aligner:
    def __init__(self):
        name = 'gigant/romanian-wav2vec2'
        self.read = Wav2Vec2Processor.from_pretrained(name)
        self.model = Wav2Vec2ForCTC.from_pretrained(name).eval()
        self.vocab = self.read.tokenizer.get_vocab()

    def cuts(self, x, text):
        """[(secunda, e virgulă)] pentru fiecare semn de punctuație din interior."""
        y = resample_poly(x, 2, 3).astype(np.float32)
        with torch.inference_mode():
            logp = torch.log_softmax(self.model(self.read(y, sampling_rate=16000, return_tensors='pt').input_values).logits, -1)
        words = text.split()
        tokens, owner = [], []
        for k, word in enumerate(words):
            if k:
                tokens.append(self.vocab['|'])
                owner.append(None)
            for ch in re.sub(r'[^\w]', '', word.lower()):
                plain = unicodedata.normalize('NFD', ch)[0]
                hit = next((c for c in (ch, plain) if c in self.vocab), None)
                if hit:
                    tokens.append(self.vocab[hit])
                    owner.append(k)
        blank = self.read.tokenizer.pad_token_id
        path, score = torchaudio.functional.forced_align(logp, torch.tensor([tokens]), blank=blank)
        frame = len(y) / 16000 / logp.shape[1]
        start, end = {}, {}
        for span, k in zip(torchaudio.functional.merge_tokens(path[0], score[0].exp(), blank=blank), owner):
            start.setdefault(k, span.start * frame)
            end[k] = span.end * frame
        out = []
        for k, word in enumerate(words[:-1]):
            if not re.search(r'[.!?:,][”]?$', word):
                continue
            # taie în locul cel mai liniștit dintre cele două cuvinte
            size = int(.012 * SR)
            spots = np.arange(int((end[k] - .02) * SR), int(max(start[k + 1], end[k] + .03) * SR), size // 3)
            level = np.array([np.sum(x[p:p + size] ** 2) for p in spots])
            calm = np.where(level <= level.min() * 2 + 1e-7)[0]
            out.append(((spots[calm[len(calm) // 2]] + size / 2) / SR, ',' in word))
        return out


# --- efectele

def band(x, low, high, order=4):
    return sosfilt(butter(order, [low, high], 'band', fs=SR, output='sos'), x)


def rms(x):
    return np.sqrt(np.mean(x ** 2) + 1e-9)


def room(seconds, low, high):
    t = np.arange(int(seconds * SR)) / SR
    h = band(rng.standard_normal(len(t)) * np.exp(-6.2 * t / seconds), low, high, 2)
    h[:int(.012 * SR)] = 0
    return h / np.sqrt(np.sum(h ** 2))


def trim(x):
    n = int(.01 * SR)
    loud = [i for i in range(0, max(len(x) - n, 1), n) if rms(x[i:i + n]) > .004]
    return x[max(0, loud[0] - 4 * n):loud[-1] + 8 * n] if loud else x


def fade(x):
    n = min(int(.012 * SR), len(x) // 2)
    x = x.copy()
    x[:n] *= np.linspace(0, 1, n)
    x[-n:] *= np.linspace(1, 0, n)
    return x


def stretch(x, whole, tail, floor):
    """Întinde sunetul fără să schimbe înălțimea, mai mult pe ultima silabă."""
    length = len(x) / SR
    if length <= .25:
        return x
    manipulation = call(parselmouth.Sound(x, SR), 'To Manipulation', .01, floor, 400)
    tier = call('Create DurationTier', 'd', 0, length)
    last = min(.4, length * .4)
    for at, ratio in ((0, whole), (max(length - last - .12, .01), whole), (length - last, tail), (length, tail)):
        call(tier, 'Add point', at, ratio)
    call([manipulation, tier], 'Replace duration tier')
    return call(manipulation, 'Get resynthesis (overlap-add)').values[0]


def with_pauses(x, game, cuts):
    whole, tail = STYLE[game]['slow']
    comma, stop, last = STYLE[game]['pause']
    points = [0] + [int(at * SR) for at, _ in cuts] + [len(x)]
    stops = [i for i, (_, is_comma) in enumerate(cuts) if not is_comma]
    out = []
    for i in range(len(points) - 1):
        soft = i < len(cuts) and cuts[i][1]
        out.append(fade(stretch(trim(x[points[i]:points[i + 1]]), whole, 1 + (tail - 1) * .5 if soft else tail, 45 if game == 'mafia' else 75)))
        if i < len(cuts):
            out.append(np.zeros(int((comma if soft else last if len(stops) > 1 and i == stops[-1] else stop) * SR)))
    return np.concatenate(out)


def whisper(x):
    """Aceeași rostire, cu suflu în loc de corzi vocale."""
    _, _, spectrum = stft(x, SR, nperseg=720, noverlap=540)
    level = gaussian_filter1d(np.abs(spectrum), 4, axis=0)
    _, w = istft(level * np.exp(2j * np.pi * rng.random(spectrum.shape)), SR, nperseg=720, noverlap=540)
    w = band(w[:len(x)], 900, 9000, 2)
    w = np.pad(w, (0, len(x) - len(w)))
    return w * rms(x) / rms(w)


def scary(x, game, cuts):
    style = STYLE[game]
    x = with_pauses(x / np.max(np.abs(x)), game, cuts)
    x = resample_poly(x, 100, round(style['low'] * 100))
    x = np.concatenate([np.zeros(int((.25 if game == 'apel' else .7) * SR)), x, np.zeros(int(1.5 * SR))])
    late = int(.035 * SR)
    w = np.concatenate([np.zeros(late), whisper(x)[:-late]])
    y = x + style['breath'] * .5 * w
    echo = fftconvolve(y, room(1.9, 180, 4200))[:len(y)]
    y = y + style['echo'] * echo * rms(x) / rms(echo)
    swell = fftconvolve((x * .5 + w)[::-1], room(.9, 300, 6000))[:len(x)][::-1]
    y = y + style['swell'] * .6 * swell * rms(x) / rms(swell)
    if game == 'apel':  # ca printr-un telefon vechi, cu fâșâit și pocnituri
        y = band(y, 320, 3300, 3)
        y = np.tanh(y / np.max(np.abs(y)) * 2.4)
        y += band(rng.standard_normal(len(y)), 500, 3000) * .012
        y += band((rng.random(len(y)) < 4 / SR) * rng.uniform(-.25, .25, len(y)), 500, 3300, 2)
    return y / np.max(np.abs(y)) * .9


def main():
    game, only = sys.argv[1], sys.argv[2:]
    lines = lines_of(game)
    out = ROOT / game / 'audio'
    speaker, aligner = Speaker(game), Aligner()
    for key, text in lines.items():
        if only and key not in only:
            continue
        clear, x = speaker.say(text)
        target = out / f'{key}.mp3'
        target.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(suffix='.wav') as wav:
            sf.write(wav.name, scary(x, game, aligner.cuts(x, text)), SR)
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav.name, '-af', 'loudnorm=I=-16:TP=-1.5,aresample=24000',
                            '-ac', '1', '-b:a', '56k', str(target)], check=True)
        print(f'{key}: {clear:.0%} clar' + ('' if clear >= .93 else ', ascultă-l'), flush=True)
    (out / 'manifest.json').write_text('[\n' + ',\n'.join(json.dumps(k) for k in sorted(lines)) + '\n]\n')


if __name__ == '__main__':
    main()
