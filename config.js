// ─────────────────────────────────────────────────────────────
// 앱 설정 파일
// Firebase 콘솔에서 받은 웹앱 설정값을 아래 firebaseConfig에 붙여 넣으세요.
// apiKey가 비어 있으면 "데모 모드"로 동작합니다 (이 기기에만 저장, 가족 공유 안 됨).
//
// ※ 가족 이메일은 이 파일에 넣지 않습니다. (이 파일은 누구나 볼 수 있는 공개 파일)
//    허용할 이메일은 Firebase 콘솔의 Firestore "규칙"에만 넣습니다. → SETUP.md 참고
// ─────────────────────────────────────────────────────────────

export const firebaseConfig = {
  apiKey: "AIzaSyArk0Zcakd9x8zUyDYgdKmFAW7BVIQlqhk",
  authDomain: "winter-planner-85f54.firebaseapp.com",
  projectId: "winter-planner-85f54",
  storageBucket: "winter-planner-85f54.firebasestorage.app",
  messagingSenderId: "535995625276",
  appId: "1:535995625276:web:d3eaa179a6556c5ae47839",
};

export const APP_TITLE = "건우의 겨울방학";

// 계획 기간 (12월 ~ 2월)
export const PERIOD = { start: "2026-12-01", end: "2027-02-28" };

// 처음 로그인할 때 고르는 이름 목록
export const PEOPLE = [
  { name: "엄마", role: "parent" },
  { name: "아빠", role: "parent" },
  { name: "건우", role: "student" },
];
