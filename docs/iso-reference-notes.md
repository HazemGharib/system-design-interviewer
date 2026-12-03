# Isometric reference measurements

Extracted from the public [designed-to-scale](https://designed-to-scale.vercel.app/) production bundle (`assets/index-*.js` / `index-*.css`), prettified. Values below are the numbers and formulas we re-implement for canvas parity. No verbatim source blocks from that bundle are copied into application code.

Source snapshot: `index-BjdPFbgR.js`, `index-D3X9mk_0.css` (fetched for measurement).

## Projection

| Parameter | Value |
| --- | --- |
| Iso map | `screen = [14*(x+y), 7*(x-y) − z]` |
| Rounding | `round(v * 100) / 100` |
| **z units** | **Screen pixels** (not scaled by 14) |

## Default clay block

| Parameter | Value |
| --- | --- |
| Footprint `s` | `4` grid units (square: `x±s/2`, `y±s/2`) |
| Height `h` | `46` screen px |
| Corner radius base `a` | `9` |
| Per-corner clamp `p` | `max(1, min(a, h/2 − 0.5))` → `9` at `h=46` |
| Silhouette radii (6 corners) | `[a+1, p, p, a+3, p, p]` = `[10, 9, 9, 12, 9, 9]` |
| Top-face radii | `[a+1, p, 6, p]` |
| Right-face radii | `[6, p, p, a+3]` |
| Outline stroke | `#211e1b`, width **`1.9`** |
| Side underpaint | silhouette filled with `g-{color}-side` |
| Right face darken | `#3a2a14` @ opacity `0.05` |
| Top fill | `g-{color}-top` |
| Sheen | white @ `0.22` + `blur-sm` (σ=`2.2`) |
| Bevel highlight | white stroke `1.6` @ `0.75`, translate `(0, 1.4)` |
| Bevel shade | `#5a4123` stroke `2.4` @ `0.07`, translate `(0, 3.4)` |
| Bevel path corner | radius `8` along top ridge |
| Active / lift | screen-Y translate; shadow follows |

Silhouette construction: fat hexagon outline order  
`[NW_top, NE_top, SE_base, SW_base, NW_base, NW_top_left]`  
then quadratic corner rounding: inset each edge by `min(r, edgeLen/2)` and `Q` through the vertex.

## Palette (gradient stops)

Each type has `top[0→1]` and `side[0→1]` linear gradients.

| Type | Top stops | Side stops | Gradient axes |
| --- | --- | --- | --- |
| orange | `#fee6cc` → `#fcd4ad` | `#f9c697` → `#f3b47f` | top: `(0,0)→(0.35,1)`; side: `(0,0)→(0,1)` |
| green | `#e2f2d7` → `#d1e9c2` | `#c3e1b2` → `#b3d79f` | same |
| blue | `#dfebf9` → `#cde0f5` | `#bcd3ef` → `#a9c5e8` | same |
| yellow | `#fff3d6` → `#fee7b8` | `#fcdb9c` → `#f6cd82` | same |
| purple | `#f2eaf9` → `#e6dbf4` | `#d9cbef` → `#cbbae6` | same |
| slab | `#f7f0e7` → `#f0e7dc` | `#ece2d5` → `#e3d7c8` | same |
| store | `#f6f1fa` → `#ece4f4` | `#e2d8ee` → `#d6c9e6` | same |

Ink / hard-shadow fill: `#211e1b` / `#1c1a17`. Scene paper feel: warm off-white (`#fbf6ef` pills, cream floors).

## Contact shadow

| Parameter | Value |
| --- | --- |
| Filter | `blur-lg`, `feGaussianBlur` σ = **`6.5`** |
| Fill | `#6b5236` |
| Base opacity | **`0.26`** (crowds use `0.2`) |
| Vertical offset | `min(9, 3 + h*0.15) + lift` |
| Fade with lift | `opacity *= 1 − min(1, lift/140)*0.85` |
| Geometry | same silhouette path, translated down |

## On-block label + glyph

| Parameter | Value |
| --- | --- |
| Glyph scale | `1` if `3.5 ≤ s < 6`; `1.15` if `s≥6`; `0.8` if `s<3.5` |
| Glyph stroke | `1.9` |
| Label font | size **`13.5`**, weight **`800`** (two-line uses `13`) |
| Subtitle | size `10`, weight `600` |
| Anchor Y | `ty + (s*14*0.5 + h) * 0.4` (± small offsets per line count) |

## Label pills (tags / edge labels)

| Parameter | Value |
| --- | --- |
| Font | size **`10.5`**, weight **`700`** |
| Height | **`21`** (+ `round(size*1.3)` per extra line) |
| Width | `textWidth + 18` (+`15` if icon) |
| Corner radius | **`10.5`** (CPU meter pill uses `height/2`) |
| Fill (paper) | `#fbf6ef` |
| Stroke | `#211e1b`, width **`1.3`** |
| Hard shadow | same rect, fill `#1c1a17`, offset **`y + 2`** (no blur) |
| Stack pitch | `26` px above/below |

## Edges / arrows / packets

| Parameter | Value |
| --- | --- |
| Edge stroke (solid) | `#211e1b` (CSS `--ink`), width **`1.9px`** |
| Dashed / off | muted `#b0a698`, width `1.6` |
| Path corner radius | **`9`** (polyline fillets) |
| Endpoint clip inset | `3`–`4` px past silhouette |
| Arrow marker | viewBox `0 0 10 10`, `refX=8.6`, `refY=5`, size `5.2×5.2`, `orient=auto-start-reverse`, `markerUnits=strokeWidth` |
| Arrow path | `M1,1.2 L9,5 L1,8.8 Z`, fill+stroke ink, sw `1` |
| Arrow travel inset | **`16`** px from path end (`kf`) |
| Packet base speed | **`155`** px/s (`Zf`) |
| Kind speed multipliers | heavy `0.7`, ping `0.85`, slow `0.32` |
| `dt` clamp | `50` ms |
| Packet: req | circle **`r=4.3`** |
| Packet: ping/kill | circle `r=3.6` |
| Packet: heavy | rect `12×12`, `rx=3.5` |
| Packet: write | rect `8.4×8.4`, `rx=2` |
| Packet: msg/poison | rect `9.6×9.6`, `rx=2.4` |
| Packet stroke | typically `1.5`–`2.1` (CSS per kind) |

## Grid floor pattern

| Parameter | Value |
| --- | --- |
| Pattern id | `iso-grid` |
| Tile | `width=28`, `height=14`, origin `y=-7` |
| Diamond path | `M0 7 L14 0 L28 7 L14 14 Z` |
| Stroke | `#a8916f`, opacity **`0.3`**, width **`0.8`** |

## Camera / viewBox fit

| Parameter | Value |
| --- | --- |
| Side margin `Sf` | **`16`** CSS px |
| Fit formula | `zoom = min(1.6, (W−32)/contentW, (H−32)/contentH)` |
| Zoom quantize | `max(0.3, floor(z*20)/20)` |
| Max zoom `bf` | **`1.6`** |
| Min zoom floor | `0.3` |
| HUD dock pad `Tf` | `{ x: 10, top: 16, bottom: 10 }` |
| Card clear pad `Ef` | `12` |

## Typical lesson layout (Load Balancing)

| Entity | Grid coords | Notes |
| --- | --- | --- |
| Users platform | `x0..x1 = −4.5..4.5`, `y0..y1 = −24..−18` | crowd slab `h=10`, radius `8` |
| Load balancer | `(0, −9)` | default `s=4`, `h=46`, color orange |
| Server A / B / C | `(−7, 0)`, `(0, 0)`, `(7, 0)` | blue blocks, center stride **`7`** |
| Edge gap | `7 − 4 = 3` | between adjacent server footprints |
| LB→server links | Manhattan via midpoints | e.g. `[lb, [server, lb], server]` |
| Users→LB | straight `users → lb` | |

Alternate users band (`Ue`): `y ∈ [−17, −11]` (closer ring).

## Ghost / dashed volume

Default ghost: `s=6`, `h=90`, dashed stroke `1.4`, dash `5 4`.

## Mapping into this repo

Our `src/components/iso/*` mirrors these numbers:

- `project.ts` — iso formula (unscaled z), `NODE_W/D=4`, `NODE_H=46`, outline `1.9`, stride `7`, palette, silhouette radii, shadow σ/`0.26`
- `shapes.tsx` — Gr/Kr-equivalent clay blocks + pills
- `isoEdges.ts` — corner radius `9`, mid-height z ≈ `h/2`
- `IsoSolutionScene.tsx` — arrow marker, packet sizes/speed `155`, grid pattern, fit pad `32` / max zoom `1.6`, edge stroke `1.9`
