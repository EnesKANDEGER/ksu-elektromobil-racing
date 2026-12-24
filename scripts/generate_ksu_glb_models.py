#!/usr/bin/env python3
"""
Blender 5.3 Studio Vehicle Foundry (`scripts/generate_ksu_glb_models.py`)
Generates 5 genuine, high-polygon Catmull-Clark subdivided `.glb` 3D vehicle models
with packed 2048x2048 PBR clearcoat textures & articulated named scene nodes:
  - public/models/ksu20.glb   (TEKNO-GT #20)
  - public/models/aero28.glb  (Turuncu Aero #28)
  - public/models/hand51.glb  (El İzli Beyaz #51)
  - public/models/navy_gt.glb (Lacivert Çift Şeritli)
  - public/models/red46.glb   (Kırmızı-Siyah #46)

Run via Blender 5.3 headless CLI:
  "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python scripts/generate_ksu_glb_models.py
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import bmesh
import bpy
from mathutils import Vector

REPO_ROOT = Path(__file__).resolve().parent.parent
TEX_DIR = REPO_ROOT / "scripts" / ".build_textures"
OUT_DIR = REPO_ROOT / "public" / "models"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def to_bl(x: float, y: float, z: float) -> tuple[float, float, float]:
    """Converts Three.js/glTF (X=Right, Y=Up, Z=Front) -> Blender (X=Right, Y=-Z, Z=Up)."""
    return (x, -z, y)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_smooth(obj: bpy.types.Object) -> None:
    mesh = obj.data
    if hasattr(mesh, "polygons") and len(mesh.polygons) > 0:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        mesh.update()


def add_subsurf(obj: bpy.types.Object, levels: int = 2) -> None:
    mod = obj.modifiers.new(name="Subsurf", type="SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    mod.uv_smooth = "PRESERVE_CORNERS"


def load_img(path: Path, colorspace: str = "sRGB") -> bpy.types.Image:
    img = bpy.data.images.load(str(path), check_existing=True)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    img.pack()
    return img


def make_pbr_paint_mat(
    name: str,
    albedo_path: Path,
    rough_path: Path,
    metallic: float = 0.28,
    coat_weight: float = 1.0,
    coat_roughness: float = 0.03,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat_weight
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness

    tex_albedo = nt.nodes.new("ShaderNodeTexImage")
    tex_albedo.image = load_img(albedo_path, "sRGB")

    tex_rough = nt.nodes.new("ShaderNodeTexImage")
    tex_rough.image = load_img(rough_path, "Non-Color")

    nt.links.new(tex_albedo.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tex_rough.outputs["Color"], bsdf.inputs["Roughness"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_solid_mat(
    name: str,
    color: tuple[float, float, float],
    metallic: float = 0.0,
    roughness: float = 0.4,
    coat: float = 0.0,
    alpha: float = 1.0,
    emission: tuple[float, float, float] | None = None,
    emission_strength: float = 0.0,
    image_path: Path | None = None,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs and coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.03
    if alpha < 0.999:
        bsdf.inputs["Alpha"].default_value = alpha
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if image_path is not None and image_path.exists():
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = load_img(image_path, "sRGB")
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def sample_catmull(vals: list[float], t: float) -> float:
    n = len(vals)
    if n <= 1:
        return vals[0]
    s = max(0.0, min(1.0, t)) * (n - 1)
    i = min(n - 2, int(math.floor(s)))
    f = s - i
    p0 = vals[max(0, i - 1)]
    p1 = vals[i]
    p2 = vals[i + 1]
    p3 = vals[min(n - 1, i + 2)]
    f2, f3 = f * f, f * f * f
    return 0.5 * (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2 + (-p0 + 3 * p1 - 3 * p2 + p3) * f3)


def build_lofted_shell_obj(
    name: str,
    control_stations: list[dict[str, float]],
    mat: bpy.types.Material,
    parent: bpy.types.Object,
    longitudinal_rings: int = 24,
    ring_pts: int = 25,
    front_axle_z: float = 1.24,
    rear_axle_z: float = -1.16,
    arch_r: float = 0.415,
    fender_flare: float = 0.05,
    carve_front: bool = True,
    carve_rear: bool = True,
    door_scallop: float = 0.028,
    subsurf_levels: int = 2,
) -> bpy.types.Object:
    """
    Constructs a clean all-quad lofted automotive control cage in BMesh with carved circular wheel arches,
    sculpted fender flares, domed front/rear caps, exact planar-wrapped UVs, and applies Catmull-Clark
    Subdivision Surface (levels=2) for studio-grade organic smoothness!
    """
    zs = [s["z"] for s in control_stations]
    y_bots = [s["yBot"] for s in control_stations]
    y_belts = [s["yBelt"] for s in control_stations]
    y_tops = [s["yTop"] for s in control_stations]
    w_bots = [s["wBot"] for s in control_stations]
    w_belts = [s["wBelt"] for s in control_stations]
    w_tops = [s["wTop"] for s in control_stations]

    base: list[dict[str, float]] = []
    for i in range(longitudinal_rings):
        t = i / (longitudinal_rings - 1)
        yb = sample_catmull(y_bots, t)
        ym = max(yb + 0.04, sample_catmull(y_belts, t))
        yt = max(ym + 0.02, sample_catmull(y_tops, t))
        base.append({
            "z": sample_catmull(zs, t),
            "yBot": yb,
            "yBelt": ym,
            "yTop": yt,
            "wBot": max(0.06, sample_catmull(w_bots, t)),
            "wBelt": max(0.07, sample_catmull(w_belts, t)),
            "wTop": max(0.04, sample_catmull(w_tops, t)),
        })

    # Smooth domed rear & front end rings so Subdivision Surface closes cleanly without pinching
    stations: list[dict[str, float]] = []
    first, last = base[0], base[-1]
    for dz, s in [(-0.068, 0.35), (-0.036, 0.74), (-0.012, 0.94)]:
        mid_y = (first["yBot"] + first["yTop"]) * 0.52
        stations.append({
            "z": first["z"] + dz,
            "yBot": mid_y + (first["yBot"] - mid_y) * s,
            "yBelt": mid_y + (first["yBelt"] - mid_y) * s,
            "yTop": mid_y + (first["yTop"] - mid_y) * s,
            "wBot": first["wBot"] * s,
            "wBelt": first["wBelt"] * s,
            "wTop": first["wTop"] * s,
        })
    stations.extend(base)
    for dz, s in [(0.018, 0.92), (0.048, 0.70), (0.078, 0.32)]:
        mid_y = (last["yBot"] + last["yTop"]) * 0.48
        stations.append({
            "z": last["z"] + dz,
            "yBot": mid_y + (last["yBot"] - mid_y) * s,
            "yBelt": mid_y + (last["yBelt"] - mid_y) * s,
            "yTop": mid_y + (last["yTop"] - mid_y) * s,
            "wBot": last["wBot"] * s,
            "wBelt": last["wBelt"] * s,
            "wTop": last["wTop"] * s,
        })

    z_min, z_max = stations[0]["z"], stations[-1]["z"]
    z_span = max(0.01, z_max - z_min)
    half_r = (ring_pts - 1) // 2
    quarter_r = half_r / 2.0

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    grid: list[list[bmesh.types.BMVert]] = []
    uv_grid: list[list[tuple[float, float]]] = []

    for st in stations:
        u = (st["z"] - z_min) / z_span
        arch_lift = 0.0
        if carve_front:
            df = abs(st["z"] - front_axle_z)
            if df < arch_r:
                arch_lift = max(arch_lift, math.sqrt(arch_r * arch_r - df * df) * 0.96)
        if carve_rear:
            dr = abs(st["z"] - rear_axle_z)
            rr = arch_r * 1.03
            if dr < rr:
                arch_lift = max(arch_lift, math.sqrt(rr * rr - dr * dr) * 0.98)

        yb_eff = min(st["yBelt"] - 0.08, max(st["yBot"], 0.34 + arch_lift - 0.01))
        y_bot = yb_eff if arch_lift > 0.01 else st["yBot"]

        d_f = (st["z"] - front_axle_z) / 0.48
        d_r = (st["z"] - rear_axle_z) / 0.50
        flare = fender_flare * (math.exp(-d_f * d_f) + 0.92 * math.exp(-d_r * d_r))
        mid_d = (st["z"] - 0.04) / 0.65
        scallop = door_scallop * math.exp(-mid_d * mid_d)

        row_v: list[bmesh.types.BMVert] = []
        row_uv: list[tuple[float, float]] = []
        for j in range(ring_pts):
            v_coord = j / (ring_pts - 1)
            is_right = j > half_r
            sym_j = (ring_pts - 1 - j) if is_right else j
            sign_x = 1.0 if is_right else -1.0

            if sym_j <= quarter_r:
                t = sym_j / quarter_r
                smooth_c = math.sin(t * math.pi * 0.5)
                flare_b = math.sin(t * math.pi) * flare
                indent = math.sin(t * math.pi) * scallop
                tuck = (1.0 - smooth_c) * 0.04
                abs_x = st["wBot"] - tuck + (st["wBelt"] - st["wBot"] + tuck) * smooth_c + flare_b - indent
                y = y_bot + (st["yBelt"] - y_bot) * (t ** 0.92)
            else:
                t = (sym_j - quarter_r) / (half_r - quarter_r)
                inv_t = 1.0 - t
                s_val = math.sin(t * math.pi * 0.5)
                if sym_j == half_r:
                    abs_x = 0.0
                    y = st["yTop"]
                else:
                    abs_x = inv_t * inv_t * (st["wBelt"] + flare * 0.35) + 2.0 * inv_t * t * st["wTop"]
                    y = st["yBelt"] + (st["yTop"] - st["yBelt"]) * (s_val ** 0.82)

            vert = bm.verts.new(to_bl(sign_x * abs_x, y, st["z"]))
            row_v.append(vert)
            row_uv.append((u, v_coord))
        grid.append(row_v)
        uv_grid.append(row_uv)

    # Create quad faces with outward normals
    for i in range(len(stations) - 1):
        for j in range(ring_pts - 1):
            v00 = grid[i][j]
            v01 = grid[i][j + 1]
            v10 = grid[i + 1][j]
            v11 = grid[i + 1][j + 1]
            try:
                face = bm.faces.new((v00, v10, v11, v01))
                uvs = [uv_grid[i][j], uv_grid[i + 1][j], uv_grid[i + 1][j + 1], uv_grid[i][j + 1]]
                for loop, uv in zip(face.loops, uvs):
                    loop[uv_layer].uv = uv
            except ValueError:
                pass
        # Close flat chassis floor between left sill (0) and right sill (ring_pts-1)
        try:
            f_bot = bm.faces.new((grid[i][0], grid[i][ring_pts - 1], grid[i + 1][ring_pts - 1], grid[i + 1][0]))
            for loop in f_bot.loops:
                loop[uv_layer].uv = (0.02, 0.02)
        except ValueError:
            pass

    # Close rear & front pole fans cleanly
    st0 = stations[0]
    v_rear = bm.verts.new(to_bl(0.0, (st0["yBot"] + st0["yTop"]) * 0.52, st0["z"] - 0.014))
    for j in range(ring_pts - 1):
        try:
            f = bm.faces.new((v_rear, grid[0][j], grid[0][j + 1]))
            for loop, uv in zip(f.loops, [(0.0, 0.5), uv_grid[0][j], uv_grid[0][j + 1]]):
                loop[uv_layer].uv = uv
        except ValueError:
            pass

    st_last = stations[-1]
    v_front = bm.verts.new(to_bl(0.0, (st_last["yBot"] + st_last["yTop"]) * 0.48, st_last["z"] + 0.014))
    last_row = grid[-1]
    last_uv = uv_grid[-1]
    for j in range(ring_pts - 1):
        try:
            f = bm.faces.new((v_front, last_row[j + 1], last_row[j]))
            for loop, uv in zip(f.loops, [(1.0, 0.5), last_uv[j + 1], last_uv[j]]):
                loop[uv_layer].uv = uv
        except ValueError:
            pass

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    obj.parent = parent
    set_smooth(obj)
    if subsurf_levels > 0:
        add_subsurf(obj, levels=subsurf_levels)
    return obj


def build_curve_tube(
    name: str,
    points_three: list[tuple[float, float, float]],
    radius: float,
    mat: bpy.types.Material,
    parent: bpy.types.Object,
    cyclic: bool = False,
    resolution: int = 16,
) -> bpy.types.Object:
    curve_data = bpy.data.curves.new(name=name, type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.resolution_u = resolution
    curve_data.bevel_depth = radius
    curve_data.bevel_resolution = 6
    curve_data.use_fill_caps = not cyclic

    spline = curve_data.splines.new(type="NURBS")
    spline.points.add(len(points_three) - 1)
    for idx, (x, y, z) in enumerate(points_three):
        bx, by, bz = to_bl(x, y, z)
        spline.points[idx].co = (bx, by, bz, 1.0)
    spline.use_cyclic_u = cyclic
    spline.use_endpoint_u = not cyclic
    spline.order_u = min(4, len(points_three))

    obj = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    obj.parent = parent
    return obj


def build_blender_wheel(
    name: str,
    radius: float,
    width: float,
    parent: bpy.types.Object,
    pos_three: tuple[float, float, float],
    style: dict[str, Any],
    mats: dict[str, bpy.types.Material],
) -> bpy.types.Object:
    """High-poly Lathe-revolved tire + forged alloy spokes + brake rotor / rear orange hub-motor stator!"""
    w_root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(w_root)
    w_root.parent = parent
    w_root.location = to_bl(*pos_three)

    # 1. Lathe-revolved radial tire mesh (44 segments) around local X axis!
    hw = width * 0.5
    r_rim = radius * 0.72
    profile = [
        (r_rim, -hw * 0.86),
        (radius * 0.82, -hw * 0.99),
        (radius * 0.92, -hw * 1.00),
        (radius * 0.985, -hw * 0.88),
        (radius, -hw * 0.64),
        (radius * 1.008, 0.0),
        (radius, hw * 0.64),
        (radius * 0.985, hw * 0.88),
        (radius * 0.92, hw * 1.00),
        (radius * 0.82, hw * 0.99),
        (r_rim, hw * 0.86),
    ]
    segs = 44
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    rings = []
    for s_idx in range(segs):
        ang = (2.0 * math.pi * s_idx) / segs
        ca, sa = math.cos(ang), math.sin(ang)
        ring = []
        for rad, x_off in profile:
            # Tire rolls around local X axis: Y_bl = -rad*sin(a), Z_bl = rad*cos(a)
            ring.append(bm.verts.new((x_off, -rad * sa, rad * ca)))
        rings.append(ring)

    for s_idx in range(segs):
        nxt = (s_idx + 1) % segs
        for p_idx in range(len(profile) - 1):
            v00 = rings[s_idx][p_idx]
            v01 = rings[s_idx][p_idx + 1]
            v10 = rings[nxt][p_idx]
            v11 = rings[nxt][p_idx + 1]
            f = bm.faces.new((v00, v10, v11, v01))
            u0, u1 = p_idx / (len(profile) - 1), (p_idx + 1) / (len(profile) - 1)
            v0, v1 = (s_idx / segs) * 6.0, ((s_idx + 1) / segs) * 6.0
            for loop, uv in zip(f.loops, [(u0, v0), (u0, v1), (u1, v1), (u1, v0)]):
                loop[uv_layer].uv = uv
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    t_mesh = bpy.data.meshes.new(f"{name}_Tire")
    bm.to_mesh(t_mesh)
    bm.free()
    t_obj = bpy.data.objects.new(f"{name}_Tire", t_mesh)
    bpy.context.collection.objects.link(t_obj)
    t_obj.data.materials.append(mats["tire"])
    t_obj.parent = w_root
    set_smooth(t_obj)

    def add_cyl(cname: str, r: float, depth: float, x_off: float, mat: bpy.types.Material, verts: int = 32) -> bpy.types.Object:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, rotation=(0, math.pi / 2, 0), location=(x_off, 0, 0))
        o = bpy.context.active_object
        o.name = cname
        o.data.materials.append(mat)
        o.parent = w_root
        set_smooth(o)
        return o

    # Deep dark barrel
    add_cyl(f"{name}_Barrel", r_rim + 0.003, width * 0.82, 0.0, mats["dark_metal"], 32)
    rim_mat = style["rim_mat"]

    if style.get("is_aero_disc"):
        for side in (-1.0, 1.0):
            add_cyl(f"{name}_AeroDisc_{int(side)}", r_rim, 0.022, side * hw * 0.84, mats["carbon"], 36)
            bpy.ops.mesh.primitive_torus_add(
                major_radius=r_rim, minor_radius=0.017, major_segments=36, minor_segments=10,
                rotation=(0, math.pi / 2, 0), location=(side * hw * 0.86, 0, 0)
            )
            lip = bpy.context.active_object
            lip.data.materials.append(mats["silver"])
            lip.parent = w_root
            set_smooth(lip)
        return w_root

    # Forged spokes + outer rim lip on both sides
    spoke_count = style["spoke_count"]
    spoke_w = style["spoke_w"]
    for side in (-1.0, 1.0):
        bpy.ops.mesh.primitive_torus_add(
            major_radius=r_rim, minor_radius=0.02, major_segments=36, minor_segments=10,
            rotation=(0, math.pi / 2, 0), location=(side * hw * 0.86, 0, 0)
        )
        lip = bpy.context.active_object
        lip.data.materials.append(rim_mat)
        lip.parent = w_root
        set_smooth(lip)

        for i in range(spoke_count):
            ang = (2.0 * math.pi * i) / spoke_count
            bpy.ops.mesh.primitive_cube_add(
                size=1.0,
                location=(side * hw * 0.82, -math.sin(ang) * radius * 0.35, math.cos(ang) * radius * 0.35),
                rotation=(ang, 0, 0),
            )
            sp = bpy.context.active_object
            sp.scale = (0.022, spoke_w, radius * 0.68)
            bpy.ops.object.transform_apply(scale=True)
            bev = sp.modifiers.new("Bevel", "BEVEL")
            bev.width = 0.004
            bev.segments = 2
            sp.data.materials.append(rim_mat)
            sp.parent = w_root
            set_smooth(sp)

        if style.get("is_rear_hub_motor"):
            # KSÜ #20 SIGNATURE HUGE VIBRANT ORANGE-RED ELECTRIC HUB-MOTOR STATOR PLATE + 6 BOLTS!
            add_cyl(f"{name}_HubStator_{int(side)}", style["hub_r"], 0.056, side * hw * 0.62, mats["hub_orange"], 36)
            add_cyl(f"{name}_HubFlange_{int(side)}", style["hub_r"] * 0.48, 0.036, side * hw * 0.82, rim_mat, 28)
            add_cyl(f"{name}_HubAxle_{int(side)}", 0.042, 0.035, side * hw * 0.87, mats["chrome"], 18)
            for b in range(6):
                ba = (2.0 * math.pi * b) / 6 + math.pi / 6
                bpy.ops.mesh.primitive_cylinder_add(
                    vertices=8, radius=0.011, depth=0.03, rotation=(0, math.pi / 2, 0),
                    location=(side * hw * 0.87, -math.sin(ba) * 0.074, math.cos(ba) * 0.074)
                )
                bolt = bpy.context.active_object
                bolt.data.materials.append(mats["chrome"])
                bolt.parent = w_root
        else:
            add_cyl(f"{name}_Hub_{int(side)}", style["hub_r"], 0.042, side * hw * 0.78, mats["dark_metal"], 24)
            add_cyl(f"{name}_Cap_{int(side)}", 0.032, 0.03, side * hw * 0.86, mats["chrome"], 16)

    # Visible drilled steel brake disc + mechanical performance caliper on front wheels!
    if style.get("has_brake_disc"):
        add_cyl(f"{name}_BrakeDisc", radius * 0.54, 0.022, 0.0, mats["steel"], 32)
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, radius * 0.37, 0.04))
        cal = bpy.context.active_object
        cal.scale = (0.076, 0.095, 0.135)
        bpy.ops.object.transform_apply(scale=True)
        bev = cal.modifiers.new("Bevel", "BEVEL")
        bev.width = 0.012
        bev.segments = 2
        cal.data.materials.append(style.get("caliper_mat", mats["orange_trim"]))
        cal.parent = w_root
        set_smooth(cal)

    return w_root


def build_shared_materials() -> dict[str, bpy.types.Material]:
    return {
        "carbon": make_solid_mat("Mat_Carbon", (0.07, 0.09, 0.12), metallic=0.4, roughness=0.36, image_path=TEX_DIR / "carbon_weave.png"),
        "dark_metal": make_solid_mat("Mat_DarkMetal", (0.04, 0.05, 0.07), metallic=0.55, roughness=0.48),
        "black_rim": make_solid_mat("Mat_BlackRim", (0.07, 0.08, 0.10), metallic=0.45, roughness=0.50),
        "silver": make_solid_mat("Mat_SilverAlloy", (0.86, 0.90, 0.94), metallic=0.95, roughness=0.14),
        "chrome": make_solid_mat("Mat_Chrome", (0.96, 0.98, 1.0), metallic=0.98, roughness=0.05),
        "steel": make_solid_mat("Mat_BrakeSteel", (0.72, 0.76, 0.82), metallic=0.94, roughness=0.22),
        "orange_trim": make_solid_mat("Mat_OrangeTrim", (1.0, 0.35, 0.0), metallic=0.18, roughness=0.22, emission=(1.0, 0.32, 0.0), emission_strength=0.45),
        "hub_orange": make_solid_mat("Mat_HubMotorOrange", (0.96, 0.22, 0.02), metallic=0.38, roughness=0.26, coat=0.6),
        "red_kill": make_solid_mat("Mat_KillRed", (0.92, 0.16, 0.16), metallic=0.15, roughness=0.24),
        "glass": make_solid_mat("Mat_TintedGlass", (0.03, 0.06, 0.11), metallic=0.12, roughness=0.03, coat=1.0, alpha=0.66),
        "lens_glass": make_solid_mat("Mat_HeadlightLens", (0.82, 0.92, 1.0), metallic=0.05, roughness=0.02, coat=1.0, alpha=0.22),
        "tire": make_solid_mat("Mat_RubberTire", (0.09, 0.10, 0.12), metallic=0.04, roughness=0.82, image_path=TEX_DIR / "tire_tread.png"),
        "headlight_led": make_solid_mat("Mat_HeadlightLED", (1.0, 1.0, 1.0), roughness=0.1, emission=(1.0, 0.98, 0.96), emission_strength=2.4),
        "drl_warm": make_solid_mat("Mat_DRLWarm", (1.0, 0.92, 0.65), roughness=0.1, emission=(1.0, 0.88, 0.52), emission_strength=2.0),
        "brake_light": make_solid_mat("Mat_BrakeLight", (0.65, 0.04, 0.03), roughness=0.15, emission=(0.85, 0.06, 0.04), emission_strength=1.1),
        "ers_cyan": make_solid_mat("Mat_ERSGlow", (0.05, 0.95, 0.82), roughness=0.1, emission=(0.05, 0.95, 0.82), emission_strength=2.6),
        "seat": make_solid_mat("Mat_Seat", (0.08, 0.10, 0.14), roughness=0.85),
    }


def add_wheels_articulated(
    root: bpy.types.Object,
    r: float,
    w: float,
    hx: float,
    front_z: float,
    rear_z: float,
    front_style: dict[str, Any],
    rear_style: dict[str, Any],
    mats: dict[str, bpy.types.Material],
) -> None:
    # Front-Left & Front-Right under Pivot Empties for steering!
    for label, sx in [("FL", -1.0), ("FR", 1.0)]:
        piv = bpy.data.objects.new(f"Wheel_{label}_Pivot", None)
        bpy.context.collection.objects.link(piv)
        piv.parent = root
        piv.location = to_bl(sx * hx, r, front_z)
        build_blender_wheel(f"Wheel_{label}", r, w, piv, (0.0, 0.0, 0.0), front_style, mats)

    # Rear-Left & Rear-Right
    for label, sx in [("RL", -1.0), ("RR", 1.0)]:
        build_blender_wheel(f"Wheel_{label}", r + 0.012, w + 0.028, root, (sx * hx, r + 0.012, rear_z), rear_style, mats)


def export_glb_and_count(vehicle_id: str) -> dict[str, Any]:
    """Evaluates modifiers to report exact triangle/vertex counts and exports binary `.glb`."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    total_tris = 0
    total_verts = 0
    for obj in bpy.data.objects:
        if obj.type in ("MESH", "CURVE"):
            ev = obj.evaluated_get(depsgraph)
            mesh = ev.to_mesh()
            mesh.calc_loop_triangles()
            total_tris += len(mesh.loop_triangles)
            total_verts += len(mesh.vertices)
            ev.to_mesh_clear()

    out_path = OUT_DIR / f"{vehicle_id}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=88,
    )
    kb = round(out_path.stat().st_size / 1024, 1)
    print(f"[GLB] Exported {out_path.name}: {total_tris:,} tris, {total_verts:,} verts, {kb} KB")
    return {"id": vehicle_id, "file": out_path.name, "triangles": total_tris, "vertices": total_verts, "sizeKB": kb}


