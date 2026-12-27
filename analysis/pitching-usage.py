# -*- coding: utf-8 -*-
"""[올드스쿨과 뉴스쿨] 투수 운용 기록 3절(실측 비교)·4절(꼬리표가 붙은 감독의 운용).
먼저 build-pitching-lines.py 실행. 사용: python pitching-usage.py

지표(KBO와 MLB에 같은 정의를 쓴다. 선발 = 그 경기 첫 투수. 결과를 보기 전에 정했다)
- sp_ip: 선발당 이닝 / rel_share: 구원 이닝 비중 / rel_per_g: 팀 경기당 구원 등판
- top3: 팀 구원 이닝 상위 3명의 몫(팀·시즌마다 구해 평균)
- b2b: 구원 등판 가운데 전날에도 등판한 비율 / b3: 이틀 전과 전날에 모두 등판한 비율
- long: 구원 등판 가운데 2이닝 이상 던진 비율
- short_rest: 선발 등판 가운데 앞 등판과의 간격이 4일 이하(사흘 이하 휴식)인 비율

감독 비교(4절). 명단과 규칙은 결과를 보기 전에 정했다.
- 대상: 담론 표집 3절에서 이름이 나온 감독. 부여·거부·평판을 가리지 않는다. 꼬리표를 붙이는 쪽의 기준과 실제 운용을 견주려는 것이다.
- KBO 2016~2026: 감독 명단(_work/kbo-managers-2016-2026.csv)의 팀·시즌. MLB 2015~2021: Lahman Managers(2021까지)에서 팀 경기의 80% 이상을 맡은 감독.
- 팀·시즌 지표를 같은 리그·같은 해 안에서 표준화(z)하고, 감독마다 평균한다.
- 꼬리표 감독 평균 - 나머지 감독 평균. 감독 단위로 꼬리표를 섞는 순열 검정(2만 번, 양쪽)."""
import numpy as np, pandas as pd
from paths import DATA, WORK, LAHMAN

COLS = ['sp_ip', 'rel_share', 'rel_per_g', 'top3', 'b2b', 'b3', 'long', 'short_rest']
KTAG = ['김성근', '김경문', '류중일', '염경엽', '이강철', '김용희']
MTAG = {'Dusty Baker', 'Ron Gardenhire', 'John Gibbons', 'Clint Hurdle', 'Buck Showalter', 'Joe Girardi',
        'Brian Snitker', 'Terry Francona', 'Joe Maddon', 'Bruce Bochy'}

def load(lg):
    d = pd.read_csv(WORK / f'pitching-lines-{lg}.csv.gz', parse_dates=['date'], dtype={'pitcher': str}).sort_values(['pitcher', 'date', 'game'])
    # 앞 등판은 같은 시즌 안에서만 본다. 더블헤더로 하루에 두 번 나온 등판은 날짜 하나로 센다.
    days = d[['season', 'pitcher', 'date']].drop_duplicates()
    g = days.groupby(['season', 'pitcher']).date
    days['gap'] = (days.date - g.shift(1)).dt.days
    days['gap2'] = (days.date - g.shift(2)).dt.days
    return d.merge(days, on=['season', 'pitcher', 'date'])

def team_season(d):
    k = ['season', 'team']
    s, r = d[d.order == 1], d[d.order > 1]
    gs = s.groupby(k)
    out = pd.DataFrame({'gs': gs.size(), 'sp_outs': gs.outs.sum()})
    out['sp_ip'] = out.sp_outs / 3 / out.gs
    gr = r.assign(b2b=r.gap == 1, b3=(r.gap == 1) & (r.gap2 == 2), long=r.outs >= 6).groupby(k)
    ro = gr.outs.sum()
    out['rel_share'] = ro / (ro + out.sp_outs)
    out['rel_per_g'] = gr.size() / out.gs
    out['top3'] = r.groupby(k + ['pitcher']).outs.sum().groupby(k).apply(lambda x: x.nlargest(3).sum()) / ro
    for c in ('b2b', 'b3', 'long'):
        out[c] = gr[c].mean()
    s = s[s.gap.notna()]
    out['short_rest'] = (s.gap <= 4).groupby([s.season, s.team]).mean()
    return out.reset_index()

D = {'KBO': load('kbo'), 'MLB': load('mlb')}
TS = {lg: team_season(d) for lg, d in D.items()}

print('[0] 공식 기록과 대조')
def ipf(x):
    v = 0.0
    for t in str(x).split():
        if '/' in t:
            a, b = t.split('/'); v += int(a) / int(b)
        elif t not in ('-', 'nan'):
            v += float(t)
    return v
