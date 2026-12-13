# JOSH WORLD — 경제 데이터 블로그 대시보드

GitHub Pages로 배포하는 정적 사이트: https://joshecon92.github.io/kospi-dashboard/
빌드 도구·프레임워크·npm 없음. 순수 HTML + 바닐라 JS(ES5 스타일 IIFE) + 인라인 SVG 차트.
답변과 커밋 메시지는 한국어로 쓴다.

## 파일 구조

| 파일 | 역할 |
| --- | --- |
| `index.html` | 전체 페이지. CSS(`:root` 변수), 헤더 네비, 각 글(`<section class="post">`), 해시 라우터·보드 숫자 인라인 스크립트 |
| `dashboard.js` + `data.js` | 글 `#kospi-apt` — KOSPI 1년 수익률 vs 서울 아파트 상승률 시차 상관 (`window.DASH_DATA`) |
| `nasdaq.js` + `data-nasdaq.js` | 글 `#nasdaq-parallel` — 2018년 vs 2026년 나스닥·금리·유가 비교 (`window.NASDAQ_DATA`), 이벤트 마커는 `nasdaq.js`의 `EVENTS` |
| `housing.js` + `data-housing.js` | 글 `#housing` — KB 주택가격동향, 지역·서울 권역별 (`window.HOUSING_DATA`) |
| `editor.js` + `content.json` | 소유자 전용 문구 편집 모드 (아래 참고) |
| `update.ps1` | 데이터 수집 스크립트 (PowerShell). ECOS·FRED·Yahoo·KB부동산 API → `data*.js` 생성 |
| `.github/workflows/update.yml` | 자동 갱신 + 배포 |
| `update.bat`, `register-task.ps1` | 로컬 윈도우 실행용 (선택, 운영에 필수 아님) |

## 데이터 흐름과 배포

- GitHub Actions가 매일 07:30, 18:00(KST)와 `main` push 때마다 `update.ps1` 실행 → 데이터가 바뀐 `data*.js`만 봇이 커밋 → `_site`로 복사해 Pages 배포.
- API 키는 저장소 Secret `ECOS_API_KEY`, `FRED_API_KEY`. 로컬은 `ecos_key.txt`, `fred_key.txt`(gitignore). 키를 코드·페이지·커밋에 절대 넣지 않는다.
- 출처별로 독립 실행: 하나가 실패해도 나머지는 갱신되고, 실패한 쪽은 마지막 커밋본이 배포된다.
- **`data*.js`는 생성물이다. 손으로 고치지 말고 `update.ps1`을 고친다.**
- 봇이 하루 두 번 `main`에 커밋하므로, 작업 전 항상 `git pull`(또는 fetch 후 rebase)로 최신 상태를 받고 push한다.

## 지켜야 할 규칙

- **새 JS/JSON 파일을 추가하면 `update.yml`의 "Build site" 단계 복사 목록(`for f in ...`)에도 반드시 추가.** 안 하면 배포본에 빠진다.
- 스크립트 태그는 `<script src="파일.js"></script>` 형태 그대로 둔다. 배포 시 `sed`가 이 패턴에 `?v=실행ID`를 붙여 캐시를 깨기 때문.
- 로드 순서: 데이터 파일 → 해당 차트 스크립트 → 보드 숫자 스크립트 → `editor.js`(맨 마지막).
- 외부 라이브러리·CDN 추가하지 않는다. 차트는 기존처럼 SVG를 직접 그린다(`el()`, `sv()` 헬퍼 패턴 재사용).
- 색·폰트는 `index.html` `:root` 변수 사용 (`--up` 상승 빨강, `--down` 하락 파랑 — 한국식 표기, `--c18`/`--c26` 연도 비교색, 본문 `--sans`, 제목 `--display`). 새 색을 하드코딩하지 않는다.
- 숫자 부호는 `+` / `−`(유니코드 마이너스) 사용, 1년 상승률은 로그 수익률(`100 * ln(현재/1년 전)`), 월간·주간 변동률은 단순 변화율(`100 * (현재/직전 − 1)`)을 쓴다. 새 지표도 같은 방식을 따른다.
- 접근성 유지: `aria-label`, `aria-live`, 스킵 링크, 키보드(Esc) 동작을 깨지 않는다.
- 하단·글 내 "투자 권유가 아닌 참고 자료" 고지는 유지.

## 새 글(탭) 추가 방법

1. `index.html`에 `<section class="post" id="post-<id>" data-title="제목" hidden>` 추가.
2. 헤더의 해당 분야 `.board`에 `<a href="#<id>" data-cat="stock|estate">` 추가 (보드 숫자를 쓰면 `bv-<id>`, `bc-<id>` span 포함). 새 분야면 `.cat` 버튼, `panel-<cat>` 슬라이드, 라우터의 `CAT_NAME`도 추가.
3. 데이터가 필요하면 `update.ps1`에 수집 함수 추가 → `data-<id>.js` 생성, `update.yml`의 커밋 대상 목록(`foreach ($f in ...)`)과 Build site 복사 목록에 추가.
4. 차트 스크립트 `<id>.js`를 만들고 `index.html`에 로드.

## 문구 편집 모드 (editor.js)

- 방문자 브라우저가 `content.json`을 읽어 고정 문구를 덮어쓴다. 키는 `글id.태그.원문해시`.
- **HTML에서 원문 문구를 바꾸면 해시가 달라져 기존 `content.json` 수정본이 더 이상 적용되지 않는다.** 문구 변경 시 `content.json`에 해당 키가 있는지 확인하고 함께 정리한다.
- 숫자·표·`hs-`/`nq-` 접두 id 등 데이터로 채우는 요소는 편집 대상이 아니다.

## 작업 환경 메모

- 주로 Claude 앱의 클라우드 세션에서 작업하며, 이 환경에서는 ECOS·FRED API에 직접 접속이 막혀 있을 수 있다. `update.ps1`을 고쳤다면 push 후 Actions 실행 결과(`gh run list`, `gh run view --log`)로 확인한다.
- 화면 변경 후에는 가능하면 페이지를 열어 콘솔 에러와 레이아웃을 확인한다.
