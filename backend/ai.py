"""LLM wrapper (Gemini/Anthropic/OpenAI/Groq via REST). Returns None when no key -> callers use fallback."""
import os, requests
E = os.getenv

def llm(prompt, system="You are a business analyst for an Indian SME. Be concise, use ₹."):
    p = E("LLM_PROVIDER", "none").lower()
    try:
        if p == "gemini" and E("GEMINI_API_KEY"):
            r = requests.post(f"https://generativelanguage.googleapis.com/v1beta/models/{E('GEMINI_MODEL','gemini-1.5-flash')}:generateContent?key={E('GEMINI_API_KEY')}",
                              json={"contents": [{"parts": [{"text": system + "\n\n" + prompt}]}]}, timeout=40)
            return r.json()["candidates"][0]["content"]["parts"][0]["text"]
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
