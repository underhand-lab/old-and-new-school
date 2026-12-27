"""Lahman 데이터베이스(baseballdatabank 미러, 2021 시즌까지)의 People, Teams, Managers, Batting, Pitching, Salaries 표를 내려받는다."""
import sys, urllib.request
sys.path.insert(0, str(__import__('pathlib').Path(__file__).resolve().parents[1]))
from paths import LAHMAN, ensure
ensure(LAHMAN)
for t in ['People', 'Teams', 'Managers', 'Batting', 'Pitching', 'Salaries']:
    folder = 'contrib' if t == 'Salaries' else 'core'
    urllib.request.urlretrieve(f'https://raw.githubusercontent.com/cbwinslow/baseballdatabank/master/{folder}/{t}.csv', LAHMAN / f'{t}.csv')
    print(t)
