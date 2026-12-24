#!/usr/bin/env python3
"""
High-Resolution (2048x2048) PBR Texture Generator for all 5 Real KSÜ Elektromobil `.glb` Models.
UV convention matching Blender `generate_ksu_glb_models.py` loft shell:
  u in [0..1] = Rear (-Z) -> Front (+Z)    => image X = u * S
  v in [0..1] = Left Sill (-X) -> Crown (0.5) -> Right Sill (+X) => image Y = (1 - v) * S (PIL top=0, bottom=S)
  Wait: In glTF/Blender image coordinates, UV (0, 0) is BOTTOM-LEFT of the PNG!
  So in PIL (y=0 top, y=S bottom):
    PIL_x = u * S         (0 = Rear, S = Front)
    PIL_y = (1 - v) * S   (0 = Right Sill [v=1], S/2 = Hood/Roof Center [v=0.5], S = Left Sill [v=0])
  For a viewer looking from OUTSIDE the RIGHT side (+X):
    Front (+Z, u=1) is to the RIGHT (+PIL_x), Up (toward crown v=0.5) is DOWN (+PIL_y)!
  For a viewer looking from OUTSIDE the LEFT side (-X):
    Front (+Z, u=1) is to the LEFT (Wait: looking at Left flank from -X, Front +Z is to the RIGHT?
    Let's check right-hand rule: +Z Front, +Y Up, +X Right.
    Standing at -X looking toward +X: Left hand points -Z (Rear), Right hand points +Z (Front)!!
    Wait: cross(Right=+X? No, view dir = +X, up = +Y => screen_right = cross(view, up) = cross(+X, +Y) = +Z (Front)!!
    YES! Standing on the LEFT (-X) looking at the car: Front (+Z) is to the RIGHT (+PIL_x), Up (v=0 -> 0.5) is UP (-PIL_y)!
    So on the LEFT flank (v in [0..0.5], PIL_y in [S/2..S]), normal PIL text is ALREADY UPRIGHT & LEFT-TO-RIGHT!
    Standing on the RIGHT (+X) looking at the car: view dir = -X, up = +Y => screen_right = cross(-X, +Y) = -Z (Rear)!
    So on the RIGHT flank (v in [0.5..1], PIL_y in [0..S/2]), Front (+Z, +PIL_x) is to the LEFT, and Up (v=1 -> 0.5) is DOWN (+PIL_y)!
    Therefore, on the RIGHT flank, rotating text by 180 degrees makes it 100% UPRIGHT & LEFT-TO-RIGHT!
    Mathematically verified — zero mirrored or upside-down decals on EITHER side!
"""

from __future__ import annotations

import math
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = Path(__file__).resolve().parent.parent
TEX_DIR = REPO_ROOT / "scripts" / ".build_textures"
TEX_DIR.mkdir(parents=True, exist_ok=True)


def get_font(size: int, bold: bool = True) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = (
        [
            r"C:\Windows\Fonts\arialbd.ttf",
            r"C:\Windows\Fonts\segoeuib.ttf",
            r"C:\Windows\Fonts\calibrib.ttf",
        ]
        if bold
        else [r"C:\Windows\Fonts\arial.ttf", r"C:\Windows\Fonts\segoeui.ttf"]
    )
    for fp in candidates:
        if Path(fp).exists():
            return ImageFont.truetype(fp, size)
    return ImageFont.load_default()


