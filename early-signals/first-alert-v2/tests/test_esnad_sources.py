"""Offline regression tests for SANAD's public-source collector."""
import importlib.util
import json
import os
from datetime import datetime, timezone
from pathlib import Path
import unittest
from unittest.mock import mock_open, patch


spec = importlib.util.spec_from_file_location(
    "esnad_sources", Path(__file__).resolve().parents[1] / "pipeline" / "esnad_sources.py"
)
live = importlib.util.module_from_spec(spec)
spec.loader.exec_module(live)

CHANNEL = {"handle": "World_News", "title": "Fixture", "cat": "Local"}
YT_ID = "UC" + "a" * 22
DATE = "2026-12-23T13:45:33+03:00"
UTC_DATE = "2026-12-23T10:45:33Z"


class FixedClock(datetime):
    @classmethod
    def now(cls, tz=None):
        return cls(2026, 12, 24, tzinfo=timezone.utc).astimezone(tz)


def message(post="world_news/123", href=None, stamp=DATE,
            text="An <b>example</b> &amp; another<br>message"):
    return f"""
    <div data-post="{post}" class="tgme_widget_message js-widget_message">
      <div class="tgme_widget_message_bubble">
        <div class="tgme_widget_message_text js-message_text">{text}</div>
        <a href="{href or 'https://t.me/' + post}" class="tgme_widget_message_date">
          <time class="time" datetime="{stamp}">12:00</time>
        </a>
      </div>
    </div>"""


def video(video_id="abc_def-123", channel=YT_ID, stamp=DATE):
    return f"""<entry>
      <yt:channelId>{channel}</yt:channelId><yt:videoId>{video_id}</yt:videoId>
      <title>Local &amp; regional</title><published>{stamp}</published>
      <updated>2026-12-23T23:30:00Z</updated>
    </entry>"""


def feed(entries, channel=YT_ID):
    return f"""<feed xmlns="http://www.w3.org/2005/Atom"
                     xmlns:yt="http://www.youtube.com/xml/schemas/2015">
      <yt:channelId>{channel}</yt:channelId><title>Fixture</title>{entries}
    </feed>"""


class SourceTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.object(live, "datetime", FixedClock))
        self.enterContext(patch.object(live, "TELEGRAM_CHANNELS", [CHANNEL]))
        self.get = self.enterContext(patch.object(live, "_http_get", return_value=None))
        self.enterContext(patch.dict(os.environ, SANAD_YOUTUBE_CHANNEL_IDS=""))

    def test_exact_permalink_text_and_utc(self):
        self.get.return_value = message() * 2
        row, = live.harvest_telegram()
        self.assertEqual(row["link"], "https://t.me/World_News/123")
        self.assertEqual(row["head"], "An example & another message")
        self.assertEqual(row["at"], UTC_DATE)
        self.assertEqual(row["src"], "Telegram @World_News")
        self.assertEqual(row["grade"], "")
        self.assertIsNone(row["score"])

    def test_reject_wrong_channel_or_missing_matching_message_date(self):
        self.get.return_value = "".join([
            message("other/123"), message("World_News_2/123"),
            message("World_News/0"), message("World_News/abc"),
            message(href="https://t.me/World_News/124"),
            message(href="https://t.me/s/World_News"),
            message(href="https://t.me.example/World_News/123"),
            message().replace("tgme_widget_message_date", "forwarded"),
            message().replace("data-post=", "data-ref="),
        ])
        self.assertEqual(live.harvest_telegram(), [])

    def test_require_fresh_known_time_and_no_cross_widget_leak(self):
        self.get.return_value = "".join(
            message(stamp=value) for value in
            ("", "never", "2026-12-23T00:00:00", "2026-12-21T23:59:59Z",
             "2026-12-24T00:00:01Z", "2026-12-22T02:59:59+03:00")
        ) + message("World_News/124", stamp="2026-12-22T03:00:00+03:00")
        row, = live.harvest_telegram()
        self.assertEqual(row["link"], "https://t.me/World_News/124")
        self.assertEqual(row["at"], "2026-12-22T00:00:00Z")

    def test_discard_telegram_boilerplate(self):
        self.get.return_value = "".join(message(text=value) for value in (
            "This media is not supported in your browser.",
            "If you have Telegram, you can view and join the channel.",
            "https://t.me/World_News/999",
        ))
        self.assertEqual(live.harvest_telegram(), [])

    def test_take_newest_ten_not_first_ten(self):
        self.get.return_value = "".join(
            message(f"world_news/{i}", stamp=f"2026-12-23T{i:02d}:00:00Z")
            for i in range(1, 14)
        )
        rows = live.harvest_telegram()
        self.assertEqual([int(row["link"].split("/")[-1]) for row in rows], list(range(13, 3, -1)))

    def test_youtube_requires_configured_channel(self):
        self.assertEqual(live.harvest_youtube(), [])
        os.environ["SANAD_YOUTUBE_CHANNEL_IDS"] = "not-a-channel,UC0000"
        self.assertEqual(live.harvest_youtube(), [])
        self.get.assert_not_called()

    def test_youtube_validates_atom_identity_and_published_not_updated(self):
        os.environ["SANAD_YOUTUBE_CHANNEL_IDS"] = YT_ID + "," + YT_ID
        self.get.return_value = feed("".join([
            video(), video(), video("bad"), video("A" * 11, channel="UC" + "b" * 22),
            video("B" * 11, stamp=""), video("C" * 11, stamp="2026-12-21T22:00:00Z"),
            video("D" * 11, stamp="2026-12-25T22:00:00Z"),
        ]))
        row, = live.harvest_youtube()
        self.get.assert_called_once()
        self.assertEqual(row["head"], "Local & regional")
        self.assertEqual(row["at"], UTC_DATE)
        self.assertEqual(row["link"], "https://www.youtube.com/watch?v=abc_def-123")
        self.get.return_value = feed(video(), channel="UC" + "b" * 22)
        self.assertEqual(live.harvest_youtube(), [])
        self.get.return_value = "<bad"
        self.assertEqual(live.harvest_youtube(), [])

    def test_x_cache_requires_matching_status_and_publication_time(self):
        post = dict(text="Update", url="https://twitter.com/Example/status/317?foo=1",
                    published_at=DATE, author="@Example")
        posts = [None, post, dict(post, url="https://x.com/example/status/317"),
                 dict(post, author="other", url="https://x.com/example/status/318"),
                 dict(post, published_at="", url="https://x.com/example/status/319"),
                 dict(post, published_at="2026-12-20T09:00:00Z", url="https://x.com/example/status/320"),
                 dict(post, url="https://x.com/example")]
        with patch("builtins.open", mock_open(read_data=json.dumps({"posts": posts}))):
            row, = live.harvest_x()
        self.assertEqual(row["at"], UTC_DATE)
        self.assertEqual(row["link"], "https://x.com/example/status/317")

    def test_news_live_contract_without_disk_or_network(self):
        self.get.return_value = message()
        from io import StringIO
        with patch.object(live.sys, "stdout", new=StringIO()) as output, \
                patch.object(live, "harvest_x", return_value=[]), \
                patch("builtins.open", side_effect=AssertionError("Collector should not write files")):
            live.main()
            data = json.loads(output.getvalue())
        self.assertEqual(data["source"], "esnad-review")
        self.assertEqual(data["updated"], "2026-12-24T00:00:00+00:00")
        row, = data["cats"]["Local"]
        self.assertTrue({"head", "src", "grade", "link", "at", "platform", "live"} <= row.keys())


if __name__ == "__main__":
    unittest.main()
