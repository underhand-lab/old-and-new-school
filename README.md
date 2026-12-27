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

- [data/sample-kr.csv](data/sample-kr.csv), [data/sample-us.csv](data/sample-us.csv): 담론 표집 3절의 한국 19건(K01\~K19)과 미국 20건(U01\~U20) 표본과 코딩 결과
- [data/pitching-eras-yearly.csv](data/pitching-eras-yearly.csv): 투수 운용 기록 2절의 연도별 지표(KBO 1982\~2026, MLB 1901\~2021, 같은 정의). `analysis/kbo-pitching-eras.py`가 만든다
- [data/pitching-usage-yearly.csv](data/pitching-usage-yearly.csv), [data/pitching-usage-managers.csv](data/pitching-usage-managers.csv): 투수 운용 기록 3절의 연도별 지표(KBO 2016\~2026, MLB 1990\~2026)와 4절의 감독별 평균(z). `analysis/pitching-usage.py`가 만든다
- 담론 표집 표본(`sample-*.csv`)의 구성
  - 표집 정보: 사건, 검색어·검색 순위(한국), 연도, 5년 구간, URL, 제목, 매체, 날짜
  - 코딩 결과: 자료(`source`), 대상과 나이(`target`), 꼬리표 방향(`tag_direction`), 근거 차원(`dimensions`). 담론 표집 문서의 코딩표와 같다.
  - 기사 본문 발췌와 검색 결과 요약문은 뺐다. 기사 원문은 URL로 확인한다.

## 분석

```bash
cd analysis
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```

- 내려받은 원본과 표집 결과는 `analysis/_work/`(git 제외)에 쌓인다. 기사 본문 발췌는 저장소에 올리지 않는다. KBO 기록실 자료, 네이버 스포츠 문자중계, 네이버 뉴스 검색 결과, 미국 기사 본문은 원본과 수집 스크립트를 공개하지 않고, 그것으로 만든 표만 `data/`에 둔다. 다른 곳을 쓰려면 `ANALYSIS_WORK` 환경 변수로 경로를 준다.

| 스크립트 | 하는 일 | 필요한 원본 |
| --- | --- | --- |
| `oldschool-sample.py` | 한국 쪽 선별·표집과 본문 발췌 → `_work/oldschool/kr-sample.csv` | 네이버 뉴스 검색의 기사 후보 `_work/oldschool/kr-candidates.csv`(비공개) |
| `fetch/fetch-lahman.py` | Lahman Pitching·Teams·Managers 등 | 없음 |
| `mlb-pitching-eras.py` | MLB 시대별 선발 비중, 완투율, 구원 집중도 | Lahman |
| `kbo-pitching-eras.py` | KBO 시대별 완투율, 등판 투수 수, 고이닝 투수, 구원 혹사 → `data/pitching-eras-yearly.csv` | KBO 기록실의 시즌·팀별 투수 기록 `_work/kbo-pitchers/`와 정규시즌 경기 결과(비공개), Lahman |
| `build-pitching-lines.py` | 경기별 원자료를 투수 등판 표로 바꾼다 → `_work/pitching-lines-*.csv.gz`(비공개) | 문자중계 `_work/kbo-relay/`(비공개), Retrosheet `_work/retrosheet/` |
| `pitching-usage.py` | 선발당 이닝, 구원 점유, 연투의 두 리그 비교와 꼬리표 감독의 운용 → `data/pitching-usage-*.csv` | 위 등판 표, Lahman, 감독 명단 `_work/kbo-managers-2016-2026.csv`(비공개), KBO 기록실 투수 기록(비공개) |

- 이 PC에만 있는 원본의 위치와 쓰임은 `_local/`(git 제외)에 정리한다. `_local/`과 `analysis/_work/`는 저장소에 올리지 않는다. 사이트 빌더는 `.gitignore`를 보지 않고 이름이 `_`나 `.`으로 시작하는 폴더를 건너뛴다. 비공개 자료를 두는 폴더의 이름은 `_`로 시작해야 이 PC에서 빌드한 결과에도 섞이지 않는다.
- MLB의 경기별 기록은 Retrosheet의 자료다. The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at "www.retrosheet.org".
