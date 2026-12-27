# -*- coding: utf-8 -*-
"""[올드스쿨과 뉴스쿨] 투수 운용 기록 2절(KBO): 1982~2026 시대별 완투율, 등판 투수 수, 고이닝 투수, 구원 혹사.
입력: KBO 기록실의 시즌·팀별 투수 기록 _work/kbo-pitchers/{season}.csv와 경기 결과(원본과 수집 스크립트는 공개하지 않는다). MLB 비교에는 fetch/fetch-lahman.py.
- KBO 공식 기록에는 선발 등판 수(GS)가 없다. 그래서 MLB(mlb-pitching-eras.py)의 선발·구원 이닝 추정 대신,
  GS 없이 정할 수 있는 지표만 쓰고 MLB(Lahman)에도 같은 정의를 적용해 두 리그를 같은 잣대로 본다.
  - 완투율: 완투 합 / 팀 경기 수 합(= 선발 등판 수).
  - 팀 경기당 등판 투수: 등판 합 / 팀 경기 수 합(선발 포함).
  - 고이닝 투수: 시즌 이닝 ≥ 팀 경기 수 × 1.543(MLB 162경기의 250이닝). 10팀 기준으로 환산.
  - 구원형 고이닝: 등판당 2.0이닝 이하이면서 시즌 이닝 ≥ 팀 경기 수 × 0.617(162경기의 100이닝). 10팀 기준.
  - 겸업 고이닝: 등판 ≥ 팀 경기 수 × 0.35이면서 시즌 이닝 ≥ 팀 경기 수 × 1.0(162경기의 57등판·162이닝). 10팀 기준.
    선발과 구원을 오가며 많이 던진 투수(KBO의 1980~90년대 에이스 운용)를 잡으려는 것이다.
  - 같은 선수가 한 해 두 팀에서 던졌으면 이닝·등판을 합친다(KBO는 player_id, MLB는 playerID).
- 팀당 경기 수: 2001~2026은 경기 결과 파일(KBO_GAMES)에서 세고, 그 이전은 리그 일정(SCHED)이다.
  일정에서 승수 합을 뺀 값(무승부와 취소 경기)이 0 이상인지 확인한다.
두 리그의 연도별 지표는 data/pitching-eras-yearly.csv로 저장한다(역사 문서의 그림과 기준 슬라이더가 읽는다).
사용: python kbo-pitching-eras.py"""
import glob
import numpy as np, pandas as pd
from paths import DATA, WORK, LAHMAN, KBO_GAMES

SCHED = {1982: 80, 1983: 100, 1984: 100, 1985: 110, 1986: 108, 1987: 108, 1988: 108, 1989: 120, 1990: 120,
         **{y: 126 for y in range(1991, 1999)}, 1999: 132, 2000: 133}

def ipf(x):
    v = 0.0
    for t in str(x).split():
        if '/' in t:
            a, b = t.split('/'); v += int(a) / int(b)
        elif t not in ('-', 'nan'):
            v += float(t)
    return v

A = pd.concat([pd.read_csv(f) for f in sorted(glob.glob(str(WORK / 'kbo-pitchers' / '*.csv')))])
A['ip'] = A.IP.map(ipf)
games = pd.read_csv(KBO_GAMES).groupby('season').size()   # 경기 수(한 경기 = 팀 경기 2)

def metrics(ip, g, cg, team_games, n_teams, sched):
    """ip, g: 선수(시즌 합산)별 이닝·등판 Series. team_games: 팀 경기 수 합."""
    per10 = 10 / n_teams
    return dict(
        cg_rate=cg / team_games,
        pitchers_per_game=g.sum() / team_games,
        heavy=(ip >= 1.543 * sched).sum() * per10,
        rel_heavy=((ip / g.clip(lower=1) <= 2.0) & (ip >= 0.617 * sched)).sum() * per10,
        swing_heavy=((g >= 0.35 * sched) & (ip >= 1.0 * sched)).sum() * per10,
        top_ip_per_sched=ip.max() / sched,
    )

rows = []
for y, a in A.groupby('season'):
    n_teams = a['팀명'].nunique()
    team_games = 2 * games[y] if y in games.index else SCHED[y] * n_teams
    sched = team_games / n_teams
    by = a.groupby('player_id')[['ip', 'G']].sum()
    m = metrics(by.ip, by.G, a.CG.sum(), team_games, n_teams, sched)
    rows.append(dict(league='KBO', year=y, teams=n_teams, sched=sched, ties_or_lost=team_games / 2 - a.W.sum(), **m))
K = pd.DataFrame(rows)
assert (K.ties_or_lost >= 0).all(), K[K.ties_or_lost < 0]

