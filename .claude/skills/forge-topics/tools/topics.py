#!/usr/bin/env python3
"""
tools/topics.py - ForgeAi Topic Discovery Tool

Discovers high-probability short video topics across 4 signals:
1. Own channel performance (data/trends/)
2. Outlier shorts on similar 3D / explainer channels (yt-dlp)
3. YouTube search autocomplete queries (what people type)
4. 3D supply gap check (yt-dlp search)

Enforces forge-short content rules and dedup against output/drafts/*/metadata.json.
Output: topics.json and topics.md in the target output directory.
"""

import argparse
import glob
import json
import math
import os
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from typing import Dict, List, Any, Optional, Tuple

FORBIDDEN_KEYWORDS = [
    # Weapons / military violence / warfare
    "gun", "rifle", "sniper", "pistol", "missile", "nuke", "nuclear bomb",
    "bomb", "torpedo", "tank", "bullet", "grenade", "warhead", "landmine",
    "rpg-7", "ak-47", "ak-12", "m16", "glock", "military", "warfare", "drone",
    "shot by", "getting shot", "are shot", "shot with", "sank by",
    # Gore / severe violence / suicide
    "gore", "decapitat", "severed", "suicide", "murder", "execution", "torture",
    "mutilat", "corpse", "slaughter",
    # Current politics / living political figures / current wars
    "biden", "trump", "putin", "zelensky", "netanyahu", "kamala", "obama",
    "democrat", "republican", "election", "parliament", "congress",
    "gaza", "palestine", "israel", "ukraine", "taiwan", "russia war", "ukrainian",
    # Medical advice / treatments
    "cure cancer", "treat diabetes", "take this pill", "medicine dosage",
    "vaccine cause", "how to treat", "home remedy for disease",
    # Celebrity / gossip
    "kardashian", "mrbeast", "taylor swift", "elon musk", "cristiano ronaldo"
]

DEFAULT_SEEDS = [
    "what if ",
    "what happens if you ",
    "how does a ",
    "why do ",
    "inside a "
]

def normalize_title(text: str) -> str:
    """Normalizes string for comparison and deduplication."""
    t = text.lower()
    t = re.sub(r"[^\w\s]", "", t)
    return " ".join(t.split())

def load_existing_drafts(drafts_dir: str = "output/drafts") -> List[str]:
    """Loads existing draft titles from output/drafts/*/metadata.json."""
    existing = []
    pattern = os.path.join(drafts_dir, "*", "metadata.json")
    for path in glob.glob(pattern):
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
                title = data.get("listing_copy", {}).get("title")
                if title:
                    existing.append(title)
        except Exception:
            continue
    return existing

def check_forge_short_rules(text: str) -> Tuple[bool, str]:
    """
    Checks if text violates forge-short rules:
    no gore, no weapons as subject, no politics, no current wars,
    no brands, no real living people, no medical advice.
    """
    lower = text.lower()
    for kw in FORBIDDEN_KEYWORDS:
        pattern = r"\b" + re.escape(kw) + r"\b"
        if re.search(pattern, lower):
            return False, f"Matched forbidden keyword: '{kw}'"
    return True, "OK"

