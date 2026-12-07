#!/bin/bash
set -e
mkdir -p src apercu-videos public/site/v/coffrets
UA="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
for id in 7572012 7572022 7572025 7571883 7572027 7572016; do
  curl -sSL -A "$UA" -o src/$id.mp4 "https://videos.pexels.com/video-files/$id/$id-hd_1920_1080_25fps.mp4"
  d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 src/$id.mp4)
  echo "$id $d" | tee -a apercu-videos/durees.txt
  ffmpeg -nostdin -v error -y -i src/$id.mp4 -vf "fps=1/2,scale=320:-2,tile=6x3" -frames:v 1 apercu-videos/planche-$id.jpg
done
# segments : id debut duree
SEG="${SEG:-$(cat outils-tmp/segments.txt)}"
i=0; inputs=""; 
while read id ss du; do
  [ -z "$id" ] && continue
  ffmpeg -nostdin -v error -y -ss $ss -t $du -i src/$id.mp4 -an -vf "scale=1920:1080,fps=25,setsar=1" -c:v libx264 -crf 16 -preset fast seg$i.mp4
  echo "$du" > seg$i.d; i=$((i+1))
done < outils-tmp/segments.txt
n=$i
# boucle : xfade 1s entre chaque, puis le dernier vers le premier (on ajoute seg0 en fin et on coupe le début)
args=""; filt=""; off=0; prev="[0:v]"
for ((k=0;k<n;k++)); do args="$args -i seg$k.mp4"; done
args="$args -i seg0.mp4"
for ((k=1;k<=n;k++)); do
  dprev=$(cat seg$((k-1)).d)
  off=$(echo "$off + $dprev - 1" | bc)
  filt="$filt${prev}[$k:v]xfade=transition=fade:duration=1:offset=$off[x$k];"
  prev="[x$k]"
done
d0=$(cat seg0.d)
total=$(echo "$off + $d0" | bc)
# on garde de 1s (après la fin du fondu de tête) jusqu'à total-... : pour une boucle propre, on commence à 1 s dans seg0 et on finit à off+1
start=1; end=$(echo "$off + 1" | bc)
filt="$filt${prev}trim=start=$start:end=$end,setpts=PTS-STARTPTS,hue=s=0,curves=all='0/0.58 0.5/0.82 1/0.97',format=yuv420p"
ffmpeg -nostdin -v error -y $args -filter_complex "$filt[g]" -map "[g]" -c:v libx264 -crf 18 -preset slow -profile:v high -movflags +faststart full.mp4
ffmpeg -nostdin -v error -y -i full.mp4 -vf "scale=1280:720" -c:v libx264 -crf 26 -preset slow -profile:v high -pix_fmt yuv420p -movflags +faststart -an public/site/v/coffrets/fond-apero.mp4
ffmpeg -nostdin -v error -y -i full.mp4 -vf "scale=-2:958,crop=540:958" -c:v libx264 -crf 27 -preset slow -profile:v high -pix_fmt yuv420p -movflags +faststart -an public/site/v/coffrets/fond-apero-tel.mp4
ffmpeg -nostdin -v error -y -ss 0.5 -i public/site/v/coffrets/fond-apero.mp4 -frames:v 1 -q:v 4 public/site/v/coffrets/fond-apero.jpg
ffmpeg -nostdin -v error -y -ss 0.5 -i public/site/v/coffrets/fond-apero-tel.mp4 -frames:v 1 -q:v 4 public/site/v/coffrets/fond-apero-tel.jpg
ffmpeg -nostdin -v error -y -i public/site/v/coffrets/fond-apero.mp4 -vf "fps=1/1.5,scale=320:-2,tile=5x5" -frames:v 1 apercu-videos/planche-montage.jpg
ffprobe -v error -show_entries format=duration -of csv=p=0 public/site/v/coffrets/fond-apero.mp4 >> apercu-videos/durees.txt
ls -la public/site/v/coffrets >> apercu-videos/durees.txt
