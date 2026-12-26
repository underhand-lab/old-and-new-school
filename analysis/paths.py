"""공통 경로. 원본 자료는 WORK(기본: 이 폴더의 work/, git 제외)에, 보관할 결과는 resources/data에 둔다."""
import os
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]                      # 저장소 루트
RES = ROOT / 'resources' / 'data'           # 보관용 데이터
WORK = Path(os.environ.get('ANALYSIS_WORK', HERE / 'work'))  # 내려받은 원본

KBO_GAMES = RES / 'baseball' / 'kbo' / 'kbo-regular-season-games-2001-2026.csv'
KBO_TEAM_BATTING_2025 = RES / 'baseball' / 'kbo' / 'kbo-team-batting-2025.csv'
US_STATES = RES / 'us-states' / 'us-states-climate-income-urban-1990.csv'
MLB_RE24 = RES / 'baseball' / 'mlb' / 'mlb-re24-actual-vs-sitval-2024-2025.csv'

RETRO = WORK / 'retrosheet'
LAHMAN = WORK / 'lahman'
US_RAW = WORK / 'us-states'
SITVAL_REPO = Path(os.environ.get('SITVAL_REPO', Path.home() / 'Documents/GitHub/underland-lab/sit-val'))

def ensure(p: Path) -> Path:
    p.mkdir(parents=True, exist_ok=True)
    return p
SAVANT = WORK / 'savant'
CHADWICK = WORK / 'chadwick'