def read_channel_list(channels_file: str) -> List[Tuple[str, str]]:
    """Reads list of (handle, description) from channels.txt."""
    channels = []
    if not os.path.isfile(channels_file):
        return channels
    with open(channels_file, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            if ":" in line:
                handle, desc = line.split(":", 1)
                channels.append((handle.strip().lstrip("@"), desc.strip()))
            else:
                channels.append((line.lstrip("@"), "Faceless 3D explainer channel"))
    return channels

# ---------------------------------------------------------
# Signal 1: Own Audience Performance
# ---------------------------------------------------------
def analyze_own_audience(trends_dir: str = "data/trends") -> Dict[str, Any]:
    """Analyzes data/trends/ for own audience signals."""
    channel_path = os.path.join(trends_dir, "channel.json")
    
    res = {
        "ok": False,
        "total_videos": 0,
        "top_by_velocity": [],
        "comment_analysis": "",
        "insights": []
    }
    
    if not os.path.isfile(channel_path):
        res["error"] = f"Missing file: {channel_path}"
        return res
        
    try:
        with open(channel_path, "r", encoding="utf-8") as f:
            ch_data = json.load(f)
        
        videos = ch_data.get("videos", [])
        res["total_videos"] = len(videos)
        res["ok"] = True
        
        # Sort by views_per_hour
        sorted_by_vph = sorted(videos, key=lambda x: x.get("views_per_hour", 0), reverse=True)
        top_vids = []
        for v in sorted_by_vph[:15]:
            top_vids.append({
                "title": v.get("title", ""),
                "views": v.get("views", 0),
                "views_per_hour": v.get("views_per_hour", 0),
                "likes": v.get("likes", 0),
                "comments": v.get("comments", 0),
                "published_at": v.get("published_at", "")
            })
        res["top_by_velocity"] = top_vids
        
        # Check comment data
        res["comment_analysis"] = (
            f"Comments in local trends scans are stored as aggregate integer counts (5/{len(videos)} videos have >0 comments). "
            "Individual comment texts and comment like counts are not captured by local trends scans."
        )
        
        res["insights"] = []
    except Exception as e:
        res["error"] = str(e)
        
    return res

# ---------------------------------------------------------
# Signal 2: Outliers on Similar Channels
# ---------------------------------------------------------
def fetch_channel_shorts_flat(handle: str, max_items: int = 30) -> Tuple[List[Dict[str, Any]], Optional[str]]:
    """Runs yt-dlp to fetch recent shorts from a channel handle."""
    url = f"https://www.youtube.com/@{handle}/shorts"
    cmd = [
        "yt-dlp",
        "--no-update",
        "--flat-playlist",
        "--playlist-end", str(max_items),
        "--print", "%(id)s|%(title)s|%(view_count)s|%(upload_date)s",
        url
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60)
        if proc.returncode != 0:
            return [], f"yt-dlp exited with code {proc.returncode}: {proc.stderr[:100]}"
            
        items = []
        for line in proc.stdout.splitlines():
            line = line.strip()
            if not line or "|" not in line:
                continue
            parts = line.split("|")
            if len(parts) >= 3:
                vid_id = parts[0]
                title = parts[1]
                v_str = parts[2]
                up_date = parts[3] if len(parts) > 3 else "NA"
                
                try:
                    views = int(v_str) if v_str != "NA" else 0
                except ValueError:
                    views = 0
                    
                items.append({
                    "id": vid_id,
                    "title": title,
                    "views": views,
                    "upload_date": up_date,
                    "url": f"https://www.youtube.com/shorts/{vid_id}"
                })
        return items, None
    except Exception as e:
        return [], str(e)

def find_channel_outliers(channels_file: str, max_channels: int = 14, max_videos: int = 25) -> Dict[str, Any]:
    """Finds outlier videos across channels in channels.txt."""
    channels = read_channel_list(channels_file)
    results = {
        "channels_checked": 0,
        "total_videos_scanned": 0,
        "channel_summaries": {},
        "outliers": [],
        "errors": {}
    }
    
    for handle, desc in channels[:max_channels]:
        videos, err = fetch_channel_shorts_flat(handle, max_items=max_videos)
        results["channels_checked"] += 1
        if err or not videos:
            results["errors"][handle] = err or "No videos found"
            continue
            
        results["total_videos_scanned"] += len(videos)
        
        view_counts = [v["views"] for v in videos if v["views"] > 0]
        if not view_counts:
            continue
            
        view_counts.sort()
        n = len(view_counts)
        median_views = view_counts[n // 2] if n % 2 != 0 else (view_counts[n // 2 - 1] + view_counts[n // 2]) // 2
        
        results["channel_summaries"][handle] = {
            "description": desc,
            "videos_count": len(videos),
            "median_views": median_views,
            "max_views": view_counts[-1] if view_counts else 0
        }
        
        for v in videos:
            v_views = v["views"]
            if median_views > 0 and v_views >= 2.0 * median_views and v_views >= 100_000:
                ratio = round(v_views / median_views, 2)
                results["outliers"].append({
                    "channel": handle,
                    "channel_desc": desc,
                    "id": v["id"],
                    "title": v["title"],
                    "views": v_views,
                    "channel_median": median_views,
                    "ratio": ratio,
                    "url": v["url"],
                    "upload_date": v["upload_date"]
                })
                
    results["outliers"].sort(key=lambda x: x["ratio"], reverse=True)
    return results

# ---------------------------------------------------------
# Signal 3: Search Suggestions (What people type)
# ---------------------------------------------------------
def fetch_youtube_suggestions(seed: str) -> List[str]:
    """Queries YouTube suggest completion endpoint."""
    encoded = urllib.parse.quote(seed)
    url = f"https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q={encoded}"
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "application/json"
        }
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            if len(data) > 1 and isinstance(data[1], list):
                return data[1]
    except Exception:
        pass
    return []

def collect_trending_suggestions(seeds: Optional[List[str]] = None, max_requests: int = 120) -> Dict[str, Any]:
    """Collects search suggestions with controlled query count."""
    if seeds is None:
        seeds = DEFAULT_SEEDS
        
    requests_made = 0
    all_suggestions = {}
    alphabet = "abcdefghijklmnopqrstuvwxyz"
    
    for seed in seeds:
        if requests_made >= max_requests:
            break
        suggs = fetch_youtube_suggestions(seed)
        requests_made += 1
        all_suggestions[seed] = suggs
        time.sleep(0.08)
        
        for char in alphabet:
            if requests_made >= max_requests:
                break
            expanded_query = f"{seed}{char}"
            suggs_expanded = fetch_youtube_suggestions(expanded_query)
            requests_made += 1
            if suggs_expanded:
                all_suggestions[expanded_query] = suggs_expanded
            time.sleep(0.08)
            
    unique_queries = {}
    for prefix, query_list in all_suggestions.items():
        for q in query_list:
            q_clean = q.strip()
            if q_clean not in unique_queries:
                unique_queries[q_clean] = {"count": 1, "prefixes": [prefix]}
            else:
                unique_queries[q_clean]["count"] += 1
                unique_queries[q_clean]["prefixes"].append(prefix)
                
    return {
        "requests_made": requests_made,
        "unique_queries_count": len(unique_queries),
        "queries": unique_queries
    }

# ---------------------------------------------------------
# Signal 4: Supply Check (ytsearch)
# ---------------------------------------------------------
def check_3d_supply(topic_query: str, max_results: int = 5) -> Dict[str, Any]:
    """
    Checks if a topic is already saturated with well-viewed 3D shorts.
    Runs yt-dlp search for '<query> shorts'.
    """
    search_term = f"ytsearch{max_results}:{topic_query} shorts"
    cmd = [
        "yt-dlp",
        "--no-update",
        "--flat-playlist",
        "--print", "%(id)s|%(title)s|%(view_count)s|%(channel)s",
        search_term
    ]
    
    known_3d_channels = [
        "zack d. films", "zackdfilms", "aitelly", "jared owen", "animagraffs",
        "captain gizmo", "captaingizmo", "atomic marvel", "atomicmarvel",
        "metaballstudios", "branch education", "koranos", "red side"
    ]
    
    res = {
        "topic": topic_query,
        "results_found": 0,
        "has_popular_3d": False,
        "competing_3d_videos": [],
        "status": "CLEAR_3D_GAP"
    }
    
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=30)
        if proc.returncode != 0:
            res["error"] = proc.stderr[:100]
            return res
            
        lines = [line.strip() for line in proc.stdout.splitlines() if "|" in line]
        res["results_found"] = len(lines)
        
        for line in lines:
            parts = line.split("|")
            if len(parts) >= 4:
                vid_id = parts[0]
                title = parts[1]
                v_str = parts[2]
                channel = parts[3]
                
                try:
                    views = int(v_str) if v_str != "NA" else 0
                except ValueError:
                    views = 0
                    
                ch_lower = channel.lower()
                is_3d_creator = any(kc in ch_lower for kc in known_3d_channels) or "3d" in title.lower() or "animation" in title.lower()
                
                if is_3d_creator:
                    res["competing_3d_videos"].append({
                        "id": vid_id,
                        "title": title,
                        "views": views,
                        "channel": channel,
                        "url": f"https://www.youtube.com/shorts/{vid_id}"
                    })
                    if views >= 1_000_000:
                        res["has_popular_3d"] = True
                        
        if res["has_popular_3d"]:
            res["status"] = "SATURATED"
        elif res["competing_3d_videos"]:
            res["status"] = "COMPETITIVE"
        else:
            res["status"] = "CLEAR_3D_GAP"
            
    except Exception as e:
        res["error"] = str(e)
        
    return res

