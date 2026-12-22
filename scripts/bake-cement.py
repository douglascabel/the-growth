"""Bake the floor's cement maps: python3 scripts/bake-cement.py (needs numpy and Pillow).

Tileable, one tile is about 5 m. Mid-grey screed with cloudy patches; the darker blotches are
made of fine pits and granular speckle, with a few pale scuffs. Writes public/textures/cement-*.
"""
import numpy as np
from PIL import Image
N = 2048
rng = np.random.default_rng(11)
f = np.hypot(np.fft.fftfreq(N)[:, None], np.fft.fftfreq(N)[None]) * N  # cycles per tile

def band(lo, hi, slope=0.0):
    """Tileable noise between two frequencies, unit variance."""
    s = np.fft.fft2(rng.standard_normal((N, N)))
    g = np.exp(-(np.log2(np.maximum(f, .5) / np.sqrt(lo * hi)) / (np.log2(hi / lo) / 2 + 1e-6)) ** 4) * np.maximum(f, 1) ** slope
    x = np.fft.ifft2(s * g).real
    return (x - x.mean()) / x.std()

def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

cloud = .75 * band(3, 22, -.9) + .35 * band(14, 110, -.7)
blotch = step(-.05, 1.75, cloud + .3 * band(20, 200, -.6))       # worn, pitted areas
grain = band(300, 1000)
speck = .6 * grain + .9 * band(120, 420, -.2)
pits = step(1.9 - 1.9 * blotch, 3.2 - 1.7 * blotch, speck)
chips = step(.6, 1.8, -speck) * blotch                            # pale grit between the pits
scuff = step(1.5, 2.6, band(4, 50, -.7) + .5 * band(80, 500)) * (1 - blotch)
wash = band(1.5, 7, -.6)
tone = .60 + .035 * wash + .022 * band(30, 260, -.4) + .012 * grain - .085 * blotch - .13 * pits + .06 * chips + .055 * scuff
warm = .0018 * band(2, 14, -.5)
rgb = np.stack([tone + warm, tone, tone - warm * .8], -1)
Image.fromarray((np.clip(rgb, 0, 1) * 255).astype('u1')).save('public/textures/cement-color.webp', quality=82, method=6)
rough = np.clip(.84 - .10 * scuff + .08 * pits - .05 * wash * (1 - blotch) + .02 * grain, .55, 1)
h = -.9 * pits + .10 * grain + .5 * cloud * .3
k = 1.1
nx, ny = (np.roll(h, 1, 1) - np.roll(h, -1, 1)) * k, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
nz = np.ones_like(h); l = np.sqrt(nx**2 + ny**2 + 1)
# Normal in RG, roughness in B: one texture for both.
nrm = np.stack([nx / l * .5 + .5, ny / l * .5 + .5, rough], -1)
Image.fromarray((np.clip(nrm, 0, 1) * 255).astype('u1')).resize((1024, 1024), Image.LANCZOS).save('public/textures/cement-normal-rough.webp', quality=88, method=6)
print('mean tone', tone.mean().round(3))
