# -*- coding: utf-8 -*-
"""[올드스쿨과 뉴스쿨] 투수 운용 기록 1절(MLB), 검증 설계 2.1절의 작업 C: 시대별 선발 비중, 완투율, 구원 집중도 (Lahman Pitching·Teams).
- 구간과 시즌은 결과를 보기 전에 정했다: 각 구간의 2·4번째 해(1986·1988, 1996·1998, 2006·2008, 2016·2018).
  1995년(파업 단축 시즌)을 피하려고 끝 해 대신 4번째 해를 골랐다.
- Lahman은 투수의 이닝을 선발과 구원으로 나누지 않는다. 그래서 선발·구원을 겸한 투수의 구원 이닝은
  (구원 등판 수 × 그 해 순수 구원투수(GS=0)의 등판당 이닝)으로 추정하고, 나머지를 선발 이닝으로 둔다.
  순수 선발(GS=G)의 선발당 이닝을 함께 보고해 추정을 점검한다.
- 구원 집중도: 팀마다 상위 3명의 구원 이닝 합 / 팀 총 구원 이닝(검증 설계 2.2절 정의), 리그 평균.
- 연도별 추이(1950~2021)도 함께 출력해 전환 시점을 본다(보조). 환경 변수 START로 시작 연도를 바꿀 수 있다(예: START=1901).
먼저 fetch/fetch-lahman.py 실행. 사용: python mlb-pitching-eras.py"""
import numpy as np, pandas as pd
from paths import LAHMAN

P = pd.read_csv(LAHMAN / 'Pitching.csv')
T = pd.read_csv(LAHMAN / 'Teams.csv')
START = int(__import__("os").environ.get("START", 1950))
P = P[P.yearID >= START].copy()
T = T[T.yearID >= START]

def season(y):
    p = P[P.yearID == y].copy()
    t = T[T.yearID == y]
    pure_rel = p[p.GS == 0]
    r = pure_rel.IPouts.sum() / pure_rel.G.sum()          # 구원 등판당 아웃
    rel_app = p.G - p.GS
    p['rel_outs'] = np.where(p.GS == 0, p.IPouts,
                             np.clip(np.minimum(rel_app * r, p.IPouts - 3 * p.GS), 0, None))
    p['st_outs'] = p.IPouts - p.rel_outs
    gs = p.GS.sum()
    games = t.G.sum()                                       # 팀 경기 수 합
    pure_st = p[(p.GS == p.G) & (p.GS > 0)]
    # 팀별 상위 3명 구원 이닝 점유
    top3 = []
    for _, g in p.groupby('teamID'):
        tot = g.rel_outs.sum()
        if tot > 0:
            top3.append(g.rel_outs.nlargest(3).sum() / tot)
    # 선수 단위(팀 합산) 이닝
    by_player = p.groupby('playerID')[['IPouts', 'st_outs', 'rel_outs', 'GS', 'G']].sum()
    return dict(
        year=y,
        cg_rate=p.CG.sum() / gs,
        st_ip_per_gs=p.st_outs.sum() / 3 / gs,
        pure_st_ip_per_gs=pure_st.IPouts.sum() / 3 / pure_st.GS.sum(),
        st_share=p.st_outs.sum() / p.IPouts.sum(),
        relapp_per_game=rel_app.sum() / games,
        rel_ip_per_app=r / 3,
        top3_rel_share=np.mean(top3),
        n_teams=len(t),
        ip250=(by_player.IPouts >= 750).sum() / len(t) * 30,         # 30팀 기준 환산
        rel100=(by_player.rel_outs >= 300).sum() / len(t) * 30,      # 구원 100이닝 이상
        rel_long=((by_player.GS == 0) & (by_player.IPouts / by_player.G.clip(lower=1) >= 5)
                  & (by_player.G >= 40)).sum() / len(t) * 30,       # 40경기 이상, 등판당 1.2이닝(5아웃) 이상 순수 구원
    )

cols = ['cg_rate', 'st_ip_per_gs', 'pure_st_ip_per_gs', 'st_share', 'relapp_per_game',
        'rel_ip_per_app', 'top3_rel_share', 'ip250', 'rel100', 'rel_long']
fmt = {'cg_rate': '{:.3f}', 'st_share': '{:.3f}', 'top3_rel_share': '{:.3f}'}

def show(df):
    out = df.copy()
    for c in cols:
        out[c] = out[c].map(lambda v: fmt.get(c, '{:.2f}').format(v))
    print(out.to_string(index=False))

print('[1] 사전 선정 시즌')
pre = pd.DataFrame([season(y) for y in [1986, 1988, 1996, 1998, 2006, 2008, 2016, 2018]])
show(pre[['year'] + cols])

print('\n[2] 연도별 추이(보조), 5년마다')
allyrs = pd.DataFrame([season(y) for y in range(1950, 2022) if y not in (1981, 1994, 1995, 2020)])
show(allyrs[allyrs.year % 5 == 0][['year'] + cols])

print('\n[3] 전환 시점: 완투율이 처음으로 기준 아래로 내려간 해')
for th in [0.20, 0.10, 0.05, 0.02]:
    y = allyrs[allyrs.cg_rate < th].year.min()
    print(f'  완투율 < {th:.2f}: {y}')
for th in [6.5, 6.0, 5.5]:
    y = allyrs[allyrs.st_ip_per_gs < th].year.min()
    print(f'  선발당 이닝(추정) < {th}: {y}')
for th in [2.0, 2.5, 3.0]:
    y = allyrs[allyrs.relapp_per_game >= th].year.min()
    print(f'  팀 경기당 구원 등판 >= {th}: {y}')
for th in [1.5, 1.2]:
    y = allyrs[allyrs.rel_ip_per_app < th].year.min()
    print(f'  구원 등판당 이닝 < {th}: {y}')
print('  구원 100이닝 이상 투수(30팀 환산)가 처음 3명 이하:', allyrs[allyrs.rel100 <= 3].year.min())