def build_ksu20() -> dict[str, Any]:
    clear_scene()
    mats = build_shared_materials()
    paint = make_pbr_paint_mat("Mat_KSU20_Paint", TEX_DIR / "ksu20_albedo.png", TEX_DIR / "ksu20_roughness.png", metallic=0.28, coat_weight=1.0, coat_roughness=0.03)

    root = bpy.data.objects.new("Vehicle_Root", None)
    body = bpy.data.objects.new("Body_Root", None)
    bpy.context.collection.objects.link(root)
    bpy.context.collection.objects.link(body)
    body.parent = root

    stations = [
        {"z": -2.02, "yBot": 0.42, "yBelt": 0.66, "yTop": 0.74, "wBot": 0.54, "wBelt": 0.63, "wTop": 0.45},
        {"z": -1.82, "yBot": 0.28, "yBelt": 0.78, "yTop": 0.91, "wBot": 0.67, "wBelt": 0.76, "wTop": 0.54},
        {"z": -1.42, "yBot": 0.23, "yBelt": 0.88, "yTop": 1.10, "wBot": 0.75, "wBelt": 0.83, "wTop": 0.57},
        {"z": -0.94, "yBot": 0.22, "yBelt": 0.94, "yTop": 1.29, "wBot": 0.79, "wBelt": 0.85, "wTop": 0.56},
        {"z": -0.35, "yBot": 0.22, "yBelt": 0.96, "yTop": 1.40, "wBot": 0.80, "wBelt": 0.84, "wTop": 0.54},
        {"z":  0.18, "yBot": 0.22, "yBelt": 0.94, "yTop": 1.35, "wBot": 0.79, "wBelt": 0.83, "wTop": 0.53},
        {"z":  0.68, "yBot": 0.22, "yBelt": 0.89, "yTop": 1.13, "wBot": 0.77, "wBelt": 0.82, "wTop": 0.57},
        {"z":  1.08, "yBot": 0.22, "yBelt": 0.84, "yTop": 0.94, "wBot": 0.76, "wBelt": 0.83, "wTop": 0.62},
        {"z":  1.46, "yBot": 0.23, "yBelt": 0.76, "yTop": 0.84, "wBot": 0.73, "wBelt": 0.80, "wTop": 0.59},
        {"z":  1.82, "yBot": 0.27, "yBelt": 0.62, "yTop": 0.68, "wBot": 0.61, "wBelt": 0.68, "wTop": 0.48},
        {"z":  2.05, "yBot": 0.34, "yBelt": 0.47, "yTop": 0.51, "wBot": 0.42, "wBelt": 0.48, "wTop": 0.32},
    ]
    build_lofted_shell_obj("Body_Shell", stations, paint, body, longitudinal_rings=22, ring_pts=25, front_axle_z=1.24, rear_axle_z=-1.16, arch_r=0.415, fender_flare=0.052, carve_front=True, carve_rear=True, subsurf_levels=2)

    canopy = [
        {"z": -1.48, "yBot": 0.86, "yBelt": 0.93, "yTop": 1.09, "wBot": 0.64, "wBelt": 0.62, "wTop": 0.45},
        {"z": -0.92, "yBot": 0.92, "yBelt": 1.05, "yTop": 1.31, "wBot": 0.74, "wBelt": 0.71, "wTop": 0.49},
        {"z": -0.32, "yBot": 0.94, "yBelt": 1.13, "yTop": 1.42, "wBot": 0.76, "wBelt": 0.72, "wTop": 0.48},
        {"z":  0.24, "yBot": 0.92, "yBelt": 1.08, "yTop": 1.33, "wBot": 0.75, "wBelt": 0.71, "wTop": 0.48},
        {"z":  0.82, "yBot": 0.87, "yBelt": 0.95, "yTop": 1.05, "wBot": 0.71, "wBelt": 0.67, "wTop": 0.52},
    ]
    build_lofted_shell_obj("Body_Glass", canopy, mats["glass"], body, longitudinal_rings=14, ring_pts=17, fender_flare=0.0, carve_front=False, carve_rear=False, door_scallop=0.0, subsurf_levels=2)

    # Flush curved brushed-silver A-pillar trim moldings
    for s in (-1.0, 1.0):
        build_curve_tube(
            f"APillar_{int(s)}",
            [(s * 0.66, 0.89, 0.82), (s * 0.58, 1.07, 0.48), (s * 0.46, 1.24, 0.08), (s * 0.43, 1.29, -0.35), (s * 0.48, 1.18, -0.88)],
            0.013, mats["silver"], body,
        )

    # Front chrome V/U lower intake lip + carbon front aero splitter + recessed grille
    build_curve_tube(
        "Front_Chrome_Lip",
        [(-0.56, 0.47, 1.96), (-0.48, 0.33, 2.04), (-0.24, 0.295, 2.09), (0.0, 0.29, 2.11), (0.24, 0.295, 2.09), (0.48, 0.33, 2.04), (0.56, 0.47, 1.96)],
        0.017, mats["chrome"], body,
    )
    build_curve_tube(
        "Front_Splitter",
        [(-0.66, 0.25, 1.84), (-0.36, 0.245, 2.01), (0.0, 0.245, 2.06), (0.36, 0.245, 2.01), (0.66, 0.25, 1.84)],
        0.022, mats["carbon"], body,
    )
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=to_bl(0.0, 0.38, 1.98))
    grille = bpy.context.active_object
    grille.scale = (0.94, 0.14, 0.18)
    bpy.ops.object.transform_apply(scale=True)
    grille.data.materials.append(mats["carbon"])
    grille.parent = body

    # Signature TEKNO-GT #20 Orange-Surrounded TRIPLE-RING White LED Halo Headlights + L-DRL (100% flush & unobstructed!)
    for s in (-1.0, 1.0):
        hl_piv = bpy.data.objects.new(f"Headlight_{int(s)}", None)
        bpy.context.collection.objects.link(hl_piv)
        hl_piv.parent = body
        hl_piv.location = to_bl(s * 0.52, 0.605, 1.915)
        hl_piv.rotation_euler = (0.28, s * 0.06, -s * 0.34)

        # Recessed carbon almond pod
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=1.0, location=(0, 0, 0))
        pod = bpy.context.active_object
        pod.scale = (0.23, 0.032, 0.082)
        bpy.ops.object.transform_apply(scale=True)
        pod.data.materials.append(mats["carbon"])
        pod.parent = hl_piv
        set_smooth(pod)

        # Orange outline ring around headlight pod
        pin_pts = [
            (-s * 0.23, -0.012, 0.022), (-s * 0.11, 0.078, 0.022), (s * 0.12, 0.074, 0.022),
            (s * 0.24, 0.015, 0.022), (s * 0.21, -0.060, 0.022), (0.0, -0.078, 0.022), (-s * 0.19, -0.064, 0.022),
        ]
        build_curve_tube(f"HL_Orange_{int(s)}", pin_pts, 0.009, mats["orange_trim"], hl_piv, cyclic=True)

        # 3 crisp glowing white LED halo rings + dark projector spheres (o o o)!
        for idx in (-1, 0, 1):
            xo = idx * 0.124
            yo = 0.01 + idx * s * 0.012
            bpy.ops.mesh.primitive_torus_add(
                major_radius=0.043, minor_radius=0.0085, major_segments=24, minor_segments=10,
                rotation=(math.pi / 2, 0, 0), location=to_bl(xo, yo, 0.034)
            )
            halo = bpy.context.active_object
            halo.data.materials.append(mats["headlight_led"])
            halo.parent = hl_piv
            set_smooth(halo)

            bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.024, location=to_bl(xo, yo, 0.024))
            proj = bpy.context.active_object
            proj.data.materials.append(mats["dark_metal"])
            proj.parent = hl_piv
            set_smooth(proj)

        # Warm-white curved L-shaped DRL light pipe along bottom/outer edge
        drl_pts = [
            (-s * 0.18, -0.048, 0.036), (0.0, -0.056, 0.036),
            (s * 0.175, -0.044, 0.036), (s * 0.205, 0.008, 0.036), (s * 0.185, 0.048, 0.036),
        ]
        build_curve_tube(f"HL_DRL_{int(s)}", drl_pts, 0.008, mats["drl_warm"], hl_piv)

    # Single curved wiper, teardrop mirrors, flush handles, antenna, red kill-switch & racing seat
    build_curve_tube("Wiper", [(-0.24, 0.94, 0.94), (0.02, 0.96, 0.955), (0.32, 0.985, 0.92)], 0.011, mats["carbon"], body)
    for s in (-1.0, 1.0):
        build_curve_tube(f"MirrorStalk_{int(s)}", [(s * 0.77, 0.94, 0.65), (s * 0.89, 0.975, 0.63), (s * 0.96, 0.995, 0.61)], 0.014, mats["carbon"], body)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.072, location=to_bl(s * 0.96, 0.995, 0.61))
        mp = bpy.context.active_object
        mp.scale = (1.25, 0.95, 0.68)
        bpy.ops.object.transform_apply(scale=True)
        mp.data.materials.append(mats["carbon"])
        mp.parent = body
        set_smooth(mp)

        # Flush horizontal door handle
        build_curve_tube(f"DoorHandle_{int(s)}", [(s * 0.835, 0.82, -0.10), (s * 0.835, 0.82, -0.26)], 0.013, mats["carbon"], body)

    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.007, depth=0.36, rotation=(-0.14, 0, 0), location=to_bl(0.0, 1.58, -0.26))
    ant = bpy.context.active_object
    ant.data.materials.append(mats["carbon"])
    ant.parent = body

    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.044, location=to_bl(-0.67, 0.955, -1.16))
    kill = bpy.context.active_object
    kill.scale = (1.0, 1.0, 0.58)
    bpy.ops.object.transform_apply(scale=True)
    kill.data.materials.append(mats["red_kill"])
    kill.parent = body
    set_smooth(kill)

    # Interior seat + roll bar (tucked cleanly inside glass canopy)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.22, location=to_bl(0.0, 0.92, -0.34))
    seat = bpy.context.active_object
    seat.scale = (1.05, 0.35, 1.45)
    bpy.ops.object.transform_apply(scale=True)
    seat.data.materials.append(mats["seat"])
    seat.parent = body

    # Rear LED Tail Strip & ERS Boost Bar
    build_curve_tube("BrakeLight_Bar", [(-0.56, 0.71, -1.96), (0.0, 0.73, -2.085), (0.56, 0.71, -1.96)], 0.024, mats["brake_light"], body)
    build_curve_tube("ERS_Bar", [(-0.36, 0.45, -2.04), (0.0, 0.455, -2.08), (0.36, 0.45, -2.04)], 0.022, mats["ers_cyan"], body)

    # Exact Mismatched Wheels: Front 5-spoke matte-black + rotor/caliper; Rear 6-spoke silver + HUGE vivid orange hub-motor!
    add_wheels_articulated(
        root, 0.34, 0.23, 0.84, 1.24, -1.16,
        {"spoke_count": 5, "spoke_w": 0.032, "rim_mat": mats["black_rim"], "hub_r": 0.075, "has_brake_disc": True, "caliper_mat": mats["orange_trim"]},
        {"spoke_count": 6, "spoke_w": 0.056, "rim_mat": mats["silver"], "hub_r": 0.215, "is_rear_hub_motor": True, "has_brake_disc": False},
        mats,
    )
    return export_glb_and_count("ksu20")


