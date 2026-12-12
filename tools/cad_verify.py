#!/usr/bin/env python3
"""Product-agnostic STEP B-Rep verification + multi-view inspection sheet generator.

Verifies an exported .step file by round-trip re-import via OpenCASCADE (build123d),
validates topology and dimensions against evidence.json, renders 6 engineering views
(+ optional custom detail macros) via headless Blender CLI, and stitches a labeled
3x2 inspection contact sheet (cad_sheet.png).
"""
import argparse
import glob
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import build123d as b3d
from PIL import Image, ImageDraw, ImageFont

SCRIPT_DIR = Path(__file__).resolve().parent
BLENDER_SCRIPT = SCRIPT_DIR / "blender_cad_views.py"


def find_blender(explicit_path: str | None = None) -> str | None:
    if explicit_path:
        return explicit_path if os.path.isfile(explicit_path) else None
    env_bin = os.environ.get("BLENDER_BIN")
    if env_bin and os.path.isfile(env_bin):
        return env_bin
    on_path = shutil.which("blender")
    if on_path:
        return on_path
    if os.name == "nt":
        candidates = sorted(
            glob.glob(r"C:\Program Files\Blender Foundation\Blender *\blender.exe"),
            reverse=True,
        )
        for c in candidates:
            if os.path.isfile(c):
                return c
    mac_bin = "/Applications/Blender.app/Contents/MacOS/Blender"
    if os.path.isfile(mac_bin):
        return mac_bin
    return None


