# KOSPI → 서울 아파트 선행 대시보드

KOSPI 1년 수익률이 서울 아파트 가격(KB 지수) 상승률을 몇 개월 앞서는지 보여 주는 대시보드.
데이터: 한국은행 ECOS (KOSPI 월말 종가 901Y014/1070000, KB 주택매매가격지수 서울 아파트 901Y062/P63ACA).

- GitHub Actions가 매일 09:17(KST) ECOS에서 데이터를 받아 GitHub Pages에 배포한다.
- ECOS 인증키는 저장소 Secret `ECOS_API_KEY`에 둔다(코드·페이지에 포함되지 않음).
- 로컬 실행: `ecos_key.txt`에 키를 넣고 `update.bat` 실행.

투자 권유가 아닌 참고 자료.
