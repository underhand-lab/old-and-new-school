# 올드스쿨과 뉴스쿨

야구에서 "올드스쿨"이라는 평가가 한국과 미국, 그리고 시대에 따라 무엇을 가리키는지 탐구한다.

## 웹에서 보기

- 문서 사이트: https://underhand-lab.github.io/old-and-new-school/
- `main`에 push하면 [research-site](https://github.com/Easy-H/research-site)가 사이트를 다시 만든다. 목차는 폴더 구조와 문서 제목(H1)으로 자동으로 만들어진다. 사이트 설정은 `configure.yaml`에 있다.

## 기록

- 프로젝트 소개: [올드스쿨과 뉴스쿨](올드스쿨과-뉴스쿨.md)(문서 사이트의 첫 화면)
- [올드스쿨과 뉴스쿨의 상대성](relativity/올드스쿨과-뉴스쿨의-상대성.md): 왜 한국에서는 핵심 불펜에 부담을 몰아주는 운용이, 미국에서는 선발 중심 운용이 올드스쿨로 보이는가. 왜 데이터를 쓰는 감독도 올드스쿨로 불리는가.
  - [분석 틀](relativity/올드스쿨과-뉴스쿨의-상대성-분석-틀.md): 차원 모형과 핵심 사례
  - [검증 설계](relativity/올드스쿨과-뉴스쿨의-상대성-검증-설계.md): 측정, 1차 검증 계획, 가설 및 반증 기준
  - [담론 표집](relativity/올드스쿨과-뉴스쿨의-상대성-담론-표집.md): 한미 공개 담론의 표집과 코딩
  - [연구 자료](relativity/올드스쿨과-뉴스쿨의-상대성-연구-자료.md)
- [올드스쿨과 뉴스쿨의 역사](history/올드스쿨과-뉴스쿨의-역사.md): 세대론과 시대별 투수 운용
  - [투수 운용 기록](history/올드스쿨과-뉴스쿨의-역사-투수-운용-기록.md): MLB와 KBO의 시대별 투수 운용
  - [연구 자료](history/올드스쿨과-뉴스쿨의-역사-연구-자료.md)

## 데이터

- [data/sample-kr.csv](data/sample-kr.csv), [data/sample-us.csv](data/sample-us.csv): 담론 표집 6-3절의 한국 19건(K01\~K19)과 미국 20건(U01\~U20) 표본과 코딩 결과
- [data/pitching-eras-yearly.csv](data/pitching-eras-yearly.csv): 투수 운용 기록 6-5절의 연도별 지표(KBO 1982\~2026, MLB 1901\~2021, 같은 정의). `analysis/kbo-pitching-eras.py`가 만든다
  - 표집 정보: 사건, 검색어·검색 순위(한국), 연도, 5년 구간, URL, 제목, 매체, 날짜
  - 코딩 결과: 자료(`source`), 대상과 나이(`target`), 꼬리표 방향(`tag_direction`), 근거 차원(`dimensions`). 담론 표집 문서의 코딩표와 같다.
  - 기사 본문 발췌와 검색 결과 요약문은 뺐다. 기사 원문은 URL로 확인한다.

## 분석

```bash
cd analysis
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```

- 내려받은 원본과 표집 결과는 `analysis/work/`(git 제외)에 쌓인다. 기사 본문 발췌는 저장소에 올리지 않는다. 다른 곳을 쓰려면 `ANALYSIS_WORK` 환경 변수로 경로를 준다.

| 스크립트 | 하는 일 | 필요한 원본 |
| --- | --- | --- |
| `fetch/fetch-oldschool-news.py` | 네이버 뉴스 검색에서 중립 검색어의 기사 후보(제목, 매체, 날짜, 발췌, 링크) → `work/oldschool/kr-candidates.csv` | 없음 |
| `oldschool-sample.py` | 한국 쪽 선별·표집과 본문 발췌 → `work/oldschool/kr-sample.csv` | 위 후보 |
| `oldschool-us.py` | 미국 쪽 후보의 본문 발췌와 표집 → `work/oldschool/us-sample.csv` | 없음(후보 목록이 스크립트 안에 있다) |
| `fetch/fetch-lahman.py` | Lahman Pitching·Teams 등 | 없음 |
| `mlb-pitching-eras.py` | MLB 시대별 선발 비중, 완투율, 구원 집중도 | Lahman |
| `fetch/fetch-kbo-pitchers.py 1982 2026` | KBO 공식 기록실의 시즌·팀별 투수 기록 → `work/kbo-pitchers/` | 없음 |
| `fetch/fetch-kbo-games.py 2001 2026` | KBO 정규시즌 경기 결과 → `work/kbo-regular-season-games-2001-2026.csv` | 없음 |
| `kbo-pitching-eras.py` | KBO 시대별 완투율, 등판 투수 수, 고이닝 투수, 구원 혹사 | KBO 투수 기록, 경기 결과, Lahman |
