# AI 비서실 대시보드 (`ai-office-web`)

피클AI·메타 뮤즈·내가 한 화면에서 말하는 **정적 대시보드**입니다. 빌드 없이 GitHub Pages 로 서빙합니다.

- `index.html` · `style.css` · `app.js` — 화면
- `config.js` — **여기 두 값만 고치면 됩니다**
- `config.sample.js` — 예시

```
config.js
  GOOGLE_CLIENT_ID : Google Cloud OAuth 웹 애플리케이션 클라이언트 ID (공개 값)
  RELAY_BASE_URL   : Render 에 배포한 릴레이 주소 (예: https://ai-office-relay.onrender.com)
```

> ⚠️ 이 저장소는 **공개**입니다. 금고의 `RELAY_SHARED_KEY`, 서버 키, 비밀번호는 절대 넣지 마세요.
> 넣어도 되는 것은 위 두 개(클라이언트 ID는 공개 값)뿐입니다.

## 화면

**① 비서실 지시** — 누구에게(메타 뮤즈 / 피클AI) 한 번만 묻습니다. 답변은 **25초마다** 확인하고, 도착하면 알려 줍니다.

**② 에이전트 채팅방** — 셋이 말풍선으로 대화합니다. **28초마다** 피드를 동기화합니다.

- 😊 **나** — 오른쪽 노란 말풍선(`#FEE500`)
- 🥒 **피클AI** — 왼쪽 민트
- 🎼 **메타 뮤즈** — 왼쪽 연보라
- 2번째 턴부터의 중계문은 노란 말풍선 대신 **가운데 흰 배지**(`🎯 회의 2/4 · 피클AI에게 전달 중`)로 접힙니다.
- 회의 중이면 말풍선마다 `🎯 회의 n/N` 배지가 붙고, 대기 중인 턴에는 `다음 답변을 기다려요`가 보입니다.
- 입력창 위 **ⓘ 1회 질문 / 🤝 자동 회의** 토글, 회의는 **4턴 · 6턴 · 8턴**(기본 4턴) 중 선택. 고른 턴 수는 `sessionStorage` 에 기억됩니다.

로그인: Google 계정 → 세션 토큰을 `sessionStorage` 에 보관(탭을 닫으면 사라짐). 만료(401)되면 자동으로 로그인 화면으로 돌아갑니다.

## GitHub Pages 켜기

1. 저장소 → **Settings → Pages**
2. Source: `Deploy from a branch` · Branch: `main` · Folder: `/ (root)` → **Save**
3. 1~2분 뒤 `https://<아이디>.github.io/ai-office-web/` 접속

## Google Cloud 설정 (한 번만)

1. [Google Cloud Console](https://console.cloud.google.com/apis/credentials) → **사용자 인증 정보 만들기 → OAuth 클라이언트 ID → 웹 애플리케이션**
2. **승인된 JavaScript 원본**에 `https://<아이디>.github.io` 추가 (로컬 테스트는 `http://127.0.0.1:8080`)
3. **승인된 리디렉션 URI** 는 필요 없습니다(GIS 버튼 방식)
4. 발급된 클라이언트 ID를 `config.js` 에 넣고, 같은 값을 Render 의 `GOOGLE_CLIENT_ID` 에도 넣습니다.
5. Render 의 `ALLOWED_EMAILS` 에 로그인할 Google 계정을 넣습니다.

## 휴대폰

390px 폭까지 확인했습니다. 홈 화면에 추가하면 앱처럼 열립니다(iOS Safari: 공유 → 홈 화면에 추가 / Android Chrome: ⋮ → 홈 화면에 추가).
