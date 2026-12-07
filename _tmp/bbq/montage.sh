#!/bin/bash
# usage: montage.sh DOSSIER_SOURCES DOSSIER_SORTIE
set -e
S=$1; O=$2; mkdir -p $O
BW="hue=s=0,curves=all='0/0.36 0.5/0.70 1/0.98'"
# plans : fichier debut fin cx(0-1, recadrage telephone)
plans=(
 "5780542 0.7 4.6 0.55 1"
 "px4403 0.5 9.8 0.42 1"
 "px312398 14 20 0.50 1"
 "2766738 3.0 10.0 0.72 1"
 "5780542 0.0 0.7 0.55 0.7"
)
mk() { # $1=W $2=H $3=suffix
  W=$1; H=$2; SUF=$3; i=0; inputs=""; filt=""
  for p in "${plans[@]}"; do set -- $p; f=$1; a=$2; b=$3; cx=$4
    if [ $W -gt $H ]; then crop="scale=$W:$H:force_original_aspect_ratio=increase,crop=$W:$H"; else
      crop="scale=-2:$H,crop=$W:$H:'min(max(0,iw*$cx-$W/2),iw-$W)':0"; fi
    inputs="$inputs -ss $a -t $(awk "BEGIN{printf \"%.3f\", $b-$a}") -i $S/$f.mp4"
    filt="$filt[$i:v]fps=30,$crop,setsar=1,$BW,format=yuv420p,settb=1/30,setpts=PTS-STARTPTS[v$i];"
    i=$((i+1)); done
  # xfade chain
  durs=(); fd=(); for p in "${plans[@]}"; do set -- $p; durs+=($(awk "BEGIN{printf \"%.3f\", $3-$2}")); fd+=($5); done
  prev="v0"; off=0; tot=${durs[0]}
  for ((k=1;k<i;k++)); do off=$(awk "BEGIN{printf \"%.3f\", $tot-${fd[$k]}}"); tot=$(awk "BEGIN{printf \"%.3f\", $tot+${durs[$k]}-${fd[$k]}}")
    filt="$filt[$prev][v$k]xfade=transition=fade:duration=${fd[$k]}:offset=$off[x$k];"; prev="x$k"; done
  filt="${filt%;}"
  ffmpeg -nostdin -v error -y $inputs -filter_complex "$filt" -map "[$prev]" -an -c:v libx264 -profile:v high -pix_fmt yuv420p -crf 26 -preset slow -movflags +faststart $O/fond-barbecue$SUF.mp4
  ffmpeg -nostdin -v error -y -ss 0.3 -i $O/fond-barbecue$SUF.mp4 -frames:v 1 -q:v 4 $O/fond-barbecue$SUF.jpg
}
mk 1280 720 ""
mk 540 958 "-tel"
ls -la $O