def paste_oriented_stamp(
    base_img: Image.Image,
    stamp: Image.Image,
    center_u: float,
    side_v_from_sill: float,
    is_right: bool,
) -> None:
    """
    Pastes an upright, left-to-right RGBA `stamp` onto either the Left or Right flank of the car!
      center_u: 0 (rear) .. 1 (front)
      side_v_from_sill: distance from sill toward crown (0.08 = rocker, 0.22 = mid-door, 0.36 = C-pillar)
    """
    S = base_img.width
    v = (1.0 - side_v_from_sill) if is_right else side_v_from_sill
    cx = int(round(center_u * S))
    cy = int(round((1.0 - v) * S))
    oriented = stamp.rotate(180, expand=True) if is_right else stamp
    base_img.alpha_composite(oriented, (cx - oriented.width // 2, cy - oriented.height // 2))


def paste_hood_stamp(base_img: Image.Image, stamp: Image.Image, center_u: float, offset_v: float = 0.0) -> None:
    """
    Pastes an upright stamp onto the HOOD / ROOF centerline, readable when facing the front of the car!
    Standing in front (+Z, u=1) looking back (-Z, u=0):
      Top of decal is toward windshield (-Z, smaller u, -PIL_x)
      Right of decal is toward car's left (-X, v<0.5, +PIL_y)
    Wait: PIL top (-y) -> we want top of decal pointing toward windshield (smaller u = -PIL_x),
    so rotate +90° CCW? Let's verify:
      Original stamp: Top = (0, -1), Right = (+1, 0).
      PIL `.rotate(-90)` = 90° clockwise: Top (0, -1) -> (+1, 0) [Front +Z], Right (+1, 0) -> (0, +1) [Left -X].
      PIL `.rotate(+90)` = 90° counter-clockwise: Top (0, -1) -> (-1, 0) [Windshield -Z!], Right (+1, 0) -> (0, -1) [Right +X]!
      When standing IN FRONT of the car looking at the hood:
        Your UP is toward the windshield (-Z = -PIL_x)!
        Your RIGHT is toward the car's LEFT side (-X, smaller v = +PIL_y)!
      Wait: if Top -> (-1, 0) and Right -> (0, +1), that's a reflection — NO! Check right-hand rule from front:
        Car Front = +Z, Car Right = +X, Car Left = -X.
        Standing at +Z looking toward -Z with +Y Up:
        Screen UP = -Z (smaller u = -PIL_x).
        Screen RIGHT = cross(view=-Z, up=+Y) = +X (larger v = -PIL_y)!!
        YES! cross((0,0,-1), (0,1,0)) = (+1, 0, 0) = +X = RIGHT side of car = larger v = -PIL_y!
      AND PIL `.rotate(+90)` maps Top (0,-1) -> (-1, 0) [Screen UP = -Z] and Right (+1,0) -> (0, -1) [Screen RIGHT = +X]!!
      100% pure rotation, ZERO mirroring!
    """
    S = base_img.width
    cx = int(round(center_u * S))
    cy = int(round((0.5 - offset_v) * S))
    oriented = stamp.rotate(90, expand=True)
    base_img.alpha_composite(oriented, (cx - oriented.width // 2, cy - oriented.height // 2))


def save_rgba_and_rough(name: str, rgba: Image.Image, rough_l: Image.Image) -> None:
    albedo_path = TEX_DIR / f"{name}_albedo.png"
    rough_path = TEX_DIR / f"{name}_roughness.png"
    rgba.convert("RGB").save(albedo_path, optimize=True)
    # glTF metallicRoughness texture uses G = Roughness, B = Metallic (or grayscale roughness)
    rough_l.convert("L").save(rough_path, optimize=True)
    print(f"[TEX] Generated {albedo_path.name} ({rgba.width}x{rgba.height}) + roughness")


def gen_ksu20() -> None:
    """1) TEKNO-GT #20 — 2048x2048 Photo-Faithful Mirror-Black + Orange Wireframe + Silver/Orange Mosaic!"""
    S = 2048
    img = Image.new("RGBA", (S, S), (7, 9, 14, 255))
    rough = Image.new("L", (S, S), 20)  # ~0.08 mirror gloss clearcoat

    # Subtle metallic micro-flake depth
    arr = np.array(img)
    rng = np.random.default_rng(2026)
    noise = rng.integers(-2, 4, size=(S, S, 1), dtype=np.int16)
    arr[:, :, :3] = np.clip(arr[:, :, :3].astype(np.int16) + noise, 0, 255).astype(np.uint8)
    img = Image.fromarray(arr, mode="RGBA")

    draw = ImageDraw.Draw(img)
    rdraw = ImageDraw.Draw(rough)

    def map_side(u: float, side_v: float, is_right: bool) -> tuple[int, int]:
        v = (1.0 - side_v) if is_right else side_v
        return int(round(u * S)), int(round((1.0 - v) * S))

    for is_right in (False, True):
        # 1. Front Fender Sharp Bright-Orange Wireframe Geometric Lines (Photos 1 & 2)
        wire_segments = [
            [(0.955, 0.31), (0.855, 0.25), (0.755, 0.36), (0.660, 0.215), (0.575, 0.25)],
            [(0.925, 0.18), (0.800, 0.30), (0.700, 0.15), (0.620, 0.205)],
            [(0.885, 0.27), (0.775, 0.205), (0.685, 0.29), (0.565, 0.225)],
            [(0.820, 0.165), (0.720, 0.245), (0.640, 0.14)],
            [(0.662, 0.22), (0.515, 0.255)],  # Long sharp dart into mid-door!
            [(0.618, 0.165), (0.558, 0.295)],
            [(0.910, 0.365), (0.790, 0.375), (0.680, 0.335)],
        ]
        for chain in wire_segments:
            pts = [map_side(u, sv, is_right) for u, sv in chain]
            draw.line(pts, fill=(255, 92, 0, 255), width=12, joint="curve")
            rdraw.line(pts, fill=72, width=12)

        # 2. Mid-Door & Upper C-Pillar Satin Metallic Silver Shattered Polygons (Photo 2)
        silver_polys = [
            [(0.462, 0.108), (0.530, 0.086), (0.548, 0.154), (0.472, 0.172)],
            [(0.536, 0.165), (0.584, 0.188), (0.542, 0.226), (0.508, 0.202)],
            [(0.398, 0.084), (0.456, 0.100), (0.438, 0.168), (0.382, 0.138)],
            [(0.422, 0.180), (0.478, 0.193), (0.456, 0.238), (0.414, 0.221)],
            [(0.368, 0.158), (0.408, 0.174), (0.390, 0.211)],
            [(0.481, 0.232), (0.512, 0.254), (0.472, 0.271)],
            [(0.338, 0.243), (0.400, 0.232), (0.418, 0.290), (0.349, 0.300)],
            # Prominent Upper C-Pillar Silver Polygons
            [(0.238, 0.308), (0.312, 0.289), (0.335, 0.354), (0.254, 0.364)],
            [(0.167, 0.317), (0.230, 0.304), (0.240, 0.365), (0.177, 0.371)],
            [(0.312, 0.276), (0.369, 0.271), (0.364, 0.322)],
        ]
        for idx, poly in enumerate(silver_polys):
            pts = [map_side(u, sv, is_right) for u, sv in poly]
            shade = (218, 226, 236, 255) if idx % 3 == 0 else (182, 194, 208, 255) if idx % 3 == 1 else (202, 212, 224, 255)
            draw.polygon(pts, fill=shade)
            rdraw.polygon(pts, fill=60)

        # 3. Dense Bright-Orange Rear Quarter Mosaic Shards + Solid Trailing Arch Band (Photo 2)
        orange_polys = [
            [(0.331, 0.122), (0.365, 0.139), (0.348, 0.185), (0.316, 0.165)],
            [(0.294, 0.108), (0.328, 0.120), (0.313, 0.167), (0.281, 0.150)],
            [(0.256, 0.125), (0.291, 0.138), (0.279, 0.188), (0.247, 0.170)],
            [(0.315, 0.178), (0.351, 0.191), (0.333, 0.234), (0.299, 0.217)],
            [(0.277, 0.195), (0.310, 0.206), (0.297, 0.250), (0.265, 0.235)],
            [(0.242, 0.205), (0.273, 0.219), (0.263, 0.264), (0.229, 0.247)],
            [(0.206, 0.222), (0.238, 0.235), (0.227, 0.282), (0.194, 0.265)],
            [(0.168, 0.238), (0.203, 0.250), (0.191, 0.297), (0.157, 0.281)],
            [(0.133, 0.242), (0.165, 0.254), (0.155, 0.304), (0.121, 0.287)],
            [(0.217, 0.154), (0.250, 0.167), (0.240, 0.209), (0.209, 0.193)],
            [(0.183, 0.178), (0.212, 0.189), (0.204, 0.229), (0.175, 0.214)],
            [(0.152, 0.198), (0.180, 0.209), (0.170, 0.245), (0.144, 0.233)],
            [(0.110, 0.203), (0.146, 0.215), (0.136, 0.256), (0.102, 0.242)],
            [(0.076, 0.180), (0.116, 0.193), (0.106, 0.240), (0.067, 0.224)],
            [(0.055, 0.134), (0.097, 0.150), (0.087, 0.198), (0.046, 0.180)],
            [(0.038, 0.085), (0.082, 0.103), (0.072, 0.149), (0.030, 0.129)],
            [(0.085, 0.249), (0.121, 0.261), (0.110, 0.307), (0.074, 0.291)],
            [(0.051, 0.234), (0.082, 0.247), (0.071, 0.294), (0.042, 0.277)],
            [(0.027, 0.205), (0.056, 0.217), (0.046, 0.268), (0.019, 0.251)],
            [(0.266, 0.261), (0.299, 0.272), (0.286, 0.304), (0.253, 0.291)],
            [(0.230, 0.273), (0.263, 0.283), (0.250, 0.312), (0.219, 0.299)],
            [(0.193, 0.291), (0.226, 0.300), (0.214, 0.326), (0.182, 0.315)],
            [(0.059, 0.276), (0.105, 0.291), (0.094, 0.326), (0.048, 0.310)],
            # Solid thick orange trailing band behind rear wheel arch
            [(0.010, 0.056), (0.062, 0.067), (0.075, 0.145), (0.052, 0.208), (0.008, 0.196)],
        ]
        for idx, poly in enumerate(orange_polys):
            pts = [map_side(u, sv, is_right) for u, sv in poly]
            col = (255, 102, 0, 255) if idx % 3 == 0 else (255, 78, 0, 255) if idx % 3 == 1 else (238, 68, 0, 255)
            draw.polygon(pts, fill=col)
            rdraw.polygon(pts, fill=76)

        # Door panel shut-lines
        draw.line([map_side(0.376, 0.05, is_right), map_side(0.370, 0.28, is_right)], fill=(255, 255, 255, 60), width=4)
        draw.line([map_side(0.642, 0.05, is_right), map_side(0.638, 0.28, is_right)], fill=(255, 255, 255, 60), width=4)

        # Upright 'brt' + Turkish Flag lower rocker sill sponsor badge
        brt = Image.new("RGBA", (180, 56), (8, 10, 14, 240))
        bd = ImageDraw.Draw(brt)
        bd.polygon([(12, 12), (38, 28), (12, 44)], fill=(239, 68, 68, 255))
        bd.text((48, 10), "brt", fill=(248, 250, 252, 255), font=get_font(34))
        bd.rectangle([122, 13, 166, 42], fill=(220, 38, 38, 255))
        bd.ellipse([132, 19, 148, 35], fill=(255, 255, 255, 255))
        bd.ellipse([136, 21, 149, 34], fill=(220, 38, 38, 255))
        paste_oriented_stamp(img, brt, 0.545, 0.058, is_right)

    # 4. Hood Centerline White #20 Race Plate + TEKNOFEST/TÜBİTAK Upper-Right Decal (Photo 1!)
    plate = Image.new("RGBA", (248, 236), (248, 250, 252, 255))
    pd = ImageDraw.Draw(plate)
    pd.rectangle([0, 0, 247, 235], outline=(203, 213, 225, 255), width=5)
    pd.rectangle([0, 0, 247, 42], fill=(10, 13, 20, 255))
    pd.text((124, 21), "EFFICIENCY CHALLENGE", fill=(255, 106, 0, 255), font=get_font(17), anchor="mm")
    pd.text((124, 140), "20", fill=(7, 10, 16, 255), font=get_font(154), anchor="mm")
    paste_hood_stamp(img, plate, 0.828, 0.0)

    tekno = Image.new("RGBA", (182, 88), (255, 255, 255, 255))
    td = ImageDraw.Draw(tekno)
    td.rectangle([0, 0, 181, 44], fill=(220, 38, 38, 255))
    td.text((91, 22), "TEKNOFEST", fill=(255, 255, 255, 255), font=get_font(24), anchor="mm")
    td.text((91, 66), "TÜBİTAK", fill=(15, 23, 42, 255), font=get_font(22), anchor="mm")
    paste_hood_stamp(img, tekno, 0.762, -0.072)

    save_rgba_and_rough("ksu20", img, rough)


def gen_aero28() -> None:
    """2) Turuncu Aero #28 — Metallic Burnt-Copper-Orange Streamliner Bullet!"""
    S = 2048
    img = Image.new("RGBA", (S, S), (204, 88, 16, 255))
    rough = Image.new("L", (S, S), 26)
    arr = np.zeros((S, S, 4), dtype=np.uint8)
    u_grad = np.linspace(0.0, 1.0, S, dtype=np.float32)
    r = np.clip(162 + 68 * np.sin(u_grad * math.pi * 0.85), 0, 255).astype(np.uint8)
    g = np.clip(64 + 46 * np.sin(u_grad * math.pi * 0.85), 0, 255).astype(np.uint8)
    b = np.clip(10 + 18 * np.sin(u_grad * math.pi * 0.85), 0, 255).astype(np.uint8)
    arr[:, :, 0] = r[None, :]
    arr[:, :, 1] = g[None, :]
    arr[:, :, 2] = b[None, :]
    arr[:, :, 3] = 255
    img = Image.fromarray(arr, mode="RGBA")
    draw = ImageDraw.Draw(img)

    for is_right in (False, True):
        # Upright white #28 circle roundel
        r28 = Image.new("RGBA", (180, 180), (0, 0, 0, 0))
        d = ImageDraw.Draw(r28)
        d.ellipse([6, 6, 174, 174], fill=(248, 250, 252, 255), outline=(30, 41, 59, 255), width=8)
        d.text((90, 92), "28", fill=(15, 23, 42, 255), font=get_font(84), anchor="mm")
        paste_oriented_stamp(img, r28, 0.535, 0.195, is_right)

        # Secondary EC KSÜ inspection badge
        ec = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
        ed = ImageDraw.Draw(ec)
        ed.ellipse([6, 6, 122, 122], fill=(248, 250, 252, 255), outline=(148, 163, 184, 255), width=4)
        ed.text((64, 48), "EC", fill=(30, 41, 59, 255), font=get_font(32), anchor="mm")
        ed.text((64, 84), "KSÜ", fill=(15, 23, 42, 255), font=get_font(26), anchor="mm")
        paste_oriented_stamp(img, ec, 0.625, 0.275, is_right)

        # Red Turkish crescent/star roundel on rear quarter
        tr = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
        td = ImageDraw.Draw(tr)
        td.ellipse([8, 8, 120, 120], fill=(220, 38, 38, 255))
        td.ellipse([30, 34, 86, 90], fill=(255, 255, 255, 255))
        td.ellipse([42, 39, 90, 85], fill=(220, 38, 38, 255))
        paste_oriented_stamp(img, tr, 0.235, 0.28, is_right)

        # Subtle dark door shut lines
        v0 = (1.0 - 0.08) if is_right else 0.08
        v1 = (1.0 - 0.34) if is_right else 0.34
        for u_line in (0.455, 0.655):
            draw.line([(int(u_line * S), int((1 - v0) * S)), (int(u_line * S), int((1 - v1) * S))], fill=(35, 14, 4, 140), width=5)

    save_rgba_and_rough("aero28", img, rough)


def gen_hand51() -> None:
    """3) El İzli Beyaz #51 — 2023 Kurul Özel Ödülü Pearl-White with Colorful Painted Handprints!"""
    S = 2048
    img = Image.new("RGBA", (S, S), (243, 246, 250, 255))
    rough = Image.new("L", (S, S), 28)

    def make_hand_stamp(color: tuple[int, int, int, int]) -> Image.Image:
        h_img = Image.new("RGBA", (120, 120), (0, 0, 0, 0))
        hd = ImageDraw.Draw(h_img)
        hd.ellipse([36, 54, 84, 108], fill=color)
        fingers = [
            (20, 62, 16, 36, -32),
            (36, 24, 13, 44, -12),
            (54, 16, 13, 48, 0),
            (72, 22, 12, 44, 10),
            (88, 36, 11, 34, 22),
        ]
        for fx, fy, fw, fh, ang in fingers:
            f_layer = Image.new("RGBA", (120, 120), (0, 0, 0, 0))
            ImageDraw.Draw(f_layer).ellipse([fx - fw // 2, fy - fh // 2, fx + fw // 2, fy + fh // 2], fill=color)
            h_img.alpha_composite(f_layer.rotate(ang, center=(fx, fy)))
        return h_img

    palette = [
        (225, 29, 72, 245),
        (37, 99, 235, 245),
        (22, 163, 74, 245),
        (234, 179, 8, 245),
        (147, 51, 234, 245),
        (249, 115, 22, 245),
        (6, 182, 212, 245),
        (219, 39, 119, 245),
        (30, 41, 59, 240),
    ]
    stamps = [make_hand_stamp(c) for c in palette]
    rng = np.random.default_rng(202351)

    for _ in range(135):
        hx = int(rng.integers(90, S - 90))
        hy = int(rng.integers(100, S - 100))
        # Keep door number zones clear
        if math.hypot(hx - int(0.53 * S), hy - int(0.80 * S)) < 110 or math.hypot(hx - int(0.53 * S), hy - int(0.20 * S)) < 110:
            continue
        st = stamps[int(rng.integers(0, len(stamps)))]
        sc = float(rng.uniform(0.7, 1.25))
        ang = float(rng.uniform(-160, 160))
        resized = st.resize((int(120 * sc), int(120 * sc)), Image.Resampling.LANCZOS).rotate(ang, expand=True)
        img.alpha_composite(resized, (hx - resized.width // 2, hy - resized.height // 2))

    # Crisp upright '51 / 2023' door race plate on BOTH sides
    badge = Image.new("RGBA", (196, 184), (255, 255, 255, 255))
    bd = ImageDraw.Draw(badge)
    bd.rectangle([0, 0, 195, 183], outline=(203, 213, 225, 255), width=6)
    bd.text((98, 66), "51", fill=(15, 23, 42, 255), font=get_font(92), anchor="mm")
    bd.text((98, 144), "2023", fill=(71, 85, 105, 255), font=get_font(42), anchor="mm")
    for is_right in (False, True):
        paste_oriented_stamp(img, badge, 0.53, 0.20, is_right)

    # Hood KSÜ emblem
    emblem = Image.new("RGBA", (160, 160), (0, 0, 0, 0))
    ed = ImageDraw.Draw(emblem)
    ed.ellipse([8, 8, 152, 152], fill=(30, 58, 138, 255), outline=(248, 250, 252, 255), width=8)
    ed.text((80, 82), "KSÜ", fill=(255, 255, 255, 255), font=get_font(48), anchor="mm")
    paste_hood_stamp(img, emblem, 0.80, 0.0)

    save_rgba_and_rough("hand51", img, rough)


def gen_navy_gt() -> None:
    """4) Lacivert Çift Şeritli — Deep Midnight-Navy Metallic Coupe with Twin White Racing Stripes!"""
    S = 2048
    img = Image.new("RGBA", (S, S), (10, 27, 56, 255))
    rough = Image.new("L", (S, S), 18)
    draw = ImageDraw.Draw(img)

    # Twin crisp white center racing stripes from nose tip over hood & roof
    draw.rectangle([0, 948, S, 1004], fill=(248, 250, 252, 255))
    draw.rectangle([0, 1044, S, 1100], fill=(248, 250, 252, 255))

    # Signature sweeping curved white front-fender wave stripes (photo f9c9658a top-right!)
    for sign in (-1, 1):
        pts = []
        for t in np.linspace(0.0, 1.0, 28):
            px = (0.92 - 0.17 * t) * S
            py = (0.5 + sign * (0.042 + 0.14 * t + 0.08 * math.sin(t * math.pi))) * S
            pts.append((int(px), int(py)))
        draw.line(pts, fill=(248, 250, 252, 255), width=26, joint="curve")

    # Upright white circular KSÜ side roundels
    rnd = Image.new("RGBA", (180, 180), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rnd)
    rd.ellipse([6, 6, 174, 174], fill=(236, 240, 246, 255))
    rd.text((90, 92), "KSÜ", fill=(10, 27, 56, 255), font=get_font(60), anchor="mm")
    for is_right in (False, True):
        paste_oriented_stamp(img, rnd, 0.37, 0.20, is_right)

    save_rgba_and_rough("navy_gt", img, rough)


def gen_red46() -> None:
    """5) Kırmızı-Siyah #46 — Kahramanmaraş Crimson-Red & Matte-Black Nose Mask Prototype!"""
    S = 2048
    img = Image.new("RGBA", (S, S), (217, 28, 28, 255))
    rough = Image.new("L", (S, S), 26)
    draw = ImageDraw.Draw(img)
    rdraw = ImageDraw.Draw(rough)

    # Iconic curved MATTE-BLACK front hood/nose mask (photo f9c9658a top-left!)
    mask_pts = [(S, 450)]
    for t in np.linspace(0.0, 1.0, 32):
        y = 450 + t * (S - 900)
        curve_x = 1610 - 125 * math.sin(t * math.pi)
        mask_pts.append((int(curve_x), int(y)))
    mask_pts.append((S, S - 450))
    draw.polygon(mask_pts, fill=(18, 20, 25, 255))
    rdraw.polygon(mask_pts, fill=158)  # authentic matte-black finish!

    # Matte-black roof center stripe
    draw.rectangle([0, 988, 1620, 1060], fill=(18, 20, 25, 255))
    rdraw.rectangle([0, 988, 1620, 1060], fill=142)

    # Upright white '46' rear quarter plate + circled black lightning icons on BOTH sides!
    plate46 = Image.new("RGBA", (176, 128), (248, 250, 252, 255))
    p46 = ImageDraw.Draw(plate46)
    p46.rectangle([0, 0, 175, 127], outline=(15, 23, 42, 255), width=8)
    p46.text((88, 66), "46", fill=(15, 23, 42, 255), font=get_font(86), anchor="mm")

    bolt = Image.new("RGBA", (140, 140), (0, 0, 0, 0))
    bd = ImageDraw.Draw(bolt)
    bd.ellipse([8, 8, 132, 132], outline=(15, 23, 42, 255), width=11)
    bd.polygon([(78, 24), (44, 74), (68, 74), (58, 116), (96, 66), (72, 66)], fill=(15, 23, 42, 255))

    for is_right in (False, True):
        paste_oriented_stamp(img, plate46, 0.245, 0.315, is_right)
        paste_oriented_stamp(img, bolt, 0.425, 0.165, is_right)
        paste_oriented_stamp(img, bolt, 0.255, 0.175, is_right)

        v0 = (1.0 - 0.09) if is_right else 0.09
        v1 = (1.0 - 0.35) if is_right else 0.35
        for u_line in (0.355, 0.635):
            draw.line([(int(u_line * S), int((1 - v0) * S)), (int(u_line * S), int((1 - v1) * S))], fill=(12, 14, 18, 245), width=8)

    save_rgba_and_rough("red46", img, rough)


def gen_shared_textures() -> None:
    # Radial grooved rubber tire tread texture
    t_img = Image.new("RGB", (256, 512), (28, 31, 38))
    td = ImageDraw.Draw(t_img)
    for y in range(0, 512, 36):
        td.line([(16, y), (112, y + 18)], fill=(10, 12, 16), width=9)
        td.line([(240, y), (144, y + 18)], fill=(10, 12, 16), width=9)
    td.rectangle([118, 0, 138, 512], fill=(10, 12, 16))
    t_img.save(TEX_DIR / "tire_tread.png")

    # Carbon weave texture
    c_img = Image.new("RGB", (128, 128), (17, 21, 29))
    cd = ImageDraw.Draw(c_img)
    for y in range(0, 128, 16):
        for x in range(0, 128, 16):
            diag = ((x + y) // 16) % 2 == 0
            cd.rectangle([x, y, x + 14, y + 7], fill=(32, 38, 50) if diag else (11, 14, 20))
            cd.rectangle([x, y + 8, x + 14, y + 15], fill=(20, 26, 36) if diag else (40, 48, 62))
    c_img.save(TEX_DIR / "carbon_weave.png")
    print("[TEX] Generated shared tire_tread.png + carbon_weave.png")


if __name__ == "__main__":
    gen_ksu20()
    gen_aero28()
    gen_hand51()
    gen_navy_gt()
    gen_red46()
    gen_shared_textures()
    print("[TEX] All 5 KSÜ vehicle 2048px PBR textures ready!")
