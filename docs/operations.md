# U# 운영 안내

## 배포

Netlify는 `main` 푸시를 기준으로 `npm run build`를 실행하고 `dist`를 게시합니다.
`netlify.toml`이 함수 경로를 지정합니다. Firebase 규칙은 Git 푸시만으로 배포되지 않습니다.

규칙을 수정하면 먼저 `npm test`와 Firestore 에뮬레이터 권한 테스트를 실행하고,
명시적으로 올바른 프로젝트에 배포합니다.

```sh
firebase deploy --only firestore:rules --project uarchive-8e437
```

인덱스 파일은 기존 운영 인덱스를 보존합니다. 인덱스 배포는 변경이 있을 때만 별도로 실행합니다.
대상 프로젝트가 다른 UNFRAME 서비스인지 항상 구분합니다.

발행은 `counters/articles`의 `lastIndex`를 1씩 증가시키면서 본문과 번호를 같은
트랜잭션으로 기록합니다. 초기 도입 시 운영 글의 최고 `sortIndex`를 확인하고
관리자 권한으로 카운터를 초기화합니다. 이미 있는 카운터를 낮추거나 덮어쓰지 않습니다.
필드는 `lastIndex`, `articleId`, `updatedAt`입니다.
공개 글의 에디션 번호는 수정 발행에서 바뀌지 않습니다.

## 개인정보·좋아요·홈 요약 (2026-10-25)

이번 변경은 코드와 규칙이 함께 바뀌어야 동작합니다. 아래 순서로 배포합니다.

1. Netlify 배포가 끝나면 바로 규칙을 배포합니다(`firebase deploy --only firestore:rules`).
   규칙 배포 전까지는 발행(요약 문서 쓰기)과 좋아요가 실패합니다. 실패해도 원고는 보존됩니다.
   업데이트 전 화면을 열어 둔 사용자는 새로고침 전까지 가입·댓글·좋아요가 실패할 수 있습니다.
2. 기존 데이터를 점검합니다. 아무것도 쓰지 않습니다.
   `FIREBASE_CLI_AUTH_MODULE=<firebase-tools>/lib/auth.js node scripts/data-privacy-migration.mjs`
3. 결과를 확인하고 적용합니다: 같은 명령 끝에 `apply`를 붙입니다.
   독자 공개 프로필의 이메일을 `users/{uid}/private/contact`로 옮기고, 댓글의 이메일을 지우며,
   공개 글마다 `articleSummaries` 문서를 만듭니다.

- 회원 이메일은 본인과 관리자만 읽는 `users/{uid}/private/contact`에 저장합니다.
  에디터·관리자는 작가 정보 표시를 위해 공개 프로필에 자기 이메일을 유지합니다.
  이미 글의 `authorEmail`로 공개된 주소입니다. 로그인할 때 앱이 자동으로 맞춥니다.
- 좋아요는 로그인한 사용자당 한 번이며 `articles/{id}/likes/{uid}`와 함께 증감합니다.
  예전 브라우저 저장 방식의 좋아요 표시는 이어지지 않습니다.
- 홈은 `articleSummaries`(본문 제외)를 읽습니다. 공개 글 수와 요약 수가 다르면
  기존처럼 전체 글을 읽으므로 3단계 전에도 홈은 정상 표시됩니다.
- XP·횟수는 한 번에 정해진 폭(XP 6, 횟수 1)까지만 오르고 레벨·등급은 XP와 일치해야 합니다.
  반복 호출까지 막으려면 서버(Cloud Functions)에서 지급해야 합니다.
- 관리자 이메일은 `firestore.rules`와 `src/constants/admin.js` 두 곳에 있습니다.
  `npm test`가 두 목록이 같은지 확인합니다.
- 글 주소(`/article/:id`)는 Netlify Edge Function `article-meta`가 제목·요약·커버를
  미리보기 태그와 schema.org Article 데이터로 넣습니다. `/sitemap.xml`과 `/rss.xml`은 함수가 만들고
  `robots.txt`가 사이트맵을 안내합니다. 검색 노출을 위해 Google Search Console에 사이트맵을 등록합니다.