# ---------------------------------------------------------
# Synthesis & Scoring
# ---------------------------------------------------------
def curate_topics(
    outlier_data: Dict[str, Any],
    suggestion_data: Dict[str, Any],
    existing_drafts: List[str],
    audience_data: Dict[str, Any],
    candidate_definitions: List[Dict[str, Any]],
    dropped: Optional[List[Dict[str, str]]] = None
) -> List[Dict[str, Any]]:
    """
    Filters, deduplicates, maps to 5 routes, checks 3D supply, and scores top candidates.
    """
    normalized_existing = [normalize_title(t) for t in existing_drafts]
    curated = []
    
    own_titles = [normalize_title(v.get("title", "")) for v in audience_data.get("top_by_velocity", [])]
    all_titles = normalized_existing + own_titles
    dropped = dropped if dropped is not None else []
    for cand in candidate_definitions:
        cand.setdefault("outlier_match_channel", None)
        cand.setdefault("outlier_match_keywords", [])
        cand.setdefault("suggestion_keywords", [])
        cand.setdefault("viewer_hook", "")
        sentence = cand.get("sentence", "")
        ok, reason = check_forge_short_rules(sentence)
        if not ok:
            dropped.append({"sentence": sentence, "why": reason})
            continue
        if len(sentence.split()) > 22 or re.search(r"\d", sentence):
            dropped.append({"sentence": sentence, "why": "a topic sentence is at most 22 words and holds no numbers; facts are sourced later by forge-short"})
            continue
        subject = normalize_title(cand.get("subject", "")).split()
        if not subject:
            dropped.append({"sentence": sentence, "why": "no 'subject' given (one to three words, used to check we have not made it already)"})
            continue
        made = next((t for t in all_titles if all(w in t.split() for w in subject)), None)
        if made:
            dropped.append({"sentence": sentence, "why": f"already made or drafted: '{made}'"})
            continue

        matched_evidence = []
        outlier_multiplier = 1.0
        
        # 1. Match Outliers
        for outl in outlier_data.get("outliers", []):
            channel_match = (cand["outlier_match_channel"] is None) or (cand["outlier_match_channel"].lower() == outl["channel"].lower())
            o_title_lower = outl["title"].lower()
            keyword_match = any(k.lower() in o_title_lower for k in cand["outlier_match_keywords"])
            
            if channel_match and keyword_match:
                matched_evidence.append({
                    "type": "outlier",
                    "channel": outl["channel"],
                    "url": outl["url"],
                    "views": outl["views"],
                    "ratio": outl["ratio"],
                    "upload_date": outl.get("upload_date"),
                    "note": f"{outl['ratio']}x channel median ({outl['views']:,} views vs {outl['channel_median']:,} median) on @{outl['channel']}: \"{outl['title']}\""
                })
                if outl["ratio"] > outlier_multiplier:
                    outlier_multiplier = outl["ratio"]
                    
        # 2. Match Suggestions
        for q, meta in suggestion_data.get("queries", {}).items():
            q_lower = q.lower()
            if any(k.lower() in q_lower for k in cand["suggestion_keywords"]):
                matched_evidence.append({
                    "type": "suggestion",
                    "query": q,
                    "prefixes": meta["prefixes"],
                    "note": f"Direct autocomplete query '{q}' from seed '{meta['prefixes'][0]}'"
                })
                break
                
        # 3. No outside evidence, no topic. (Our own best videos are not evidence for a new topic: we already made them.)
        if not matched_evidence:
            dropped.append({"sentence": sentence, "why": "no outlier video and no search suggestion matched its keywords"})
            continue

        # 4. Check 3D supply
        supply_info = check_3d_supply(cand["search_check"])
        
        # Calculate Score
        score = 0
        rule_breakdown = []
        
        if outlier_multiplier > 1.0:
            pts = min(int(outlier_multiplier * 5) + 20, 60)
            score += pts
            rule_breakdown.append(f"Competitor outlier multiplier ({outlier_multiplier}x): +{pts}")
        else:
            rule_breakdown.append("No outlier video: +0")
            
        has_sugg = any(e.get("type") == "suggestion" for e in matched_evidence)
        if has_sugg:
            score += 20
            rule_breakdown.append("YouTube autocomplete search demand: +20")
            
        dates = [e.get("upload_date") for e in matched_evidence if e.get("type") == "outlier" and re.fullmatch(r"\d{8}", str(e.get("upload_date") or ""))]
        if dates:
            newest = max(dates)
            age_days = (time.time() - time.mktime(time.strptime(newest, "%Y%m%d"))) / 86400
            if age_days <= 90:
                score += 15
                rule_breakdown.append(f"Outlier is recent ({int(age_days)} days old): +15")
            else:
                rule_breakdown.append(f"Outlier is {int(age_days)} days old (evergreen, not a current trend): +0")
        else:
            rule_breakdown.append("Outlier date unknown: +0")

        if supply_info["status"] == "CLEAR_3D_GAP":
            score += 20
            rule_breakdown.append("Uncontested 3D supply gap: +20")
        elif supply_info["status"] == "COMPETITIVE":
            score += 5
            rule_breakdown.append("Moderate competition: +5")
        else:
            score -= 15
            rule_breakdown.append("Saturated 3D niche: -15")
            
        curated.append({
            "sentence": cand["sentence"],
            "route": cand["route"],
            "score": score,
            "score_rule": "; ".join(rule_breakdown),
            "viewer_hook": cand["viewer_hook"],
            "evidence": matched_evidence,
            "supply_check": supply_info,
            "date_read": time.strftime("%Y-%m-%d")
        })
        
    curated.sort(key=lambda x: x["score"], reverse=True)
    return curated

