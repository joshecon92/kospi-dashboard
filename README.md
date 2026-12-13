# JOSH WORLD 대시보드

경제 지표 대시보드 (GitHub Pages). 탭 구성:

- **KOSPI → 서울 아파트**: KOSPI 1년 수익률이 서울 아파트 가격 상승률을 몇 개월 앞서는지
- **나스닥 평행이론**: 2018년과 올해 나스닥·금리·유가 흐름 비교
- **주택가격동향**: KB 주택가격 지수 (지역별)

## 데이터

| 파일 | 출처 |
| --- | --- |
| `data.js` | 한국은행 ECOS — KOSPI 월평균(901Y014/1080000), 일별 KOSPI(802Y001), KB 서울 아파트 매매가격지수(901Y062/P63ACA) |
| `data-nasdaq.js` | FRED — NASDAQCOM, DGS10, DFEDTARU, DCOILWTICO (+ FRED 미반영 최근 거래일은 Yahoo로 보충) |
| `data-housing.js` | KB부동산 데이터 API — 주간·월간 주택가격 지수 |

## 자동 업데이트

- GitHub Actions(`.github/workflows/update.yml`)가 **매일 07:30, 18:00(KST)** `update.ps1`을 실행한다.
- 데이터가 실제로 바뀐 경우에만 `data*.js`를 커밋하고, GitHub Pages에 배포한다.
- `main`에 push해도 같은 워크플로가 돌아 바로 재배포된다. Actions 탭의 "Run workflow"로 수동 실행도 가능.
- API 키는 저장소 Secret `ECOS_API_KEY`, `FRED_API_KEY`에 둔다 (코드·페이지에 포함되지 않음).
- 한 출처가 실패해도 나머지는 갱신되고, 실패한 출처는 마지막으로 커밋된 파일이 그대로 배포된다.

## 로컬 실행 (선택)

`ecos_key.txt`, `fred_key.txt`에 키를 넣고 `update.bat` 실행. `register-task.ps1`은 윈도우 예약 작업 등록용(Actions가 있어 필수 아님).

투자 권유가 아닌 참고 자료.