- 홈 아카이브 검색은 여러 단어, 띄어쓰기 무시, 초성(ㅅㄹ), 번호(#6)를 지원하며 `?q=`·`?category=`로 공유됩니다.
- GitHub Actions(`.github/workflows/ci.yml`)가 푸시마다 lint·테스트·빌드와 에뮬레이터 규칙 테스트를 실행합니다.
  규칙을 운영에 배포하기 전에 CI가 통과했는지 확인합니다.

## 에디터: 충돌 감지·요약문·태그·각주 (2026-10-26)

- **배포 순서:** 규칙을 먼저 배포한 뒤(`npx firebase-tools@14 deploy --only firestore:rules --project uarchive-8e437`) 코드를 배포합니다.
  홈 요약 문서에 `tags`가 추가되어, 규칙 배포 전에는 태그가 있는 글의 발행이 실패합니다(원고는 보존됩니다).
- **동시 편집:** 저장할 때마다 글에 `editToken`을 새로 기록합니다. 내가 마지막으로 본 값과 서버 값이 다르면
  저장을 멈추고 "최신본 불러오기 / 내 글로 덮어쓰기"를 묻습니다. 열린 글은 실시간으로 감시해 미리 알려 줍니다.
  덮어써도 이전 내용은 이력 탭에 남습니다. `editToken`이 없는 기존 글은 첫 저장부터 보호됩니다.
- **요약문(`excerpt`):** 글 맨 위 인용문이자 공유·검색 설명입니다. 공유 설명은 요약문 → 부제목 → 기본 문구 순으로 씁니다.
- **태그:** 최대 10개, 각 30자. 요약 문서에도 복사되어 홈 검색에 쓰입니다.
- **각주:** `/` 메뉴의 Footnote로 넣고, 번호를 누르면 고칩니다. 독자 화면에서는 글 끝 "주석"에 모입니다.
- **이미지:** 여러 장을 붙여넣거나 끌어다 놓으면 갤러리로 넣습니다(한 번에 12장까지). 놓은 위치에 들어갑니다.
- **찾기·바꾸기:** ⌘F(Windows는 Ctrl+F). 모두 바꾸기는 ⌘Z 한 번으로 되돌립니다.

## Google 로그인

현재 기본 방식은 사용자 클릭으로 바로 열리는 Firebase 팝업입니다.
Chrome이라는 이유로 무조건 redirect를 사용하지 않습니다.
직접 확인한 Firebase 허용 도메인에는 `magazine.unframe.kr`,
`glowing-sorbet-6211c1.netlify.app`, `localhost`가 있습니다.
새 도메인으로 옮기면 Firebase Authentication의 허용 도메인에 별도로 등록합니다.

임베디드 브라우저가 Google 인증을 막는 경우 일반 브라우저에서 로그인해야 할 수 있습니다.
사이트 코드는 브라우저나 Google의 인증 제한을 해제하지 않습니다.
실제 직원 기기에서 팝업 표시뿐 아니라 로그인 완료와 권한 표시까지 확인합니다.

redirect가 필요한 환경을 위한 동일 출처 프록시는 `public/_redirects`에 준비했습니다.
활성화 전 Google Cloud의 실제 OAuth 클라이언트에
`https://magazine.unframe.kr/__/auth/handler`를 허용하고 프록시 응답을 확인해야 합니다.
그 뒤 Netlify에서 `VITE_FIREBASE_AUTH_PROXY=true`를 설정하고 다시 배포합니다.
이 설정을 확인하지 않은 상태에서 활성화하지 않습니다.
기본값은 false이며 다른 Firebase 설정은 유지합니다.

참고: [Firebase redirect 지침](https://firebase.google.com/docs/auth/web/redirect-best-practices),
[Netlify 프록시 지침](https://docs.netlify.com/manage/routing/redirects/rewrites-proxies/).

## 작성 내용 보호

새 에디터 작업 화면, 수정 이력, 템플릿의 동작은
[에디터 개선 안내](editor-workspace-2026-10-15.md)를 참고합니다.
수정 이력은 `articles/{articleId}/history`에 글 소유자와 관리자만 읽을 수 있도록 저장합니다.
이력과 본문은 같은 트랜잭션으로 기록하므로 해당 규칙을 먼저 운영에 배포해야 합니다.
개인 템플릿은 사용자별 브라우저 저장소에 보관됩니다.

자동 저장은 계속 타이핑하더라도 30초 주기를 유지합니다.
실패하면 저장 시간을 갱신하지 않고, 최신 복구본과 미저장 표시를 유지합니다.
페이지 내부 이동, 새로고침, 탭 닫기 전에 미저장 여부를 확인합니다.
복구본은 사용자·문서별로 분리하고 다른 탭이 나중에 쓴 복구본은 오래된 요청이 삭제하지 않습니다.
브라우저 저장소를 사용할 수 없는 환경에서는 복구 제한 안내가 표시됩니다.
로컬 복구는 기기 분실이나 브라우저 데이터 삭제에 대한 서버 백업을 대체하지 않습니다.

## 업데이트와 복구

서비스 워커는 새 버전이 나와도 작성 화면을 자동으로 새로고침하지 않습니다.
내용 저장 후 업데이트 버튼을 누릅니다.
인증 경로와 API는 SPA 문서 캐시에서 제외합니다.

문제가 생기면 Netlify의 이전 정상 배포로 사이트를 복구할 수 있습니다.
단, 이전 버전에는 원자적 번호 배정이 없을 수 있으므로 구버전 발행을 재개하지 말고
편집 내용을 보존한 뒤 신버전 발행 기능을 복구합니다.
규칙은 `firestore.rules`와 운영 배포 상태를 대조해 수정합니다.

## 오류 확인

오류 화면의 '오류 정보 복사'로 최근 분류 기록을 얻을 수 있습니다.
Netlify 함수 `client-error` 로그에서 `[uf:client-error]`를 찾으면
오류 분류, 익명화된 페이지 경로, 브라우저 종류, 빌드 버전을 확인할 수 있습니다.
로그에는 원문 본문·이메일·토큰·URL 쿼리·원문 스택을 보내지 않습니다.

성능은 방문의 20%에서 Core Web Vitals(LCP·CLS·INP·FCP·TTFB)를 `client-vitals` 함수로 보냅니다.
로그에서 `[uf:vitals]`를 찾으면 지표, 등급, 익명화된 경로, 모바일 여부, 빌드를 볼 수 있습니다.

`public/_headers`의 CSP는 현재 Report-Only라 아무것도 막지 않습니다.
위반은 `csp-report` 함수 로그의 `[uf:csp]`에 지시어와 차단된 출처만 남습니다.
로그인·사진 업로드·Spotify/YouTube 삽입을 실제로 써 본 뒤 1~2주간 위반이 없으면
헤더 이름을 `Content-Security-Policy`로 바꿔 적용합니다. 위반이 있으면 해당 출처를 정책에 추가합니다.
`index.html`의 인라인 스크립트를 바꾸면 CSP의 sha256 값도 바꿔야 하며, `npm test`가 이를 확인합니다.
전체 URL이나 민감한 사용자 정보가 필요하면 별도 동의를 얻어 조사합니다.

## 검증 한계

로컬 회귀 테스트와 에뮬레이터 권한 테스트는 직원 기기의 Google 로그인,
실제 관리자 화면의 링크 저장, 뉴스레터 외부 서비스의 동작을 대신하지 않습니다.
새 주소를 등록하면 공개 페이지에서 실제 목적지까지 확인합니다.

## 기사 정보 칸과 저장 수 (2026-10)

기사 하단 에디터 정보 칸 오른쪽에 작성 일시, 카테고리와 그 안에서 몇 번째 글인지, 좋아요·조회수·저장 수를 보여 줍니다.

- 저장 수는 `articles/{id}.saves`에 모입니다. 독자의 `users/{uid}/saved/{editionNo}` 기록과 함께만 1씩 늘거나 줄어듭니다(`firestore.rules`).
- **규칙을 먼저 배포한 뒤** 코드를 배포합니다. 규칙이 없으면 저장하기가 실패합니다.
- 카운터가 생기기 전의 저장은 한 번 집계해 넣습니다.
  `FIREBASE_CLI_AUTH_MODULE=<firebase-tools>/lib/auth.js node scripts/backfill-save-counts.mjs` (점검만),
  결과를 확인한 뒤 끝에 `apply`를 붙여 적용합니다. 다시 실행하면 처음부터 다시 셉니다.
- `saves` 값이 없는 글은 저장 수 줄을 숨깁니다.

## 인스타 캐러셀 (2026-12)

> 문구 규칙: 낚시형 표현("알고 계셨나요", "충격" 등, 목록은 `src/lib/carouselModel.js`의 `BAIT_PHRASES`)은 프롬프트에서 금지하고, 그래도 섞여 나오면 편집 창이 노란 경고로 표시합니다. 매거진 안내 "전문은 프로필 링크의 매거진에서"는 마지막 장과 본문 끝 두 곳에만 들어가도록 서버가 강제합니다.

관리자가 발행된 기사 화면의 `INSTAGRAM CAROUSEL` 버튼으로 캐러셀, 게시글 본문, 해시태그를 만듭니다. 장 수는 글 길이(공백 포함 본문 글자 수)로 정합니다: 2,000자 이하 3~4장, 5,000자 이상 7~8장, 그 사이 5~6장. 편집 창에서 장 수와 '매거진 유도 약하게/강하게'를 직접 고를 수 있습니다. 처음 만들 때, "이 장만 다시 쓰기", "본문만 다시 만들기"에만 AI를 부르고, 나머지 편집은 브라우저 안에서만 처리합니다(비용 없음).

- **배포 순서:** 규칙을 먼저 배포한 뒤(`npx firebase-tools@14 deploy --only firestore:rules --project uarchive-8e437`) 코드를 배포합니다. 규칙이 없으면 저장과 AI 호출이 모두 거절됩니다.
- **Netlify 환경 변수** (Site configuration → Environment variables, Scope는 Functions):
  - `ANTHROPIC_API_KEY` — 매거진 전용 Anthropic 키. "Contains secret values"로 저장하고, 절대 `VITE_`로 시작하는 이름을 쓰지 않습니다. 없으면 AI를 부르지 않고 기사에서 뽑은 예시 결과를 돌려주며, 화면에 노란 "예시 결과" 안내가 뜹니다.
  - `CAROUSEL_AI_MODEL` — 선택. 기본 `claude-opus-5-5`. 더 싸게 쓰려면 `claude-sonnet-5-5`(비용 약 절반).
  - `CAROUSEL_AI_DAILY_LIMIT` — 선택. 하루(한국 시간) AI 호출 상한, 기본 40회.
- **비용(기본 모델 Sonnet 5.5 기준):** 전체 생성 1회 약 50원(짧은 글은 더 적게), 한 장 다시 쓰기 1회 약 10원. 품질이 아쉬우면 `CAROUSEL_AI_MODEL=claude-opus-5-5`로 바꿀 수 있고, 그때는 약 2배입니다. 호출할 때마다 화면 위에 이번 호출의 대략적인 비용이 표시됩니다.
- **카드 색:** 편집 창의 '카드 색'에서 캐러셀 전체 색을 고릅니다. UNFRAME 블루와 파스텔 7가지가 기본이고, '포스터에서 색 뽑기'로 이미지를 고르면 주요 색 최대 5개가 팔레트로 추가됩니다. 포스터는 브라우저 안에서만 읽고 올리지 않으며(비용 없음), 뽑힌 색 값만 캐러셀 문서의 `theme`에 저장됩니다. 글자는 색에 맞춰 흰색이나 검정에 가까운 색으로 바뀌고, 너무 어중간한 색이면 바탕을 살짝 밝히거나 어둡게 해서 읽히게 합니다. 사진이 깔린 장은 색과 상관없이 흰 글씨, 인용 장은 종이색 바탕에 고른 색의 읽히는 톤을 씁니다.
- **표지 제목:** 제목 칸에서 Enter를 누르면 카드에서도 그 자리에서 줄이 바뀝니다. '표지 제목 크기'(작게·보통·크게)는 캐러셀 문서의 `theme.titleSize`에 저장되어 '처음부터 다시' 후에도 유지됩니다. 긴 제목은 고른 크기 안에서 칸에 맞춰 조금 줄어듭니다.
- **게시글 본문 문체:** 본문은 UNFRAME 공식 게시글 레퍼런스(`netlify/lib/carouselAi.js`의 `CAPTION_STYLE_REFERENCE`)의 문체와 구성을 따릅니다. `[카테고리] 대상` 첫 줄, 한다체, 맥락 → 소개 → UNFRAME의 질문 → 전문에 담긴 것 → (기사에 있으면) 전시 기간·장소 순서이고, 맨 끝에 매거진 안내 한 줄이 자동으로 붙습니다. 레퍼런스를 바꾸려면 그 상수만 고치면 됩니다. 이미 저장된 캐러셀은 '본문만 다시 만들기'로 카드와 해시태그는 두고 본문만 새로 쓸 수 있습니다.
- **데이터:** 캐러셀은 `instagramCarousels/{editionNo}`, 하루 사용 횟수는 `carouselAiUsage/{YYYY-MM-DD}`의 `count`. 둘 다 관리자만 읽고 씁니다. 상한을 당일 풀어야 하면 그날 문서의 `count`를 낮춥니다.
- **권한 확인 방식:** 함수(`/api/instagram-carousel`)는 요청자의 Firebase 로그인 토큰으로 `instagramCarousels`를 읽어 보고, 규칙이 허용할 때만 진행합니다. 관리자 목록은 `firestore.rules`의 것을 그대로 따릅니다.
- **사진:** Cloudinary 사진만 카드에 그릴 수 있습니다. `unframe-media` 워커와 imgbb 주소는 브라우저 보안(CORS) 때문에 캔버스로 불러올 수 없어 이미지 선택에서 "불가"로 표시되고, 사진 장은 글자 장으로 그려집니다.
- **장애 시:** 함수 로그는 Netlify → Logs → Functions → `instagram-carousel`. 로그에는 토큰이나 키가 남지 않고 오류 종류와 상태 코드만 남습니다.