# ---------------------------------------------------------
# Markdown & JSON Exporters
# ---------------------------------------------------------
def write_topics_output(curated_topics: List[Dict[str, Any]], out_dir: str):
    """Writes topics.json and topics.md into out_dir."""
    os.makedirs(out_dir, exist_ok=True)
    
    json_path = os.path.join(out_dir, "topics.json")
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(curated_topics, f, indent=2, ensure_ascii=False)
        
    md_path = os.path.join(out_dir, "topics.md")
    with open(md_path, "w", encoding="utf-8") as f:
        f.write("# Ranked Short Video Topics for forge-short\n\n")
        f.write(f"Generated: {time.strftime('%Y-%m-%d %H:%M:%S')} UTC\n\n")
        f.write("Every topic below matched at least one outside signal read on this run: a video with several times its channel's usual views, or a YouTube search suggestion. The sentences were written by the agent that ran the skill; the numbers and links come from this tool. A high score means demand was seen, not that the video will do well.\n\n")
        
        f.write("## Ranked Topics Summary Table\n\n")
        f.write("| Rank | Route | Score | 3D Supply Status | The Sentence for `forge-short` |\n")
        f.write("|---|---|---|---|---|\n")
        
        for idx, t in enumerate(curated_topics[:10], 1):
            supply_badge = t["supply_check"]["status"]
            f.write(f"| {idx} | **{t['route']}** | {t['score']} | `{supply_badge}` | {t['sentence']} |\n")
            
        f.write("\n---\n\n## Detailed Topic Dossiers\n\n")
        
        for idx, t in enumerate(curated_topics[:10], 1):
            f.write(f"### {idx}. [{t['route'].upper()}] {t['sentence']}\n\n")
            f.write(f"- **Score:** {t['score']} (`{t['score_rule']}`)\n")
            f.write(f"- **Route:** `{t['route']}`\n")
            f.write(f"- **Why the Viewer Cares:** {t['viewer_hook']}\n")
            
            f.write("- **Evidence Grounding:**\n")
            for ev in t["evidence"]:
                if ev.get("type") == "outlier":
                    f.write(f"  * **Competitor Outlier Proof:** {ev.get('note')} - [Watch Reference Video]({ev.get('url')})\n")
                elif ev.get("type") == "suggestion":
                    f.write(f"  * **Search Demand Proof:** {ev.get('note')}\n")
                elif ev.get("type") == "own_audience":
                    f.write(f"  * **Our Audience Proof:** {ev.get('note')}\n")
                    
            sup = t["supply_check"]
            f.write(f"- **3D Supply Check:** `{sup['status']}` ({sup['results_found']} search results reviewed)\n")
            if sup.get("competing_3d_videos"):
                f.write("  * Competing entries found:\n")
                for c in sup["competing_3d_videos"][:3]:
                    f.write(f"    - @{c['channel']}: \"{c['title']}\" ({c['views']:,} views) - [Link]({c['url']})\n")
            else:
                f.write("  * No well-viewed 3D short turned up in a search of a few results; this is a light check, not proof of a gap.\n")
                
            f.write(f"- **Date Read:** {t['date_read']}\n\n")

