"""Pack the floor's cement maps: python3 scripts/bake-cement.py <folder> (needs numpy and Pillow).

The source is "Brushed Concrete" by Dario Barresi and Dimitrios Savva, a photographic scan of a real
trowelled slab 2.5 m wide, from https://polyhaven.com/a/brushed_concrete (CC0). Download the 2K JPGs
of its diffuse, GL normal, roughness and AO maps into <folder>. Writes src/assets/cement-*.
"""
import sys
import numpy as np
from PIL import Image
load = lambda m: Image.open(f'{sys.argv[1]}/brushed_concrete_{m}_2k.jpg').convert('RGB')
grab = lambda m: np.asarray(load(m)).astype('f4') / 255

color, ao = grab('diff'), grab('ao')[..., :1]
grey = color @ np.array([.2126, .7152, .0722], 'f4')
# Neutral cement: most of the scan's brown goes, and the pits keep a little of their own shade.
color = (grey[..., None] + (color - grey[..., None]) * .45) * (.6 + .4 * ao)
Image.fromarray((np.clip(color, 0, 1) * 255).astype('u1')).save('src/assets/cement-color.webp', quality=74, method=6)
size = (1024, 1024)
normal = np.asarray(load('nor_gl').resize(size, Image.LANCZOS)); rough = np.asarray(load('rough').resize(size, Image.LANCZOS)).astype('f4') / 255
# Normal in RG, roughness in B: one texture for both. Worn cement stays matte.
packed = np.dstack([normal[..., 0], normal[..., 1], (np.clip(.62 + .38 * rough[..., 0], 0, 1) * 255).astype('u1')])
Image.fromarray(packed).save('src/assets/cement-normal-rough.webp', quality=84, method=6)
print('mean tone', color.mean().round(3))