def build_aero28() -> dict[str, Any]:
    clear_scene()
    mats = build_shared_materials()
    paint = make_pbr_paint_mat("Mat_Aero28_Paint", TEX_DIR / "aero28_albedo.png", TEX_DIR / "aero28_roughness.png", metallic=0.58, coat_weight=1.0, coat_roughness=0.03)
    root = bpy.data.objects.new("Vehicle_Root", None)
    body = bpy.data.objects.new("Body_Root", None)
    bpy.context.collection.objects.link(root)
    bpy.context.collection.objects.link(body)
    body.parent = root

    stations = [
        {"z": -2.28, "yBot": 0.56, "yBelt": 0.64, "yTop": 0.69, "wBot": 0.22, "wBelt": 0.26, "wTop": 0.16},
        {"z": -1.90, "yBot": 0.34, "yBelt": 0.78, "yTop": 0.95, "wBot": 0.54, "wBelt": 0.62, "wTop": 0.42},
        {"z": -1.30, "yBot": 0.22, "yBelt": 0.88, "yTop": 1.18, "wBot": 0.74, "wBelt": 0.82, "wTop": 0.54},
        {"z": -0.60, "yBot": 0.21, "yBelt": 0.93, "yTop": 1.32, "wBot": 0.78, "wBelt": 0.84, "wTop": 0.54},
        {"z":  0.05, "yBot": 0.21, "yBelt": 0.92, "yTop": 1.30, "wBot": 0.77, "wBelt": 0.83, "wTop": 0.52},
        {"z":  0.72, "yBot": 0.21, "yBelt": 0.86, "yTop": 1.10, "wBot": 0.76, "wBelt": 0.82, "wTop": 0.54},
        {"z":  1.35, "yBot": 0.23, "yBelt": 0.78, "yTop": 0.88, "wBot": 0.74, "wBelt": 0.81, "wTop": 0.58},
        {"z":  1.85, "yBot": 0.32, "yBelt": 0.64, "yTop": 0.70, "wBot": 0.60, "wBelt": 0.68, "wTop": 0.48},
        {"z":  2.15, "yBot": 0.44, "yBelt": 0.52, "yTop": 0.55, "wBot": 0.34, "wBelt": 0.40, "wTop": 0.26},
    ]
    build_lofted_shell_obj("Body_Shell", stations, paint, body, longitudinal_rings=22, ring_pts=25, front_axle_z=1.18, rear_axle_z=-1.18, arch_r=0.40, fender_flare=0.04, carve_front=True, carve_rear=False, door_scallop=0.02, subsurf_levels=2)

    canopy = [
        {"z": -1.15, "yBot": 0.88, "yBelt": 0.98, "yTop": 1.19, "wBot": 0.66, "wBelt": 0.63, "wTop": 0.44},
        {"z": -0.35, "yBot": 0.92, "yBelt": 1.08, "yTop": 1.34, "wBot": 0.72, "wBelt": 0.68, "wTop": 0.46},
        {"z":  0.58, "yBot": 0.87, "yBelt": 0.98, "yTop": 1.15, "wBot": 0.69, "wBelt": 0.66, "wTop": 0.48},
        {"z":  1.15, "yBot": 0.82, "yBelt": 0.88, "yTop": 0.95, "wBot": 0.62, "wBelt": 0.60, "wTop": 0.48},
    ]
    build_lofted_shell_obj("Body_Glass", canopy, mats["glass"], body, longitudinal_rings=14, ring_pts=17, fender_flare=0.0, carve_front=False, carve_rear=False, door_scallop=0.0, subsurf_levels=2)

    for s in (-1.0, 1.0):
        build_curve_tube(
            f"HL_CLED_{int(s)}",
            [(s * 0.42, 0.68, 1.94), (s * 0.64, 0.63, 1.78), (s * 0.60, 0.56, 1.80), (s * 0.44, 0.59, 1.96)],
            0.012, mats["headlight_led"], body,
        )
    build_curve_tube("BrakeLight_Bar", [(-0.26, 0.64, -2.26), (0.0, 0.65, -2.33), (0.26, 0.64, -2.26)], 0.022, mats["brake_light"], body)
    build_curve_tube("ERS_Bar", [(-0.20, 0.56, -2.28), (0.0, 0.56, -2.33), (0.20, 0.56, -2.28)], 0.020, mats["ers_cyan"], body)

    add_wheels_articulated(
        root, 0.34, 0.22, 0.82, 1.18, -1.18,
        {"spoke_count": 5, "spoke_w": 0.044, "rim_mat": mats["silver"], "hub_r": 0.085, "has_brake_disc": True, "caliper_mat": mats["orange_trim"]},
        {"spoke_count": 5, "spoke_w": 0.04, "rim_mat": mats["carbon"], "hub_r": 0.09, "is_aero_disc": True, "has_brake_disc": False},
        mats,
    )
    return export_glb_and_count("aero28")


