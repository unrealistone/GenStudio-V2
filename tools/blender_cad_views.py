#!/usr/bin/env python3
"""Product-agnostic headless Blender multi-view CAD inspection renderer.

Renders 6 studio engineering views (+Z Front, -Z Back, +X Side, Iso Front 3/4,
Iso Back 3/4, and Cross-Section) plus optional custom detail macro views from
high-resolution preview STL meshes exported from a verified STEP B-Rep model.
Does NOT modify CAD geometry.
"""
import json
import os
import sys
import bpy
from mathutils import Vector


def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    if len(argv) < 3:
        raise SystemExit(
            "Usage: blender -b --factory-startup -P blender_cad_views.py -- "
            "<full.stl> <section.stl> <out_dir> [macros.json]"
        )
    full_stl = argv[0]
    section_stl = argv[1]
    out_dir = os.path.abspath(argv[2])
    macros_json = os.path.abspath(argv[3]) if len(argv) >= 4 and argv[3] else None
    return full_stl, section_stl, out_dir, macros_json


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_stl_mesh(filepath, name):
    if hasattr(bpy.ops.wm, "stl_import"):
        bpy.ops.wm.stl_import(filepath=filepath)
    else:
        bpy.ops.import_mesh.stl(filepath=filepath)
    objs = [o for o in bpy.context.selected_objects if o.type == "MESH"]
    if not objs:
        raise RuntimeError(f"No mesh imported from {filepath}")
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = name
    for poly in obj.data.polygons:
        poly.use_smooth = False
    return obj


