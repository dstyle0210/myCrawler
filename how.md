# myCrawler 프로젝트 분석

## 한 줄 요약

**GitHub Actions 스케줄로 여러 웹사이트·API를 크롤링해서, 결과를 텔레그램 봇으로 알려주고 (주식 데이터는) Firebase에 저장해 웹 대시보드로 보여주는 개인용 자동화 크롤러 모음**입니다.

- 실행 환경: Node.js 20 + TypeScript (`ts-node`로 직접 실행, 빌드 단계 없음)
- 크롤링: Playwright(Chromium headless), `request`(HTTP/API), `rss-parser`
- 알림: `node-telegram-bot-api` (텔레그램 메시지 발송)
- 저장/호스팅: Firebase Realtime Database + Firebase Hosting (프로젝트 `dstyle-stocks`)
- 스케줄러: GitHub Actions (`.github/workflows/*.yml`)

---

## 전체 구조

```
myCrawler/
├── crawler/                 # 크롤러 스크립트 (각 파일이 독립 실행 단위)
│   ├── news.ts              # 뉴스/블로그 새 글 알림
│   ├── rss.ts               # 국내 기술 블로그 RSS 새 글 알림
│   ├── sneaker.ts           # 나이키 SNKRS 오늘 발매 상품 알림
│   ├── nshop.ts             # 네이버 쇼핑 최저가 알림
│   ├── stock.ts             # 주식 RIM(잔여이익모델) 적정주가 계산 → Firebase 저장
│   ├── list.ts              # 특정 포트폴리오 종목 보유수량 변화 감지 → Firebase 저장
│   ├── dev.ts               # 네이버 쇼핑 API 테스트용 스크립트
│   └── functions/
│       ├── getMARKETs.ts    # 환율·유가·금 시세 수집
│       ├── getMARKETs_v2.ts # getMARKETs.ts와 동일한 내용(미사용 사본)
│       └── getSPREADs.ts    # 회사채(BBB-) 기대수익률·국고채 3년 금리 수집
├── public/                  # Firebase Hosting 정적 웹페이지 (Vue 3 + Bootstrap + jQuery, CDN)
│   ├── index.html / script.js  # [재무] 종목별 RIM 지표 테이블
│   ├── goat.html               # [종목] 포트폴리오 종목·수량 변화 테이블
│   └── document.html           # [용어설명] ROE·배당률·안전마진·RIM·외인수급 설명
├── stocks.txt               # stock.ts가 분석할 종목코드 목록 (6자리, 22개)
├── firebase.json / .firebaserc  # Firebase Hosting 설정 (public 폴더 배포)
└── .github/workflows/       # 크롤러별 GitHub Actions 워크플로
```

---

## 크롤러별 상세

### 1. `news.ts` — 뉴스 알림 (`npm run ts-news`)
- Playwright로 다음 두 곳을 크롤링합니다.
  - **매일경제** 검색 결과에서 "매경이 전하는 세상의 지식" 최신 기사 링크 1개
  - **네이버 블로그 `ranto28`** 글 목록에서 어제(월요일이면 지난 금요일) 이후 올라온 글 링크
- 각 링크를 `[NEWS] <링크>` 형식으로 텔레그램에 발송합니다.
- 한국경제·블룸버그 크롤링 코드는 주석 처리되어 있습니다(사이트 변경으로 중단).

### 2. `rss.ts` — 기술 블로그 RSS (`npm run ts-rss`)
- 네이버 D2, 카카오, 카카오뱅크/페이, 토스 계열 외 쿠팡·당근·컬리·올리브영 등 **국내 기업 기술 블로그 RSS/Atom 26개**를 순회합니다.
- 피드별 최근 5개 글 중 **발행일이 어제인 글**만 골라 `[RSS] <링크>`로 발송하고, 없으면 `[RSS] 신규피드 없음`을 보냅니다.
- 일부 서버의 차단을 피하려고 브라우저 User-Agent 헤더를 붙여 요청합니다.

