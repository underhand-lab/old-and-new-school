"""[올드스쿨과 뉴스쿨] 축소 표집(한미 각 20건, 5년 구간마다 10건)의 한국 쪽 선별·표집과 본문 발췌.
입력: _work/oldschool/kr-candidates.csv(네이버 뉴스 검색의 기사 후보. 원본과 수집 스크립트는 공개하지 않는다). 출력: _work/oldschool/kr-sample.csv(표집 기사와 '올드' 언급 주변 본문).
- 선별(사람이 정한 값, 아래 SCREEN): 올드스쿨 꼬리표가 KBO의 감독·코치·구단·선수·리그에 붙은 기사만 쓴다.
  한국 매체의 MLB 기사, 다른 종목, 야구와 무관한 기사(라디오 '김창렬의 올드스쿨' 등)는 뺀다.
- 사건 묶기: 같은 대상·같은 계기의 보도(예: 김경문 취임 기자회견 기사 여러 건)는 가장 이른 기사 하나로 묶는다. 칼럼은 따로 센다.
- 표집: 구간마다 사건이 10건 이하이면 전부, 넘으면 날짜순으로 정렬해 일정 간격(시작점 고정)으로 10건.
사용: python oldschool-sample.py"""
import re, html, time, requests, numpy as np, pandas as pd
from paths import WORK

# cid(kr-unique.csv의 행 번호) -> 사건 키. 같은 키는 하나로 묶는다. 목록에 없는 cid는 KBO 대상이 아니라 뺀다.
SCREEN = {
    3: '김성근 2015 스몰볼', 20: 'NC 2017 수비', 21: '롯데 2017 포심', 36: 'NC 2018 이동욱 선임', 44: '삼성 2019 박진만',
    45: '삼성 2019 허삼영', 46: '삼성 2019 허삼영', 48: 'KIA 2019 외국인 감독', 49: '데이터 야구 2019 칼럼', 50: 'KIA 2019 위더마이어',
    52: '롯데·KIA 2020 타순', 53: '류중일 2020', 54: '류중일 2020', 56: '윌리엄스 2020 불문율', 57: '윌리엄스 2020 불문율',
    61: '감독 세대교체 2020 칼럼', 64: '키움 2021', 65: '수베로 2021', 66: '수베로 2021', 67: '수베로 2021', 74: '수베로 2021', 75: '수베로 2021',
    68: '선동열 2021 책', 76: '선동열 2021 책', 69: '원로 감독 2021 칼럼', 78: '이대호 2022 팬', 81: '김태형 2022', 82: '염경엽 2022',
    88: '외국인 감독 2023', 89: '베테랑 감독 2023 칼럼', 91: '이강철 2023', 94: '삼성 2023', 96: 'KIA 2023', 97: '윌커슨 2024',
    98: '김경문 2024 과제', 99: '김경문 2024 취임', 100: '김경문 2024 취임', 101: '김경문 2024 취임', 102: '김경문 2024 취임', 110: '김경문 2024 취임',
    103: '65세 감독 2024 칼럼', 104: '김경문 2024 첫 3연전', 105: '올드스쿨은 낡았나 2024 칼럼', 106: '올드보이 2024 칼럼', 107: '올드스쿨 변호 2024 칼럼',
}
H = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"}

u = pd.read_csv(WORK / 'oldschool' / 'kr-candidates.csv').drop_duplicates('url').sort_values(['year', 'date']).reset_index(drop=True)
u.index.name = 'cid'
u.to_csv(WORK / 'oldschool' / 'kr-unique.csv')
print('고유 후보', len(u), 'KBO 대상', len(SCREEN), '그 밖', len(u) - len(SCREEN))
e = u.loc[sorted(SCREEN)].assign(event=lambda x: x.index.map(SCREEN))
e = e.reset_index().sort_values(['year', 'date', 'cid']).groupby('event', sort=False).first().reset_index()
picked = []
for w, g in e.sort_values(['year', 'date']).groupby('window'):
    g = g.reset_index(drop=True)
    if len(g) <= 10:
        idx = list(range(len(g)))
    else:
        step = len(g) / 10
        idx = [int(np.floor(0.5 * step + i * step)) for i in range(10)]   # 시작점을 간격의 가운데로 고정
    print(w, '사건', len(g), '표집', len(idx))
    picked.append(g.iloc[idx])
s = pd.concat(picked).reset_index(drop=True)

def excerpt(url):
    try:
        r = requests.get(html.unescape(url), headers=H, timeout=20)
        r.encoding = r.apparent_encoding if r.encoding in (None, 'ISO-8859-1') else r.encoding
        t = r.text
    except Exception as ex:
        return f'(본문을 받지 못함: {type(ex).__name__})'
    t = re.sub(r'(?is)<(script|style)[^>]*>.*?</\1>', ' ', t)
    t = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', t)))
    spans = [t[max(0, m.start() - 350): m.end() + 350] for m in re.finditer(r'올드\s?스쿨', t)]
    spans = [x for x in spans if '바로가기' not in x and '검색창' not in x and '글자크기' not in x]   # 제목·메뉴 영역 제외
    return ' ⋯ '.join(spans[-3:]) if spans else '(본문에서 올드스쿨 언급을 찾지 못함)'

s['excerpt'] = [excerpt(x) or time.sleep(0.5) for x in s.url]
s.to_csv(WORK / 'oldschool' / 'kr-sample.csv', index=False)
for r in s.itertuples():
    print(f'\n[{r.window}] {r.date} {r.event} | {r.title} | {r.url}\n  {r.excerpt[:1400]}')