def build_hand51() -> dict[str, Any]:
    clear_scene()
    mats = build_shared_materials()
    paint = make_pbr_paint_mat("Mat_Hand51_Paint", TEX_DIR / "hand51_albedo.png", TEX_DIR / "hand51_roughness.png", metallic=0.10, coat_weight=1.0, coat_roughness=0.04)
    root = bpy.data.objects.new("Vehicle_Root", None)
    body = bpy.data.objects.new("Body_Root", None)
    bpy.context.collection.objects.link(root)
    bpy.context.collection.objects.link(body)
    body.parent = root

    stations = [
        {"z": -1.86, "yBot": 0.28, "yBelt": 0.68, "yTop": 0.82, "wBot": 0.54, "wBelt": 0.64, "wTop": 0.44},
        {"z": -1.48, "yBot": 0.22, "yBelt": 0.88, "yTop": 1.18, "wBot": 0.72, "wBelt": 0.80, "wTop": 0.54},
        {"z": -0.92, "yBot": 0.21, "yBelt": 0.98, "yTop": 1.44, "wBot": 0.77, "wBelt": 0.83, "wTop": 0.54},
        {"z": -0.28, "yBot": 0.21, "yBelt": 1.00, "yTop": 1.50, "wBot": 0.78, "wBelt": 0.83, "wTop": 0.53},
        {"z":  0.34, "yBot": 0.21, "yBelt": 0.96, "yTop": 1.38, "wBot": 0.76, "wBelt": 0.81, "wTop": 0.54},
        {"z":  0.95, "yBot": 0.21, "yBelt": 0.86, "yTop": 1.08, "wBot": 0.75, "wBelt": 0.81, "wTop": 0.58},
        {"z":  1.48, "yBot": 0.22, "yBelt": 0.74, "yTop": 0.84, "wBot": 0.70, "wBelt": 0.76, "wTop": 0.54},
        {"z":  1.88, "yBot": 0.25, "yBelt": 0.56, "yTop": 0.62, "wBot": 0.54, "wBelt": 0.60, "wTop": 0.42},
    ]
    build_lofted_shell_obj("Body_Shell", stations, paint, body, longitudinal_rings=22, ring_pts=25, front_axle_z=1.12, rear_axle_z=-1.08, arch_r=0.40, fender_flare=0.032, carve_front=True, carve_rear=False, door_scallop=0.015, subsurf_levels=2)

    canopy = [
        {"z": -0.96, "yBot": 0.96, "yBelt": 1.12, "yTop": 1.45, "wBot": 0.72, "wBelt": 0.68, "wTop": 0.47},
        {"z": -0.25, "yBot": 0.98, "yBelt": 1.20, "yTop": 1.52, "wBot": 0.75, "wBelt": 0.70, "wTop": 0.47},
        {"z":  0.42, "yBot": 0.94, "yBelt": 1.10, "yTop": 1.35, "wBot": 0.72, "wBelt": 0.68, "wTop": 0.48},
        {"z":  1.06, "yBot": 0.84, "yBelt": 0.92, "yTop": 1.04, "wBot": 0.66, "wBelt": 0.64, "wTop": 0.50},
    ]
    build_lofted_shell_obj("Body_Glass", canopy, mats["glass"], body, longitudinal_rings=14, ring_pts=17, fender_flare=0.0, carve_front=False, carve_rear=False, door_scallop=0.0, subsurf_levels=2)

    build_curve_tube("Wiper", [(-0.22, 0.94, 1.14), (0.04, 0.96, 1.16), (0.28, 0.98, 1.12)], 0.011, mats["carbon"], body)
    for s in (-1.0, 1.0):
        build_curve_tube(f"HL_LED_{int(s)}", [(s * 0.36, 0.56, 1.88), (s * 0.56, 0.54, 1.76)], 0.024, mats["headlight_led"], body)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.06, location=to_bl(s * 0.88, 1.04, 0.62))
        mp = bpy.context.active_object
        mp.scale = (1.2, 0.9, 0.7)
        bpy.ops.object.transform_apply(scale=True)
        mp.data.materials.append(mats["carbon"])
        mp.parent = body
        set_smooth(mp)

    build_curve_tube("BrakeLight_Bar", [(-0.44, 0.74, -1.89), (0.0, 0.75, -1.94), (0.44, 0.74, -1.89)], 0.024, mats["brake_light"], body)
    build_curve_tube("ERS_Bar", [(-0.32, 0.42, -1.89), (0.0, 0.42, -1.93), (0.32, 0.42, -1.89)], 0.020, mats["ers_cyan"], body)

    black_wheel = {"spoke_count": 5, "spoke_w": 0.036, "rim_mat": mats["black_rim"], "hub_r": 0.08, "has_brake_disc": True, "caliper_mat": mats["red_kill"]}
    add_wheels_articulated(root, 0.34, 0.22, 0.82, 1.12, -1.08, black_wheel, {**black_wheel, "has_brake_disc": False}, mats)
    return export_glb_and_count("hand51")