def load_font(size: int):
    for name in ("arial.ttf", "DejaVuSans.ttf", "segoeui.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except Exception:
            pass
    return ImageFont.load_default()


def stitch_sheet(views_dir: Path, out_sheet: Path, summary_text: str):
    ordered = [
        ("01_front_pos_z.png", "1. FRONT (+Z)"),
        ("02_back_neg_z.png", "2. BACK (-Z)"),
        ("03_side_pos_x.png", "3. SIDE (+X)"),
        ("04_iso_front.png", "4. ISO FRONT 3/4"),
        ("05_iso_back.png", "5. ISO BACK 3/4"),
        ("06_cross_section.png", "6. CROSS-SECTION"),
    ]
    tile_w, tile_h = 800, 800
    header_h = 72
    label_h = 36
    cols, rows = 3, 2
    canvas = Image.new("RGB", (cols * tile_w, header_h + rows * (tile_h + label_h)), (24, 26, 30))
    draw = ImageDraw.Draw(canvas)
    font_hdr = load_font(24)
    font_lbl = load_font(22)

    draw.rectangle([0, 0, canvas.width, header_h], fill=(16, 18, 22))
    draw.text((24, 22), summary_text, fill=(235, 240, 248), font=font_hdr)

    for idx, (fname, title) in enumerate(ordered):
        r, c = divmod(idx, cols)
        x0 = c * tile_w
        y0 = header_h + r * (tile_h + label_h)
        draw.rectangle([x0, y0, x0 + tile_w, y0 + label_h], fill=(34, 38, 44))
        draw.text((x0 + 16, y0 + 6), title, fill=(220, 226, 234), font=font_lbl)
        img_path = views_dir / fname
        if img_path.exists():
            im = Image.open(img_path).convert("RGB").resize((tile_w, tile_h))
            canvas.paste(im, (x0, y0 + label_h))
        else:
            draw.text((x0 + 40, y0 + label_h + 40), f"Missing: {fname}", fill=(240, 100, 100), font=font_lbl)

    canvas.save(out_sheet)


def make_section_cut_box(bbox, axis: str):
    size = bbox.size
    cx = (bbox.min.X + bbox.max.X) / 2.0
    cy = (bbox.min.Y + bbox.max.Y) / 2.0
    cz = (bbox.min.Z + bbox.max.Z) / 2.0
    pad = max(size.X, size.Y, size.Z, 1.0) * 0.5 + 10.0
    ax = axis.upper()
    if ax == "Y":
        return b3d.Pos(cx, cy + size.Y, cz) * b3d.Box(size.X + pad, size.Y * 2.0, size.Z + pad)
    if ax == "Z":
        return b3d.Pos(cx, cy, cz + size.Z) * b3d.Box(size.X + pad, size.Y + pad, size.Z * 2.0)
    return b3d.Pos(cx + size.X, cy, cz) * b3d.Box(size.X * 2.0, size.Y + pad, size.Z + pad)


def parse_evidence_checks(ev: dict, bbox_mm: dict) -> list[dict]:
    checks = []
    # Schema A: {"verification_targets": {"X": {"target_mm": ..., "tolerance_mm": ..., "name": ...}}}
    targets = ev.get("verification_targets")
    if isinstance(targets, dict):
        for axis_key, cfg in targets.items():
            ax = str(axis_key).upper()
            if ax not in bbox_mm:
                continue
            actual = bbox_mm[ax]
            target = float(cfg["target_mm"])
            tol = float(cfg["tolerance_mm"])
            err = round(actual - target, 4)
            checks.append(
                {
                    "name": cfg.get("name", ax),
                    "axis": ax,
                    "target_mm": target,
                    "actual_mm": actual,
                    "error_mm": err,
                    "tolerance_mm": tol,
                    "passed": abs(err) <= tol,
                }
            )
    # Schema B: {"checks": [{"axis": "X", "target_mm": ..., "tolerance_mm": ..., "name": ...}]}
    raw_list = ev.get("checks")
    if isinstance(raw_list, list) and not checks:
        for cfg in raw_list:
            ax = str(cfg.get("axis", "")).upper()
            if ax not in bbox_mm:
                continue
            actual = bbox_mm[ax]
            target = float(cfg["target_mm"])
            tol = float(cfg["tolerance_mm"])
            err = round(actual - target, 4)
            checks.append(
                {
                    "name": cfg.get("name", ax),
                    "axis": ax,
                    "target_mm": target,
                    "actual_mm": actual,
                    "error_mm": err,
                    "tolerance_mm": tol,
                    "passed": abs(err) <= tol,
                }
            )
    return checks


def verify_step(
    step_path: Path,
    evidence_path: Path | None,
    out_dir: Path,
    scratch_dir: Path | None,
    macros_path: Path | None = None,
    blender_path: str | None = None,
    section_axis: str = "X",
    expected_solids: int | None = None,
    expected_shells: int | None = None,
    no_render: bool = False,
):
    if not step_path.exists():
        raise FileNotFoundError(f"STEP not found: {step_path}")

    shape = b3d.import_step(str(step_path))
    solids = shape.solids()
    shells = shape.shells()
    faces = shape.faces()
    edges = shape.edges()
    bbox = shape.bounding_box()
    size = bbox.size
    max_dim = max(float(size.X), float(size.Y), float(size.Z), 1.0)

    solids_info = []
    all_valid = bool(shape.is_valid)
    for i, s in enumerate(solids):
        sb = s.bounding_box()
        sv = bool(s.is_valid)
        if not sv:
            all_valid = False
        solids_info.append(
            {
                "index": i,
                "label": getattr(s, "label", "") or f"solid_{i}",
                "is_valid": sv,
                "volume_mm3": round(float(s.volume), 4),
                "bbox_mm": [
                    round(float(sb.size.X), 4),
                    round(float(sb.size.Y), 4),
                    round(float(sb.size.Z), 4),
                ],
            }
        )

    bbox_mm = {
        "X": round(float(size.X), 4),
        "Y": round(float(size.Y), 4),
        "Z": round(float(size.Z), 4),
    }

    report = {
        "step_file": str(step_path),
        "file_size_bytes": step_path.stat().st_size,
        "brep_valid": all_valid,
        "solid_count": len(solids),
        "shell_count": len(shells),
        "face_count": len(faces),
        "edge_count": len(edges),
        "total_volume_mm3": round(float(shape.volume), 4),
        "bbox_mm": bbox_mm,
        "bbox_min_mm": [round(float(bbox.min.X), 4), round(float(bbox.min.Y), 4), round(float(bbox.min.Z), 4)],
        "bbox_max_mm": [round(float(bbox.max.X), 4), round(float(bbox.max.Y), 4), round(float(bbox.max.Z), 4)],
        "solids": solids_info,
        "checks": [],
    }

    if evidence_path and evidence_path.exists():
        ev = json.loads(evidence_path.read_text(encoding="utf-8"))
        report["checks"] = parse_evidence_checks(ev, bbox_mm)

    topology_ok = report["brep_valid"] and report["solid_count"] >= 1
    if expected_solids is not None:
        report["expected_solids"] = expected_solids
        topology_ok = topology_ok and (report["solid_count"] == expected_solids)
    if expected_shells is not None:
        report["expected_shells"] = expected_shells
        topology_ok = topology_ok and (report["shell_count"] == expected_shells)

    report["all_checks_passed"] = topology_ok and all(c["passed"] for c in report["checks"])
    out_dir.mkdir(parents=True, exist_ok=True)

    blender_exe = None if no_render else find_blender(blender_path)
    if no_render:
        report["blender_render"] = "skipped_by_flag"
    elif not blender_exe:
        report["blender_render"] = "skipped_blender_not_found"
    else:
        temp_ctx = None
        if scratch_dir is None:
            temp_ctx = tempfile.TemporaryDirectory(prefix="genstudio_cad_verify_")
            work_dir = Path(temp_ctx.name)
        else:
            work_dir = scratch_dir
            work_dir.mkdir(parents=True, exist_ok=True)

        # Auto-scale STL preview tessellation to part dimensions
        lin_tol = max(0.003, min(0.05, max_dim * 0.0004))
        orig_cwd = os.getcwd()
        try:
            # Use relative STL filenames inside work_dir to avoid Windows non-ASCII C++ importer bugs
            os.chdir(str(work_dir))
            full_stl = "full_preview.stl"
            sec_stl = "section_preview.stl"
            b3d.export_stl(shape, full_stl, tolerance=lin_tol, angular_tolerance=0.05)

            cut_box = make_section_cut_box(bbox, section_axis)
            try:
                sec_shape = shape - cut_box
                b3d.export_stl(sec_shape, sec_stl, tolerance=lin_tol, angular_tolerance=0.05)
            except Exception as exc:
                report["section_warning"] = str(exc)

            views_rel = Path("views")
            views_rel.mkdir(parents=True, exist_ok=True)
            cmd = [
                blender_exe,
                "--background",
                "--factory-startup",
                "--python",
                str(BLENDER_SCRIPT),
                "--",
                full_stl,
                sec_stl,
                "views",
            ]
            if macros_path and macros_path.exists():
                cmd.append(str(macros_path.resolve()))
            res = subprocess.run(cmd, capture_output=True, text=True)
            if res.returncode != 0 or "BLENDER_CAD_VIEWS_OK" not in res.stdout:
                raise RuntimeError(
                    f"Blender render failed (code {res.returncode}):\n{res.stderr}\n{res.stdout[-500:]}"
                )
        finally:
            os.chdir(orig_cwd)

        views_dir = work_dir / "views"
        status_tag = "PASS" if report["all_checks_passed"] else "CHECK_FAIL"
        summary = (
            f"[{status_tag}] {step_path.name}  |  B-Rep Valid: {report['brep_valid']}  |  "
            f"Solids: {report['solid_count']} / Shells: {report['shell_count']}  |  "
            f"BBox (mm): X={bbox_mm['X']:.3f}  Y={bbox_mm['Y']:.3f}  Z={bbox_mm['Z']:.3f}  |  "
            f"Vol: {report['total_volume_mm3']:.1f} mm3"
        )
        out_sheet = out_dir / "cad_sheet.png"
        stitch_sheet(views_dir, out_sheet, summary)
        report["contact_sheet"] = str(out_sheet)
        report["blender_render"] = "ok"

        macro_files = []
        for m_png in sorted(views_dir.glob("macro_*.png")):
            dst = out_dir / m_png.name
            shutil.copy2(m_png, dst)
            macro_files.append(str(dst))
        if macro_files:
            report["macros"] = macro_files

        if temp_ctx is not None:
            temp_ctx.cleanup()

    out_json = out_dir / "verify_report.json"
    out_json.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return report


def main():
    p = argparse.ArgumentParser(description="Verify STEP B-Rep geometry and render multi-view CAD contact sheet.")
    p.add_argument("--step", required=True, help="Path to exported .step file.")
    p.add_argument("--evidence", default=None, help="Optional evidence.json with dimension verification targets.")
    p.add_argument("--out-dir", required=True, help="Output directory for verify_report.json and cad_sheet.png.")
    p.add_argument("--scratch-dir", default=None, help="Optional local SSD scratch directory for preview STLs.")
    p.add_argument("--macros", default=None, help="Optional JSON file defining custom macro inspection cameras.")
    p.add_argument("--blender", default=None, help="Optional explicit path to Blender executable.")
    p.add_argument("--section-axis", default="X", choices=["X", "Y", "Z", "x", "y", "z"], help="Axis for half cross-section.")
    p.add_argument("--expected-solids", type=int, default=None, help="Fail check if solid_count != expected.")
    p.add_argument("--expected-shells", type=int, default=None, help="Fail check if shell_count != expected.")
    p.add_argument("--no-render", action="store_true", help="Run B-Rep & dimension verification only without Blender.")
    args = p.parse_args()
    report = verify_step(
        step_path=Path(args.step),
        evidence_path=Path(args.evidence) if args.evidence else None,
        out_dir=Path(args.out_dir),
        scratch_dir=Path(args.scratch_dir) if args.scratch_dir else None,
        macros_path=Path(args.macros) if args.macros else None,
        blender_path=args.blender,
        section_axis=args.section_axis,
        expected_solids=args.expected_solids,
        expected_shells=args.expected_shells,
        no_render=args.no_render,
    )
    if not report["all_checks_passed"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
