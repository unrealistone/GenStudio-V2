#!/usr/bin/env python3
"""Export GenStudio edit plans to OpenTimelineIO (.otio), DaVinci Resolve FCPXML (.fcpxml), and CMX EDL (.edl).

Works 100% without NLE MCP servers or DaVinci Resolve Studio.
"""
import argparse
import json
import os
import urllib.parse
import xml.etree.ElementTree as ET


def sec_to_tc(sec: float, fps: int) -> str:
    frames_total = int(round(max(0.0, sec) * fps))
    ff = frames_total % fps
    secs_total = frames_total // fps
    ss = secs_total % 60
    mins_total = secs_total // 60
    mm = mins_total % 60
    hh = mins_total // 60
    return f"{hh:02d}:{mm:02d}:{ss:02d}:{ff:02d}"


def file_uri(path: str) -> str:
    abs_p = os.path.abspath(path).replace("\\", "/")
    if not abs_p.startswith("/"):
        abs_p = "/" + abs_p
    return "file://" + urllib.parse.quote(abs_p, safe="/:")


def export_otio(plan: dict, out_path: str) -> bool:
    try:
        import opentimelineio as otio
    except ImportError:
        return False

    fps = float(plan.get("fps", 30))
    tl = otio.schema.Timeline(name=plan.get("title", "GenStudio Timeline"))
    v_track = otio.schema.Track(name="V1", kind=otio.schema.TrackKind.Video)
    base_dir = os.path.dirname(os.path.abspath(plan.get("_plan_path", ".")))

    for idx, seg in enumerate(plan.get("segments", []), 1):
        src = seg.get("source") or plan.get("source", "")
        if src and not os.path.isabs(src):
            src = os.path.join(base_dir, src)
        st = float(seg["start"])
        en = float(seg["end"])
        dur = max(0.04, en - st)
        ref = otio.schema.ExternalReference(target_url=file_uri(src)) if src else otio.schema.MissingReference()
        clip = otio.schema.Clip(
            name=seg.get("name", f"Clip_{idx:02d}"),
            media_reference=ref,
            source_range=otio.opentime.TimeRange(
                start_time=otio.opentime.RationalTime(round(st * fps), fps),
                duration=otio.opentime.RationalTime(round(dur * fps), fps),
            ),
        )
        v_track.append(clip)

    tl.tracks.append(v_track)
    otio.adapters.write_to_file(tl, out_path)
    return True


def export_fcpxml(plan: dict, out_path: str) -> None:
    fps = int(plan.get("fps", 30))
    w = int(plan.get("width", 1920))
    h = int(plan.get("height", 1080))
    title = plan.get("title", "GenStudio Timeline")
    base_dir = os.path.dirname(os.path.abspath(plan.get("_plan_path", ".")))

    fcpxml = ET.Element("fcpxml", version="1.9")
    resources = ET.SubElement(fcpxml, "resources")
    ET.SubElement(resources, "format", id="r1", name=f"FFVideoFormat{h}p{fps}",
                  frameDuration=f"1/{fps}s", width=str(w), height=str(h))

    asset_ids = {}
    segs = plan.get("segments", [])
    total_frames = 0
    for seg in segs:
        src = seg.get("source") or plan.get("source", "")
        if src and not os.path.isabs(src):
            src = os.path.join(base_dir, src)
        if src not in asset_ids:
            aid = f"a{len(asset_ids) + 1}"
            asset_ids[src] = aid
            a_el = ET.SubElement(resources, "asset", id=aid, name=os.path.basename(src) or aid,
                                 format="r1", hasVideo="1", hasAudio="1")
            ET.SubElement(a_el, "media-rep", kind="original-media", src=file_uri(src))
        total_frames += max(1, int(round((float(seg["end"]) - float(seg["start"])) * fps)))

    lib = ET.SubElement(fcpxml, "library")
    evt = ET.SubElement(lib, "event", name="GenStudio")
    proj = ET.SubElement(evt, "project", name=title)
    seq = ET.SubElement(proj, "sequence", format="r1", duration=f"{total_frames}/{fps}s", tcStart="0s", tcFormat="NDF")
    spine = ET.SubElement(seq, "spine")

    offset_f = 0
    for idx, seg in enumerate(segs, 1):
        src = seg.get("source") or plan.get("source", "")
        if src and not os.path.isabs(src):
            src = os.path.join(base_dir, src)
        st_f = int(round(float(seg["start"]) * fps))
        dur_f = max(1, int(round((float(seg["end"]) - float(seg["start"])) * fps)))
        ET.SubElement(
            spine, "asset-clip",
            name=seg.get("name", f"Clip_{idx:02d}"),
            ref=asset_ids[src],
            offset=f"{offset_f}/{fps}s",
            start=f"{st_f}/{fps}s",
            duration=f"{dur_f}/{fps}s",
        )
        offset_f += dur_f

    tree = ET.ElementTree(fcpxml)
    ET.indent(tree, space="  ")
    with open(out_path, "wb") as f:
        f.write(b'<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n')
        tree.write(f, encoding="utf-8")


def export_edl(plan: dict, out_path: str) -> None:
    fps = int(plan.get("fps", 30))
    lines = [f"TITLE: {plan.get('title', 'GenStudio Timeline')}", "FCM: NON-DROP FRAME", ""]
    rec_cursor = 0.0
    for idx, seg in enumerate(plan.get("segments", []), 1):
        st = float(seg["start"])
        en = float(seg["end"])
        dur = max(0.04, en - st)
        src = os.path.basename(seg.get("source") or plan.get("source", "AX"))
        lines.append(
            f"{idx:03d}  AX       V     C        "
            f"{sec_to_tc(st, fps)} {sec_to_tc(en, fps)} "
            f"{sec_to_tc(rec_cursor, fps)} {sec_to_tc(rec_cursor + dur, fps)}"
        )
        lines.append(f"* FROM CLIP NAME: {seg.get('name', src)}")
        rec_cursor += dur
    with open(out_path, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")


def main() -> None:
    p = argparse.ArgumentParser(description="Export edit plan JSON to .otio, .fcpxml (Resolve Free), and .edl.")
    p.add_argument("plan_json", help="Path to edit plan JSON")
    p.add_argument("out_prefix", help="Output path prefix (without extension)")
    args = p.parse_args()

    with open(args.plan_json, "r", encoding="utf-8") as f:
        plan = json.load(f)
    plan["_plan_path"] = args.plan_json

    os.makedirs(os.path.dirname(os.path.abspath(args.out_prefix)), exist_ok=True)
    outputs = {}
    otio_path = args.out_prefix + ".otio"
    if export_otio(plan, otio_path):
        outputs["otio"] = otio_path
    fcpxml_path = args.out_prefix + ".fcpxml"
    export_fcpxml(plan, fcpxml_path)
    outputs["fcpxml"] = fcpxml_path
    edl_path = args.out_prefix + ".edl"
    export_edl(plan, edl_path)
    outputs["edl"] = edl_path
    print(json.dumps({"exported": outputs}, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
