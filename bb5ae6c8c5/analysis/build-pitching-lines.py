# -*- coding: utf-8 -*-
"""[올드스쿨과 뉴스쿨] 경기별 원자료를 투수 등판 표(한 줄 = 한 투수의 한 경기)로 바꾼다. 투수 운용 기록 3절·4절의 입력이다.
입력(모두 _work/, 공개하지 않는다)
- KBO: _work/kbo-relay/{경기}.json, 문자중계의 투수 기록(등판 순서, 이닝, 투구 수). 정규시즌 2016~2026.
- MLB: _work/retrosheet/{연도}plays.zip, Retrosheet 타석 기록. 정규시즌만 쓴다.
출력: _work/pitching-lines-kbo.csv.gz, _work/pitching-lines-mlb.csv.gz
열: season, date, game, team, pitcher, name(KBO), order(1 = 선발), outs, pitches
사용: python build-pitching-lines.py [첫 해] [끝 해]   (MLB 기간. 기본 1990 2026)"""
import json, sys, zipfile
from concurrent.futures import ProcessPoolExecutor
import pandas as pd
from paths import WORK

def outs(s):
    whole, _, third = str(s).partition('.')
    return int(whole or 0) * 3 + int(third or 0)

def kbo_game(f):
    d = json.loads(f.read_text())
    gid = d['game_id']
    rows = []
    for key, team in (('awayLineup', gid[8:10]), ('homeLineup', gid[10:12])):
        for p in d[key]['pitcher']:
            rows.append((int(gid[:4]), f'{gid[:4]}-{gid[4:6]}-{gid[6:8]}', gid, team, p['pcode'], p['name'],
                         p['seqno'], outs(p['inn']), p.get('ballCount')))
    return rows

def mlb_year(y):
    with zipfile.ZipFile(WORK / 'retrosheet' / f'{y}plays.zip') as z, z.open(z.namelist()[0]) as fh:
        d = pd.read_csv(fh, usecols=['gid', 'pitteam', 'pitcher', 'outs_pre', 'outs_post', 'nump', 'date', 'gametype'], low_memory=False)
    d = d[(d.gametype == 'regular') & d.pitcher.notna()].reset_index(drop=True)
    d['o'] = (d.outs_post - d.outs_pre).clip(lower=0)
    g = d.groupby(['gid', 'pitteam', 'pitcher'], sort=False).agg(date=('date', 'first'), outs=('o', 'sum'), pitches=('nump', 'sum')).reset_index()
    g['order'] = g.groupby(['gid', 'pitteam'], sort=False).cumcount() + 1
    g['season'] = y
    g['date'] = pd.to_datetime(g.date.astype(int).astype(str))
    return g.rename(columns={'gid': 'game', 'pitteam': 'team'})

if __name__ == '__main__':
    y0, y1 = (int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else (1990, 2026)
    with ProcessPoolExecutor(4) as ex:
        files = sorted((WORK / 'kbo-relay').glob('*.json'))
        rows = [r for rs in ex.map(kbo_game, files, chunksize=100) for r in rs]
        K = pd.DataFrame(rows, columns=['season', 'date', 'game', 'team', 'pitcher', 'name', 'order', 'outs', 'pitches'])
        K.to_csv(WORK / 'pitching-lines-kbo.csv.gz', index=False)
        print('KBO 경기', K.game.nunique(), '등판', len(K), flush=True)
        M = pd.concat(ex.map(mlb_year, range(y0, y1 + 1)))
        M.to_csv(WORK / 'pitching-lines-mlb.csv.gz', index=False)
        print('MLB 경기', M.game.nunique(), '등판', len(M))
