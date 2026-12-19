#!/usr/bin/env python3
"""GenStudio Natural Native Turkish & Multilingual Cloud TTS CLI (Zero Local GPU, Cross-Device).

Primary engine:
  - gemini : Google AI Studio Gemini TTS (gemini-3.8-flash-tts / gemini-2.5-flash-preview-tts,
             free tier via GEMINI_API_KEY in OS env or Google Drive GenStudio/.env).
             Supports native Turkish + style direction prompts.
"""
import argparse
import base64
import json
import urllib.request
import urllib.error
import os
import subprocess
import sys
import tempfile
import wave

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_loader import load_genstudio_env
from cost_guard import require_no_extra_cost, consume_voice_grant


def interaction_payload(text: str, voice: str, style: str, model: str, max_output_tokens=4096) -> dict:
    # Official Gemini 3.8 API: the transcript is verbatim, style is separate,
    # and persistent cloned voice IDs use exactly the same voice field.
    item = {"type": "text", "text": text}
    if style:
        item["annotations"] = [{"type": "speech_metadata", "style": style}]
    return {"model": model, "input": [{"type": "user_input", "content": [item]}],
            "response_format": {"type": "audio"}, "store": False, "generation_config": {"speech_config": [{"voice": voice}], "max_output_tokens": max_output_tokens}}


def interaction_audio(response: dict) -> bytes:
    chunks = [c.get("data") for step in response.get("steps", []) if step.get("type") == "model_output"
              for c in step.get("content", []) if c.get("type") == "audio" and c.get("data")]
    if not chunks:
        raise RuntimeError("Gemini TTS ses döndürmedi.")
    result = base64.b64decode(chunks[-1], validate=True)
    if len(result) < 44 or result[:4] != b"RIFF" or result[8:12] != b"WAVE":
        raise RuntimeError("Gemini 3.8 TTS geçerli WAV döndürmedi.")
    return result


def gate_cost(text: str, style_prompt: str, model: str, project=None) -> int:
    """Local cost gate (verified no-extra-cost record or a one-call user grant).

    Returns the allowed max output tokens. Always runs where the user's grant
    lives, never inside the Modal bridge, so the bridge cannot widen spending.
    """
    try:
        require_no_extra_cost("gemini-api", model)
        return 4096
    except RuntimeError:
        if project is None:
            raise
        return consume_voice_grant(project, model, text, style_prompt)["maxOutputTokens"]


def request_gemini_wav(api_key: str, text: str, voice_name: str, style_prompt: str, model: str, max_tokens: int, raw_wav: str) -> None:
    """One Gemini TTS request that writes the provider WAV to raw_wav.

    No cost decision here: callers (synth_gemini locally, the Modal bridge
    remotely) must already have passed gate_cost. Never retries.
    """
    if model.startswith("gemini-3.8-"):
        req = urllib.request.Request("https://generativelanguage.googleapis.com/v1beta/interactions",
            data=json.dumps(interaction_payload(text, voice_name, style_prompt, model, max_tokens)).encode("utf-8"),
            headers={"x-goog-api-key": api_key, "Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                audio = interaction_audio(json.loads(resp.read()))
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"Gemini TTS HTTP {e.code}; otomatik ücretli tekrar yapılmadı.") from None
        except urllib.error.URLError:
            raise RuntimeError("Gemini TTS ağı erişilemedi; otomatik tekrar yapılmadı.") from None
        with open(raw_wav, "wb") as f:
            f.write(audio)
    else:
        if voice_name.startswith(("voice_", "voicekey_")):
            raise RuntimeError("Klon ses için Gemini 3.8 TTS gerekli; hazır sese geçilmedi.")
        from google import genai
        from google.genai import types
        client = genai.Client(api_key=api_key, http_options={"api_version": "v1beta"})
        payload = f"Say {style_prompt}: {text}" if style_prompt else text
        resp = client.models.generate_content(model=model, contents=payload,
            config=types.GenerateContentConfig(response_modalities=["AUDIO"], speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=voice_name)))))
        pcm = next((p.inline_data.data for c in (getattr(resp, "candidates", []) or []) for p in (getattr(c.content, "parts", []) or []) if getattr(p, "inline_data", None) and getattr(p.inline_data, "data", None)), None)
        if not pcm:
            raise RuntimeError("Gemini TTS ses döndürmedi.")
        with wave.open(raw_wav, "wb") as wf:
            wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(24000); wf.writeframes(pcm)


def synth_gemini(text: str, out_path: str, voice_name: str, style_prompt: str, model: str, project=None) -> str:
    load_genstudio_env()
    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if not api_key:
        raise RuntimeError("Gemini API anahtarı mevcut güvenli ortamda bulunamadı.")
    if not voice_name or not text.strip():
        raise RuntimeError("Ses ve metin açıkça belirlenmeli.")
    max_tokens = gate_cost(text, style_prompt, model, project)
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="gs_gemini_tts_") as tmp:
        raw_wav = os.path.join(tmp, "raw.wav")
        request_gemini_wav(api_key, text, voice_name, style_prompt, model, max_tokens, raw_wav)
        normalize_wav(raw_wav, out_path, tmp)
    return out_path


def normalize_wav(raw_wav: str, out_path: str, tmp: str) -> str:
    """Provider WAV -> GenStudio 48 kHz stereo 24-bit master input."""
    import shutil
    output = os.path.join(tmp, "normalized.wav")
    subprocess.run(["ffmpeg", "-y", "-i", raw_wav, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", output], check=True, capture_output=True)
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    shutil.copyfile(output, out_path)
    return out_path


def main() -> None:
    p = argparse.ArgumentParser(description="GenStudio cloud natural Turkish TTS (Google Gemini TTS).")
    p.add_argument("--engine", choices=["gemini"], default="gemini")
    p.add_argument("--model", default="gemini-3.8-flash-tts")
    p.add_argument("--text", default="", help="Inline text to synthesize")
    p.add_argument("--file", default="", help="UTF-8 text file to synthesize")
    p.add_argument("--voice", default="", help="Existing custom voice ID or explicitly selected prebuilt voice")
    p.add_argument(
        "--style",
        default="",
        help="Optional inline style prefix (leave empty for pure direct narration)",
    )
    p.add_argument("--project", help="Controller-created project for task-specific cost authorization")
    p.add_argument("--out", required=True, help="Output 48kHz stereo WAV path")
    args = p.parse_args()

    text = open(args.file, encoding="utf-8-sig").read().strip() if args.file else args.text.strip()
    if not text:
        print("Error: provide --text or --file", file=sys.stderr)
        sys.exit(1)

    load_genstudio_env()
    voice = args.voice or os.environ.get("GENSTUDIO_GEMINI_VOICE_ID") or os.environ.get("GEMINI_VOICE_ID") or os.environ.get("GENSTUDIO_GEMINI_PREBUILT_VOICE")
    if not voice:
        p.error("Kullanıcının seçtiği ses kimliği yapılandırılmamış; rastgele hazır ses kullanılmadı.")
    out = synth_gemini(text, args.out, voice, args.style, args.model, project=args.project)
    print(f"[TTS OK] -> {out}")


if __name__ == "__main__":
    main()