P = pd.read_csv(LAHMAN / 'Pitching.csv'); T = pd.read_csv(LAHMAN / 'Teams.csv')
rows = []
for y in range(1901, 2022):
    if y in (1918, 1981, 1994, 1995, 2020):
        continue
    p = P[P.yearID == y]; t = T[T.yearID == y]
    by = p.groupby('playerID')[['IPouts', 'G']].sum()
    team_games = t.G.sum(); n_teams = len(t)
    m = metrics(by.IPouts / 3, by.G, p.CG.sum(), team_games, n_teams, team_games / n_teams)
    rows.append(dict(league='MLB', year=y, teams=n_teams, sched=team_games / n_teams, **m))
M = pd.DataFrame(rows)

pd.concat([K, M])[['league', 'year', 'teams', 'sched'] + ['cg_rate', 'pitchers_per_game', 'heavy', 'rel_heavy', 'swing_heavy', 'top_ip_per_sched']] \
    .round(4).to_csv(DATA / 'pitching-eras-yearly.csv', index=False)

cols = ['cg_rate', 'pitchers_per_game', 'heavy', 'rel_heavy', 'swing_heavy', 'top_ip_per_sched']
pd.set_option('display.width', 200)
print('[1] KBO 연도별')
print(K[['year', 'teams', 'sched', 'ties_or_lost'] + cols].round(3).to_string(index=False))

def five(D):
    D = D.assign(blk=(D.year - 1) // 5 * 5 + 1)   # 1982-86, ... 처럼 연도 1로 끝나는 구간을 피하려고 아래에서 직접 자른다
    return D

def blocks(D, edges):
    out = []
    for lo, hi in edges:
        d = D[(D.year >= lo) & (D.year <= hi)]
        out.append(dict(block=f'{lo}–{str(hi)[2:]}', n=len(d), **d[cols].mean().to_dict()))
    return pd.DataFrame(out)

print('\n[2] KBO 5년 구간 평균')
kb = blocks(K, [(1982, 1985), (1986, 1990), (1991, 1995), (1996, 2000), (2001, 2005), (2006, 2010), (2011, 2015), (2016, 2020), (2021, 2026)])
print(kb.round(3).to_string(index=False))
print('\n[3] MLB 같은 정의, 5년 구간 평균(1918·1981·1994·1995·2020 제외)')
mb = blocks(M, [(y, y + 4) for y in range(1901, 2021, 5)])
print(mb.round(3).to_string(index=False))

print('\n[4] 사전 선정 시즌(투수 운용 기록 1절과 같은 해)')
print(pd.concat([K[K.year.isin([1986, 1988, 1996, 1998, 2006, 2008, 2016, 2018])],
                 M[M.year.isin([1986, 1988, 1996, 1998, 2006, 2008, 2016, 2018])]])[['league', 'year'] + cols].round(3).to_string(index=False))

print('\n[5] 시대 길이')
def span(D, cond, label):
    yrs = D[cond(D)].year
    print(f'  {label}: {len(yrs)}개 시즌, {yrs.min() if len(yrs) else "-"}~{yrs.max() if len(yrs) else "-"} / 전체 {len(D)}개 시즌({100 * len(yrs) / len(D):.0f}%)')
for name, D in [('KBO', K), ('MLB', M)]:
    print(name)
    span(D, lambda d: d.cg_rate >= 0.20, '완투율 20% 이상')
    span(D, lambda d: d.heavy >= 5, '고이닝 투수 10팀당 5명 이상')
    span(D, lambda d: d.rel_heavy >= 3, '구원형 고이닝 10팀당 3명 이상')
    span(D, lambda d: d.swing_heavy >= 3, '겸업 고이닝 10팀당 3명 이상')
    span(D, lambda d: (d.rel_heavy + d.swing_heavy) >= 3, '구원형+겸업 고이닝 10팀당 3명 이상')

print('\n[6] KBO 구원형·겸업 고이닝 투수 명단(10팀 환산 전, 해마다)')
for y, a in A.groupby('season'):
    sched = K.set_index('year').sched[y]
    by = a.groupby('player_id').agg(name=('선수명', 'first'), team=('팀명', 'first'), ip=('ip', 'sum'), G=('G', 'sum'), SV=('SV', 'sum'), W=('W', 'sum'), CG=('CG', 'sum'))
    r = by[(by.ip / by.G.clip(lower=1) <= 2.0) & (by.ip >= 0.617 * sched)]
    s = by[(by.G >= 0.35 * sched) & (by.ip >= 1.0 * sched)]
    if len(r) or len(s):
        f = lambda d: ', '.join(f'{x.name}({x.team} {x.G}G {x.ip:.0f}IP)' for x in d.itertuples())
        print(f'  {y}: 구원형 [{f(r)}] 겸업 [{f(s)}]')
