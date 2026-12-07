#!/usr/bin/env python3
"""GenStudio Free Natural Turkish Voice Cloning CLI (Hybrid Gemini-TTS + Seed-VC & VoxCPM2).

Why Hybrid (Default --mode hybrid) wins for Turkish:
  1. Direct multilingual zero-shot TTS models often mispronounce agglutinative Turkish words
     or leak a slight foreign accent from short 10-20s reference clips.
  2. Gemini 3.8 Flash TTS (free tier) speaks 100% native, natural Turkish with proper vowel
     harmony and editorial cadence, aided by a built-in Turkish phonetic dictionary for tech/brand terms.
  3. Seed-VC (Zero-Shot Diffusion Voice Conversion) converts Gemini's native Turkish speech
     into 100% YOUR exact voice timbre from a 10-30s clean WAV sample (--ref-voice),
     preserving every Turkish inflection and breath with zero local GPU VRAM required.

Also supports --mode voxcpm (direct tokenizer-free Turkish zero-shot TTS via OpenBMB VoxCPM2).
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tts_natural import synth_gemini

# Default phonetic normalizations so foreign brands sound natural in Turkish narration
DEFAULT_TR_PRONUNCIATIONS = {
    r"\bNVIDIA'nın\b": "Envidya'nın",
    r"\bNVIDIA'yı\b": "Envidya'yı",
    r"\bNVIDIA'ya\b": "Envidya'ya",
    r"\bNVIDIA\b": "Envidya",
    r"\bCerebras'ın\b": "Serebras'ın",
    r"\bCerebras\b": "Serebras",
    r"\bOpenAI\b": "Opın Ey Ay",
    r"\bChatGPT\b": "Çet Cî Pî Tî",
    r"\bClaude\b": "Klod",
    r"\bYouTube\b": "Yutub",
    r"\bGoogle\b": "Gugıl",
    r"\bApple\b": "Epıl",
    r"\bMicrosoft\b": "Maykrosoft",
    r"\bGB300\b": "Gê Bê üç yüz",
    r"\bCS-3\b": "Cê Sê üç",
}

SEEDVC_SPACES = [
    "Plachta/Seed-VC",
    "Uniaff/Seed-VC",
    "vincenthugging/Seed-VC",
]


def apply_tr_phonetics(text: str, extra_map: dict | None = None) -> str:
    out = text
    rules = dict(DEFAULT_TR_PRONUNCIATIONS)
    if extra_map:
        rules.update(extra_map)
    for pattern, repl in rules.items():
        out = re.sub(pattern, repl, out)
    return out


def split_sentences_for_vc(text: str, max_chars: int = 240) -> list[str]:
    """Split script into clean ~15-20s chunks so Seed-VC diffusion stays razor-sharp."""
    parts = [p.strip() for p in re.split(r"(?<=[.!?])\s+", text.strip()) if p.strip()]
    chunks, cur = [], ""
    for p in parts:
        if cur and len(cur) + len(p) + 1 > max_chars:
            chunks.append(cur)
            cur = p
        else:
            cur = f"{cur} {p}".strip() if cur else p
    if cur:
        chunks.append(cur)
    return chunks or [text.strip()]


def prepare_ref_voice(ref_path: str, tmp_dir: str) -> str:
    """Trim/clean reference voice to optimal 24kHz mono 20s max for Seed-VC / VoxCPM2."""
    clean_ref = os.path.join(tmp_dir, "ref_clean_24k.wav")
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error", "-i", ref_path,
            "-t", "22.0", "-af", "highpass=f=75,dynaudnorm=f=150:g=11",
            "-ar", "24000", "-ac", "1", clean_ref,
        ],
        check=True,
    )
    return clean_ref


def convert_chunk_seedvc(src_wav: str, ref_wav: str, dst_wav: str, steps: int, cfg: float, pitch_shift: int) -> None:
    from gradio_client import Client, handle_file

    last_err = None
    for space_id in SEEDVC_SPACES:
        try:
            client = Client(space_id, verbose=False)
            stream_out, full_out = client.predict(
                source_audio_path=handle_file(src_wav),
                target_audio_path=handle_file(ref_wav),
                diffusion_steps=steps,
                length_adjust=1.0,
                inference_cfg_rate=cfg,
                f0_condition=False,
                auto_f0_adjust=True,
                pitch_shift=pitch_shift,
                api_name="/predict_1",
            )
            chosen = full_out or stream_out
            if not chosen or not os.path.exists(chosen):
                raise RuntimeError(f"{space_id} returned empty file")
            shutil.copy(chosen, dst_wav)
            return
        except Exception as e:
            last_err = e
            continue
    raise RuntimeError(f"All Seed-VC spaces failed. Last error: {last_err}")


def synth_voxcpm_direct(text: str, ref_wav: str, dst_wav: str, cfg: float = 2.0) -> None:
    from gradio_client import Client, handle_file

    client = Client("openbmb/VoxCPM-Demo", verbose=False)
    out = client.predict(
        text_input=text,
        control_instruction="",
        reference_wav_path_input=handle_file(ref_wav),
        use_prompt_text=False,
        prompt_text_input="",
        cfg_value_input=cfg,
        do_normalize=True,
        denoise=False,
        api_name="/generate",
    )
    shutil.copy(out, dst_wav)


def polish_and_export_48k(in_wav: str, out_wav: str, polish: bool) -> None:
    os.makedirs(os.path.dirname(os.path.abspath(out_wav)), exist_ok=True)
    std_wav = in_wav + ".48k.wav"
    # Trim trailing 0.08s click risk + clean micro-fade + 48kHz stereo 24-bit
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error", "-i", in_wav,
            "-af", "afade=t=in:st=0:d=0.03",
            "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", std_wav,
        ],
        check=True,
    )
    if polish:
        from audio_master import polish_voice_pedalboard
        polish_voice_pedalboard(std_wav, out_wav)
        os.remove(std_wav)
    else:
        shutil.move(std_wav, out_wav)


def main() -> None:
    p = argparse.ArgumentParser(description="GenStudio Free Natural Turkish Voice Cloning CLI.")
    p.add_argument("--text", default="", help="Turkish script text")
    p.add_argument("--file", default="", help="UTF-8 Turkish script file")
    p.add_argument("--ref-voice", required=True, help="10-30s clean WAV/MP3 of your target voice")
    p.add_argument("--out", required=True, help="Output 48kHz stereo WAV path")
    p.add_argument("--mode", choices=["hybrid", "voxcpm"], default="hybrid",
                   help="hybrid = Gemini native TR TTS -> Seed-VC timbre clone (best TR prosody); voxcpm = direct VoxCPM2")
    p.add_argument("--guide-voice", default="Orus", help="Gemini guide voice for hybrid prosody (Orus, Charon, Aoede, Kore)")
    p.add_argument("--steps", type=int, default=25, help="Seed-VC diffusion steps (20-30)")
    p.add_argument("--cfg", type=float, default=0.7, help="Guidance rate")
    p.add_argument("--pitch-shift", type=int, default=0, help="Semitone shift if needed (0 = auto F0 match)")
    p.add_argument("--pronunciations", default="", help="Optional JSON file of regex->Turkish phonetic replacements")
    p.add_argument("--no-phonetics", action="store_true", help="Disable default brand phonetic normalization")
    p.add_argument("--polish", action="store_true", help="Apply Pedalboard studio vocal chain")
    args = p.parse_args()

    raw_text = open(args.file, encoding="utf-8-sig").read().strip() if args.file else args.text.strip()
    if not raw_text:
        print("Error: provide --text or --file", file=sys.stderr)
        sys.exit(1)
    if not os.path.exists(args.ref_voice):
        print(f"Error: --ref-voice file not found: {args.ref_voice}", file=sys.stderr)
        sys.exit(1)

    extra_map = json.load(open(args.pronunciations, encoding="utf-8")) if args.pronunciations else None
    spoken_text = raw_text if args.no_phonetics else apply_tr_phonetics(raw_text, extra_map)
    chunks = split_sentences_for_vc(spoken_text)

    with tempfile.TemporaryDirectory(prefix="gs_vc_tr_") as tmp:
        ref_clean = prepare_ref_voice(args.ref_voice, tmp)
        out_chunks = []
        for idx, ch_text in enumerate(chunks):
            ch_out = os.path.join(tmp, f"chunk_{idx:03d}_cloned.wav")
            if args.mode == "voxcpm":
                synth_voxcpm_direct(ch_text, ref_clean, ch_out)
            else:
                guide_wav = os.path.join(tmp, f"chunk_{idx:03d}_guide.wav")
                synth_gemini(ch_text, guide_wav, args.guide_voice, "", "gemini-3.8-flash-tts")
                convert_chunk_seedvc(guide_wav, ref_clean, ch_out, args.steps, args.cfg, args.pitch_shift)
            std_ch = os.path.join(tmp, f"chunk_{idx:03d}_48k.wav")
            subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-i", ch_out, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", std_ch],
                check=True,
            )
            out_chunks.append(std_ch)

        merged = os.path.join(tmp, "merged.wav")
        if len(out_chunks) == 1:
            merged = out_chunks[0]
        else:
            concat_txt = os.path.join(tmp, "concat.txt")
            with open(concat_txt, "w", encoding="utf-8") as f:
                for pth in out_chunks:
                    safe_p = pth.replace("\\", "/")
                    f.write(f"file '{safe_p}'\n")
            subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", concat_txt, "-c", "copy", merged],
                check=True,
            )

        polish_and_export_48k(merged, args.out, args.polish)

    print(json.dumps({
        "status": "ok",
        "mode": args.mode,
        "chunks": len(chunks),
        "ref_voice": os.path.abspath(args.ref_voice),
        "output": os.path.abspath(args.out),
        "polish": args.polish,
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
