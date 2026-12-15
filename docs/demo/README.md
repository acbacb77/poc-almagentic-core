# Vídeo de la demo (tarea 12)

Proyecto de [Remotion](https://www.remotion.dev) que monta el vídeo de la demo «Agentic ALM»: entrada, ciclo de ocho etapas, los dos casos de uso grabados (nueva funcionalidad, issue #54, y parche de seguridad, app#51), una diapositiva de progreso al final de cada paso con lo más interesante y la arquitectura. Genera dos composiciones de 3:15 a 1080p: `DemoConVoz` y `DemoSinVoz`.

La versión 2 cambia el título, añade las diapositivas de progreso, ralentiza las tomas más rápidas y usa un tema propio (azul noche y lima, Montserrat y DM Sans).

Las grabaciones de pantalla no están en el repositorio (pesan casi 1 GB cada una y se hicieron en el equipo del autor). Tampoco la voz ni la música generadas.

## Cómo se genera

```bash
npm ci
scripts/clips.sh grabacion-caso1.mp4 grabacion-caso2.mp4   # tomas recortadas y aceleradas; duraciones en src/clips.json
pip install piper-tts soundfile numpy
python3 scripts/voz.py es_ES-davefx-medium.onnx             # voz de rhasspy/piper-voices en Hugging Face
python3 scripts/musica.py                                   # música sintetizada, sin derechos de terceros
CHROMIUM_PATH=/ruta/a/chrome npx remotion render DemoConVoz out/demo-con-voz.mp4
CHROMIUM_PATH=/ruta/a/chrome npx remotion render DemoSinVoz out/demo-sin-voz.mp4
```

`CHROMIUM_PATH` es opcional: sin él, Remotion descarga su propio navegador. Los segundos de cada toma en `scripts/clips.sh` corresponden a las grabaciones originales; con otra grabación hay que ajustarlos, igual que el encuadre (`cx`, `cy` y zoom) de cada toma en `src/Demo.tsx`.

## Ficheros

| Fichero | Qué hace |
|---|---|
| `src/Demo.tsx` | Línea de tiempo: bloques, tomas, subtítulos, voces y música |
| `src/Escenas.tsx` | Escenas: entrada, ciclo, diapositivas de caso de uso y de progreso, bloque de demo con zoom y rótulos, arquitectura |
| `src/tema.tsx` | Colores, tipografías, fondo y logos (simple-icons) |
| `scripts/` | Recorte de tomas, voz y música |
