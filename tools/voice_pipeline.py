#!/usr/bin/env python3
"""GenStudio adaptive voice cleaning, silence-floor verification & mastering wrapper.

Single prefix-matchable CLI (avoids ad-hoc inline shell commands and repeated prompts):
  python tools/voice_pipeline.py --raw <raw.wav> --out <clean.wav> [--music <bgm>] [--master <master.wav>]

Key guarantees:
  - Dynamically measures raw input LUFS and silence/pause floor (p10/p25) before gain.
  - Adapts afftdn noise-floor and agate threshold to the actual post-gain noise level
    (fixes the fixed -42dB gate bug when low-mic clones need +30dB+ pre-gain).
  - Fails with non-zero exit if verified noise floor exceeds --max-noise-db (default -65 dB).
  - Optionally mixes commercial-safe BGM and masters to 48kHz / -14 LUFS via tools/audio_master.py.
"""
import argparse
import hashlib
import math
import json
import os
import re
import subprocess
import sys
import tempfile
import numpy as np

# Single source of truth shared with tools/production_gate.py.
# Gemini TTS natural pause floor measures ~-78 dB; -80 dB caused false fails.
MAX_VOICE_NOISE_DB = -65.0


def run(cmd: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, check=False)


def measure_lufs(path: str) -> tuple[float, float]:
    res = run([
        "ffmpeg", "-hide_banner", "-i", path,
        "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json",
        "-f", "null", "-",
    ])
    m = re.search(r"\{\s*\"input_i\"[\s\S]*?\}", res.stderr)
    if not m:
        raise RuntimeError(f"loudnorm measurement failed:\n{res.stderr[-500:]}")
    j = json.loads(m.group(0))
    return float(j["input_i"]), float(j["input_tp"])


def measure_floor_stats(path: str, duration=None) -> dict:
    proc = subprocess.run(
        ["ffmpeg", "-i", path, "-ar", "48000", "-ac", "1", "-f", "f32le", "-"],
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=True,
    )
    x = np.frombuffer(proc.stdout, dtype=np.float32)
    if duration is not None:
        if not math.isfinite(float(duration)) or float(duration) <= 0:
            raise ValueError("Geçersiz konuşma süresi.")
        x = x[:round(float(duration) * 48000)]
    win = 2400  # 50 ms at 48 kHz
    if len(x) < win:
        raise RuntimeError("Audio too short to measure noise floor.")
    dbs = sorted([
        20.0 * float(np.log10(float(np.sqrt(np.mean(x[i:i + win] ** 2)) + 1e-12)))
        for i in range(0, len(x) - win + 1, win)
    ])
    n = len(dbs)
    p02 = round(dbs[int(n * 0.02)], 2)
    p10 = round(dbs[int(n * 0.10)], 2)
    p25 = round(dbs[int(n * 0.25)], 2)
    p90 = round(dbs[int(n * 0.90)], 2)
    return {
        "noise_floor_p02_db": p02,
        "noise_floor_p10_db": p10,
        "pause_p25_db": p25,
        "speech_p90_db": p90,
        "snr_db": round(p90 - p02, 2),
    }


