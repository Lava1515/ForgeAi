"""Read-only YouTube Analytics for one ForgeAi channel: per-video watch numbers and the retention curve.
Needs a sign-in made after 2026-11-26 (it asks for yt-analytics.readonly) and the "YouTube Analytics API" enabled in the
Google Cloud project that owns YOUTUBE_CLIENT_ID. Never writes to YouTube. Prints no secrets.

  python scripts/yt_analytics.py <forgeai channel id>                 # every video of the last 28 days
  python scripts/yt_analytics.py <forgeai channel id> <video id> ...  # these videos, plus each one's retention curve
"""
import datetime, json, sys, urllib.error, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCOPE = 'https://www.googleapis.com/auth/yt-analytics.readonly'
API = 'https://youtubeanalytics.googleapis.com/v2/reports?'


def get(params, headers):
    try:
        return json.load(urllib.request.urlopen(urllib.request.Request(API + urllib.parse.urlencode(params), headers=headers)))
    except urllib.error.HTTPError as e:
        return {'error': f'HTTP {e.code}: {e.read().decode("utf-8", "replace")[:400]}'}


def main():
    if len(sys.argv) < 2: sys.exit(__doc__)
    channel, videos = sys.argv[1], sys.argv[2:]
    env = dict(l.strip().split('=', 1) for l in open(ROOT / '.env', encoding='utf-8') if '=' in l and not l.startswith('#'))
    chans = json.load(open(ROOT / 'data/channels.json', encoding='utf-8'))
    tok = next((c.get('token') or {} for c in chans if c['id'] == channel), None)
    if not tok or not tok.get('refresh_token'): sys.exit(f'No sign-in saved for channel "{channel}".')
    if SCOPE not in str(tok.get('scope', '')).split(' '):
        sys.exit(f'The sign-in for "{channel}" has no Analytics permission yet. In the dashboard press Connect YouTube for this channel and sign in again.')
    body = urllib.parse.urlencode({'client_id': env['YOUTUBE_CLIENT_ID'].strip('"'), 'client_secret': env['YOUTUBE_CLIENT_SECRET'].strip('"'),
                                   'refresh_token': tok['refresh_token'], 'grant_type': 'refresh_token'}).encode()
    at = json.load(urllib.request.urlopen('https://oauth2.googleapis.com/token', body))['access_token']
    head = {'Authorization': 'Bearer ' + at}
    today = datetime.date.today()
    base = {'ids': 'channel==MINE', 'startDate': (today - datetime.timedelta(days=28)).isoformat(), 'endDate': today.isoformat()}
    metrics = 'views,engagedViews,averageViewDuration,averageViewPercentage,likes,comments,shares,subscribersGained'
    q = {**base, 'metrics': metrics, 'dimensions': 'video', 'sort': '-views', 'maxResults': 50}
    if videos: q['filters'] = 'video==' + ','.join(videos)
    r = get(q, head)
    if 'error' in r:  # engagedViews is not offered on every report: try once without it
        q['metrics'] = metrics.replace('engagedViews,', '')
        r2 = get(q, head)
        if 'error' in r2: sys.exit(r['error'] + '\n' + r2['error'])
        r = r2
    cols = [c['name'] for c in r.get('columnHeaders', [])]
    print(' | '.join(cols))
    for row in r.get('rows', []): print(' | '.join(str(v) for v in row))
    if not r.get('rows'): print('(no rows: YouTube Analytics is usually 2 to 3 days behind)')
    for v in videos:
        c = get({**base, 'metrics': 'audienceWatchRatio', 'dimensions': 'elapsedVideoTimeRatio', 'filters': f'video=={v}', 'sort': 'elapsedVideoTimeRatio'}, head)
        if 'error' in c: print(f'{v} retention: {c["error"]}'); continue
        pts = c.get('rows', [])
        print(f'{v} retention (share of viewers still watching, at each tenth of the video): ' + ' '.join(f'{p[1]:.2f}' for p in pts[::max(1, len(pts) // 10)]))


if __name__ == '__main__':
    main()