def make_cad_material(name, base_color=(0.72, 0.74, 0.78, 1.0), metallic=0.12, roughness=0.36, ao_dist=2.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 16
    ao.inputs["Distance"].default_value = max(0.2, float(ao_dist))
    ao.inputs["Color"].default_value = base_color

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 0.55
    mix.inputs["A"].default_value = base_color

    nt.links.new(ao.outputs["AO"], mix.inputs["B"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def setup_render(scene):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for dev_type in ("OPTIX", "CUDA", "METAL", "HIP"):
            try:
                prefs.compute_device_type = dev_type
                prefs.get_devices()
                gpus = [d for d in prefs.devices if d.type == dev_type]
                if gpus:
                    for d in prefs.devices:
                        d.use = d.type == dev_type
                    scene.cycles.device = "GPU"
                    break
            except Exception:
                continue
    except Exception:
        scene.cycles.device = "CPU"

    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 800
    scene.render.resolution_y = 800
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass

    world = bpy.data.worlds.new("CADStudio")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.12, 0.13, 0.15, 1.0)
        bg.inputs["Strength"].default_value = 0.55
    scene.world = world


def add_area_light(scene, name, loc, target, energy, size):
    ld = bpy.data.lights.new(name=name, type="AREA")
    ld.energy = energy
    ld.size = size
    lo = bpy.data.objects.new(name=name, object_data=ld)
    scene.collection.objects.link(lo)
    lo.location = loc
    direction = Vector(target) - Vector(loc)
    lo.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return lo


def aim_camera(cam_obj, loc, target):
    cam_obj.location = loc
    direction = Vector(target) - Vector(loc)
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def render_views():
    full_stl, section_stl, out_dir, macros_json = parse_args()
    os.makedirs(out_dir, exist_ok=True)

    clear_scene()
    scene = bpy.context.scene
    setup_render(scene)

    full_obj = import_stl_mesh(full_stl, "PartFull")
    corners = [full_obj.matrix_world @ Vector(c) for c in full_obj.bound_box]
    xs = [c.x for c in corners]
    ys = [c.y for c in corners]
    zs = [c.z for c in corners]
    center = Vector(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, (min(zs) + max(zs)) / 2))
    size = Vector((max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)))
    max_dim = max(size.x, size.y, size.z, 1.0)
    dist = max_dim * 3.5

    mat_main = make_cad_material(
        "CAD_Grey",
        (0.72, 0.74, 0.78, 1.0),
        metallic=0.12,
        roughness=0.35,
        ao_dist=max_dim * 0.15,
    )
    full_obj.data.materials.append(mat_main)

    # Studio 4-point lighting physically scaled by inverse-square law (1 STL unit = 1 m in Blender)
    energy_base = (max_dim ** 2) * 180.0
    add_area_light(
        scene,
        "KeyFront",
        center + Vector((max_dim * 1.8, max_dim * 1.4, max_dim * 2.5)),
        center,
        energy=energy_base * 1.1,
        size=max_dim * 1.5,
    )
    add_area_light(
        scene,
        "FillFront",
        center + Vector((-max_dim * 2.0, -max_dim * 1.0, max_dim * 1.8)),
        center,
        energy=energy_base * 0.55,
        size=max_dim * 2.0,
    )
    add_area_light(
        scene,
        "RimBack",
        center + Vector((0.0, max_dim * 2.2, -max_dim * 2.2)),
        center,
        energy=energy_base * 0.85,
        size=max_dim * 1.8,
    )
    add_area_light(
        scene,
        "KeyBack",
        center + Vector((-max_dim * 1.5, max_dim * 1.5, -max_dim * 2.5)),
        center,
        energy=energy_base * 0.95,
        size=max_dim * 1.5,
    )

    cam_data = bpy.data.cameras.new("CADCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = max_dim * 1.22
    cam_data.clip_start = max(0.001, max_dim * 0.001)
    cam_data.clip_end = max_dim * 50.0
    cam_obj = bpy.data.objects.new("CADCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    views = [
        ("01_front_pos_z", center + Vector((0, 0, dist)), max_dim * 1.22),
        ("02_back_neg_z", center + Vector((0, 0, -dist)), max_dim * 1.22),
        ("03_side_pos_x", center + Vector((dist, 0, 0)), max_dim * 1.22),
        ("04_iso_front", center + Vector((dist * 0.58, dist * 0.35, dist * 0.72)), max_dim * 1.28),
        ("05_iso_back", center + Vector((-dist * 0.58, dist * 0.35, -dist * 0.72)), max_dim * 1.28),
    ]

    for name, loc, ortho_scale in views:
        cam_data.ortho_scale = ortho_scale
        aim_camera(cam_obj, loc, center)
        scene.render.filepath = os.path.join(out_dir, f"{name}.png")
        bpy.ops.render.render(write_still=True)

    # Optional user-specified detail macro views
    if macros_json and os.path.isfile(macros_json):
        with open(macros_json, "r", encoding="utf-8") as f:
            macros = json.load(f)
        if isinstance(macros, dict):
            macros = macros.get("macros", [])
        for idx, item in enumerate(macros):
            m_name = str(item.get("name", f"macro_{idx + 1}")).strip()
            offset = item.get("target_offset", [0.0, 0.0, 0.0])
            cam_dir = item.get("camera_dir", [0.25, -0.30, 0.85])
            scale_ratio = float(item.get("ortho_scale_ratio", 0.55))
            target = center + Vector((float(offset[0]), float(offset[1]), float(offset[2])))
            v_dir = Vector((float(cam_dir[0]), float(cam_dir[1]), float(cam_dir[2])))
            if v_dir.length < 1e-6:
                v_dir = Vector((0.0, 0.0, 1.0))
            v_dir.normalize()
            cam_data.ortho_scale = max_dim * scale_ratio
            aim_camera(cam_obj, target + v_dir * dist, target)
            scene.render.filepath = os.path.join(out_dir, f"macro_{m_name}.png")
            bpy.ops.render.render(write_still=True)

    # Cross-section view
    if section_stl and os.path.exists(section_stl):
        full_obj.hide_render = True
        sec_obj = import_stl_mesh(section_stl, "PartSection")
        mat_sec = make_cad_material(
            "CAD_Section",
            (0.78, 0.65, 0.50, 1.0),
            metallic=0.10,
            roughness=0.35,
            ao_dist=max_dim * 0.15,
        )
        sec_obj.data.materials.append(mat_sec)
        cam_data.ortho_scale = max_dim * 1.25
        aim_camera(cam_obj, center + Vector((dist * 0.82, dist * 0.28, dist * 0.50)), center)
        scene.render.filepath = os.path.join(out_dir, "06_cross_section.png")
        bpy.ops.render.render(write_still=True)

    print("BLENDER_CAD_VIEWS_OK")


if __name__ == "__main__":
    render_views()