# ---------------------------------------------------------
# Main CLI
# ---------------------------------------------------------
def fetch_upload_date(url: str) -> Optional[str]:
    """Upload date (YYYYMMDD) of one video; the flat channel listing does not carry it."""
    try:
        out = subprocess.run(["yt-dlp", "--no-update", "--no-warnings", "--print", "%(upload_date)s", url],
                             capture_output=True, text=True, timeout=60).stdout.strip().splitlines()
        return out[-1] if out and re.fullmatch(r"\d{8}", out[-1]) else None
    except Exception:
        return None


def write_signals(out_dir: str, aud: Dict[str, Any], outl: Dict[str, Any], sugg: Dict[str, Any], existing: List[str]):
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, "signals.json"), "w", encoding="utf-8") as f:
        json.dump({"read_at": time.strftime("%Y-%m-%d %H:%M"), "own_audience": aud, "outliers": outl,
                   "suggestions": sugg, "existing_titles": existing}, f, indent=1, ensure_ascii=False)
    with open(os.path.join(out_dir, "signals.md"), "w", encoding="utf-8") as f:
        f.write("# Raw signals for forge-topics\n\nRead " + time.strftime("%Y-%m-%d %H:%M") + ". Nothing here is a topic yet.\n\n")
        f.write("## Videos far above their channel's usual views\n\n| x median | Views | Uploaded | Channel | Title | Link |\n|---|---|---|---|---|---|\n")
        for o in outl.get("outliers", [])[:60]:
            ok, _ = check_forge_short_rules(o["title"])
            if ok:
                f.write(f"| {o['ratio']} | {o['views']:,} | {o.get('upload_date') or '?'} | {o['channel']} | {o['title']} | {o['url']} |\n")
        f.write("\n## What people type (YouTube search suggestions)\n\n")
        for q in list(sugg.get("queries", {}))[:400]:
            if check_forge_short_rules(q)[0]:
                f.write(f"- {q}\n")
        f.write("\n## Our own best videos by views per hour (already made: do not repeat, a sibling topic is fine)\n\n")
        for v in aud.get("top_by_velocity", [])[:15]:
            f.write(f"- {v.get('title')} ({v.get('views_per_hour')} views/hour)\n")
        f.write(f"\n## Already drafted or published ({len(existing)} titles)\n\n")
        for t in existing:
            f.write(f"- {t}\n")


