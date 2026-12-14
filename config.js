/* ─────────────────────────────────────────────────────────────
 * 이 파일만 고치면 됩니다. (GitHub Pages 는 이 파일을 그대로 서빙)
 * 절대 넣으면 안 되는 것: 금고의 RELAY_SHARED_KEY, 서버 키, 비밀번호.
 * 넣어도 되는 것: 아래 두 개(공개 값).
 * ───────────────────────────────────────────────────────────── */
window.AI_OFFICE_CONFIG = {
  // ① Google Cloud OAuth 클라이언트 ID (웹 애플리케이션). 비밀값 아님.
  GOOGLE_CLIENT_ID: '734670630774-g3cte1ps096jo4udh24gk7ul5ocn83ae.apps.googleusercontent.com',

  // ② Render 에 배포한 릴레이 주소. 끝에 / 는 없어도 됩니다.
  RELAY_BASE_URL: 'https://ai-office-relay-45ld.onrender.com',
};
