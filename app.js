/* AI 비서실 대시보드 — 빌드 없이 도는 단일 스크립트
 * 비밀값은 여기에 넣지 않는다. 공개 값(클라이언트 ID, 릴레이 주소)만 config.js 에서 읽는다.
 */
'use strict';

const CFG = window.AI_OFFICE_CONFIG || {};
const BASE = String(CFG.RELAY_BASE_URL || '').replace(/\/+$/, '');
const GOOGLE_CLIENT_ID = String(CFG.GOOGLE_CLIENT_ID || '');

const SKEY = {
  token: 'ai-office.token',
  email: 'ai-office.email',
  exp: 'ai-office.exp',
  turns: 'ai-office.meetingTurns',
};

const OFFICE_POLL_MS = 25000; // 비서실 지시 탭: 25초
const ROOM_POLL_MS = 28000;   // 에이전트 채팅방: 28초
const TURN_OPTIONS = [4, 6, 8];
const DEFAULT_TURNS = 4;
const REQUEST_TIMEOUT_MS = 70000; // Render 무료 플랜 콜드스타트 대비

const state = {
  token: '',
  email: '',
  exp: 0,
  tab: 'office',
  target: 'muse',
  meeting: false,
  turns: DEFAULT_TURNS,
  officeItems: [],
  officeTimer: null,
  roomTimer: null,
  seen: Object.assign(Object.create(null), {}),
  firstRoomRender: true,
  booted: false,
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

/* ────────────────────────────── 작은 도우미 ────────────────────────────── */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function clock(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
}

function dots() {
  const box = el('span', 'dots');
  for (let i = 0; i < 3; i += 1) box.appendChild(document.createElement('i'));
  return box;
}

let toastTimer = null;
function toast(message, ms = 2800) {
  const box = $('#toast');
  box.textContent = message;
  box.hidden = false;
  requestAnimationFrame(() => box.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    box.classList.remove('show');
    setTimeout(() => { box.hidden = true; }, 220);
  }, ms);
}

function setSync(sel) {
  const node = $(sel);
  if (node) node.textContent = `· ${clock(new Date().toISOString())} 동기화`;
}

/* ────────────────────────────── 로그인 ────────────────────────────── */
function showLoginError(message) {
  const box = $('#login-error');
  box.textContent = message;
  box.hidden = !message;
}

function saveSession(token, email, expSeconds) {
  state.token = token;
  state.email = email || '';
  state.exp = expSeconds || 0;
  sessionStorage.setItem(SKEY.token, state.token);
  sessionStorage.setItem(SKEY.email, state.email);
  sessionStorage.setItem(SKEY.exp, String(state.exp));
}

function restoreSession() {
  const token = sessionStorage.getItem(SKEY.token) || '';
  const exp = Number(sessionStorage.getItem(SKEY.exp) || 0);
  if (!token) return false;
  if (exp && exp * 1000 < Date.now() + 30000) { // 만료 임박 → 다시 로그인
    clearSession();
    return false;
  }
  state.token = token;
  state.email = sessionStorage.getItem(SKEY.email) || '';
  state.exp = exp;
  return true;
}

function clearSession() {
  state.token = '';
  state.email = '';
  state.exp = 0;
  Object.values(SKEY).forEach((k) => { if (k !== SKEY.turns) sessionStorage.removeItem(k); });
}

function signOut(message) {
  clearSession();
  stopTimers();
  $('#app').hidden = true;
  $('#login').hidden = false;
  showLoginError(message || '');
  initGoogleButton();
}

function initGoogleButton() {
  if (!GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID.indexOf('YOUR_') === 0 || GOOGLE_CLIENT_ID.length < 20) {
    showLoginError('config.js 의 GOOGLE_CLIENT_ID 를 먼저 채워 주세요.');
    return;
  }
  let tries = 0;
  const attempt = () => {
    const gsi = window.google && window.google.accounts && window.google.accounts.id;
    if (gsi) {
      gsi.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: onCredential,
        auto_select: false,
        cancel_on_tap_outside: true,
      });
      const box = $('#gbtn');
      box.textContent = '';
      gsi.renderButton(box, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        shape: 'pill',
        text: 'signin_with',
        logo_alignment: 'left',
        locale: 'ko',
        width: 280,
      });
      return;
    }
    tries += 1;
    if (tries > 40) {
      showLoginError('Google 로그인 스크립트를 불러오지 못했어요. 네트워크를 확인해 주세요.');
      return;
    }
    setTimeout(attempt, 250);
  };
  attempt();
}

