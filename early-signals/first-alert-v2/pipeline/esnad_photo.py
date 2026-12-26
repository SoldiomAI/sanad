"""Offline Arabic image review for public publisher statements. No posting or notifications."""
from __future__ import annotations
import argparse, datetime, hashlib, json, pathlib, re, subprocess

MODEL = 'e3206d3dc87fd50c24a0fb9f01838615911d25168f4e64415244b67d2bb3e729'
def candidate(photo, data, url, posted):
    # Only a local input is read. No external content or shell interpolation.
    if not re.fullmatch(r'https://t\.me/[A-Za-z0-9_]{3,40}/[1-9]\d{0,17}', url):
        raise ValueError('Telegram permalink required')
    at = datetime.datetime.fromisoformat(posted.replace('Z','+00:00'))
    if at.tzinfo is None or at > datetime.datetime.now(datetime.timezone.utc):
        raise ValueError('Timestamp needs an offset and cannot be in the future')
    if hashlib.sha256((data/'ara.traineddata').read_bytes()).hexdigest()!=MODEL:
        raise ValueError('Expected the recorded Arabic tessdata_fast model')
    if photo.stat().st_size > 6*1024*1024:
        raise ValueError('Large input')
    raw = photo.read_bytes()
    if not raw.startswith((b'\xff\xd8\xff',b'\x89PNG\r\n\x1a\n')):
        raise ValueError('JPEG or PNG required')
    p = subprocess.run(['tesseract','stdin','stdout','--tessdata-dir',str(data.resolve()),
                        '-l','ara','--psm','6'],input=raw,check=True,capture_output=True,timeout=20)
    lines = [line.strip()[:260] for line in p.stdout.decode().splitlines() if len(re.findall('[ء-ي]',line))>=6]
    return dict(url=url.lower(), posted=at.astimezone(datetime.timezone.utc).isoformat(),
                sha256=hashlib.sha256(raw).hexdigest(), status='review_required',notify=False,
                candidate_lines=lines[:32])

if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('photo',type=pathlib.Path)
    cli.add_argument('--data',type=pathlib.Path,required=True)
    cli.add_argument('--url',required=True)
    cli.add_argument('--posted',required=True)
    print(json.dumps(candidate(**vars(cli.parse_args())),ensure_ascii=False,indent=2))
