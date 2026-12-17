"""Generate Xpose look LUTs as 33-point .cube files.

Each look is written twice:
  <NAME>_REC709.cube  input = normal (Rec.709 / sRGB) video or photos
  <NAME>_APPLELOG.cube input = Apple Log (iPhone 15 Pro+ ProRes Log), output Rec.709

The .cube files work in Xpose, Blackmagic Camera, DaVinci Resolve, Premiere,
Final Cut, CapCut, VN, etc.

Usage: python tools/lut/make_lut.py <out_dir>
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

SIZE = 33

# ---------------------------------------------------------------------------------------------
# Colour maths
# ---------------------------------------------------------------------------------------------


def srgb_to_linear(v: np.ndarray) -> np.ndarray:
    v = np.clip(v, 0.0, 1.0)
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(v: np.ndarray) -> np.ndarray:
    v = np.clip(v, 0.0, 1.0)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(v, 1 / 2.4) - 0.055)


_M1 = np.array(
    [
        [0.4122214708, 0.5363325363, 0.0514459929],
        [0.2119034982, 0.6806995451, 0.1073969566],
        [0.0883024619, 0.2817188376, 0.6299787005],
    ]
)
_M2 = np.array(
    [
        [0.2104542553, 0.7936177850, -0.0040720468],
        [1.9779984951, -2.4285922050, 0.4505937099],
        [0.0259040371, 0.7827717662, -0.8086757660],
    ]
)
_M1_INV = np.linalg.inv(_M1)
_M2_INV = np.linalg.inv(_M2)


def linear_to_oklab(rgb: np.ndarray) -> np.ndarray:
    lms = rgb @ _M1.T
    return np.cbrt(lms) @ _M2.T


def oklab_to_linear(lab: np.ndarray) -> np.ndarray:
    lms = (lab @ _M2_INV.T) ** 3
    return lms @ _M1_INV.T


# Apple Log (Apple Log Profile white paper; constants as in colour-science).
_AL_R0 = -0.05641088
_AL_RT = 0.01
_AL_SIGMA = 47.28711236
_AL_BETA = 0.00964052
_AL_GAMMA = 0.08550479
_AL_DELTA = 0.69336945
_AL_PT = _AL_SIGMA * (_AL_RT - _AL_R0) ** 2  # code value at the curve's break point


def apple_log_decode(p: np.ndarray) -> np.ndarray:
    """Apple Log code value (0..1) -> scene-linear reflectance (Rec.2020 primaries)."""
    log_part = 2.0 ** ((p - _AL_DELTA) / _AL_GAMMA) - _AL_BETA
    quad_part = np.sqrt(np.clip(p, 0, None) / _AL_SIGMA) + _AL_R0
    return np.where(p >= _AL_PT, log_part, np.where(p > 0, quad_part, _AL_R0))


def apple_log_encode(r: np.ndarray) -> np.ndarray:
    log_part = _AL_GAMMA * np.log2(np.clip(r, _AL_RT, None) + _AL_BETA) + _AL_DELTA
    quad_part = _AL_SIGMA * (np.clip(r, _AL_R0, None) - _AL_R0) ** 2
    return np.where(r >= _AL_RT, log_part, quad_part)


REC2020_TO_REC709 = np.array(
    [
        [1.6604910, -0.5876411, -0.0728499],
        [-0.1245505, 1.1328999, -0.0083494],
        [-0.0181508, -0.1005789, 1.1187297],
    ]
)


def filmic(x: np.ndarray) -> np.ndarray:
    """Scene-linear -> display-linear with a soft highlight roll-off (ACES-like fit)."""
    x = np.clip(x, 0, None) * 0.6
    return np.clip((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0, 1)


def apple_log_to_rec709_display(p: np.ndarray) -> np.ndarray:
    """Technical conversion: Apple Log -> normal-looking Rec.709 (before any creative look)."""
    lin2020 = apple_log_decode(p)
    lin709 = np.clip(lin2020 @ REC2020_TO_REC709.T, 0, None)
    return linear_to_srgb(filmic(lin709))


# ---------------------------------------------------------------------------------------------
# Looks
# ---------------------------------------------------------------------------------------------


def smoothstep(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def hue_weight(h: np.ndarray, center: float, width: float) -> np.ndarray:
    d = (h - center + 180.0) % 360.0 - 180.0
    return np.exp(-0.5 * (d / width) ** 2)


def tone_curve(x: np.ndarray, pivot: float, contrast: float, black: float, white: float):
    """Mild S-curve (toe + shoulder) around `pivot`, then lift/limit black & white."""
    x = np.clip(x, 0, 1)
    lo = pivot * np.power(x / pivot, contrast)
    hi = 1 - (1 - pivot) * np.power((1 - x) / (1 - pivot), contrast)
    y = np.where(x < pivot, lo, hi)
    return black + (white - black) * y


BEACH_TEAL = {
    "title": "Xpose Beach Teal",
    # tone
    "pivot": 0.42,
    "contrast": 1.06,  # gentle S: soft, airy, not punchy
    "black": 0.035,  # slightly lifted, filmic blacks
    "white": 0.975,  # soft highlights, no hard clipping in the sky
    # split toning in OKLab (a: green<->magenta, b: blue<->yellow)
    "shadow_ab": (-0.004, -0.022),  # navy-teal shadows
    "highlight_ab": (0.005, 0.022),  # warm cream highlights / white boats / sand
    # per-hue adjustments: (center deg, width deg, hue shift deg, chroma mul, lightness mul)
    "hues": [
        (30, 18, 4, 0.92, 1.00),  # reds -> a touch orange, calmer
        (62, 16, 0, 1.06, 1.00),  # orange / skin: warm, natural
        (88, 16, -14, 1.30, 1.00),  # beige sand -> warm peach
        (108, 16, -12, 0.80, 1.00),  # yellows -> muted ochre
        (142, 24, 30, 0.70, 0.98),  # greens / greenish water -> teal, desaturated
        (195, 18, 16, 1.08, 0.98),  # cyan / shallow water -> azure-teal
        (235, 20, -6, 1.10, 0.96),  # sky & sea blue: richer, a little deeper
        (262, 14, -14, 1.00, 0.98),  # purple-ish blue -> pulled back to blue
    ],
    "chroma": 0.97,
    "chroma_max": 0.22,  # soft-clip so nothing turns neon
}


MOUNTAIN_DAY = {
    "title": "Xpose Mountain Day",
    # warm earthy film (matched to the user's refs "mon 1-4"): amber-gold vegetation,
    # neutral (slightly cool-violet) shadows, true-blue sky, cream highlights
    "gamma": 1.05,
    "pivot": 0.42,
    "contrast": 1.14,
    "black": 0.03,
    "white": 0.965,
    "shadow_ab": (0.004, -0.006),  # neutral-cool shadows, no teal
    "mid_ab": (0.004, 0.012),  # warm midtones (sunlit slopes, soil, skin)
    "highlight_ab": (0.006, 0.022),  # cream highlights
    "hues": [
        (30, 18, 0, 1.00, 1.00),  # reds / orange gear: keep rich
        (62, 16, -2, 1.05, 1.00),  # orange / skin / soil: warm
        (90, 16, -10, 0.90, 0.97),  # yellows / dry grass -> amber
        (120, 16, -22, 0.82, 0.95),  # yellow-greens -> olive-amber
        (150, 24, -38, 0.72, 0.92),  # greens -> olive / brownish-gold, darker
        (190, 20, 30, 0.85, 0.97),  # cyan -> blue (not teal)
        (245, 22, 8, 0.95, 0.96),  # sky -> true blue
        (285, 18, -20, 0.85, 0.97),  # purple -> blue
    ],
    "chroma": 0.95,
    "chroma_max": 0.18,
}

MOUNTAIN_GOLDEN = {
    "title": "Xpose Mountain Golden",
    # sunrise / sunset: same family as DAY, with thick golden-orange light
    "gamma": 1.04,
    "pivot": 0.42,
    "contrast": 1.12,
    "black": 0.03,
    "white": 0.97,
    "shadow_ab": (0.004, -0.010),  # neutral-cool shadows
    "mid_ab": (0.005, 0.018),  # warm midtones
    "highlight_ab": (0.008, 0.040),  # thick golden-orange highlights (not pink)
    "highlight_range": (0.42, 0.90),
    "hues": [
        (0, 20, 20, 1.00, 1.00),  # pink / magenta -> orange-red
        (30, 18, 10, 1.08, 1.00),  # reds -> orange
        (62, 18, 4, 1.15, 1.02),  # orange -> golden, richer
        (90, 16, -10, 1.05, 1.00),  # yellows -> amber gold
        (120, 16, -30, 0.80, 0.95),  # yellow-greens -> olive-amber
        (150, 24, -44, 0.68, 0.92),  # greens -> brownish gold
        (195, 20, 25, 0.85, 0.97),  # cyan -> blue
        (245, 22, 6, 0.95, 0.95),  # upper sky -> true blue
        (285, 20, -30, 0.80, 0.97),  # purple dawn sky -> blue
    ],
    "chroma": 0.95,
    "chroma_max": 0.20,
}


def apply_look(rgb_display: np.ndarray, look: dict) -> np.ndarray:
    """Creative grade on display-referred RGB (0..1) -> display RGB (0..1)."""
    x = np.power(np.clip(rgb_display, 0, 1), look.get("gamma", 1.0))  # >1 = darker mids
    x = tone_curve(x, look["pivot"], look["contrast"], look["black"], look["white"])
    lab = linear_to_oklab(srgb_to_linear(x))
    L, a, b = lab[..., 0], lab[..., 1], lab[..., 2]

    # split toning by lightness (shadows / midtones / highlights)
    ws = 1 - smoothstep(0.18, 0.62, L)
    wh = smoothstep(*look.get("highlight_range", (0.5, 0.92)), L)
    wm = np.exp(-0.5 * ((L - 0.55) / 0.15) ** 2)
    mid_ab = look.get("mid_ab", (0.0, 0.0))
    a = a + ws * look["shadow_ab"][0] + wm * mid_ab[0] + wh * look["highlight_ab"][0]
    b = b + ws * look["shadow_ab"][1] + wm * mid_ab[1] + wh * look["highlight_ab"][1]

    C = np.hypot(a, b)
    h = np.degrees(np.arctan2(b, a)) % 360
    shift = np.zeros_like(h)
    cmul = np.ones_like(h)
    lmul = np.ones_like(h)
    # Hue-specific moves only make sense for coloured pixels; fade them out near grey.
    colourful = smoothstep(0.006, 0.04, C)
    for center, width, dh, cm, lm in look["hues"]:
        w = hue_weight(h, center, width) * colourful
        shift += w * dh
        cmul *= 1 + w * (cm - 1)
        lmul *= 1 + w * (lm - 1)

    h = h + shift
    C = C * cmul * look["chroma"]
    cmax = look["chroma_max"]
    C = cmax * np.tanh(C / cmax)
    L = L * lmul

    hr = np.radians(h)
    lab = np.stack([L, C * np.cos(hr), C * np.sin(hr)], axis=-1)
    return linear_to_srgb(np.clip(oklab_to_linear(lab), 0, 1))


# ---------------------------------------------------------------------------------------------
# .cube writer
# ---------------------------------------------------------------------------------------------


def lattice(size: int = SIZE) -> np.ndarray:
    """Input grid in .cube order: red changes fastest, then green, then blue."""
    g = np.linspace(0, 1, size)
    b, gg, r = np.meshgrid(g, g, g, indexing="ij")
    return np.stack([r, gg, b], axis=-1).reshape(-1, 3)


def write_cube(path: Path, title: str, table: np.ndarray, size: int = SIZE) -> None:
    lines = [
        f'TITLE "{title}"',
        "# Generated by Xpose tools/lut/make_lut.py",
        f"LUT_3D_SIZE {size}",
        "DOMAIN_MIN 0.0 0.0 0.0",
        "DOMAIN_MAX 1.0 1.0 1.0",
    ]
    lines += [f"{r:.6f} {g:.6f} {b:.6f}" for r, g, b in np.clip(table, 0, 1)]
    path.write_text("\n".join(lines) + "\n", encoding="ascii")


DARK = {
    "title": "Xpose Dark",
    # Photo-only (Xpose, not Blackmagic). Moody dark city look (refs "dark 1/2"):
    # underexposed mids, matte but deep shadows, subdued highlights, very low saturation with
    # only warm hues (lamps, skin, wood) surviving, a faint khaki/olive cast throughout.
    "photo_only": True,
    "gamma": 1.75,
    "pivot": 0.38,
    "contrast": 1.08,
    "black": 0.024,
    "white": 0.86,
    "shadow_ab": (0.002, 0.007),
    "mid_ab": (0.002, 0.009),
    "highlight_ab": (0.001, 0.010),
    "highlight_range": (0.45, 0.90),
    "hues": [
        (30, 18, 8, 1.15, 1.00),  # reds -> brick / orange
        (60, 18, 0, 1.35, 1.00),  # orange lamps & skin keep their warmth
        (95, 18, -8, 0.95, 0.97),  # yellows -> khaki
        (140, 26, -40, 0.45, 0.90),  # greens -> olive grey
        (200, 22, 10, 0.35, 0.92),  # cyan -> slate
        (250, 22, 0, 0.45, 0.92),  # blues -> grey-blue
        (320, 25, 0, 0.40, 0.95),  # purple / magenta -> muted
    ],
    "chroma": 0.42,
    "chroma_max": 0.10,
}


def build(look: dict, name: str, out_dir: Path) -> list[Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    grid = lattice()
    if look.get("photo_only"):
        # Photos are already display-referred sRGB: one cube, no Apple Log variant.
        path = out_dir / f"{name}.cube"
        write_cube(path, f"{look['title']} (photo)", apply_look(grid, look))
        return [path]
    rec709 = out_dir / f"{name}_REC709.cube"
    write_cube(rec709, f"{look['title']} (Rec.709)", apply_look(grid, look))
    applelog = out_dir / f"{name}_APPLELOG.cube"
    write_cube(
        applelog,
        f"{look['title']} (Apple Log to Rec.709)",
        apply_look(apple_log_to_rec709_display(grid), look),
    )
    return [rec709, applelog]


if __name__ == "__main__":
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "luts")
    looks = {
        "XPOSE_BEACH_TEAL": BEACH_TEAL,
        "XPOSE_MOUNTAIN_DAY": MOUNTAIN_DAY,
        "XPOSE_MOUNTAIN_GOLDEN": MOUNTAIN_GOLDEN,
        "XPOSE_DARK": DARK,
    }
    only = set(sys.argv[2:])
    for name, look in looks.items():
        if only and name not in only:
            continue
        for p in build(look, name, out):
            print(p)