### 3. `sneaker.ts` — 나이키 발매 알림 (`npm run ts-sneaker`)
- 나이키 코리아 SNKRS "Upcoming" 페이지를 Playwright로 열어 **오늘(KST) 발매 상품**의 이름과 링크를 추출합니다.
- `[SNKRS] 상품명\n링크` 형식으로 발송하고, 없으면 "오늘 발매없음"을 보냅니다.
- GitHub Actions가 UTC 기준이어서 코드에서 `+9시간` 보정을 합니다.

### 4. `nshop.ts` — 네이버 쇼핑 최저가 (`npm run ts-nshop`)
- 네이버 검색 Open API(`shop.json`)로 지정 검색어(현재 `lg w2320`)를 최저가순으로 조회합니다.
- 중고·렌탈·해외직구를 API 옵션으로 제외하고, 제목에 "렌탈"/"구독"이 들어간 상품도 한 번 더 걸러냅니다.
- 최저가 1위 상품의 이름·가격·링크를 `[nShop]` 메시지로 발송합니다.
- `dev.ts`는 이 기능의 초기 테스트 버전입니다(콘솔 출력만 함).

### 5. `stock.ts` — 주식 가치평가(RIM) (`npm run ts-stock`)
이 프로젝트에서 가장 큰 기능입니다. 사경인식 **RIM(잔여이익모델)** 으로 종목별 적정주가를 계산합니다.

1. **시장지표 수집** (`getMARKETs`): 네이버 금융 시장지표에서 달러 환율, WTI 유가, 국제 금 가격과 각각의 등락을 가져오고, 금 1g당 원화 가격(`kor`)을 계산합니다.
2. **기대수익률 수집** (`getSPREADs`): 한국기업평가(kisrating) 등급별 금리 스프레드 표에서 BBB- 5년 회사채 금리(=요구수익률 `spread`)와 국고채 3년 금리를 가져옵니다.
3. **종목별 데이터 수집** (`stocks.txt`의 종목코드마다):
   - wisereport(네이버 기업정보): 현재가, 최근 4분기(컨센서스가 있으면 컨센서스 포함) 지배주주 순이익 합, 지배주주 지분, 예상 배당금
   - 네이버 금융: 종목명, 상장주식수, 최근 6일 외국인 순매수 합계 및 전일 순매수
4. **계산**
   - 기준순이익 = 4분기 순이익 합 − (주식수 × 주당배당금)
   - `ROE` = 기준순이익 / 지배주주지분
   - `RIM`(초과이익률) = (ROE − 기대수익률) / 기대수익률
   - `cap`(적정 시가총액) = 지분 + 지분 × RIM
5. Firebase에 `dailyIndex`(시장지표), `dailyRate`(금리), `dailyStock/{종목코드}`(종목 데이터)로 저장합니다.
6. 텔레그램으로 달러·유가·금 시세와 대시보드 주소(`https://dstyle-stocks.web.app`)를 보냅니다.

### 6. `list.ts` — 포트폴리오 변동 감지 (`npm run ts-list`)
- 비밀값 `LIST_URL`(JSON API)에서 어떤 포트폴리오의 종목 목록(`stockTable`: 종목코드·이름·보유수량)을 받아옵니다.
- Firebase의 이전 스냅샷(`nowList` → `prevList`로 이동)과 비교해 종목별 **[신규]/[변경]/[청산]** 과 수량 변화를 계산합니다.
- 변경 내역(없으면 "변경없음")과 `goat.html` 링크를 별도 텔레그램 봇(`DSTYLESTOCK`)으로 발송합니다.

---

## 웹 대시보드 (`public/`, Firebase Hosting)

Firebase Realtime DB 값을 브라우저에서 바로 읽어 Vue 3로 렌더링하는 정적 페이지입니다.

