"""Corta las grabaciones en trozos y escribe voice-pack/voice.json ({frase: mp3 en base64}).

python3 voice-pack/cut.py guion.json 1=audio1.mp3,palabras1.json 2=audio2.mp3,palabras2.json …
guion.json sale de `node voice-pack/script.js`; las palabras son [{text, start, end}, …].
Los trozos de partes que no se pasan se conservan del voice.json anterior.
"""
import base64, json, pathlib, subprocess, sys
import numpy as np

SR = 44100
OUT = pathlib.Path(__file__).with_name('voice.json')


def ffmpeg(args, data=None):
    return subprocess.run(['ffmpeg', '-v', 'error', *args], input=data, stdout=subprocess.PIPE, check=True).stdout


def level(x, win=int(SR * 0.012)):
    return np.sqrt(np.convolve(x**2, np.ones(win) / win, 'same'))


def tidy(x, env):
    """Quita el silencio sobrante de los extremos y suaviza el corte."""
    loud = np.flatnonzero(env > 0.012)
    if len(loud):
        a, b = max(0, loud[0] - int(SR * 0.02)), min(len(x), loud[-1] + int(SR * 0.05))
        x = x[a:b].copy()
    n = min(int(SR * 0.008), len(x) // 4)
    x[:n] *= np.linspace(0, 1, n)
    x[-n:] *= np.linspace(1, 0, n)
    return x


def encode(x):
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()
    return base64.b64encode(ffmpeg(['-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '48k', '-f', 'mp3', '-'], pcm)).decode()


parts = json.load(open(sys.argv[1]))
wanted = [p['text'] for part in parts for p in part['phrases']]
clips = json.loads(OUT.read_text()) if OUT.exists() else {}
raw = {}
for arg in sys.argv[2:]:
    n, files = arg.split('=')
    audio, words_file = files.split(',')
    x = np.frombuffer(ffmpeg(['-i', audio, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-']), '<f4')
    env, words, phrases = level(x), json.load(open(words_file)), parts[int(n) - 1]['phrases']
    spans, i = [], 0
    for p in phrases:
        k = len(p['spoken'].split())
        got = ' '.join(w['text'] for w in words[i:i + k])
        assert got == p['spoken'], (got, p['spoken'])
        spans.append((words[i]['start'], words[i + k - 1]['end']))
        i += k
    assert i == len(words)
    cuts = [0]
    for (_, end), (start, _) in zip(spans, spans[1:]):
        # El punto más silencioso alrededor de la separación.
        a, b = int((min(end, start) - 0.12) * SR), int((start + 0.03) * SR)
        cuts.append(a + int(np.argmin(env[a:b])))
        if env[cuts[-1]] > 0.02:
            print(f'corte con sonido ({env[cuts[-1]]:.3f}) tras {phrases[len(cuts) - 2]["text"]!r}')
    cuts.append(len(x))
    for p, a, b in zip(phrases, cuts, cuts[1:]):
        raw[p['text']] = tidy(x[a:b], env[a:b])
        clips[p['text']] = encode(raw[p['text']])
        if not 0.15 < len(raw[p['text']]) / SR < 15:
            print('duración rara', p['text'], len(raw[p['text']]) / SR)

# Minutos sin grabar: «y cincuenta» + «y cuatro».
for t in wanted:
    tens, _, unit = t.rpartition(' y ')
    if t not in clips and tens in raw and 'y ' + unit in raw:
        print('compuesto:', t)
        clips[t] = encode(np.concatenate([raw[tens][:-int(SR * 0.04)], raw['y ' + unit]]))

clips = {t: clips[t] for t in wanted if t in clips}
OUT.write_text(json.dumps(clips, ensure_ascii=False, indent=0))
print(len(clips), 'de', len(wanted), '·', OUT.stat().st_size // 1024, 'KB')
