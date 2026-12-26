#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
SANAD — Full-Power Live Sources (Telegram + X/Twitter + YouTube)
Collects from all live sources and outputs in news.json format.
This module supplements the existing RSS-based pipeline.
"""
import json, os, re, sys, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser

# ── Configured public Telegram channels ─────────────────────────────────────
TELEGRAM_CHANNELS = [
    {"handle": "Alqabas", "title": "Al-Qabas Kuwait", "cat": "Kuwait & Gulf"},
    {"handle": "alarabiya", "title": "Al Arabiya Breaking", "cat": "Middle East"},
    {"handle": "ajanews", "title": "Al Jazeera Breaking", "cat": "Breaking News"},
    {"handle": "Liveuamap", "title": "Liveuamap · Maritime OSINT", "cat": "Maritime"},
    {"handle": "AuroraIntel", "title": "Aurora Intel · Naval OSINT", "cat": "Maritime"},
    {"handle": "Middle_East_Spectator", "title": "Middle East Spectator", "cat": "Middle East"},
    {"handle": "thehackernews", "title": "The Hacker News", "cat": "Cyber"},
    {"handle": "bleepingcomputer", "title": "BleepingComputer", "cat": "Cyber"},
    {"handle": "vxunderground", "title": "vx-underground", "cat": "Cyber"},
    {"handle": "DiscloseTV", "title": "Disclose.tv", "cat": "Breaking"},
]

def _http_get(url, timeout=15, headers=None):
    """Safe HTTP GET with timeout."""
    hdrs = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, headers=hdrs)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.read().decode("utf-8", errors="ignore")
    except Exception:
        return None

MAX_AGE = timedelta(hours=48)
_ATOM = "{http://www.w3.org/2005/Atom}"
_YT = "{http://www.youtube.com/xml/schemas/2015}"


def _published(value, now):
    """Require an actual publication time with an explicit UTC offset."""
    if not isinstance(value, str):
        return None
    try:
        t = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
        if t.tzinfo is None:
            return None
        t = t.astimezone(timezone.utc)
    except (ValueError, OverflowError):
        return None
    if now - MAX_AGE <= t <= now:
        return t.strftime("%Y-%m-%dT%H:%M:%SZ")
    return None


def _item(platform, text, src, link, at, **extra):
    return {
        "platform": platform, "head": text[:200], "text": text,
        "src": src, "link": link, "at": at,
        "grade": "", "score": None, "isnad": "", "live": True, **extra,
    }


def _latest(rows, seen, limit):
    """Keep one canonical post per permalink, newest first."""
    kept = []
    for row in sorted(rows, key=lambda item: item["at"], reverse=True):
        if row["link"] in seen:
            continue
        seen.add(row["link"])
        kept.append(row)
        if len(kept) == limit:
            break
    return kept


_BOILERPLATE = re.compile(
    r"^(?:if you have telegram\b|(?:view|open|join) (?:in )?telegram\b|"
    r"(?:this )?(?:media|video|message|photo|file) (?:is |can(?:not|'t) be )?"
    r"(?:not supported|unavailable|displayed|viewed)|"
    r"(?:you can )?view (?:this )?(?:post|message|media) in telegram|"
    r"هذه (?:الوسائط|الرسالة) غير (?:مدعومة|متاحة)|افتح في تيليجرام|"
    r"(?:https?://|www\.|t\.me/)\S+$)", re.I,
)


class _TelegramPage(HTMLParser):
    """Bind text, post ID and timestamp inside one public message widget."""

    def __init__(self, channel, now):
        super().__init__()
        self.channel = channel
        self.now = now
        self.rows = []
        self.depth = 0
        self.post = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        classes = (attrs.get("class") or "").split()
        if tag == "div":
            self.depth += 1
            if "tgme_widget_message" in classes:
                self.post = None
                post = attrs.get("data-post") or ""
                handle = self.channel["handle"]
                if re.fullmatch(re.escape(handle) + r"/[1-9][0-9]*", post, re.I | re.ASCII):
                    self.post = post
                    self.root_depth = self.depth
                    self.text_depth = None
                    self.parts = []
                    self.in_date = False
                    self.at = None
                return
        if not self.post:
            return
        if tag == "div" and "tgme_widget_message_text" in classes:
            self.text_depth = self.depth
        elif self.text_depth:
            if tag == "br":
                self.parts.append(" ")
        elif tag == "a" and "tgme_widget_message_date" in classes:
            href = (attrs.get("href") or "").lower()
            self.in_date = href == "https://t.me/" + self.post.lower()
        elif tag == "time" and self.in_date:
            self.at = _published(attrs.get("datetime"), self.now)

    def handle_data(self, data):
        if self.post and self.text_depth:
            self.parts.append(data)

    def handle_endtag(self, tag):
        if tag == "a" and self.post:
            self.in_date = False
        if tag != "div":
            return
        if self.post:
            if self.depth == self.text_depth:
                self.text_depth = None
            if self.depth == self.root_depth:
                text = " ".join("".join(self.parts).split())
                if self.at and len(text) >= 20 and not _BOILERPLATE.match(text):
                    handle = self.channel["handle"]
                    link = f"https://t.me/{handle}/{self.post.split('/')[1]}"
                    self.rows.append(_item(
                        "telegram", text, f"Telegram @{handle}", link, self.at,
                        channel=f"@{handle}", channel_title=self.channel["title"],
                        cat=self.channel["cat"],
                    ))
                self.post = None
        self.depth = max(0, self.depth - 1)


def harvest_telegram():
    """Read only identifiable recent public messages from configured channels."""
    results, seen = [], set()
    for ch in TELEGRAM_CHANNELS:
        if not re.fullmatch(r"[A-Za-z0-9_]{1,32}", ch["handle"]):
            continue
        page = _http_get(f"https://t.me/s/{ch['handle']}", timeout=15)
        if not page:
            continue
        parser = _TelegramPage(ch, datetime.now(timezone.utc))
        try:
            parser.feed(page)
            parser.close()
        except (ValueError, AssertionError):
            continue
        results.extend(_latest(parser.rows, seen, 10))
    return results


def harvest_x():
    """Read existing local cache only. Require an attributable status URL."""
    cache_file = os.path.join(os.path.dirname(__file__), "..", "data", "x_posts.json")
    try:
        with open(cache_file, encoding="utf-8") as f:
            cached = json.load(f)
    except (OSError, ValueError):
        return []
    if not isinstance(cached, dict) or not isinstance(cached.get("posts"), list):
        return []
    rows, now = [], datetime.now(timezone.utc)
    for post in cached["posts"]:
        if not isinstance(post, dict):
            continue
        match = re.fullmatch(
            r"https://(?:www\.)?(?:twitter|x)\.com/([a-z0-9_]{1,15})/status/([1-9][0-9]*)/?(?:\?[^#\s]*)?",
            str(post.get("url", "")), re.I | re.ASCII,
        )
        text = post.get("text")
        at = _published(post.get("published_at"), now)
        if not match or not at or not isinstance(text, str) or not text.strip():
            continue
        author, status = match.groups()
        if str(post.get("author") or author).lstrip("@").lower() != author.lower():
            continue
        link = f"https://x.com/{author.lower()}/status/{status}"
        rows.append(_item("x", text.strip(), f"X @{author}", link, at))
    return _latest(rows, set(), 20)


def harvest_youtube():
    """Opt in via comma-separated SANAD_YOUTUBE_CHANNEL_IDS. No sample feeds."""
    results, seen = [], set()
    channel_ids = os.environ.get("SANAD_YOUTUBE_CHANNEL_IDS", "").split(",")
    for channel_id in dict.fromkeys(s.strip() for s in channel_ids):
        if not re.fullmatch(r"UC[A-Za-z0-9_-]{22}", channel_id):
            continue
        feed_url = f"https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}"
        feed = _http_get(feed_url, timeout=15)
        if not feed:
            continue
        try:
            root = ET.fromstring(feed)
        except ET.ParseError:
            continue
        if root.tag != _ATOM + "feed" or root.findtext(_YT + "channelId") != channel_id:
            continue
        name = (root.findtext(_ATOM + "title") or "").strip() or channel_id
        rows, now = [], datetime.now(timezone.utc)
        for entry in root.findall(_ATOM + "entry"):
            video_id = entry.findtext(_YT + "videoId") or ""
            if entry.findtext(_YT + "channelId") != channel_id:
                continue
            if not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
                continue
            at = _published(entry.findtext(_ATOM + "published"), now)
            title = (entry.findtext(_ATOM + "title") or "").strip()
            if at and title:
                link = f"https://www.youtube.com/watch?v={video_id}"
                rows.append(_item("youtube", title, f"YouTube · {name}", link, at))
        results.extend(_latest(rows, seen, 10))
    return results


def collect_all_sources():
    """Collect from all live sources."""
    items = []
    items.extend(harvest_telegram())
    items.extend(harvest_x())
    items.extend(harvest_youtube())
    return items

def main():
    """Write a candidate snapshot to stdout only. No automatic publication."""
    cats = {}
    for item in collect_all_sources():
        category = item.get("cat") or item.get("platform") or "Other"
        cats.setdefault(category, []).append(item)
    json.dump({
        "updated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "cats": cats,
        "source": "esnad-review",
    }, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main()
