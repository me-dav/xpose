"""Preview .cube LUTs on sample images (before | after), reading the .cube files themselves.

Usage:
  python tools/lut/preview_lut.py <lut_dir> <NAME> <out_dir> <image> [<image> ...]

For each image it writes <out_dir>/<image>_compare.jpg with three panels:
  ORIGINAL | <NAME> (Rec.709 LUT) | APPLE LOG + LUT (image converted to synthetic Apple Log,
  then graded with the Apple Log LUT; should look close to the middle panel).
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_lut as ml  # noqa: E402


def read_cube(path: Path) -> np.ndarray:
    size = None
    rows = []
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or line.startswith("TITLE") or line.startswith("DOMAIN"):
            continue
        if line.startswith("LUT_3D_SIZE"):
            size = int(line.split()[1])
            continue
        rows.append([float(v) for v in line.split()])
    table = np.asarray(rows)
    assert size is not None and table.shape == (size**3, 3), (path, table.shape)
    return table.reshape(size, size, size, 3)  # indexed [b, g, r]


def apply_cube(img: np.ndarray, cube: np.ndarray) -> np.ndarray:
    n = cube.shape[0]
    x = np.clip(img, 0, 1) * (n - 1)
    i0 = np.clip(np.floor(x).astype(int), 0, n - 2)
    f = x - i0
    r0, g0, b0 = i0[..., 0], i0[..., 1], i0[..., 2]
    fr, fg, fb = f[..., 0:1], f[..., 1:2], f[..., 2:3]
    out = 0
    for db in (0, 1):
        for dg in (0, 1):
            for dr in (0, 1):
                w = (fr if dr else 1 - fr) * (fg if dg else 1 - fg) * (fb if db else 1 - fb)
                out = out + w * cube[b0 + db, g0 + dg, r0 + dr]
    return out


def to_synthetic_apple_log(img: np.ndarray) -> np.ndarray:
    """Approximate what the same scene would look like recorded in Apple Log."""
    disp_lin = ml.srgb_to_linear(img)
    xs = np.linspace(0, 6, 20000)  # clipped highlights -> ~5 stops over grey
    ys = ml.filmic(xs)
    scene709 = np.interp(disp_lin, ys, xs)
    scene2020 = scene709 @ np.linalg.inv(ml.REC2020_TO_REC709).T
    return np.clip(ml.apple_log_encode(scene2020), 0, 1)


def label(im: Image.Image, text: str) -> Image.Image:
    d = ImageDraw.Draw(im)
    try:
        font = ImageFont.truetype("arialbd.ttf", max(18, im.width // 28))
    except OSError:
        font = ImageFont.load_default()
    x0, y0, x1, y1 = d.textbbox((0, 0), text, font=font)
    pad = 10
    d.rectangle([0, 0, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad], fill=(0, 0, 0))
    d.text((pad - x0, pad - y0), text, fill=(255, 255, 255), font=font)
    return im


def main() -> None:
    lut_dir, name, out_dir = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
    out_dir.mkdir(parents=True, exist_ok=True)
    rec709 = read_cube(lut_dir / f"{name}_REC709.cube")
    applelog = read_cube(lut_dir / f"{name}_APPLELOG.cube")
    for src in sys.argv[4:]:
        im = Image.open(src).convert("RGB")
        im.thumbnail((1000, 1000))
        a = np.asarray(im).astype(np.float64) / 255
        graded = apply_cube(a, rec709)
        log = to_synthetic_apple_log(a)
        log_graded = apply_cube(log, applelog)
        panels = [
            label(im.copy(), "ORIGINAL"),
            label(Image.fromarray((graded * 255 + 0.5).astype(np.uint8)), "LUT REC.709"),
            label(Image.fromarray((log * 255 + 0.5).astype(np.uint8)), "APPLE LOG (FLAT)"),
            label(Image.fromarray((log_graded * 255 + 0.5).astype(np.uint8)), "APPLE LOG + LUT"),
        ]
        w, h = im.size
        sheet = Image.new("RGB", (w * 2 + 8, h * 2 + 8), (20, 20, 20))
        for i, p in enumerate(panels):
            sheet.paste(p, ((i % 2) * (w + 8), (i // 2) * (h + 8)))
        out = out_dir / f"{Path(src).stem}_compare.jpg"
        sheet.save(out, quality=90)
        diff = np.abs(graded - log_graded).mean() * 255
        print(out, f"rec709 vs log mean diff = {diff:.1f}/255")


if __name__ == "__main__":
    main()