def build_navy_gt() -> dict[str, Any]:
    clear_scene()
    mats = build_shared_materials()
    paint = make_pbr_paint_mat("Mat_NavyGT_Paint", TEX_DIR / "navy_gt_albedo.png", TEX_DIR / "navy_gt_roughness.png", metallic=0.45, coat_weight=1.0, coat_roughness=0.025)
    root = bpy.data.objects.new("Vehicle_Root", None)
    body = bpy.data.objects.new("Body_Root", None)
    bpy.context.collection.objects.link(root)
    bpy.context.collection.objects.link(body)
    body.parent = root

    stations = [
        {"z": -2.02, "yBot": 0.30, "yBelt": 0.68, "yTop": 0.80, "wBot": 0.52, "wBelt": 0.62, "wTop": 0.42},
        {"z": -1.52, "yBot": 0.22, "yBelt": 0.88, "yTop": 1.14, "wBot": 0.72, "wBelt": 0.80, "wTop": 0.53},
        {"z": -0.82, "yBot": 0.21, "yBelt": 0.96, "yTop": 1.38, "wBot": 0.78, "wBelt": 0.84, "wTop": 0.54},
        {"z": -0.18, "yBot": 0.21, "yBelt": 0.97, "yTop": 1.42, "wBot": 0.79, "wBelt": 0.84, "wTop": 0.53},
        {"z":  0.46, "yBot": 0.21, "yBelt": 0.92, "yTop": 1.24, "wBot": 0.77, "wBelt": 0.82, "wTop": 0.54},
        {"z":  1.12, "yBot": 0.21, "yBelt": 0.82, "yTop": 0.95, "wBot": 0.76, "wBelt": 0.82, "wTop": 0.58},
        {"z":  1.66, "yBot": 0.23, "yBelt": 0.66, "yTop": 0.74, "wBot": 0.68, "wBelt": 0.74, "wTop": 0.52},
        {"z":  2.02, "yBot": 0.27, "yBelt": 0.48, "yTop": 0.52, "wBot": 0.46, "wBelt": 0.52, "wTop": 0.34},
    ]
    build_lofted_shell_obj("Body_Shell", stations, paint, body, longitudinal_rings=22, ring_pts=25, front_axle_z=1.20, rear_axle_z=-1.14, arch_r=0.40, fender_flare=0.04, carve_front=True, carve_rear=False, door_scallop=0.02, subsurf_levels=2)

    canopy = [
        {"z": -1.10, "yBot": 0.92, "yBelt": 1.06, "yTop": 1.33, "wBot": 0.72, "wBelt": 0.68, "wTop": 0.46},
        {"z": -0.22, "yBot": 0.95, "yBelt": 1.15, "yTop": 1.44, "wBot": 0.75, "wBelt": 0.70, "wTop": 0.46},
        {"z":  0.52, "yBot": 0.90, "yBelt": 1.04, "yTop": 1.23, "wBot": 0.72, "wBelt": 0.68, "wTop": 0.48},
        {"z":  1.04, "yBot": 0.82, "yBelt": 0.90, "yTop": 0.99, "wBot": 0.66, "wBelt": 0.63, "wTop": 0.50},
    ]
    build_lofted_shell_obj("Body_Glass", canopy, mats["glass"], body, longitudinal_rings=14, ring_pts=17, fender_flare=0.0, carve_front=False, carve_rear=False, door_scallop=0.0, subsurf_levels=2)

    for s in (-1.0, 1.0):
        build_curve_tube(f"HL_LED_{int(s)}", [(s * 0.38, 0.54, 1.96), (s * 0.58, 0.52, 1.84)], 0.022, mats["headlight_led"], body)

    build_curve_tube("BrakeLight_Bar", [(-0.46, 0.72, -2.02), (0.0, 0.73, -2.09), (0.46, 0.72, -2.02)], 0.024, mats["brake_light"], body)
    build_curve_tube("ERS_Bar", [(-0.34, 0.42, -2.02), (0.0, 0.42, -2.08), (0.34, 0.42, -2.02)], 0.020, mats["ers_cyan"], body)

    aero = {"spoke_count": 6, "spoke_w": 0.04, "rim_mat": mats["carbon"], "hub_r": 0.09, "is_aero_disc": True, "has_brake_disc": False}
    add_wheels_articulated(root, 0.34, 0.22, 0.82, 1.20, -1.14, aero, aero, mats)
    return export_glb_and_count("navy_gt")


