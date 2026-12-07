#!/bin/bash
set -e
mkdir -p src apercu-videos public/site/v/coffrets
UA="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
rm -f apercu-videos/durees.txt
while read id url; do
  [ -z "$id" ] && continue
  curl -sSL -A "$UA" -o src/$id.mp4 "$url"
  d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 src/$id.mp4)
  echo "$id $d" | tee -a apercu-videos/durees.txt
  [ -f outils-tmp/segments.txt ] || ffmpeg -nostdin -v error -y -i src/$id.mp4 -vf "fps=1/1.5,scale=320:-2,drawtext=text='%{pts\:hms}':x=4:y=4:fontsize=18:fontcolor=yellow:box=1:boxcolor=black,tile=6x3" -frames:v 1 apercu-videos/planche-$id.jpg
done < outils-tmp/sources.txt
[ -f outils-tmp/segments.txt ] || exit 0
NOM=fond-bureau
i=0
while read id ss du; do
  [ -z "$id" ] && continue
  ffmpeg -nostdin -v error -y -ss $ss -t $du -i src/$id.mp4 -an -vf "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=25,setsar=1" -c:v libx264 -crf 16 -preset fast seg$i.mp4
  echo "$du" > seg$i.d; i=$((i+1))
done < outils-tmp/segments.txt
n=$i; args=""; filt=""; off=0; prev="[0:v]"
for ((k=0;k<n;k++)); do args="$args -i seg$k.mp4"; done
args="$args -i seg0.mp4"
for ((k=1;k<=n;k++)); do
  off=$(echo "$off + $(cat seg$((k-1)).d) - 1" | bc)
  filt="$filt${prev}[$k:v]xfade=transition=fade:duration=1:offset=$off[x$k];"; prev="[x$k]"
done
end=$(echo "$off + 1" | bc)
filt="$filt${prev}trim=start=1:end=$end,setpts=PTS-STARTPTS,hue=s=0,curves=all='${COURBE:-0/0.40 0.5/0.74 1/0.96}',format=yuv420p"
ffmpeg -nostdin -v error -y $args -filter_complex "$filt[g]" -map "[g]" -c:v libx264 -crf 18 -preset slow full.mp4
O=public/site/v/coffrets/$NOM
ffmpeg -nostdin -v error -y -i full.mp4 -vf "scale=1280:720" -c:v libx264 -crf 26 -preset slow -profile:v high -pix_fmt yuv420p -movflags +faststart -an $O.mp4
ffmpeg -nostdin -v error -y -i full.mp4 -vf "scale=-2:958,crop=540:958" -c:v libx264 -crf 27 -preset slow -profile:v high -pix_fmt yuv420p -movflags +faststart -an $O-tel.mp4
ffmpeg -nostdin -v error -y -ss 0.5 -i $O.mp4 -frames:v 1 -q:v 4 $O.jpg
ffmpeg -nostdin -v error -y -ss 0.5 -i $O-tel.mp4 -frames:v 1 -q:v 4 $O-tel.jpg
ffmpeg -nostdin -v error -y -i $O.mp4 -vf "fps=1/1.5,scale=320:-2,tile=5x5" -frames:v 1 apercu-videos/planche-montage.jpg
ffmpeg -nostdin -v error -y -i $O-tel.mp4 -vf "fps=1/2,scale=180:-2,tile=8x2" -frames:v 1 apercu-videos/planche-tel.jpg
ffprobe -v error -show_entries format=duration -of csv=p=0 $O.mp4 >> apercu-videos/durees.txt