async function onCredential(response) {
  if (!response || !response.credential) {
    showLoginError('구글 로그인 응답이 비어 있어요. 다시 시도해 주세요.');
    return;
  }
  showLoginError('');
  try {
    const data = await api('/api/auth/google', {
      method: 'POST',
      body: { id_token: response.credential },
      quiet: true,
    });
    saveSession(data.token, data.email, data.expires_at);
    enterApp();
    toast(`${data.email} 계정으로 들어왔어요`, 2200);
  } catch (error) {
    if (error.status === 403) showLoginError('이 Google 계정은 허용 목록(ALLOWED_EMAILS)에 없어요.');
    else if (error.status === 503) showLoginError('서버 설정이 아직 끝나지 않았어요. Render 환경변수를 확인해 주세요.');
    else if (error.status === 401) showLoginError('구글 토큰 검증에 실패했어요. 다시 시도해 주세요.');
    else showLoginError(`로그인하지 못했어요: ${error.message}`);
  }
}

/* ────────────────────────────── API ────────────────────────────── */
async function api(path, options = {}) {
  const { method = 'GET', body, quiet = false } = options;
  if (!BASE) throw Object.assign(new Error('릴레이 주소가 비어 있어요 (config.js)'), { status: 0 });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const wakeHint = setTimeout(() => {
    if (!quiet) toast('서버를 깨우는 중이에요 (무료 플랜은 첫 응답이 최대 1분 걸려요)', 4000);
  }, 3500);

  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: Object.assign(
        { Accept: 'application/json' },
        body ? { 'Content-Type': 'application/json' } : {},
        state.token ? { Authorization: `Bearer ${state.token}` } : {},
      ),
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: controller.signal,
    });
  } catch (error) {
    if (!quiet) toast('릴레이에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
    throw Object.assign(new Error('network'), { status: 0 });
  } finally {
    clearTimeout(timer);
    clearTimeout(wakeHint);
  }

  let data = {};
  try { data = await res.json(); } catch { data = {}; }

  if (res.status === 401) {
    if (state.token) {
      signOut('로그인이 만료됐어요. 다시 로그인해 주세요.');
    }
    throw Object.assign(new Error('unauthorized'), { status: 401, data });
  }
  if (!res.ok) {
    const message = data.error || data.detail || `HTTP ${res.status}`;
    throw Object.assign(new Error(message), { status: res.status, data });
  }
  return data;
}

/* ────────────────────────────── 화면 전환 ────────────────────────────── */
function enterApp() {
  $('#login').hidden = true;
  $('#app').hidden = false;
  $('#who').textContent = state.email || '';
  state.booted = true;
  setTab(state.tab);
}

