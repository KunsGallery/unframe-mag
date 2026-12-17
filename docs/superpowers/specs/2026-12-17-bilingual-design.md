# 한/영 전환 설계 (승인됨 2026-12-17)

## 목적
해외 독자가 매거진을 영어로 읽을 수 있게 한다. 독자가 고른 언어는 기억한다. 아티클 영문판은 AI가 초안을 만들고 직원이 검수해 공개한다.

## 목표 / 비목표
- 목표: 독자 화면의 고정 문구 영어화, 헤더 한/EN 버튼, 언어 기억, `?lang=en` 링크, 아티클 영문판(제목·부제·요약·본문·캡션) 생성·편집·공개, 기존 글 일괄 초안 생성.
- 비목표: 편집기·관리자 화면 영어화, 영문 검색 노출(주소 구조 변경), 자동 번역.
- 반목표: 검수 안 된 기계 번역이 독자에게 보이는 것. 번역이 이미지·레이아웃을 깨는 것.

## 결정
- 고정 문구: 새 라이브러리 없이 `src/i18n`의 한국어 원문 → 영어 사전. `t("한국어 원문", vars)`; 영어 모드에서 사전에 없으면 한국어로 보인다. 모든 `t()` 문자열이 사전에 있는지 테스트로 지킨다.
- 언어 상태: `localStorage` `uf_lang`(ko|en). `?lang=en|ko`가 있으면 그것을 쓰고 저장한다. `<html lang>`도 바꾼다.
- 영문판 저장: `articles/{id}/translations/en` — `{ title, subtitle, excerpt, contentHTML, status: 'draft'|'published', sourceHash, model, costKrw, translatedAt, updatedAt, updatedBy }`.
- 번역: Netlify 함수 `/api/article-translate`(관리자 전용, 일일 한도 공유). 본문 HTML에서 글자 조각(텍스트 노드, alt, caption 류 속성)만 뽑아 번호로 보내고 받은 번역을 같은 자리에 끼운다. 모델 기본 Sonnet 5.5, 환경 변수로 변경. 용어집(작가·전시명 표기)을 요청에 포함.
- 시점: 직원이 '영문판 만들기'를 누를 때만. 원문 지문이 달라지면 편집기에 '원문이 바뀌었어요' 표시.
- 편집: 편집기에 한국어/English 탭. English 탭은 같은 편집기로 영문판을 고치고 `translations/en`에 저장. '영문 공개'/'공개 취소'.
- 독자: 영어 모드에서 공개된 영문판이 있으면 그것을, 없으면 한국어 원문과 "This article is available in Korean only." 안내.
- 기존 글: 관리자 화면 '영문판 없는 글 모두 번역' — 한 편씩 차례로 초안 생성.
- Firestore 규칙: `translations/{lang}`는 status가 published면 누구나 읽기, 쓰기는 편집자 이상. 배포는 대표님이 직접.

## 빌더에게 남긴 것
문구 번역 표현, 탭·버튼 배치, 조각 추출에 포함할 블록 속성 목록.
