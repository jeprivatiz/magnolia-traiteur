# Montage temporaire du fond « barman » de La cave de Magnolia (retiré avant fusion)
import subprocess, sys, json
S = json.loads(sys.argv[1])  # {"desk":[[id,start,dur,cropx]], "tel":[...]}
F = 1.0  # fondu
GRADE = "hue=s=0,curves=all='0/0.58 0.5/0.82 1/0.97'"
def build(clips, W, H, out):
    clips = clips + [[clips[0][0], clips[0][1], F + 0.04, clips[0][3]]]  # retour sur le 1er plan : boucle sans saut
    inp, fl = [], []
    for k, (i, st, d, cx) in enumerate(clips):
        inp += ['-ss', str(st), '-t', str(d + 0.2), '-i', f'/tmp/src/{i}.mp4']
        if cx is None:
            geo = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}"
        else:
            geo = f"scale=-2:{H},crop={W}:{H}:(iw-{W})*{cx}:0"
        fl.append(f"[{k}:v]setpts=PTS-STARTPTS,fps=25,{geo},setsar=1,trim=duration={d},setpts=PTS-STARTPTS,format=yuv420p[c{k}]")
    cur, off = 'c0', 0.0
    for k in range(1, len(clips)):
        off += clips[k-1][2] - F
        fl.append(f"[{cur}][c{k}]xfade=transition=fade:duration={F}:offset={off:.3f}[x{k}]")
        cur = f'x{k}'
    total = off + clips[-1][2]
    fl.append(f"[{cur}]trim=start={F}:end={total:.3f},setpts=PTS-STARTPTS,{GRADE},format=yuv420p[o]")
    subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', *inp, '-filter_complex', ';'.join(fl), '-map', '[o]', '-an',
                    '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-crf', '28', '-preset', 'slow', '-movflags', '+faststart', out + '.mp4'], check=True)
    subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-ss', '0.5', '-i', out + '.mp4', '-frames:v', '1', '-q:v', '4', out + '.jpg'], check=True)
D = 'public/site/v/cave/fond-bar'
build(S['desk'], 1280, 720, D)
build(S['tel'], 540, 958, D + '-tel')
