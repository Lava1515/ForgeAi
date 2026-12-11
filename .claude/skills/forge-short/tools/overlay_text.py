"""Caption timing and opening title for the frame overlay."""

import json
import sys
import math
import re
from pathlib import Path

from PIL import ImageDraw


_EMOJI = re.compile(
    r"[0-9#*]\ufe0f?\u20e3|[\U0001F000-\U0001FAFF\u2600-\u27BF\ufe0f\ufe0e\u200d\U000E0020-\U000E007F]"
)


def load_title(job_dir):
    """Read the published title, or omit it from previews without metadata."""
    try:
        title = json.loads((Path(job_dir) / "publish.json").read_text(encoding="utf-8"))["title"]
    except FileNotFoundError:
        # Test frames may come before the title; the final overlay must not. Said loudly, so a missing title is never silent.
        print("WARNING: no publish.json yet, so this overlay has NO TITLE. Write publish.json (its title) before the final overlay.",
              file=sys.stderr)
        return ""
    title = " ".join(_EMOJI.sub("", title).split())
    return re.sub(r"\bWHAT IF\b", "What if", title)


def draw_title(image, t, title, font_at_size):
    """Draw one small line below the badge until 2 s."""
    if not title or t >= 2.0:
        return
    width, height = image.size
    draw = ImageDraw.Draw(image)
    size = max(1, round(40 * width / 1080))
    stroke = max(1, round(2 * width / 1080))
    # Keep the text clear of the right-side Shorts controls and below the counter.
    available = width * 0.66
    title_font = font_at_size(size)
    while draw.textlength(title, font=title_font) + 2 * stroke > available and size > 1:
        size -= 1
        title_font = font_at_size(size)
    draw.text((width * 0.45, height * 0.235), title, font=title_font, anchor="mm",
              fill=(255, 255, 255), stroke_width=stroke, stroke_fill=(10, 10, 14))


def caption_spans(chunks, shots, fps, *, hold=0.35, stop=None):
    """Return (first frame, exclusive end frame, words) for each caption."""
    cuts = sorted({shot["a"] for shot in shots if shot["a"] > 0 and shot.get("cut", True)})
    cut_frames = [math.ceil(cut * fps) for cut in cuts]
    start_times = [chunk[0][2] - 0.04 for chunk in chunks]
    starts = [max(0, math.ceil(time * fps)) for time in start_times]
    spans = []
    for i, chunk in enumerate(chunks):
        start = starts[i]
        next_start = starts[i + 1] if i + 1 < len(chunks) else None
        end_time = chunk[-1][3] + hold
        if stop is not None:
            end_time = min(end_time, stop)
        if next_start is not None:
            end_time = min(end_time, start_times[i + 1])
        end = math.ceil(end_time * fps)
        for cut, cut_frame in zip(cuts, cut_frames):
            if start < cut_frame < end and end_time - cut <= 0.4:
                end = cut_frame
                break

        # Keep short handoffs continuous without extending an old caption across a cut.
        if next_start is not None and 0 < next_start - end <= 2 and (stop is None or next_start / fps <= stop):
            boundary = next((cut for cut in cut_frames if end <= cut <= next_start), next_start)
            end = starts[i + 1] = boundary
        if start < end:
            spans.append((start, end, chunk))
    return spans