| 페이지 | 데이터 | 내용 |
|---|---|---|
| `index.html` + `script.js` **[재무]** | `dailyIndex`, `dailyRate`, `dailyStock` | 상단에 기대수익률·국고채 3년·기준금리, USD/WTI/GOLD 등락률을 표시하고, 종목별 ROE·배당률·RIM·적정주가·**안전마진**(적정주가 대비 현재가 상승여력)·외인수급을 표로 보여줍니다. 안전마진 내림차순 정렬, 조건 충족 여부를 초록/빨강으로 표시합니다. |
| `goat.html` **[종목]** | `nowList`, `prevList` | `list.ts`가 저장한 포트폴리오 종목과 보유수량(직전 대비 증감)을 표로 보여줍니다. |
| `document.html` **[용어설명]** | — | ROE, 배당률, 안전마진, RIM, 외인(6일) 지표의 의미와 판단 기준을 설명합니다. |

`firebase.json`은 모든 경로를 `index.html`로 rewrite하도록 설정되어 있습니다.

---

## 실행 스케줄 (GitHub Actions)

모든 워크플로는 `ubuntu-latest` + Node 20에서 `npm install` 후 해당 `npm run ts-*` 스크립트를 실행합니다. cron은 UTC 기준이므로 KST로 환산했습니다.

| 워크플로 | 스크립트 | 트리거 | KST 실행 시각 |
|---|---|---|---|
| `dstyle-myCrawler-sneaker` | `ts-sneaker` | cron `0 23 * * *` + 수동 | 매일 08:00 |
| `dstyle-myCrawler-rss` | `ts-rss` | cron `0 0 * * *` + 수동 | 매일 09:00 |
| `dstyle-myCrawler-news` | `ts-news` | cron `30 3 * * 1-5` | 평일 12:30 |
| `dstyle-myCrawler-stock` | `ts-stock` | 수동(`workflow_dispatch`)만 | 스케줄 주석 처리됨 |
| `dstyle-myCrawler-list` | `ts-list` | 수동만 | 스케줄 주석 처리됨 |
| `dstyle-myCrawler-nshop` | `ts-nshop` | 수동만 | 스케줄 주석 처리됨 |

---

## 필요한 환경 변수 (GitHub Secrets / 로컬 `.env`)

| 변수 | 용도 | 사용처 |
|---|---|---|
| `TG_TOKEN_MABONGPAPA`, `TG_CHATID_MABONGPAPA` | 메인 텔레그램 봇 토큰·채팅방 | news, rss, sneaker, nshop, stock |
| `TG_TOKEN_DSTYLESTOCK`, `TG_CHATID_DSTYLESTOCK` | 주식 포트폴리오 알림용 봇 | list |
| `FIREBASE_DB` | Firebase Realtime DB URL | stock, list |
| `LIST_URL` | 포트폴리오 종목 목록 JSON API 주소 | list |
| `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET` | 네이버 검색 Open API 키 | nshop, dev |

로컬에서는 `.env` 파일(gitignore 대상)에 위 값을 넣고 다음처럼 실행합니다.

```bash
npm install
npm run ts-rss    # 또는 ts-news, ts-sneaker, ts-nshop, ts-stock, ts-list
```

---

## 참고 사항 / 정리할 만한 부분

- `package.json`의 `stock`, `sneaker`, `news` 스크립트(`node stock` 등)는 존재하지 않는 JS 파일을 가리키는 예전 스크립트입니다. 실제로는 `ts-*` 스크립트를 사용합니다.
- `crawler/functions/getMARKETs_v2.ts`는 `getMARKETs.ts`와 내용이 같고 어디서도 import되지 않습니다.
- 크롤러 대부분이 대상 사이트의 CSS 선택자·테이블 순서(예: `$("table").eq(12)`)에 의존하므로, 사이트 개편 시 쉽게 깨집니다. 최근 커밋 기록("네이버 쇼핑 API 서비스 종료", 한국경제 크롤링 주석 처리 등)도 이런 유지보수 이력을 보여줍니다.
- 페이지 내에서 jQuery(`$`)를 쓰는 코드는 대상 사이트가 jQuery를 로드하고 있다는 전제에 기대고 있습니다.
- `index.html`의 기준금리(2.75%)는 하드코딩된 값입니다.