def build_red46() -> dict[str, Any]:
    clear_scene()
    mats = build_shared_materials()
    paint = make_pbr_paint_mat("Mat_Red46_Paint", TEX_DIR / "red46_albedo.png", TEX_DIR / "red46_roughness.png", metallic=0.22, coat_weight=0.9, coat_roughness=0.05)
    root = bpy.data.objects.new("Vehicle_Root", None)
    body = bpy.data.objects.new("Body_Root", None)
    bpy.context.collection.objects.link(root)
    bpy.context.collection.objects.link(body)
    body.parent = root

    stations = [
        {"z": -2.02, "yBot": 0.26, "yBelt": 0.72, "yTop": 0.96, "wBot": 0.66, "wBelt": 0.74, "wTop": 0.52},
        {"z": -1.48, "yBot": 0.22, "yBelt": 0.88, "yTop": 1.28, "wBot": 0.78, "wBelt": 0.85, "wTop": 0.58},
        {"z": -0.78, "yBot": 0.21, "yBelt": 0.94, "yTop": 1.44, "wBot": 0.82, "wBelt": 0.87, "wTop": 0.56},
        {"z": -0.08, "yBot": 0.21, "yBelt": 0.94, "yTop": 1.44, "wBot": 0.82, "wBelt": 0.87, "wTop": 0.56},
        {"z":  0.58, "yBot": 0.21, "yBelt": 0.88, "yTop": 1.18, "wBot": 0.80, "wBelt": 0.86, "wTop": 0.60},
        {"z":  1.22, "yBot": 0.21, "yBelt": 0.78, "yTop": 0.86, "wBot": 0.78, "wBelt": 0.84, "wTop": 0.64},
        {"z":  1.76, "yBot": 0.22, "yBelt": 0.64, "yTop": 0.70, "wBot": 0.72, "wBelt": 0.78, "wTop": 0.58},
        {"z":  2.06, "yBot": 0.25, "yBelt": 0.50, "yTop": 0.54, "wBot": 0.56, "wBelt": 0.62, "wTop": 0.44},
    ]
    build_lofted_shell_obj("Body_Shell", stations, paint, body, longitudinal_rings=22, ring_pts=25, front_axle_z=1.24, rear_axle_z=-1.16, arch_r=0.41, fender_flare=0.045, carve_front=True, carve_rear=True, door_scallop=0.015, subsurf_levels=2)

    canopy = [
        {"z": -1.18, "yBot": 0.90, "yBelt": 1.06, "yTop": 1.37, "wBot": 0.76, "wBelt": 0.72, "wTop": 0.50},
        {"z": -0.25, "yBot": 0.94, "yBelt": 1.15, "yTop": 1.46, "wBot": 0.78, "wBelt": 0.74, "wTop": 0.50},
        {"z":  0.52, "yBot": 0.88, "yBelt": 1.02, "yTop": 1.23, "wBot": 0.76, "wBelt": 0.72, "wTop": 0.52},
        {"z":  1.14, "yBot": 0.78, "yBelt": 0.84, "yTop": 0.91, "wBot": 0.70, "wBelt": 0.68, "wTop": 0.56},
    ]
    build_lofted_shell_obj("Body_Glass", canopy, mats["glass"], body, longitudinal_rings=14, ring_pts=17, fender_flare=0.0, carve_front=False, carve_rear=False, door_scallop=0.0, subsurf_levels=2)

    build_curve_tube("Wiper", [(-0.22, 0.88, 1.16), (0.05, 0.89, 1.18), (0.30, 0.90, 1.15)], 0.011, mats["carbon"], body)
    for s in (-1.0, 1.0):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=to_bl(s * 0.44, 0.50, 2.04), rotation=(0, 0, -s * 0.24))
        hl = bpy.context.active_object
        hl.scale = (0.20, 0.04, 0.08)
        bpy.ops.object.transform_apply(scale=True)
        hl.data.materials.append(mats["headlight_led"])
        hl.parent = body

    build_curve_tube("BrakeLight_Bar", [(-0.54, 0.76, -2.02), (0.0, 0.77, -2.09), (0.54, 0.76, -2.02)], 0.026, mats["brake_light"], body)
    build_curve_tube("ERS_Bar", [(-0.38, 0.40, -2.02), (0.0, 0.40, -2.08), (0.38, 0.40, -2.02)], 0.022, mats["ers_cyan"], body)

    silver5 = {"spoke_count": 5, "spoke_w": 0.048, "rim_mat": mats["silver"], "hub_r": 0.085, "has_brake_disc": True, "caliper_mat": mats["red_kill"]}
    add_wheels_articulated(root, 0.345, 0.235, 0.86, 1.24, -1.16, silver5, {**silver5, "has_brake_disc": False}, mats)
    return export_glb_and_count("red46")


def main() -> None:
    stats = [
        build_ksu20(),
        build_aero28(),
        build_hand51(),
        build_navy_gt(),
        build_red46(),
    ]
    manifest_path = OUT_DIR / "models_manifest.json"
    manifest_path.write_text(json.dumps(stats, indent=2), encoding="utf-8")
    print(f"[DONE] All 5 Blender 5.3 Catmull-Clark .glb models written to {OUT_DIR}")


if __name__ == "__main__":
    main()
