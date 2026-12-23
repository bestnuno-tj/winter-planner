# 겨울방학 학습계획 앱 — 설정 안내

Firebase 설정은 **한 번만** 하면 됩니다. PC에서 하시는 게 편해요. (15분 정도)

## 1. Firebase 프로젝트 만들기
1. https://console.firebase.google.com 에 Google 계정으로 로그인
2. **프로젝트 추가** → 이름: `winter-planner` (아무거나 괜찮아요)
3. Google 애널리틱스는 **사용 안 함** → 프로젝트 만들기

## 2. Google 로그인 켜기
1. 왼쪽 메뉴 **빌드 → Authentication** → 시작하기
2. **로그인 방법** 탭 → **Google** → 사용 설정 → 지원 이메일 선택 → 저장

## 3. 데이터베이스(Firestore) 만들기
1. 왼쪽 메뉴 **빌드 → Firestore Database** → 데이터베이스 만들기
2. 위치: **asia-northeast3 (서울)** → 다음
3. **프로덕션 모드**로 시작 → 만들기
4. 만들어지면 **규칙** 탭을 열고, 이 폴더의 `firestore.rules` 내용을 통째로 붙여 넣기
5. `mom@gmail.com` 등 세 줄을 **엄마·아빠·건우의 실제 Google 이메일**로 바꾸고 **게시**

> 이메일 목록은 여기(Firebase 콘솔)에만 들어가고, 앱 파일에는 들어가지 않습니다.
> 이 세 계정 말고는 링크를 알아도 아무것도 볼 수 없어요.

## 4. 웹앱 등록하고 설정값 받기
1. 왼쪽 위 ⚙️ **프로젝트 설정** → 아래쪽 **내 앱** → **</>** (웹) 아이콘
2. 앱 닉네임: `planner` → (Firebase 호스팅은 체크 안 해도 됨) → 앱 등록
3. 화면에 나오는 `const firebaseConfig = { apiKey: "...", ... }` 부분을 복사
4. 이 값을 Claude에게 보내 주시거나, `config.js`의 `firebaseConfig`에 직접 붙여 넣기
   (apiKey는 비밀번호가 아니라 공개돼도 되는 값입니다. 보안은 3번의 규칙이 지켜요.)

## 5. GitHub Pages 켜기 (앱 주소 만들기)
1. https://github.com/bestnuno-tj/winter-planner/settings/pages 열기
2. **Build and deployment → Source**: `Deploy from a branch`
3. **Branch**: `main` / `/ (root)` → **Save**
4. 1~2분 뒤 앱 주소: **https://bestnuno-tj.github.io/winter-planner/**

## 6. 앱 주소를 Firebase에 허용하기
1. Firebase 콘솔 **Authentication → 설정 → 승인된 도메인** → **도메인 추가**
2. `bestnuno-tj.github.io` 입력 → 추가

## 7. 각 기기에 설치하기 (앱 주소를 연 뒤)
| 기기 | 방법 |
|---|---|
| 아이폰·아이패드 | **Safari**로 열기 → 공유 버튼 → **홈 화면에 추가** |
| 안드로이드 | **Chrome**으로 열기 → ⋮ 메뉴 → **앱 설치** (또는 홈 화면에 추가) |
| 윈도우 PC | **Chrome/Edge**로 열기 → 주소창 오른쪽 설치 아이콘 → **설치** |

처음 로그인하면 "이 계정은 누구인가요?" 화면에서 엄마/아빠/건우 중 하나를 고르면 끝입니다.
