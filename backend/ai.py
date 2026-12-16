"""LLM wrapper (Gemini/Anthropic/OpenAI/Groq via REST). Returns None when no key -> callers use fallback."""
import os, requests
from config import reload_env
E = os.getenv

def _valid_key(val):
    return bool(val and not val.lower().startswith("your_") and "paste_" not in val.lower())

def _call_gemini(key, model, system, prompt):
    r = requests.post(
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}",
        json={"contents": [{"parts": [{"text": system + "\n\n" + prompt}]}]},
        timeout=40,
    )
    data = r.json()
    if r.status_code == 200 and data.get("candidates"):
        return data["candidates"][0]["content"]["parts"][0]["text"]
    return None, (data.get("error", {}) or {}).get("message") or f"HTTP {r.status_code}"

def llm(prompt, system="You are a business analyst for an Indian SME. Be concise, use ₹."):
    reload_env()
    p = E("LLM_PROVIDER", "none").lower()
    try:
        if p == "gemini" and _valid_key(E("GEMINI_API_KEY")):
            key = E("GEMINI_API_KEY")
            model = E("GEMINI_MODEL", "gemini-3.5-flash-lite") or "gemini-3.5-flash-lite"
            tried = []
            last_err = None
            for candidate in [model, "gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-flash-latest"]:
                if not candidate or candidate in tried:
                    continue
                tried.append(candidate)
                res = _call_gemini(key, candidate, system, prompt)
                if isinstance(res, str):
                    return res
                last_err = res[1] if isinstance(res, tuple) else res
            print("Gemini LLM error:", last_err)
            return None
        if p == "anthropic" and E("ANTHROPIC_API_KEY"):
            r = requests.post("https://api.anthropic.com/v1/messages", timeout=40,
                              headers={"x-api-key": E("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01"},
                              json={"model": E("ANTHROPIC_MODEL"), "max_tokens": 800, "system": system,
                                    "messages": [{"role": "user", "content": prompt}]})
            return r.json()["content"][0]["text"]
        if p in ("openai", "groq") and E(f"{p.upper()}_API_KEY"):
            url = "https://api.openai.com/v1/chat/completions" if p == "openai" else "https://api.groq.com/openai/v1/chat/completions"
            r = requests.post(url, timeout=40, headers={"Authorization": f"Bearer {E(p.upper()+'_API_KEY')}"},
                              json={"model": E(f"{p.upper()}_MODEL"), "messages": [
                                  {"role": "system", "content": system}, {"role": "user", "content": prompt}]})
            return r.json()["choices"][0]["message"]["content"]
    except Exception as e:
        print("LLM error:", e)
    return None