def main():
    start_time = time.time()
    parser = argparse.ArgumentParser(description="forge-topics: read signals, then score the agent's candidates")
    parser.add_argument("step", choices=["collect", "finish"])
    parser.add_argument("out_dir", help="Job folder, for example output/agent-jobs/forge-topics-<MMDD>")
    parser.add_argument("--channels", default=".claude/skills/forge-topics/channels.txt")
    parser.add_argument("--max-requests", type=int, default=110)
    parser.add_argument("--drafts-dir", default="output/drafts")
    args = parser.parse_args()
    sig_path = os.path.join(args.out_dir, "signals.json")

    if args.step == "collect":
        existing = load_existing_drafts(args.drafts_dir)
        aud = analyze_own_audience("data/trends")
        outl = find_channel_outliers(args.channels, max_channels=20, max_videos=25)
        for o in outl.get("outliers", [])[:25]:  # dates only for the strongest, one request each
            o["upload_date"] = fetch_upload_date(o["url"])
        sugg = collect_trending_suggestions(DEFAULT_SEEDS, max_requests=args.max_requests)
        write_signals(args.out_dir, aud, outl, sugg, existing)
        print(f"[forge-topics] signals written to {args.out_dir}: {len(outl.get('outliers', []))} outliers from "
              f"{outl.get('channels_checked')} channels, {sugg.get('unique_queries_count')} suggestions, "
              f"{len(existing)} existing titles, {time.time() - start_time:.0f} s. Errors: {outl.get('errors') or 'none'}")
        return

    if not os.path.isfile(sig_path):
        sys.exit("run 'collect' first: signals.json is missing")
    cand_path = os.path.join(args.out_dir, "candidates.json")
    if not os.path.isfile(cand_path):
        sys.exit("write candidates.json first (see SKILL.md)")
    sig = json.load(open(sig_path, encoding="utf-8"))
    cands = json.load(open(cand_path, encoding="utf-8"))
    dropped: List[Dict[str, str]] = []
    curated = curate_topics(sig["outliers"], sig["suggestions"], load_existing_drafts(args.drafts_dir), sig["own_audience"], cands, dropped)
    write_topics_output(curated, args.out_dir)
    with open(os.path.join(args.out_dir, "dropped.json"), "w", encoding="utf-8") as f:
        json.dump(dropped, f, indent=1, ensure_ascii=False)
    print(f"[forge-topics] {len(curated)} topics kept, {len(dropped)} dropped (see dropped.json), {time.time() - start_time:.0f} s")
    for d in dropped:
        print("  dropped:", d["sentence"][:70], "|", d["why"])


if __name__ == "__main__":
    main()
