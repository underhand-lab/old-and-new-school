"""공통 경로. 원본 자료는 WORK(기본: 이 폴더의 _work/, git 제외)에 둔다."""
import os
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE.parent / 'data'  # 공개하는 결과 표
WORK = Path(os.environ.get('ANALYSIS_WORK', HERE / '_work'))  # 내려받은 원본

KBO_GAMES = WORK / 'kbo-regular-season-games-2001-2026.csv'

LAHMAN = WORK / 'lahman'

def ensure(p: Path) -> Path:
    p.mkdir(parents=True, exist_ok=True)
    return p
