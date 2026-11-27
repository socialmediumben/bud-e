import json
import os
import re

transcript_path = r"C:\Users\Ben Personal\.gemini\antigravity\brain\547f0b82-4179-471f-925a-5984b0954341\.system_generated\logs\transcript.jsonl"

def parse_transcript(path):
    turns = []
    current_agent = None

    def finalize_agent():
        nonlocal current_agent
        if current_agent:
            # Only keep if has text or tools or thought
            if current_agent.get("text") or current_agent.get("tools") or current_agent.get("thought"):
                turns.append(current_agent)
            current_agent = None

    with open(path, 'r', encoding='utf-8') as f:
        for line in f:
            if not line.strip(): continue
            try:
                item = json.loads(line)
            except:
                continue

            t_type = item.get("type")

            if t_type == "USER_INPUT":
                finalize_agent()
                raw_text = item.get("content", "")
                # Clean up <USER_REQUEST> tags and metadata
                cleaned = re.sub(r'<USER_REQUEST>\s*', '', raw_text)
                cleaned = re.sub(r'</USER_REQUEST>.*', '', cleaned, flags=re.DOTALL).strip()
                # Also strip CONTEXT_SUMMARY if present
                if "<CONTEXT_SUMMARY>" in cleaned:
                    # extract the latest request if possible
                    m = re.findall(r'\d+\.\s+(.*?)(?=\n\d+\.|\n#|\Z)', cleaned, re.DOTALL)
                    if m:
                        cleaned = m[-1].strip()
                    else:
                        cleaned = "Session Initialized / Resumed"

                turns.append({
                    "role": "user",
                    "text": cleaned,
                    "time": item.get("created_at", "")
                })

            elif t_type == "PLANNER_RESPONSE":
                if not current_agent:
                    current_agent = {
                        "role": "bude",
                        "thought": "",
                        "tools": [],
                        "text": "",
                        "time": item.get("created_at", "")
                    }
                
                # Update thought if present
                th = item.get("thinking", "")
                if th:
                    current_agent["thought"] = th

                # Accumulate tools
                for tc in item.get("tool_calls", []):
                    name = tc.get("name")
                    if name and name not in current_agent["tools"]:
                        current_agent["tools"].append(name)

                # Update text content if present
                cnt = item.get("content", "")
                if cnt:
                    current_agent["text"] = cnt

    finalize_agent()
    return turns

parsed = parse_transcript(transcript_path)
print(f"Total real conversation turns parsed: {len(parsed)}")
print("\n--- Last 6 conversation turns ---")
for t in parsed[-6:]:
    preview = (t.get('text') or '').replace('\n', ' ')[:60]
    tools = ','.join(t.get('tools', []))
    print(f"[{t['role'].upper()}] (tools: {tools}) -> {preview}")
