#!/usr/bin/env python3
"""Broadcast-grade audio mixing, vocal polish, sidechain ducking, and 48kHz / -14 LUFS mastering.

Rules enforced technically:
  - Uses ONLY real audio inputs (voice, real music, real SFX files from Drive/project). Zero sine-wave SFX.
  - Optional Spotify Pedalboard CPU vocal chain (80Hz highpass, gentle compression, limiter).
  - Smooth music ducking under narration via FFmpeg sidechaincompress.
  - Two-pass EBU R128 loudnorm (-14 LUFS / -1.5 dBTP) ALWAYS followed by explicit aresample=48000 stereo
    to prevent the 96kHz AAC silent-playback bug.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile


def run(cmd: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, check=False)


def polish_voice_pedalboard(in_wav: str, out_wav: str) -> None:
    """Apply clean, natural studio vocal chain on CPU using Spotify Pedalboard."""
    from pedalboard import Compressor, Gain, HighpassFilter, Limiter, Pedalboard
    from pedalboard.io import AudioFile

    board = Pedalboard([
        HighpassFilter(cutoff_frequency_hz=80.0),
        Compressor(threshold_db=-20.0, ratio=2.6, attack_ms=10.0, release_ms=120.0),
        Gain(gain_db=1.5),
        Limiter(threshold_db=-1.5, release_ms=80.0),
    ])
    with AudioFile(in_wav) as f:
        audio = f.read(f.frames)
        sr = f.samplerate
    processed = board(audio, sr)
    with AudioFile(out_wav, "w", sr, processed.shape[0]) as out:
        out.write(processed)


def measure_loudnorm(path: str, target_i: float, target_tp: float, target_lra: float) -> dict:
    res = run([
        "ffmpeg", "-hide_banner", "-i", path,
        "-af", f"loudnorm=I={target_i}:TP={target_tp}:LRA={target_lra}:print_format=json",
        "-f", "null", "-",
    ])
    m = re.search(r"\{\s*\"input_i\"[\s\S]*?\}", res.stderr)
    if not m:
        raise RuntimeError(f"Could not parse loudnorm stats:\n{res.stderr[-600:]}")
    return json.loads(m.group(0))


def probe_audio(path: str) -> dict:
    res = run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", path])
    if res.returncode != 0:
        raise RuntimeError(f"ffprobe failed: {res.stderr}")
    info = json.loads(res.stdout)
    a = next((s for s in info.get("streams", []) if s.get("codec_type") == "audio"), {})
    return {
        "duration_sec": round(float(info.get("format", {}).get("duration") or 0.0), 3),
        "sample_rate": int(a.get("sample_rate") or 0),
        "channels": int(a.get("channels") or 0),
        "codec": a.get("codec_name"),
    }


def main() -> None:
    p = argparse.ArgumentParser(description="GenStudio broadcast audio mixer & 48kHz / -14 LUFS master.")
    p.add_argument("--voice", required=True, help="Primary narration/dialogue audio file")
    p.add_argument("--music", default="", help="Optional background music file (looped/trimmed to match)")
    p.add_argument("--music-db", type=float, default=-18.0, help="Base music level in dB before ducking (default -18)")
    p.add_argument("--sfx-plan", default="", help="Optional JSON list of real SFX events: [{\"file\":\"...\",\"at_sec\":1.2,\"gain_db\":-10}]")
    p.add_argument("--polish", action="store_true", help="Apply Pedalboard CPU vocal polish (highpass + compressor + limiter)")
    p.add_argument("--target-lufs", type=float, default=-14.0)
    p.add_argument("--target-tp", type=float, default=-1.5)
    p.add_argument("--out", required=True, help="Output mastered audio (.wav, .m4a, .aac, or .mp3)")
    args = p.parse_args()

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="genstudio_audio_") as tmp:
        # 1. Standardize voice to clean 48kHz stereo WAV
        voice_std = os.path.join(tmp, "voice_48k.wav")
        r = run(["ffmpeg", "-y", "-i", args.voice, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", voice_std])
        if r.returncode != 0:
            raise RuntimeError(f"Voice decode failed:\n{r.stderr}")

        voice_src = voice_std
        if args.polish:
            voice_pol = os.path.join(tmp, "voice_polished.wav")
            polish_voice_pedalboard(voice_std, voice_pol)
            voice_src = voice_pol

        v_info = probe_audio(voice_src)
        total_dur = v_info["duration_sec"]

        # 2. Mix voice + optional ducked music + optional real timed SFX
        pre_master = os.path.join(tmp, "pre_master.wav")
        inputs = ["-i", voice_src]
        fc_parts = ["[0:a]aresample=48000,aformat=channel_layouts=stereo[v_raw]"]
        mix_labels = []

        if args.music:
            inputs.extend(["-stream_loop", "-1", "-i", args.music])
            fc_parts.append("[v_raw]asplit=2[v_mix][v_sc]")
            fc_parts.append(
                f"[1:a]atrim=0:{total_dur:.3f},aresample=48000,aformat=channel_layouts=stereo,"
                f"volume={args.music_db:.1f}dB,afade=t=in:st=0:d=0.6,afade=t=out:st={max(0.0, total_dur - 1.2):.3f}:d=1.2[m_base]"
            )
            fc_parts.append(
                "[m_base][v_sc]sidechaincompress=threshold=0.025:ratio=6:attack=40:release=450:makeup=1[m_ducked]"
            )
            mix_labels.extend(["[v_mix]", "[m_ducked]"])
        else:
            mix_labels.append("[v_raw]")

        if args.sfx_plan:
            with open(args.sfx_plan, "r", encoding="utf-8") as f:
                sfx_events = json.load(f)
            base_dir = os.path.dirname(os.path.abspath(args.sfx_plan))
            in_idx = 2 if args.music else 1
            for s_i, ev in enumerate(sfx_events):
                sf = ev["file"]
                if not os.path.isabs(sf):
                    sf = os.path.join(base_dir, sf)
                if not os.path.isfile(sf):
                    raise FileNotFoundError(f"SFX file missing: {sf}")
                delay_ms = max(0, int(round(float(ev.get("at_sec", 0.0)) * 1000)))
                gain_db = float(ev.get("gain_db", -10.0))
                inputs.extend(["-i", sf])
                lbl = f"[sfx{s_i}]"
                fc_parts.append(
                    f"[{in_idx}:a]aresample=48000,aformat=channel_layouts=stereo,"
                    f"volume={gain_db:.1f}dB,adelay={delay_ms}|{delay_ms}{lbl}"
                )
                mix_labels.append(lbl)
                in_idx += 1

        if len(mix_labels) == 1:
            fc_parts.append(f"{mix_labels[0]}acopy[mixed]")
        else:
            fc_parts.append(
                f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:dropout_transition=0:normalize=0[mixed]"
            )

        mix_cmd = [
            "ffmpeg", "-y", *inputs,
            "-filter_complex", ";".join(fc_parts),
            "-map", "[mixed]", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le",
            pre_master,
        ]
        r = run(mix_cmd)
        if r.returncode != 0:
            raise RuntimeError(f"Audio mix failed:\n{r.stderr}")

        # 3. Two-pass EBU R128 loudnorm + MANDATORY post-loudnorm aresample=48000
        stats = measure_loudnorm(pre_master, args.target_lufs, args.target_tp, 11.0)
        ln_filter = (
            f"loudnorm=I={args.target_lufs}:TP={args.target_tp}:LRA=11:"
            f"measured_I={stats['input_i']}:measured_TP={stats['input_tp']}:"
            f"measured_LRA={stats['input_lra']}:measured_thresh={stats['input_thresh']}:"
            f"offset={stats['target_offset']}:linear=true,"
            f"aresample=48000,aformat=channel_layouts=stereo"
        )
        ext = os.path.splitext(args.out)[1].lower()
        codec_args = ["-c:a", "pcm_s24le"] if ext == ".wav" else (
            ["-c:a", "libmp3lame", "-b:a", "320k"] if ext == ".mp3" else ["-c:a", "aac", "-b:a", "256k"]
        )
        r = run(["ffmpeg", "-y", "-i", pre_master, "-af", ln_filter, "-ar", "48000", "-ac", "2", *codec_args, args.out])
        if r.returncode != 0:
            raise RuntimeError(f"Loudnorm mastering failed:\n{r.stderr}")

        final_probe = probe_audio(args.out)
        final_lufs = measure_loudnorm(args.out, args.target_lufs, args.target_tp, 11.0)
        if final_probe["sample_rate"] != 48000:
            raise RuntimeError(f"CRITICAL: Final sample rate is {final_probe['sample_rate']}Hz, expected 48000Hz!")

        report = {
            "output": os.path.abspath(args.out),
            "probe": final_probe,
            "integrated_lufs": final_lufs.get("input_i"),
            "true_peak_dbtp": final_lufs.get("input_tp"),
            "vocal_polish": args.polish,
            "ducked_music": bool(args.music),
        }
        print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