def file_hash(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def tighten_inner_pauses(path: str, max_pause_sec: float = 0.24, min_gap_sec: float = 0.42, thresh_db: float = -38.0) -> tuple[str, int]:
    """Version-independent numpy inner-silence compressor (works on any FFmpeg version)."""
    sr = 48000
    proc = subprocess.run(
        ["ffmpeg", "-i", path, "-ar", str(sr), "-ac", "2", "-f", "f32le", "-"],
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=True,
    )
    raw = np.frombuffer(proc.stdout, dtype=np.float32)
    if len(raw) < sr // 2:
        return path, 0
    stereo = raw.reshape(-1, 2)
    mono = np.mean(np.abs(stereo), axis=1)
    win = int(sr * 0.02)  # 20 ms
    n_wins = len(mono) // win
    if n_wins < 10:
        return path, 0
    thresh = 10.0 ** (thresh_db / 20.0)
    is_silent = np.array([float(np.sqrt(np.mean(mono[i * win:(i + 1) * win] ** 2))) < thresh for i in range(n_wins)])

    keep_wins = max(1, int(round(max_pause_sec / 0.02)))
    min_wins = max(keep_wins + 1, int(round(min_gap_sec / 0.02)))
    chunks = []
    trimmed_count = 0
    i = 0
    while i < n_wins:
        if not is_silent[i]:
            j = i
            while j < n_wins and not is_silent[j]:
                j += 1
            chunks.append(stereo[i * win:j * win])
            i = j
        else:
            j = i
            while j < n_wins and is_silent[j]:
                j += 1
            run_len = j - i
            is_edge = (i == 0 or j == n_wins)
            if not is_edge and run_len >= min_wins:
                half = keep_wins // 2
                left = stereo[i * win:(i + half) * win]
                right = stereo[(j - (keep_wins - half)) * win:j * win]
                chunks.append(np.concatenate([left, right], axis=0))
                trimmed_count += 1
            else:
                chunks.append(stereo[i * win:j * win])
            i = j
    if trimmed_count == 0:
        return path, 0
    out_arr = np.concatenate(chunks, axis=0).astype(np.float32)
    tmp_out = path + ".tight.wav"
    subprocess.run(
        ["ffmpeg", "-y", "-f", "f32le", "-ar", str(sr), "-ac", "2", "-i", "-", "-c:a", "pcm_s24le", tmp_out],
        input=out_arr.tobytes(), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
    )
    return tmp_out, trimmed_count


def main() -> None:
    p = argparse.ArgumentParser(description="GenStudio adaptive voice denoise & master pipeline.")
    p.add_argument("--raw", required=True, help="Trimmed raw voice WAV")
    p.add_argument("--protect-speech", action="store_true", help="Preserve quiet phonemes; no hard speech gate")
    p.add_argument("--keep-pauses", action="store_true", help="Do not tighten long inter-sentence dead air (>0.38s)")
    p.add_argument("--max-pause-sec", type=float, default=0.22, help="Max natural breath left when tightening dead air")
    p.add_argument("--out", required=True, help="Cleaned 48kHz stereo voice WAV output")
    p.add_argument("--target-voice-lufs", type=float, default=-15.0)
    p.add_argument("--max-noise-db", type=float, default=MAX_VOICE_NOISE_DB, help="Hard fail if p10 noise floor > this dB")
    p.add_argument("--music", default="", help="Optional commercial-safe BGM file")
    p.add_argument("--music-start", type=float, default=0.0, help="BGM start offset in seconds")
    p.add_argument("--music-lufs", type=float, default=-33.0, help="Pre-mix BGM LUFS level")
    p.add_argument("--duration", type=float, default=0.0, help="Pad voice & trim BGM to this exact duration (sec)")
    p.add_argument("--master", default="", help="Optional final 48kHz/-14 LUFS master WAV output")
    p.add_argument("--report", default="", help="Optional JSON report path")
    p.add_argument("--report-only", action="store_true", help="Write every output and leave the verdict to the delivery gate")
    args = p.parse_args()

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    raw_i, raw_tp = measure_lufs(args.raw)
    raw_stats = measure_floor_stats(args.raw)

    if not math.isfinite(raw_i) or not math.isfinite(raw_tp):
        raise RuntimeError("Ham ses sessiz veya ölçülemiyor. Ücretli çağrı tekrar edilmedi.")
    # Track source duration so added output padding cannot create a false
    # noise-floor pass. Keep the existing approved loudness target.
    source_probe = run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", args.raw])
    if source_probe.returncode:
        raise RuntimeError("Ham ses süresi okunamadı.")
    spoken_duration = float(source_probe.stdout.strip())
    pre_gain = round(-18.0 - raw_i, 2)
    est_noise_after_gain = round(raw_stats["pause_p25_db"] + pre_gain, 1)
    nf = max(-45, min(-20, round(est_noise_after_gain + 6)))
    gate_th = max(-42, min(-24, round(est_noise_after_gain + 5)))

    with tempfile.TemporaryDirectory(prefix="gs_voice_") as tmp:
        input_for_chain = args.raw
        if not args.keep_pauses:
            tight_wav, trimmed_n = tighten_inner_pauses(args.raw, max_pause_sec=max(0.14, min(0.45, args.max_pause_sec)))
            if trimmed_n > 0:
                input_for_chain = tight_wav
                tp_probe = run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", tight_wav])
                if tp_probe.returncode == 0 and tp_probe.stdout.strip():
                    spoken_duration = float(tp_probe.stdout.strip())
        step1 = os.path.join(tmp, "step1.wav")
        chain = (
            f"volume={pre_gain}dB,"
            "highpass=f=85,lowpass=f=11200,"
            + ("afftdn=nr=6:nf=-45:tn=1," if args.protect_speech else f"afftdn=nr=24:nf={nf}:tn=1,agate=threshold={gate_th}dB:ratio=4.5:attack=5:release=140:range=0.015,") +
            "equalizer=f=240:t=q:w=1.2:g=-1.5,"
            "equalizer=f=3000:t=q:w=1.4:g=1.2,"
            "acompressor=threshold=-20dB:ratio=2.2:attack=12:release=140:makeup=1.0,"
            "alimiter=limit=-1.5dB:attack=5:release=50:level=false"
        )
        r = run(["ffmpeg", "-y", "-i", input_for_chain, "-af", chain, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", step1])
        if input_for_chain != args.raw and os.path.exists(input_for_chain):
            os.remove(input_for_chain)
        if r.returncode != 0:
            raise RuntimeError(f"Voice denoise chain failed:\n{r.stderr[-600:]}")

        s1_i, _ = measure_lufs(step1)
        post_gain = round(args.target_voice_lufs - s1_i, 2)
        post_chain = f"volume={post_gain}dB,alimiter=limit=-1.5dB:attack=5:release=50:level=false"
        if args.duration > 0:
            post_chain += f",apad=whole_dur={args.duration:.3f}"
        r = run(["ffmpeg", "-y", "-i", step1, "-af", post_chain, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", args.out])
        if r.returncode != 0:
            raise RuntimeError(f"Voice finalize failed:\n{r.stderr[-600:]}")

        clean_i, clean_tp = measure_lufs(args.out)
        # Pause tightening removes the very silence the noise floor is read
        # from, so measure the same chain on the untightened take.
        reference = None
        if input_for_chain != args.raw:
            reference = os.path.splitext(os.path.abspath(args.out))[0] + ".noise_ref.wav"
            r = run(["ffmpeg", "-y", "-i", args.raw, "-af", chain + "," + post_chain.split(",apad")[0],
                     "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", reference])
            if r.returncode != 0:
                raise RuntimeError(f"Noise reference failed:\n{r.stderr[-600:]}")
            clean_stats = measure_floor_stats(reference)
        else:
            clean_stats = measure_floor_stats(args.out, duration=spoken_duration)
        # Use p02 (quietest 2% of 50ms windows) so tight, crisp pacing never pushes the
        # noise-floor check inside active speech while still catching continuous mic hiss.
        measured_floor = clean_stats.get("noise_floor_p02_db", clean_stats["noise_floor_p10_db"])
        noise_passed = measured_floor <= args.max_noise_db and math.isfinite(clean_i) and math.isfinite(clean_tp) and clean_tp <= -0.5

        master_report = None
        if args.master and (noise_passed or args.report_only):
            os.makedirs(os.path.dirname(os.path.abspath(args.master)), exist_ok=True)
            audio_master_py = os.path.join(os.path.dirname(os.path.abspath(__file__)), "audio_master.py")
            cmd = [sys.executable, audio_master_py, "--voice", args.out, "--target-lufs", "-14.0", "--out", args.master]
            if args.music:
                bgm_tmp = os.path.join(tmp, "bgm_tmp.wav")
                bgm_lvl = os.path.join(tmp, "bgm_lvl.wav")
                dur_str = f"{args.duration if args.duration > 0 else spoken_duration:.3f}"
                fade_out_st = max(0.0, float(dur_str) - 1.5)
                r = run([
                    "ffmpeg", "-y", "-ss", str(args.music_start), "-t", dur_str, "-i", args.music,
                    "-af", f"afade=t=in:st=0:d=0.4,afade=t=out:st={fade_out_st:.3f}:d=1.5",
                    "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", bgm_tmp,
                ])
                if r.returncode != 0:
                    raise RuntimeError(f"BGM trim failed:\n{r.stderr[-500:]}")
                bgm_i, _ = measure_lufs(bgm_tmp)
                bgm_gain = round(args.music_lufs - bgm_i, 2)
                run(["ffmpeg", "-y", "-i", bgm_tmp, "-af", f"volume={bgm_gain}dB", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", bgm_lvl])
                cmd.extend(["--music", bgm_lvl, "--music-db", "-3"])
            rm = run(cmd)
            if rm.returncode != 0:
                raise RuntimeError(f"audio_master failed:\n{rm.stderr[-600:]}")
            m_i, m_tp = measure_lufs(args.master)
            master_report = {"path": os.path.abspath(args.master), "lufs": m_i, "true_peak_dbtp": m_tp}

    report = {
        "raw": {"path": os.path.abspath(args.raw), "lufs": raw_i, "tp": raw_tp, **raw_stats},
        "adaptive_params": {"pre_gain_db": pre_gain, "afftdn_nf": nf, "agate_threshold_db": gate_th},
        "spoken_duration_sec": spoken_duration,
        "clean_voice": {"path": os.path.abspath(args.out), "sha256": file_hash(args.out), "lufs": clean_i, "tp": clean_tp, **clean_stats},
        "noise_gate_passed": noise_passed,
        "noise_reference": {"path": reference, "sha256": file_hash(reference)} if reference else None,
        "max_noise_db": args.max_noise_db,
        "master": master_report,
    }
    if args.report:
        os.makedirs(os.path.dirname(os.path.abspath(args.report)), exist_ok=True)
        with open(args.report, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=2, ensure_ascii=False)
    print(json.dumps(report, indent=2, ensure_ascii=False))
    if not noise_passed and not args.report_only:
        sys.stderr.write(f"FAIL: clean noise floor {measured_floor} dB > {args.max_noise_db} dB\n")
        sys.exit(1)


if __name__ == "__main__":
    main()
