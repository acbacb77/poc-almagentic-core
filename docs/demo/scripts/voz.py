"""Genera la locución de cada bloque con Piper y guarda sus duraciones en src/duraciones.json.

Uso: python3 scripts/voz.py <modelo.onnx>   (p. ej. es_ES-davefx-medium.onnx de rhasspy/piper-voices)
Los nombres en inglés se escriben como se pronuncian; los subtítulos los llevan bien escritos.
"""

import json
import sys
import wave
from pathlib import Path

from piper import PiperVoice, SynthesisConfig

TEXTOS = {
    "intro": "Esto es Ayéntic A ele eme: un ciclo de vida del software en el que los agentes de IA escriben y prueban, y las personas deciden.",
    "ciclo": "Cada cambio pasa por ocho etapas en tres repositorios de Guit jab. Clod Cod redacta la especificación y el código, Guit jab Ácshons lo comprueba todo, y Argo cedé lo despliega en Kubernetes. Una persona aprueba en cuatro puntos.",
    "caso1": "Primer caso de uso: una funcionalidad nueva, que pide una persona.",
    "peticion": "Vamos a verlo en real. Ahora mismo, el suáguer tiene dos rutas. Pido una ruta nueva para la API: un resumen del catálogo.",
    "triage": "En menos de un minuto, el agente de triage propone tipo, prioridad y criterios de aceptación, y señala las dudas. Lo reviso, y pongo la etiqueta aprobado.",
    "spec": "La etiqueta lanza a Clod Cod en Guit jab Ácshons. Escribe la especificación y abre un pul ricuést. Un segundo agente la revisa contra la petición. Yo la leo, y la apruebo.",
    "codigo": "Con la especificación aprobada, el agente implementa la ruta y ciento sesenta líneas de tests. Pasan el lint, los tipos y los escaneos de seguridad, y el revisor confirma que cumple la especificación.",
    "build": "Al fusionar, se construye la imagen, se prueba y se firma, y un bot propone el despliegue en el repositorio de Guit Ops, que verifica la firma antes de que yo lo apruebe.",
    "deploy1": "Argo cedé sincroniza el clúster, y arranca el nuevo pod.",
    "deploy2": "La ruta ya está en estéiyin, documentada en el suáguer. De la issue al despliegue, unos dieciocho minutos.",
    "caso2": "Segundo caso de uso: un parche de seguridad, que detecta Dependabot.",
    "parche": "El mantenimiento sigue el mismo camino: Dependabot detecta una vulnerabilidad, propone el parche, pasa los mismos controles, y solo tengo que aprobarlo.",
    "cierre1": "Todo queda trazado en Guit jab, y visible desde la herramienta que he creado para supervisar el flujo del A ele eme.",
    "cierre2": "El agente escribe, la máquina comprueba, y la persona decide.",
}

voz = PiperVoice.load(sys.argv[1])
cfg = SynthesisConfig(length_scale=0.95, noise_scale=0.6, noise_w_scale=0.7)
Path("public/voz").mkdir(parents=True, exist_ok=True)
dur = {}
for clave, texto in TEXTOS.items():
    ruta = f"public/voz/{clave}.wav"
    with wave.open(ruta, "wb") as w:
        voz.synthesize_wav(texto, w, syn_config=cfg)
    with wave.open(ruta) as w:
        dur[clave] = round(w.getnframes() / w.getframerate(), 2)
Path("src/duraciones.json").write_text(json.dumps(dur, indent=1), encoding="utf-8")
print(dur)
