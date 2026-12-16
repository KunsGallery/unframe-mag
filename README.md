# UNFRAME U#

에디션 번호로 전시·예술 기록을 발행하는 매거진입니다.
Vite, React, Firebase Authentication/Firestore, TipTap을 사용합니다.
운영 사이트는 https://magazine.unframe.kr 이며 Firebase 프로젝트는 `uarchive-8e437`입니다.

## 개발과 검증

환경 변수 목록은 `.env.example`을 참고합니다. 실제 값은 로컬 `.env`와
Netlify 환경 변수에 저장하고 커밋하지 않습니다.

```sh
npm ci
npm run dev
npm run lint
npm test
npm run build
```

실제 권한 테스트는 운영 Firebase에 연결하지 않고 에뮬레이터로 실행합니다.
Java 21 이상과 Firebase CLI가 필요합니다.

```sh
firebase emulators:exec --only firestore --project demo-unframe-mag "FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node --test tests/firestore.rules.mjs"
```

## 구조

- `src/App.jsx`: 데이터 라우터, 권한 확인, 공통 메뉴·알림, 필요 시 페이지 로딩.
- `src/Pages`: 홈, About, 서재, 게시물, 에디터, 관리자.
- `src/hooks/useDrafts.js`: 30초 자동 저장, 문서별 로컬 복구, 원자적 발행.
- `src/lib/draftRecovery.js`: 복구본 형식과 안전한 삭제, 에디션 번호 계산.
- `src/lib/publicationTransaction.js`: 다른 발행자가 번호를 먼저 배정한 경우의 제한된 재시도.
- `src/hooks/useSlideGalleryRuntime.js`: 에디터·게시물 공통 슬라이드 동작.
- `src/tiptap`, `src/styles/blocks.css`: 편집 블록과 공통 표시 스타일.
- `firestore.rules`, `firestore.indexes.json`: 운영 권한·인덱스의 관리 원본.
- `netlify/functions/client-error.mjs`: 개인정보·본문·토큰을 제외한 오류 분류 로그.
- `ops/rollup`: 기존 인기 글 통계 집계 서버. 프런트 배포와 별도로 운영합니다.

## 직원 작업

Google로 로그인한 뒤 관리자 또는 에디터 권한으로 글을 작성합니다.
30초마다 서버에 임시 저장하며, 저장 전 내용은 이 브라우저의 복구본에도 남깁니다.
페이지 이동 시 저장 여부를 선택하고, 복구 안내가 있으면 복구 또는 삭제를 직접 선택합니다.
복구는 즉시 발행되지 않으며 저장·발행 버튼으로 서버 반영을 확인합니다.
공유 컴퓨터에서는 계정을 로그아웃하고, 필요하지 않은 복구본은 삭제합니다.

갤러리 이미지별 캡션은 우측 인스펙터의 `Slide Captions`에서 입력합니다.
인스펙터는 데스크톱에서 상단 80px 아래에 고정되고 자체 스크롤을 제공합니다.

단체전처럼 서문과 작가별 글을 묶을 때는 작가별 글을 `Curator's Note` 카테고리로 먼저 발행합니다.
그다음 서문 글의 우측 패널 `글 설정` → `연관 글`에서 작가별 글을 검색해 연결하고 순서를 정한 뒤 발행합니다.
서문 하단에 연결한 글이 카드로 표시되고, 각 작가별 글에는 서문으로 돌아가는 링크와 같은 전시의 다른 글이 표시됩니다.
연결은 최대 12개, 발행된 글만 가능합니다.

관리자 페이지의 사이트 링크에서 네트워크, 뉴스레터 가입, 이용약관,
개인정보처리방침의 HTTPS 주소를 등록합니다. 미등록 항목은 공개 화면에서 숨깁니다.
뉴스레터 이메일을 이 사이트에서 직접 수집하지 않고 등록한 가입 서비스로 연결합니다.

배포, 로그인 설정, 규칙 변경, 오류 확인은 [운영 안내](docs/operations.md)를 참고합니다.

## 전시별 목차와 공개 목록

- 에디터의 `글 설정 → 연결할 전시 / 전시 참여 작가`로 발행된 글을 전시별 목차에 묶을 수 있습니다. 같은 전시는 같은 제목으로 입력하고 동명 전시를 구분하려면 제목에 연도를 적습니다. 전시 전체를 다루는 글은 작가 칸을 비워 둡니다.
- 연말 단체전의 기존 14편은 검증된 에디션 번호와 부제목으로 조회 중에만 연결합니다. 기존 데이터와 `/article/:id` 주소에는 손대지 않습니다.
- `/api/article-index`는 기존 Netlify 환경에서 공개 Firestore 문서의 목록 필드만 요청합니다. 본문·이메일·초안은 반환하지 않으며 아카이브의 검색·정렬을 유지합니다. 목록 서비스를 쓸 수 없는 개발 환경에서는 기존 공개 읽기 경로로 전환합니다. Firebase 규칙이나 데이터 이전은 필요하지 않습니다.
- 게스트 서재의 ‘계속 읽기’는 이 브라우저에 마지막으로 열어 본 공개 글의 제목과 에디션 번호만 남깁니다.
