#!/usr/bin/env bash
# Corta y acelera las tomas de las grabaciones (1080p, sin audio) en public/clips
# y guarda la duración de cada toma en src/clips.json.
# Uso: scripts/clips.sh <grabacion-caso1.mp4> <grabacion-caso2.mp4>
set -euo pipefail
R=$1; P=$2; mkdir -p public/clips
cut() { ffmpeg -loglevel error -y -ss "$3" -to "$4" -i "$1" -an -vf "scale=1920:-2,setpts=(PTS-STARTPTS)/$5,fps=30" \
  -c:v libx264 -crf 18 -preset veryfast -pix_fmt yuv420p -g 15 "public/clips/$2.tmp.mp4" && mv "public/clips/$2.tmp.mp4" "public/clips/$2.mp4"; }
# Caso 1 (issue #54): segundo inicial, final y velocidad (v2: más lentas que en v1)
cut "$R" swagger_antes 0 5 1.25;  cut "$R" issue_form 96 104 1.8;  cut "$R" issue_creada 104 110 1.8
cut "$R" triage 128 150 2.2;      cut "$R" aprobado 162 176 2.8;   cut "$R" actions 194 198 1.8
cut "$R" pr55 264 282 3.3;        cut "$R" revisor55 286 298 2.6;  cut "$R" merge55 326 346 3.6
cut "$R" pr56 484 500 3.3;        cut "$R" tests56 508 520 2.6;    cut "$R" merge56 524 548 3.6
cut "$R" supply 602 656 7;        cut "$R" gitops_lista 664 676 2.6; cut "$R" pr34 721 736 2.6
cut "$R" merge34 736 756 4.4;     cut "$R" argo_refresh 764 784 3.6; cut "$R" argo_sync 790 834 12
cut "$R" argo_ok 848 854 1.8;     cut "$R" swagger_despues 868 887 2.6; cut "$R" flujo 888 894.3 0.9
# Caso 2 (app#51)
cut "$P" p_pr51 0 10 1.8;         cut "$P" p_merge51 35 45 2.2;    cut "$P" p_pr32 240 255 2.6
cut "$P" p_argo 490 499 2.2
python3 - <<'PY'
import json, subprocess, pathlib
d = {}
for f in sorted(pathlib.Path("public/clips").glob("*.mp4")):
    n = int(subprocess.check_output(["ffprobe", "-v", "error", "-count_packets", "-select_streams", "v:0",
        "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", str(f)]).strip())
    d[f.stem] = round((n - 1) / 30, 3)
pathlib.Path("src/clips.json").write_text(json.dumps(d, indent=1))
print(d)
PY
