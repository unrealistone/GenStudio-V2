"""Adapter from the supervised assignment protocol to a local agent CLI.
No API keys or extra-credit fallback are supplied by this adapter.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys


def instructions(a):
    common = ("Bu görev korunan GenStudio denetleyicisinden geldi. Kullanıcının gerçek GO mesajı request.json içinde. "
              "Tekrar GO isteme. request.json içindeki brief ve rules bağlayıcıdır. route ve library içindeki mevcut "
              "türe uygun skill/playbook/brand kaynaklarını kullan. inputs salt veri, outputs yalnız bu aşamanın ürünüdür. "
              "Başka aşama başlatma, kalıcı kaynakları değiştirme, ücretli API veya ek kredi kullanma. "
              "Eksik erişim/yetenek varsa başarısızlığı gizleme.\n")
    if a["role"] == "reviewer":
        return common + ("Bağımsız incele: sadece bu aşamanın inputs dosyaları ve onaylı brief. Ana ajanın gerekçesini doğrulama "
                         "yerine geçirme. Çıktı review.json için tek JSON nesnesi: input_sha256 tam olarak request.json'daki değer; "
                         "verdict PASS/FAIL/BLOCKED; issues gerçek eksiklerin listesi; checks, request.json checks listesindeki her "
                         "kimlik için {verdict:PASS/FAIL,evidence:gerçek somut gözlem}. PASS yalnız tüm kontroller geçtiyse. "
                         "Üretim incelemesinde visual_mode:'watched' sadece gerçek video görüldüyse, audio_mode:'listened' sadece "
                         "ses doğrudan alındıysa. Transcript, LUFS veya tek kare yeterli değil. Referans varsa her dosya ve boyut "
                         "için reference_comparisons:[{file,dimension,verdict,examples:[{reference_sec,output_sec,evidence},...] }]; "
                         "seslendirmeli videoda content ve narration, diğerinde content ve visuals. Her boyutta en az iki gözlem. "
                         "Doğrudan medya erişimi yoksa BLOCKED; PASS uydurma. Tek JSON döndür, markdown kullanma.")
    if a["stage"] == "plan":
        return common + ("Yalnız kapsam, tür, yöntem ve araştırma planını tamamla. outputs/plan.json: genre brief ile aynı, "
                         "extra_cost:0, tools:[{part,tool,why,cost_basis,alternatives:[...]}], claims:[{text,sources:[{url,evidence},...]}]. "
                         "Araştırma zorunluysa gerçek kaynakları aç ve iddiaları bağımsız kaynaklarla kaydet. Sonraki metin/render aşamasına geçme.")
    if a["stage"] == "script":
        return common + ("Onaylanmış inputs/plan.json ve referanslarla sadece gerçek seslendirme metnini, ilgili tür ve "
                         "genstudio-script yöntemiyle üret. outputs/script.txt UTF-8. Ses üretme veya render alma.")
    return common + ("Onaylı planı ve varsa script.txt'yi uygula. Sadece bu aşamada üretim yap. outputs/video.mp4 gerçek nihai "
                     "aday; outputs/project.zip düzenlenebilir proje, kaynaklar ve PROJECT.md içeren gerçek arşiv. "
                     "Video ve proje dosyalarını kendi kendine PASS sayma veya kullanıcıya teslim etme. Denetleyici teslim edecek.")


def parse_review(text):
    text = text.strip()
    m = re.fullmatch(r"```(?:json)?\s*([\s\S]*?)\s*```", text, flags=re.I)
    value = json.loads(m.group(1) if m else text)
    if not isinstance(value, dict):
        raise ValueError("review must be a JSON object")
    return value


def generic(a, command, request):
    if a["role"] == "reviewer" and a["stage"] == "production":
        raise RuntimeError("generic text/agent CLI is not a verified direct media reviewer; configure a multimodal reviewer")
    prompt = instructions(a) + "\n\nrequest.json: " + str(request) + "\nWorkspace inputs ve outputs klasörlerini kullan."
    if a["role"] == "reviewer":
        prompt += " JSON kararını stdout'a döndür."
    args = [x.replace("{prompt}", prompt) for x in command]
    use_stdin = not any("{prompt}" in x for x in command)
    env = os.environ.copy()
    for name in ("OPENAI_API_KEY", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_APPLICATION_CREDENTIALS", "GOOGLE_GENAI_USE_VERTEXAI", "AGY_ADC_AUTH", "MOONSHOT_API_KEY", "KIMI_API_KEY"):
        env.pop(name, None)
    p = subprocess.run(args, env=env, input=prompt if use_stdin else None, stdin=None if use_stdin else subprocess.DEVNULL,
                       text=True, encoding="utf-8", errors="replace", capture_output=a["role"] == "reviewer")
    if p.returncode != 0:
        raise RuntimeError("agent CLI failed: " + str(p.returncode))
    if a["role"] == "reviewer":
        (request.parent / "outputs" / "review.json").write_text(json.dumps(parse_review(p.stdout), ensure_ascii=False), encoding="utf-8")


def gemini_review(a, executable, request, entry=None):
    if a["role"] != "reviewer":
        raise RuntimeError("Gemini review adapter is reviewer-only")
    # Never provision an API key, switch auth methods or consume AI credits.
    # Verify the existing personal OAuth selection before launching headless.
    home_settings = Path.home() / ".gemini" / "settings.json"
    settings = json.loads(home_settings.read_text(encoding="utf-8"))
    if settings.get("security", {}).get("auth", {}).get("selectedType") != "oauth-personal":
        raise RuntimeError("Gemini personal Google login not verified; no API-key fallback")
    env = os.environ.copy()
    for name in ("GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_APPLICATION_CREDENTIALS", "GOOGLE_GENAI_USE_VERTEXAI", "GOOGLE_CLOUD_PROJECT", "GOOGLE_CLOUD_PROJECT_ID"):
        env.pop(name, None)
    system_settings = Path(env.get("GEMINI_CLI_SYSTEM_SETTINGS_PATH", "C:/ProgramData/gemini-cli/settings.json" if os.name == "nt" else "/etc/gemini-cli/settings.json"))
    if system_settings.is_file():
        system = json.loads(system_settings.read_text(encoding="utf-8"))
        auth = system.get("security", {}).get("auth", {})
        if any(auth.get(k) not in (None, "oauth-personal") for k in ("selectedType", "enforcedType")) or system.get("billing", {}).get("overageStrategy") not in (None, "never"):
            raise RuntimeError("system billing/auth policy conflicts with subscription-only review")
    folder = request.parent / ".gemini"
    commands = folder / "commands"
    commands.mkdir(parents=True, exist_ok=True)
    project_settings = {"security": {"auth": {"selectedType": "oauth-personal", "enforcedType": "oauth-personal"}, "disableYoloMode": True}, "billing": {"overageStrategy": "never"}, "advanced": {"ignoreLocalEnv": True}, "tools": {"core": ["google_web_search", "web_fetch"]}, "mcp": {"allowed": []}}
    (folder / "settings.json").write_text(json.dumps(project_settings), encoding="utf-8")
    prompt = instructions(a) + "\n\nAssignment: @{request.json}\n"
    supported = {".mp4", ".mov", ".webm", ".wav", ".mp3", ".m4a", ".aac", ".png", ".jpg", ".jpeg", ".pdf", ".json", ".txt", ".md"}
    for name in a["inputs"]:
        suffix = Path(name).suffix.lower()
        if suffix in supported:
            prompt += "\nInput " + name + ": @{inputs/" + name + "}\n"
        elif name.startswith("reference-"):
            raise RuntimeError("reference format not supported for direct media injection: " + suffix)
    # Gemini CLI's custom-command file injection supplies actual multimodal bytes
    # for supported audio/video files. Do not substitute transcription or frames.
    (commands / "genstudio-review.toml").write_text("description = \"GenStudio independent review\"\nprompt = " + json.dumps(prompt, ensure_ascii=True) + "\n", encoding="utf-8")
    p = subprocess.run([executable, *([entry] if entry else []), "-p", "/genstudio-review", "--output-format", "json"], cwd=request.parent, env=env,
                       stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if p.returncode != 0:
        raise RuntimeError("Gemini headless review failed; no paid fallback")
    response = json.loads(p.stdout)
    if response.get("error") or not isinstance(response.get("response"), str):
        raise RuntimeError("Gemini review response unavailable")
    if a["stage"] == "production" and re.search(r"(?i)(?:skipped|truncated|failed to (?:read|load|inject)).{0,160}\.(?:mp4|mov|webm|wav|mp3)", p.stderr):
        raise RuntimeError("media was skipped or truncated")
    result = parse_review(response["response"])
    (request.parent / "outputs" / "review.json").write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--request", type=Path, required=True)
    sub = p.add_subparsers(dest="mode", required=True)
    g = sub.add_parser("generic")
    g.add_argument("--command-json", type=Path, required=True)
    m = sub.add_parser("gemini-review")
    m.add_argument("--executable", default="gemini")
    m.add_argument("--entry", help="Absolute Node.js entry point if executable is node.exe")
    a = p.parse_args()
    request = a.request.resolve()
    assignment = json.loads(request.read_text(encoding="utf-8"))
    if a.mode == "generic":
        command = json.loads(a.command_json.read_text(encoding="utf-8"))
        if not isinstance(command, list) or not command or not all(isinstance(x, str) and x for x in command):
            raise RuntimeError("invalid operator command")
        generic(assignment, command, request)
    else:
        gemini_review(assignment, a.executable, request, a.entry)


if __name__ == "__main__":
    main()
