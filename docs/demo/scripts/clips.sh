#!/usr/bin/env bash
# Corta y acelera las tomas de las grabaciones (1080p, sin audio) en public/clips.
# Uso: scripts/clips.sh <grabacion-caso1.mp4> <grabacion-caso2.mp4>
set -euo pipefail
R=$1; P=$2; mkdir -p public/clips
cut() { ffmpeg -loglevel error -y -ss "$3" -to "$4" -i "$1" -an -vf "scale=1920:-2,setpts=(PTS-STARTPTS)/$5,fps=30" \
  -c:v libx264 -crf 18 -preset veryfast -pix_fmt yuv420p -g 15 "public/clips/$2.mp4"; }
# Caso 1 (issue #54): segundo inicial, final y velocidad
cut "$R" swagger_antes 0 5 1.25;  cut "$R" issue_form 96 104 2;   cut "$R" issue_creada 104 110 2
cut "$R" triage 128 150 2.5;      cut "$R" aprobado 162 176 3.5;  cut "$R" actions 194 198 2
cut "$R" pr55 264 282 4;          cut "$R" revisor55 286 298 3;   cut "$R" merge55 326 346 4
cut "$R" pr56 484 500 4;          cut "$R" tests56 508 520 3;     cut "$R" merge56 524 548 4
cut "$R" supply 602 656 9;        cut "$R" gitops_lista 664 676 3; cut "$R" pr34 721 736 3
cut "$R" merge34 736 756 5;       cut "$R" argo_refresh 764 784 4; cut "$R" argo_sync 790 834 15
cut "$R" argo_ok 848 854 2;       cut "$R" swagger_despues 868 887 3; cut "$R" flujo 888 894 1.5
# Caso 2 (app#51)
cut "$P" p_pr51 0 10 2;           cut "$P" p_merge51 35 45 2.5;   cut "$P" p_pr32 240 255 3
cut "$P" p_argo 490 499 2.5
