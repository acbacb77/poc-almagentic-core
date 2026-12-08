"""Sintetiza la música de fondo del vídeo: acordes suaves, un arpegio y un bajo, sin derechos de terceros.

Uso: python3 scripts/musica.py [salida.wav]   (por defecto public/musica.wav)
"""

import sys

import numpy as np
import soundfile as sf

SR = 44100
DURACION = 160  # segundos, algo más que el vídeo
COMPAS = 4.0  # segundos por acorde
PROGRESION = [
    [57, 60, 64, 67],
    [53, 57, 60, 64],
    [48, 52, 55, 59],
    [55, 59, 62, 64],
]  # Am7 Fmaj7 Cmaj7 G6
ARPEGIO = [0, 2, 1, 3, 2, 1, 3, 2]


def hz(nota: int) -> float:
    return 440 * 2 ** ((nota - 69) / 12)


def main(salida: str) -> None:
    t = np.arange(int(SR * DURACION)) / SR
    out = np.zeros_like(t)
    compases = int(DURACION / COMPAS) + 1
    for i in range(compases):
        acorde = PROGRESION[i % 4]
        a = int(i * COMPAS * SR)
        if a >= len(t):
            break
        # colchón de acordes, con dos voces ligeramente desafinadas
        b = min(len(t), int((i * COMPAS + COMPAS + 1.5) * SR))
        tt = t[a:b] - t[a]
        env = np.minimum(1, tt / 1.2) * np.exp(-np.maximum(0, tt - COMPAS) / 0.6)
        for nota in acorde:
            for desafinado in (-0.08, 0.08):
                f = hz(nota) * 2 ** (desafinado / 12)
                out[a:b] += (
                    0.05
                    * env
                    * (np.sin(2 * np.pi * f * tt) + 0.25 * np.sin(4 * np.pi * f * tt))
                )
        # arpegio en corcheas
        for k, idx in enumerate(ARPEGIO):
            s = a + int(k * 0.5 * SR)
            if s >= len(t):
                break
            e = min(len(t), s + int(1.4 * SR))
            tt2 = t[s:e] - t[s]
            out[s:e] += (
                0.035
                * np.exp(-tt2 * 3.2)
                * np.sin(2 * np.pi * hz(acorde[idx] + 12) * tt2)
            )
        # bajo
        b = min(len(t), a + int(COMPAS * SR))
        tt = t[a:b] - t[a]
        out[a:b] += (
            0.06 * np.exp(-tt * 0.5) * np.sin(2 * np.pi * hz(acorde[0] - 12) * tt)
        )
    # reverberación sencilla con cuatro ecos
    for retardo, ganancia in (
        (0.113, 0.35),
        (0.197, 0.28),
        (0.293, 0.22),
        (0.41, 0.16),
    ):
        d = int(retardo * SR)
        out[d:] += ganancia * out[:-d]
    out /= np.max(np.abs(out)) * 1.15
    fundido = int(3 * SR)
    out[:fundido] *= np.linspace(0, 1, fundido)
    out[-fundido:] *= np.linspace(1, 0, fundido)
    sf.write(salida, np.stack([out, out], 1).astype(np.float32), SR)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "public/musica.wav")