function setTab(tab) {
  state.tab = tab;
  $$('.tab').forEach((btn) => {
    const on = btn.dataset.tab === tab;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  $('#tab-office').hidden = tab !== 'office';
  $('#tab-room').hidden = tab !== 'room';
  stopTimers();
  if (tab === 'office') {
    pollOffice({ quiet: true });
    state.officeTimer = setInterval(() => pollOffice({ quiet: true }), OFFICE_POLL_MS);
  } else {
    pollRoom({ quiet: true });
    state.roomTimer = setInterval(() => pollRoom({ quiet: true }), ROOM_POLL_MS);
  }
}

function stopTimers() {
  if (state.officeTimer) { clearInterval(state.officeTimer); state.officeTimer = null; }
  if (state.roomTimer) { clearInterval(state.roomTimer); state.roomTimer = null; }
}

/* ────────────────────────────── 탭 1: 비서실 지시 ────────────────────────────── */
function renderOffice() {
  const list = $('#office-list');
  list.textContent = '';
  state.officeItems.forEach((item) => {
    const lane = item.source === 'pickle' ? 'pickle' : 'muse';
    const who = lane === 'pickle' ? '피클AI' : '메타 뮤즈';
    const done = item.status === 'done';

    const card = el('div', 'office-item');
    const top = el('div', 'top');
    top.appendChild(el('span', `chip ${done ? 'done' : 'wait'}`, done ? '답변 도착' : '대기 중'));
    top.appendChild(el('span', 'time', `${who} · ${clock(item.created_at)}`));
    card.appendChild(top);
    card.appendChild(el('div', 'ask', item.message));

    if (done && item.reply) {
      card.appendChild(el('div', `answer ${lane}`, item.reply));
    } else {
      card.appendChild(el('div', 'answer waiting', '아직 답이 없어요. 답이 오면 여기에 붙습니다.'));
    }
    list.appendChild(card);
  });
  $('#office-empty').hidden = state.officeItems.length > 0;
}

async function pollOffice({ quiet = true } = {}) {
  try {
    const data = await api('/api/agent-chat/feed?limit=60', { quiet });
    const all = data.items || [];
    const singles = all.filter((item) => !(item.meeting_id && item.max_turns > 1));
    state.officeItems = singles.slice(-8).reverse();
    renderOffice();
    setSync('#office-sync');
    announceArrivals(all);
  } catch (error) {
    if (!quiet && error.message !== 'unauthorized') toast('최근 지시를 불러오지 못했어요.');
  }
}

function announceArrivals(items) {
  let arrived = 0;
  items.forEach((item) => {
    const before = state.seen[item.id];
    if (before === 'pending' && item.status === 'done') arrived += 1;
    state.seen[item.id] = item.status;
  });
  if (arrived > 0 && state.tab === 'office') {
    toast(arrived === 1 ? '✅ 답변이 도착했어요' : `✅ 답변 ${arrived}건이 도착했어요`);
  }
}

async function sendOffice() {
  const input = $('#office-input');
  const text = input.value.trim();
  if (!text) { input.focus(); return; }
  const button = $('#office-send');
  button.disabled = true;
  try {
    const who = state.target === 'pickle' ? '피클AI' : '메타 뮤즈';
    await api('/api/muse-chat/send', {
      method: 'POST',
      body: { message: text, target: state.target, meeting_turns: 1 },
    });
    input.value = '';
    toast(`${who}에게 전달했어요 · 답변이 오면 알려 드릴게요`);
    await pollOffice({ quiet: true });
  } catch (error) {
    if (error.status === 429) toast('요청이 너무 잦아요. 잠시 뒤 다시 보내 주세요.');
    else if (error.message !== 'unauthorized') toast(`보내지 못했어요: ${error.message}`);
  } finally {
    button.disabled = false;
  }
}

/* ────────────────────────────── 탭 2: 에이전트 채팅방 ────────────────────────────── */
function parseHead(message) {
  const match = /^\[자동 회의 (\d+)\/(\d+)\]\s*([^\n]*)\n?([\s\S]*)$/.exec(message || '');
  if (!match) return null;
  return {
    turn: Number(match[1]),
    total: Number(match[2]),
    topic: (match[3] || '').trim(),
    body: (match[4] || '').trim(),
  };
}

function laneOf(source) {
  return source === 'pickle' ? 'pickle' : 'muse';
}

function laneName(lane) {
  return lane === 'pickle' ? '피클AI' : '메타 뮤즈';
}

function laneAvatar(lane) {
  return lane === 'pickle' ? '🥒' : '🎼';
}

function renderGroup(item) {
  const group = el('div', 'group');
  group.dataset.id = item.id;

  const head = parseHead(item.message);
  const isMeeting = Boolean(item.meeting_id) && item.max_turns > 1;
  const firstTurn = !isMeeting || item.turn_index === 1;
  const topic = (head && head.topic) || item.topic || '';

  if (firstTurn) {
    // 내 지시: 오른쪽 노란 말풍선
    const row = el('div', 'row me');
    row.appendChild(el('div', 'avatar', '😊'));
    const col = el('div', 'col');
    col.appendChild(el('div', 'name', '나'));
    if (isMeeting) {
      col.appendChild(el('div', 'meet', `🎯 회의 ${item.turn_index}/${item.max_turns} · ${topic}`));
    }
    col.appendChild(el('div', 'bubble', head ? head.body : item.message));
    col.appendChild(el('div', 'meta', clock(item.created_at)));
    row.appendChild(col);
    group.appendChild(row);
  } else {
    // 2인 이후 중계문: 노란 말풍선 대신 가운데 흰 배지
    const lane = laneOf(item.source);
    const label = item.status === 'done'
      ? `${laneName(lane)}에게 전달 · 답변 도착`
      : `${laneName(lane)}에게 전달 중`;
    const row = el('div', 'row center');
    row.appendChild(el('div', 'relay-badge', `🎯 회의 ${item.turn_index}/${item.max_turns} · ${label}`));
    group.appendChild(row);
  }

  if (item.status === 'done' && item.reply) {
    const lane = laneOf(item.source);
    const row = el('div', `row them ${lane}`);
    row.appendChild(el('div', 'avatar', laneAvatar(lane)));
    const col = el('div', 'col');
    col.appendChild(el('div', 'name', laneName(lane)));
    if (isMeeting) {
      col.appendChild(el('div', 'meet', `🎯 회의 ${item.turn_index}/${item.max_turns} · ${topic}`));
    }
    col.appendChild(el('div', 'bubble', item.reply));
    col.appendChild(el('div', 'meta', clock(item.replied_at)));
    row.appendChild(col);
    group.appendChild(row);
  } else if (item.status === 'pending') {
    const lane = laneOf(item.source);
    const row = el('div', `row them ${lane}`);
    row.appendChild(el('div', 'avatar', laneAvatar(lane)));
    const col = el('div', 'col');
    const waiting = el('div', 'waiting');
    waiting.appendChild(el('span', '', '다음 답변을 기다려요'));
    waiting.appendChild(dots());
    col.appendChild(waiting);
    row.appendChild(col);
    group.appendChild(row);
  }
  return group;
}

function renderMeetingBanner(items) {
  const banner = $('#meeting-banner');
  const last = items[items.length - 1];
  if (!last || !(last.meeting_id && last.max_turns > 1)) {
    banner.hidden = true;
    return;
  }
  const lane = laneOf(last.source);
  banner.hidden = false;
  banner.textContent = last.status === 'pending'
    ? `🤝 자동 회의 ${last.turn_index}/${last.max_turns} 진행 중 · ${laneName(lane)} 차례`
    : `🤝 자동 회의 ${last.turn_index}/${last.max_turns} · 마지막 답변이 도착했어요`;
}

function renderRoom(items) {
  const feed = $('#room-feed');
  const nearBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 90;
  const previousTop = feed.scrollTop;

  feed.textContent = '';
  items.forEach((item) => feed.appendChild(renderGroup(item)));
  $('#room-empty').hidden = items.length > 0;
  renderMeetingBanner(items);

  if (state.firstRoomRender) {
    feed.scrollTop = feed.scrollHeight;
    state.firstRoomRender = false;
  } else if (nearBottom) {
    feed.scrollTop = feed.scrollHeight;
  } else {
    feed.scrollTop = previousTop;
  }
}

async function pollRoom({ quiet = true } = {}) {
  try {
    const data = await api('/api/agent-chat/feed?limit=120', { quiet });
    const items = data.items || [];
    renderRoom(items);
    setSync('#room-sync');
    announceArrivals(items);
    if (state.tab === 'room') {
      const fresh = items.filter((item) => item.status === 'done' && !item.acked).map((item) => item.id);
      if (fresh.length) {
        api('/api/muse-chat/ack', { method: 'POST', body: { ids: fresh }, quiet: true }).catch(() => {});
      }
    }
  } catch (error) {
    if (!quiet && error.message !== 'unauthorized') toast('채팅방을 불러오지 못했어요.');
  }
}

function setMeeting(on) {
  state.meeting = on;
  $('#mode-once').classList.toggle('is-active', !on);
  $('#mode-meet').classList.toggle('is-active', on);
  $('#turns').hidden = !on;
  syncMeetingCopy();
}

function setTurns(turns) {
  state.turns = TURN_OPTIONS.includes(turns) ? turns : DEFAULT_TURNS;
  sessionStorage.setItem(SKEY.turns, String(state.turns));
  $$('.pill').forEach((pill) => {
    pill.classList.toggle('is-active', Number(pill.dataset.turns) === state.turns);
  });
  syncMeetingCopy();
}

function syncMeetingCopy() {
  const input = $('#room-input');
  const help = $('#composer-help');
  if (state.meeting) {
    input.placeholder = `회의 주제를 적어 주세요 (${state.turns}턴)`;
    help.textContent = `${state.turns}턴 자동 회의 · 메타 뮤즈(기획) ↔ 피클AI(실행 검토)가 번갈아 답해요`;
  } else {
    input.placeholder = '메타 뮤즈에게 한 번 물어보기';
    help.textContent = '메타 뮤즈에게 한 번 묻고 답을 받아요.';
  }
}

async function sendRoom() {
  const input = $('#room-input');
  const text = input.value.trim();
  if (!text) { input.focus(); return; }
  const button = $('#room-send');
  const turns = state.meeting ? state.turns : 1;
  button.disabled = true;
  try {
    await api('/api/muse-chat/send', {
      method: 'POST',
      body: { message: text, target: 'muse', meeting_turns: turns },
    });
    input.value = '';
    input.style.height = '';
    toast(state.meeting
      ? `${turns}턴 자동 회의를 시작했어요 · 메타 뮤즈가 첫 답을 준비해요`
      : '전달했어요 · 답변이 오면 알려 드릴게요');
    state.firstRoomRender = false;
    await pollRoom({ quiet: true });
    const feed = $('#room-feed');
    feed.scrollTop = feed.scrollHeight;
  } catch (error) {
    if (error.status === 429) toast('요청이 너무 잦아요. 잠시 뒤 다시 보내 주세요.');
    else if (error.message !== 'unauthorized') toast(`보내지 못했어요: ${error.message}`);
  } finally {
    button.disabled = false;
  }
}

/* ────────────────────────────── 이벤트 연결 ────────────────────────────── */
function wire() {
  $('#logout').addEventListener('click', () => signOut(''));

  $$('.tab').forEach((btn) => {
    btn.addEventListener('click', () => setTab(btn.dataset.tab));
  });

  $$('#office-target .target').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.target = btn.dataset.target;
      $$('#office-target .target').forEach((other) => other.classList.toggle('is-active', other === btn));
    });
  });

  $('#office-send').addEventListener('click', sendOffice);
  $('#office-input').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      sendOffice();
    }
  });

  $('#mode-once').addEventListener('click', () => setMeeting(false));
  $('#mode-meet').addEventListener('click', () => setMeeting(true));
  $$('.pill').forEach((pill) => {
    pill.addEventListener('click', () => setTurns(Number(pill.dataset.turns)));
  });

  $('#room-send').addEventListener('click', sendRoom);
  const roomInput = $('#room-input');
  roomInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      sendRoom();
    }
  });
  roomInput.addEventListener('input', () => {
    roomInput.style.height = 'auto';
    roomInput.style.height = `${Math.min(roomInput.scrollHeight, 132)}px`;
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !state.token) return;
    if (state.tab === 'office') pollOffice({ quiet: true });
    else pollRoom({ quiet: true });
  });
}

/* ────────────────────────────── 시작 ────────────────────────────── */
function boot() {
  wire();
  setTurns(Number(sessionStorage.getItem(SKEY.turns) || DEFAULT_TURNS));
  setMeeting(false);

  if (!BASE || BASE.indexOf('YOUR_') === 0) {
    $('#login').hidden = false;
    $('#app').hidden = true;
    showLoginError('config.js 의 RELAY_BASE_URL 을 먼저 채워 주세요 (Render 주소).');
    return;
  }

  if (restoreSession()) {
    enterApp();
  } else {
    $('#login').hidden = false;
    $('#app').hidden = true;
    initGoogleButton();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
