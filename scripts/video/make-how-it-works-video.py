#!/usr/bin/env python3
"""Builds the 'How RealEVR Estates works' video from real screens of estates.realevr.com and real tour panoramas."""
import subprocess, os, sys

ROOT = '/tmp/vid'
S = f'{ROOT}/shots'
B = f'{ROOT}/build'
os.makedirs(B, exist_ok=True)
FB = '/usr/share/fonts/opentype/inter/Inter-Bold.otf'
FM = '/usr/share/fonts/opentype/inter/Inter-SemiBold.otf'
FPS = 30
GOLD = '0xE8B04A'
BG = '0x0B0B0F'

def esc(t):
    return t.replace('\\', '\\\\').replace(':', '\\:').replace("'", "\u2019").replace('%', '\\%')

def caption(num, text):
    """Bottom band: black glass with a gold step number and white words."""
    parts = [f"drawbox=x=0:y=ih-118:w=iw:h=118:color=black@0.78:t=fill",
             f"drawbox=x=0:y=ih-118:w=iw:h=3:color={GOLD}@0.9:t=fill"]
    x = 64
    if num:
        parts.append(f"drawtext=fontfile={FB}:text='{esc(num)}':fontcolor={GOLD}:fontsize=54:x={x}:y=h-92")
        x = 130
    parts.append(f"drawtext=fontfile={FM}:text='{esc(text)}':fontcolor=white:fontsize=40:x={x}:y=h-84")
    return ','.join(parts)

def run(args):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-y'] + args)
    if r.returncode:
        sys.exit(f'ffmpeg failed: {args}')

ENC = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', str(FPS), '-an']

def still(name, img, secs, num, text, crop=None, zoom=0.05):
    """A real screen with a slow push-in. crop=(x,y,w,h) focuses on one part of the screen first."""
    n = int(secs * FPS)
    pre = f"crop={crop[2]}:{crop[3]}:{crop[0]}:{crop[1]}," if crop else ''
    vf = (f"{pre}scale=2560:1440:force_original_aspect_ratio=increase:flags=lanczos,crop=2560:1440,"
          f"zoompan=z='1+{zoom}*on/{n}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={n}:s=1280x720:fps={FPS},"
          + caption(num, text))
    run(['-loop', '1', '-i', img, '-vf', vf, '-frames:v', str(n)] + ENC + [f'{B}/{name}.mp4'])

def phone(name, img, secs, num, text):
    """The phone screen, upright, in a gold frame on the dark background."""
    n = int(secs * FPS)
    vf = (f"[0:v]scale=-2:560:flags=lanczos,pad=iw+8:ih+8:4:4:color={GOLD}[p];"
          f"color=c={BG}:s=1280x720:r={FPS}:d={secs}[bg];"
          f"[bg][p]overlay=x='(W-w)/2':y='28-6*t/{secs}':shortest=1,format=yuv420p," + caption(num, text))
    run(['-loop', '1', '-i', img, '-filter_complex', vf, '-frames:v', str(n)] + ENC + [f'{B}/{name}.mp4'])

def pano(name, img, secs, num, text, speed=70):
    """A real 360° photo from a tour, turning slowly, like looking around the room."""
    n = int(secs * FPS)
    vf = (f"[0:v]crop=iw:ih*0.86:0:0,scale=-2:720:flags=lanczos,split[a][b];[a][b]hstack,"
          f"crop=1280:720:x='mod(200+{speed}*t\\,iw/2)':y=0," + caption(num, text))
    run(['-loop', '1', '-i', img, '-filter_complex', vf, '-frames:v', str(n)] + ENC + [f'{B}/{name}.mp4'])

def card(name, secs, big, small):
    n = int(secs * FPS)
    vf = (f"drawbox=x=(iw-180)/2:y=230:w=180:h=4:color={GOLD}:t=fill,"
          f"drawtext=fontfile={FB}:text='{esc(big)}':fontcolor={GOLD}:fontsize=64:x=(w-text_w)/2:y=280,"
          f"drawtext=fontfile={FM}:text='{esc(small)}':fontcolor=white:fontsize=34:x=(w-text_w)/2:y=380,"
          f"fade=t=in:st=0:d=0.5")
    run(['-f', 'lavfi', '-i', f'color=c={BG}:s=1280x720:r={FPS}:d={secs}', '-vf', vf, '-frames:v', str(n)] + ENC + [f'{B}/{name}.mp4'])

segs = []
def add(name, secs):
    segs.append((name, secs))

card('s00', 2.6, 'How RealEVR Estates works', 'Find, tour and book real homes'); add('s00', 2.6)
phone('s01', f'{S}/phone.png', 3.6, '1', 'Choose rent, short stay or buy'); add('s01', 3.6)
still('s02', f'{S}/rentals.png', 3.4, '2', 'Browse real homes near you', crop=(60, 110, 1160, 652)); add('s02', 3.4)
still('s03', f'{S}/rentals.png', 3.0, '3', 'Tap the heart to save the ones you like', crop=(40, 450, 620, 270), zoom=0.04); add('s03', 3.0)
still('s04', f'{S}/home.png', 3.4, '4', 'Open a home to see its details', crop=(630, 100, 600, 338), zoom=0.04); add('s04', 3.4)
pano('s05', f'{S}/pano_lounge.jpg', 4.2, '5', 'Look around every room in 360°'); add('s05', 4.2)
pano('s06', f'{S}/pano_bed.jpg', 3.4, '5', 'Look around every room in 360°', speed=80); add('s06', 3.4)
still('s07', f'{S}/actions.png', 3.6, '6', 'WhatsApp the host or book your stay', crop=(640, 60, 640, 300), zoom=0.04); add('s07', 3.6)
still('s08', f'{S}/list.png', 3.4, '', 'Own a home? List it free', crop=(160, 100, 960, 540)); add('s08', 3.4)
card('s09', 2.8, 'estates.realevr.com', 'Walk in before you arrive'); add('s09', 2.8)

# Join with short cross-fades.
XF = 0.4
inputs = []
for name, _ in segs:
    inputs += ['-i', f'{B}/{name}.mp4']
chain = ''
prev = '[0:v]'
t = 0.0
for i in range(1, len(segs)):
    t += segs[i - 1][1] - XF
    out = f'[x{i}]' if i < len(segs) - 1 else '[vout]'
    chain += f"{prev}[{i}:v]xfade=transition=fade:duration={XF}:offset={t:.2f}{out};"
    prev = out
chain = chain.rstrip(';') + ';[vout]fade=t=out:st=' + f'{t + segs[-1][1] - 0.6:.2f}' + ':d=0.6[final]'
out = f'{ROOT}/how-realevr-estates-works.mp4'
run(inputs + ['-filter_complex', chain, '-map', '[final]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '23',
              '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', out])
run(['-ss', '1.2', '-i', out, '-frames:v', '1', '-q:v', '3', f'{ROOT}/how-realevr-estates-works-poster.jpg'])
print('done', out)