o = pd.concat([pd.read_csv(WORK / 'kbo-pitchers' / f'{y}.csv', dtype={'player_id': str}) for y in range(2016, 2027)])
o['outs'] = (o.IP.map(ipf) * 3).round().astype(int)
a = o.groupby(['season', 'player_id'])[['G', 'outs']].sum()
b = D['KBO'].groupby(['season', 'pitcher']).agg(G2=('game', 'size'), outs2=('outs', 'sum')).rename_axis(['season', 'player_id'])
c = a.join(b, how='outer').fillna(0)
print(f'  KBO 투수·시즌 {len(c)}: 등판 수 일치 {(c.G == c.G2).mean():.3%}, 아웃 수 일치 {(c.outs == c.outs2).mean():.3%}, 아웃 합 {c.outs.sum():.0f} 대 {c.outs2.sum():.0f}')
P = pd.read_csv(LAHMAN / 'Pitching.csv')
x = P[P.yearID.between(1990, 2021)].groupby('yearID')[['GS', 'G', 'IPouts']].sum()
m = D['MLB'][D['MLB'].season <= 2021]
y = pd.DataFrame({'GS': m[m.order == 1].groupby('season').size(), 'G': m.groupby('season').size(), 'IPouts': m.groupby('season').outs.sum()})
print('  MLB(1990~2021) Retrosheet / Lahman 비율의 최소~최대:', {k: f'{(y[k] / x[k]).min():.4f}~{(y[k] / x[k]).max():.4f}' for k in x})

print('\n[1] 연도별(팀 평균)')
Y = pd.concat([t.groupby('season')[COLS].mean().assign(league=lg) for lg, t in TS.items()]).reset_index()
Y = Y[['league', 'season'] + COLS]
print(Y[(Y.league == 'KBO') | Y.season.isin([1990, 1995, 2000, 2005, 2010]) | (Y.season >= 2015)].round(3).to_string(index=False))
Y.round(4).to_csv(DATA / 'pitching-usage-yearly.csv', index=False)

print('\n[2] 같은 기간 평균(2016~2026)')
print(Y[Y.season >= 2016].groupby('league')[COLS].mean().round(3).to_string())

print('\n[3] KBO가 상위 3명 점유·연투에서 MLB의 어느 해와 가까운가')
for c_ in ('sp_ip', 'top3', 'b2b', 'long'):
    k = Y[(Y.league == 'KBO')].set_index('season')[c_]
    M = Y[Y.league == 'MLB'].set_index('season')[c_]
    print(f'  {c_}: KBO {k.min():.3f}~{k.max():.3f}, MLB 1990~2026 {M.min():.3f}({M.idxmin()})~{M.max():.3f}({M.idxmax()})')

# 4절
KM = pd.read_csv(WORK / 'kbo-managers-2016-2026.csv')
# 시즌 도중 물러난 기록(end)이 있으면 팀 시즌 전체를 그 감독에게 돌릴 수 없어 뺀다
KM = KM[KM.end.isna() & KM.start.isna()]
k = TS['KBO'].copy(); mm = TS['MLB'][TS['MLB'].season.between(2015, 2021)].copy()
MG = pd.read_csv(LAHMAN / 'Managers.csv').merge(pd.read_csv(LAHMAN / 'Teams.csv')[['yearID', 'teamID', 'teamIDretro', 'G']].rename(columns={'G': 'TG'}), on=['yearID', 'teamID'])
MG = MG[(MG.G >= 0.8 * MG.TG)].merge(pd.read_csv(LAHMAN / 'People.csv')[['playerID', 'nameFirst', 'nameLast']], on='playerID')
MG['manager'] = MG.nameFirst + ' ' + MG.nameLast
def z(t):
    t = t.copy()
    t[COLS] = t.groupby('season')[COLS].transform(lambda v: (v - v.mean()) / v.std(ddof=0))
    return t
