#!/usr/bin/env python3
"""GenStudio Natural Native Turkish & Multilingual Cloud TTS CLI (Zero Local GPU, Cross-Device).

Primary engine:
  - gemini : Google AI Studio Gemini TTS (gemini-3.8-flash-tts / gemini-2.5-flash-preview-tts,
             free tier via GEMINI_API_KEY in OS env or Google Drive GenStudio/.env).
             Supports native Turkish + style direction prompts.
"""
import argparse
import os
import subprocess
import sys
import tempfile
import wave

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_loader import load_genstudio_env
from cost_guard import require_no_extra_cost


def synth_gemini(text: str, out_path: str, voice_name: str, style_prompt: str, model: str) -> str:
    load_genstudio_env()
    # Rule 5: no API request without a verified, unexpired no-extra-cost record.
    # The user records it once in their own terminal: node control/costs.cjs --confirm-gemini-tts
    require_no_extra_cost("gemini-api", model)
    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY not found in environment or Google Drive GenStudio/.env. "
            "Create a free key at https://aistudio.google.com/apikey"
        )
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key, http_options={"api_version": "v1beta"})
    # Official Gemini TTS format: "Say <style>: <text>" (style instruction is NOT spoken aloud)
    payload = f"Say {style_prompt}: {text}" if style_prompt else text
    resp = client.models.generate_content(
        model=model,
        contents=payload,
        config=types.GenerateContentConfig(
            response_modalities=["AUDIO"],
            speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=voice_name)
                )
            ),
        ),
    )

    pcm = None
    for cand in getattr(resp, "candidates", []) or []:
        for part in getattr(cand.content, "parts", []) or []:
            inline = getattr(part, "inline_data", None)
            if inline and getattr(inline, "data", None):
                pcm = inline.data
                break
        if pcm:
            break
    if not pcm:
        raise RuntimeError(f"Gemini TTS returned no audio payload: {resp}")

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="gs_gemini_tts_") as tmp:
        raw_wav = os.path.join(tmp, "raw24k.wav")
        with wave.open(raw_wav, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(24000)
            wf.writeframes(pcm)
        subprocess.run(
            ["ffmpeg", "-y", "-i", raw_wav, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", out_path],
            check=True,
            capture_output=True,
        )
    return out_path


def main() -> None:
    p = argparse.ArgumentParser(description="GenStudio cloud natural Turkish TTS (Google Gemini TTS).")
    p.add_argument("--engine", choices=["gemini"], default="gemini")
    p.add_argument("--model", default="gemini-3.8-flash-tts")
    p.add_argument("--text", default="", help="Inline text to synthesize")
    p.add_argument("--file", default="", help="UTF-8 text file to synthesize")
    p.add_argument("--voice", default="Charon", help="Gemini prebuilt voice (Charon, Orus, Fenrir, Kore, Puck, Aoede)")
    p.add_argument(
        "--style",
        default="",
        help="Optional inline style prefix (leave empty for pure direct narration)",
    )
    p.add_argument("--out", required=True, help="Output 48kHz stereo WAV path")
    args = p.parse_args()

    text = open(args.file, encoding="utf-8-sig").read().strip() if args.file else args.text.strip()
    if not text:
        print("Error: provide --text or --file", file=sys.stderr)
        sys.exit(1)

    out = synth_gemini(text, args.out, args.voice, args.style, args.model)
    print(f"[TTS OK] ({args.engine}:{args.voice}) -> {out}")


if __name__ == "__main__":
    main()