k = z(k).merge(KM[['season', 'team', 'manager']], on=['season', 'team'])
mm = z(mm).merge(MG.rename(columns={'yearID': 'season', 'teamIDretro': 'team'})[['season', 'team', 'manager']], on=['season', 'team'])
rng = np.random.default_rng(20261227)
out = []
for lg, t, tag in (('KBO', k, set(KTAG)), ('MLB', mm, MTAG)):
    g = t.groupby('manager')[COLS].mean(); n = t.groupby('manager').size().rename('seasons')
    is_t = g.index.isin(tag)
    print(f'\n[4] {lg}: 팀·시즌 {len(t)}, 감독 {len(g)}, 꼬리표 감독 {is_t.sum()}. 명단에 있으나 자료에 없는 감독: {sorted(tag - set(g.index))}')
    res = []
    for c_ in COLS:
        v = g[c_].to_numpy(); obs = v[is_t].mean() - v[~is_t].mean()
        perm = np.array([v[p].mean() for p in (rng.permutation(len(v))[:is_t.sum()] for _ in range(20000))])
        diff = perm - (v.sum() - perm * is_t.sum()) / (~is_t).sum()
        res.append((c_, v[is_t].mean(), v[~is_t].mean(), obs, (np.abs(diff) >= abs(obs) - 1e-12).mean()))
    print(pd.DataFrame(res, columns=['지표', '꼬리표', '나머지', '차이(z)', 'p']).round(3).to_string(index=False))
    print(g[is_t].join(n).round(2).to_string())
    out.append(g.join(n).assign(league=lg, tagged=is_t).reset_index())
pd.concat(out)[['league', 'manager', 'tagged', 'seasons'] + COLS].round(3).to_csv(DATA / 'pitching-usage-managers.csv', index=False)

print('\n[5] 김성근 2016 한화: 원래 값과 그해 순위(높은 쪽부터)')
q = TS['KBO'][TS['KBO'].season == 2016].set_index('team')
print(pd.DataFrame({'한화': q.loc['HH', COLS], '리그 평균': q[COLS].mean(), '순위': q[COLS].rank(ascending=False).loc['HH']}).astype(float).round(3).to_string())

print('\n[6] KBO top3 차이의 민감도(사후 확인)')
g = k.groupby('manager').top3.mean()
def gap(tag, g=g):
    t = g.index.isin(tag); return g[t].mean() - g[~t].mean()
print(f'  전체 {gap(KTAG):+.2f}. 지표 8개를 감안한 본페로니 기준은 0.05/8 = {0.05 / 8:.4f}')
for m_ in KTAG:
    print(f'  {m_} 제외: {gap([x for x in KTAG if x != m_], g.drop(m_)):+.2f}')
print('  이유가 투수 운용이던 두 감독:', {m_: round(g[m_], 2) for m_ in ('염경엽', '이강철')})
print(k[k.manager.isin(['염경엽', '이강철', '류중일'])][['season', 'team', 'manager', 'sp_ip', 'rel_share', 'top3', 'b2b']].sort_values(['manager', 'season']).round(2).to_string(index=False))

print('\n[7] 1절의 Lahman 추정과 Retrosheet 실측(선발당 이닝, 선발 이닝 비중, 상위 3명 점유)')
def est(y):
    p = P[P.yearID == y].copy(); r = p[p.GS == 0].IPouts.sum() / p[p.GS == 0].G.sum()
    p['ro'] = np.where(p.GS == 0, p.IPouts, np.clip(np.minimum((p.G - p.GS) * r, p.IPouts - 3 * p.GS), 0, None))
    s_ = p.IPouts.sum() - p.ro.sum()
    t3 = p.groupby('teamID').ro.apply(lambda v: v.nlargest(3).sum() / v.sum()).mean()
    return s_ / 3 / p.GS.sum(), s_ / p.IPouts.sum(), t3
real = Y[Y.league == 'MLB'].set_index('season')
for y_ in (1990, 1996, 1998, 2006, 2008, 2016, 2018, 2021):
    e = est(y_); q_ = real.loc[y_]
    print(f'  {y_}: {e[0]:.2f} 대 {q_.sp_ip:.2f} / {e[1]:.1%} 대 {1 - q_.rel_share:.1%} / {e[2]:.1%} 대 {q_.top3:.1%}')

print('\n[8] 해석을 돕는 값')
for lg, t in (('KBO', k), ('MLB', mm)):
    raw = TS[lg][TS[lg].season.isin(t.season)]
    sd = raw.groupby('season')[['sp_ip', 'top3']].std(ddof=0).mean()
    print(f'  {lg}: 같은 해 팀 사이 표준편차 선발당 이닝 {sd.sp_ip:.2f}, 상위 3명 점유 {sd.top3:.3f}. 두 지표의 상관(z) {t.sp_ip.corr(t.top3):+.2f}')
r = Y[Y.season.between(2022, 2026)].groupby('league')[['b2b', 'b3', 'top3', 'rel_per_g']].mean()
print(r.round(4).to_string())
