import { firebaseConfig, APP_TITLE, PERIOD, PEOPLE } from "./config.js";
import { createStore } from "./store.js";

// ───────── 유틸 ─────────
const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
const WD = ["일", "월", "화", "수", "목", "금", "토"];
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const clampDate = (s) => (s < PERIOD.start ? PERIOD.start : s > PERIOD.end ? PERIOD.end : s);
const mondayOf = (s) => { const d = parse(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); };
const todayStr = () => ymd(new Date());
const fmtDate = (s) => { const d = parse(s); return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`; };
const fmtMin = (m) => { m = Math.round(m || 0); const h = Math.floor(m / 60); return h ? `${h}시간${m % 60 ? ` ${m % 60}분` : ""}` : `${m}분`; };
const fmtTime = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const clean = (o) => JSON.parse(JSON.stringify(o));
const COLORS = ["#e8590c", "#1c7ed6", "#2f9e44", "#ae3ec9", "#f08c00", "#0ca678", "#e64980", "#5c7cfa", "#868e96"];
const STAMPS = ["👍", "💯", "🔥", "👏", "💪", "❤️"];

// ───────── 상태 ─────────
const S = {
  store: null,
  user: null, // 로그인 계정
  me: null,   // { name, role }
  view: "today",
  date: clampDate(todayStr()),
  days: {}, subjects: {}, routines: {}, weeks: {}, timetables: {}, settings: {},
  ttWeek: mondayOf(clampDate(todayStr())),
  ttEdit: null,
  loaded: new Set(),
  unsub: [],
  editSubject: null,
  showRoutineForm: false,
  error: null,
  dirty: false,
};

// ───────── 데이터 계산 ─────────
const sortedSubjects = () => Object.entries(S.subjects).map(([id, v]) => ({ id, ...v })).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
const sortedRoutines = () => Object.entries(S.routines).map(([id, v]) => ({ id, ...v })).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
const subj = (id) => S.subjects[id];
function routinesFor(date) {
  const wd = parse(date).getDay();
  return sortedRoutines().filter((r) => (r.days || []).includes(wd) && (!r.from || r.from <= date) && (!r.until || date <= r.until));
}
function dayStats(date) {
  const day = S.days[date] || {};
  const tasks = day.tasks || [];
  const rs = routinesFor(date);
  const rd = day.routineDone || {};
  const total = tasks.length + rs.length;
  const done = tasks.filter((t) => t.done).length + rs.filter((r) => rd[r.id]).length;
  return { total, done, pct: total ? done / total : null, minutes: day.minutes || 0, comments: (day.comments || []).length };
}
function rangeStats(from, to) {
  let sum = 0, n = 0, minutes = 0, studyDays = 0;
  const end = to < todayStr() ? to : todayStr();
  for (let d = from; d <= end; d = addDays(d, 1)) {
    const st = dayStats(d);
    if (st.pct !== null) { sum += st.pct; n++; }
    minutes += st.minutes;
    if (st.minutes > 0) studyDays++;
  }
  return { avg: n ? sum / n : null, minutes, studyDays };
}

// ───────── 저장 ─────────
function fail(e) {
  console.error(e);
  toast("저장하지 못했어요: " + (e.code || e.message || e));
}
function saveDay(date, patch) {
  const next = clean({ ...(S.days[date] || {}), ...patch, updatedBy: S.me.name, updatedAt: Date.now() });
  S.days[date] = next;
  render();
  S.store.save("days", date, next).catch(fail);
}
function saveDoc(col, id, value) {
  const next = clean({ ...value, updatedBy: S.me.name, updatedAt: Date.now() });
  S[col][id] = next;
  render();
  S.store.save(col, id, next).catch(fail);
}
function removeDoc(col, id) {
  delete S[col][id];
  render();
  S.store.remove(col, id).catch(fail);
}

let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

// ───────── 화면: 로그인 / 이름 선택 / 오류 ─────────
function viewLogin() {
  const demo = S.store.mode === "local";
  return `
  <div class="center-screen">
    <div class="logo">❄️</div>
    <h1>${esc(APP_TITLE)}</h1>
    <p class="muted">${PERIOD.start.slice(0, 7).replace("-", ".")} ~ ${PERIOD.end.slice(0, 7).replace("-", ".")} 학습 계획</p>
    ${demo ? `
      <div class="demo-note">데모 모드예요. 기록은 이 기기에만 저장됩니다.<br>Firebase를 연결하면 가족이 함께 쓸 수 있어요.</div>
      <p>누구로 들어갈까요?</p>
      <div class="people">${PEOPLE.map((p) => `<button class="btn big" data-act="demo-login" data-name="${esc(p.name)}">${esc(p.name)}</button>`).join("")}</div>
    ` : `
      <button class="btn big primary" data-act="login">Google 계정으로 로그인</button>
      <p class="muted small">엄마, 아빠, 건우 계정만 들어올 수 있어요.</p>
    `}
  </div>`;
}
function viewPickName() {
  const taken = Object.values(S.settings.members?.members || {}).map((m) => m.name);
  return `
  <div class="center-screen">
    <div class="logo">👋</div>
    <h2>처음 오셨네요!</h2>
    <p class="muted">${esc(S.user.email)}<br>이 계정은 누구인가요?</p>
    <div class="people">${PEOPLE.map((p) => `<button class="btn big" data-act="pick-name" data-name="${esc(p.name)}">${esc(p.name)}${taken.includes(p.name) ? " ✓" : ""}</button>`).join("")}</div>
    <button class="btn link" data-act="logout">다른 계정으로 로그인</button>
  </div>`;
}
function viewDenied() {
  return `
  <div class="center-screen">
    <div class="logo">🔒</div>
    <h2>들어갈 수 없는 계정이에요</h2>
    <p class="muted">${esc(S.user?.email || "")}</p>
    <p class="muted small">가족 계정으로 다시 로그인해 주세요.<br>(가족 계정인데도 안 되면 Firestore 규칙의 이메일을 확인하세요.)</p>
    <button class="btn primary" data-act="logout">다른 계정으로 로그인</button>
  </div>`;
}

// ───────── 화면: 오늘 ─────────
function viewToday() {
  const d = S.date;
  const day = S.days[d] || {};
  const tasks = day.tasks || [];
  const rs = routinesFor(d);
  const rd = day.routineDone || {};
  const st = dayStats(d);
  const subs = sortedSubjects();
  const isToday = d === todayStr();
  const pctTxt = st.pct === null ? "계획 없음" : `${Math.round(st.pct * 100)}%`;

  const chip = (sid) => { const s = subj(sid); return s ? `<span class="chip" style="--c:${s.color}">${esc(s.name)}</span>` : ""; };

  return `
  <div class="date-nav">
    <button class="icon-btn" data-act="day-move" data-n="-1" ${d <= PERIOD.start ? "disabled" : ""} aria-label="이전 날">‹</button>
    <div class="date-title">
      <div class="date-main">${fmtDate(d)}</div>
      ${isToday ? `<div class="badge">오늘</div>` : `<button class="btn link small" data-act="go-today">오늘로</button>`}
    </div>
    <button class="icon-btn" data-act="day-move" data-n="1" ${d >= PERIOD.end ? "disabled" : ""} aria-label="다음 날">›</button>
  </div>

  <section class="card progress-card">
    <div class="row between"><b>오늘의 달성률</b><span class="big-num">${pctTxt}</span></div>
    <div class="bar"><div style="width:${(st.pct || 0) * 100}%"></div></div>
    <div class="muted small">${st.done} / ${st.total} 완료 · 공부 ${fmtMin(st.minutes)}</div>
  </section>

  ${viewTodaySchedule(d)}

  ${rs.length ? `
  <section class="card">
    <h3>🔁 매일 할 일</h3>
    <ul class="checklist">
      ${rs.map((r) => `
        <li class="${rd[r.id] ? "done" : ""}">
          <label><input type="checkbox" data-act="toggle-routine" data-id="${r.id}" ${rd[r.id] ? "checked" : ""}>
          ${chip(r.subjectId)}<span class="txt">${esc(r.text)}</span></label>
        </li>`).join("")}
    </ul>
  </section>` : ""}

  <section class="card">
    <h3>✏️ 할 일</h3>
    <ul class="checklist">
      ${tasks.map((t) => `
        <li class="${t.done ? "done" : ""}">
          <label><input type="checkbox" data-act="toggle-task" data-id="${t.id}" ${t.done ? "checked" : ""}>
          ${chip(t.subjectId)}<span class="txt">${esc(t.text)}</span></label>
          <button class="icon-btn sm" data-act="move-task" data-id="${t.id}" title="내일로 미루기">↪</button>
          <button class="icon-btn sm" data-act="del-task" data-id="${t.id}" title="삭제">×</button>
        </li>`).join("") || `<li class="empty">아직 할 일이 없어요</li>`}
    </ul>
    <form class="add-form" data-form="add-task">
      <select name="subjectId">
        <option value="">과목</option>
        ${subs.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}
      </select>
      <input name="text" placeholder="예: 수학 2단원 문제 20개" autocomplete="off" required>
      <button class="btn primary">추가</button>
    </form>
  </section>

  <section class="card">
    <h3>⏱️ 공부 시간</h3>
    <div class="stepper">
      <button class="btn" data-act="minutes" data-n="-30">−30분</button>
      <div class="big-num">${fmtMin(st.minutes)}</div>
      <button class="btn" data-act="minutes" data-n="30">+30분</button>
    </div>
  </section>

  <section class="card">
    <h3>📝 오늘 한 줄 메모</h3>
    <form data-form="note" class="note-form">
      <textarea name="note" rows="2" placeholder="오늘 공부하면서 느낀 점, 어려웠던 부분">${esc(day.note || "")}</textarea>
      <button class="btn">저장</button>
    </form>
  </section>

  ${viewComments(day.comments || [], "day")}
  `;
}

function viewComments(list, scope) {
  const parent = S.me.role === "parent";
  return `
  <section class="card">
    <h3>💬 ${parent ? "응원 한마디" : "코멘트"}</h3>
    <ul class="comments">
      ${list.map((c) => `
        <li>
          <div class="c-head"><b>${esc(c.by)}</b><span class="muted small">${fmtTime(c.at)}</span>
            ${c.by === S.me.name ? `<button class="icon-btn sm" data-act="del-comment" data-scope="${scope}" data-id="${c.id}" title="삭제">×</button>` : ""}
          </div>
          <div class="${c.stamp ? "stamp" : ""}">${esc(c.text)}</div>
        </li>`).join("") || `<li class="empty">아직 코멘트가 없어요</li>`}
    </ul>
    ${parent ? `<div class="stamps">${STAMPS.map((s) => `<button class="stamp-btn" data-act="stamp" data-scope="${scope}" data-s="${s}">${s}</button>`).join("")}</div>` : ""}
    <form class="add-form" data-form="comment" data-scope="${scope}">
      <input name="text" placeholder="${parent ? "건우에게 한마디" : "부모님께 한마디"}" autocomplete="off" required>
      <button class="btn primary">남기기</button>
    </form>
  </section>`;
}

// ───────── 화면: 달력 ─────────
function viewCalendar() {
  const months = [];
  const s = parse(PERIOD.start), e = parse(PERIOD.end);
  for (let d = new Date(s.getFullYear(), s.getMonth(), 1); d <= e; d.setMonth(d.getMonth() + 1)) months.push(new Date(d));
  const today = todayStr();
  const all = rangeStats(PERIOD.start, PERIOD.end);

  const cell = (ds) => {
    if (ds < PERIOD.start || ds > PERIOD.end) return `<div class="cal-cell out">${parse(ds).getDate()}</div>`;
    const st = dayStats(ds);
    let lvl = "";
    if (ds <= today && st.pct !== null) lvl = st.pct >= 1 ? "l4" : st.pct >= 0.8 ? "l3" : st.pct >= 0.5 ? "l2" : st.pct > 0 ? "l1" : "l0";
    const cls = ["cal-cell", lvl, ds === today ? "today" : "", ds === S.date ? "sel" : "", ds > today ? "future" : ""].join(" ");
    return `<button class="${cls}" data-act="open-day" data-d="${ds}">
      <span>${parse(ds).getDate()}</span>
      <i>${st.comments ? "💬" : ""}${ds > today && st.total ? "•" : ""}</i>
    </button>`;
  };

  return `
  <section class="card">
    <div class="stats3">
      <div><div class="big-num">${all.avg === null ? "-" : Math.round(all.avg * 100) + "%"}</div><div class="muted small">평균 달성률</div></div>
      <div><div class="big-num">${fmtMin(all.minutes)}</div><div class="muted small">총 공부 시간</div></div>
      <div><div class="big-num">${daysLeft()}</div><div class="muted small">남은 기간</div></div>
    </div>
  </section>
  ${months.map((m) => {
    const first = new Date(m.getFullYear(), m.getMonth(), 1);
    const start = addDays(ymd(first), -first.getDay());
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const ds = addDays(start, i);
      if (i >= 35 && parse(ds).getMonth() !== m.getMonth()) break;
      cells.push(parse(ds).getMonth() === m.getMonth() ? cell(ds) : `<div class="cal-cell blank"></div>`);
    }
    return `
    <section class="card">
      <h3>${m.getFullYear()}년 ${m.getMonth() + 1}월</h3>
      <div class="cal">
        ${WD.map((w, i) => `<div class="cal-wd ${i === 0 ? "sun" : i === 6 ? "sat" : ""}">${w}</div>`).join("")}
        ${cells.join("")}
      </div>
    </section>`;
  }).join("")}
  <div class="legend muted small">
    <span><i class="sw l0"></i>0%</span><span><i class="sw l1"></i>~50%</span><span><i class="sw l2"></i>~80%</span><span><i class="sw l3"></i>~99%</span><span><i class="sw l4"></i>100%</span>
  </div>`;
}
function daysLeft() {
  const t = todayStr();
  if (t > PERIOD.end) return "끝!";
  const from = t < PERIOD.start ? PERIOD.start : t;
  return Math.round((parse(PERIOD.end) - parse(from)) / 864e5) + 1 + "일";
}

// ───────── 화면: 과목 & 반복 할 일 ─────────
function viewSubjects() {
  const subs = sortedSubjects();
  const subjectForm = (s = {}) => `
    <form class="subject-form" data-form="subject" data-id="${s.id || ""}">
      <label>과목 이름<input name="name" value="${esc(s.name || "")}" placeholder="예: 수학" required></label>
      <label>방학 목표<input name="goal" value="${esc(s.goal || "")}" placeholder="예: 수학(상) 개념원리 1회독"></label>
      <div class="row gap">
        <label>전체 분량<input name="total" type="number" min="0" inputmode="numeric" value="${s.total ?? ""}" placeholder="300"></label>
        <label>지금까지<input name="current" type="number" min="0" inputmode="numeric" value="${s.current ?? 0}"></label>
        <label>단위<input name="unit" value="${esc(s.unit || "쪽")}" placeholder="쪽"></label>
      </div>
      <div class="colors">${COLORS.map((c, i) => `<label class="color"><input type="radio" name="color" value="${c}" ${(s.color || COLORS[subs.length % COLORS.length]) === c ? "checked" : ""}><i style="background:${c}"></i></label>`).join("")}</div>
      <div class="row gap">
        <button class="btn primary">${s.id ? "저장" : "과목 추가"}</button>
        ${s.id ? `<button type="button" class="btn" data-act="cancel-edit">취소</button><button type="button" class="btn danger" data-act="del-subject" data-id="${s.id}">삭제</button>` : ""}
      </div>
    </form>`;

  return `
  <section>
    <h2 class="section-title">📚 과목별 목표</h2>
    ${subs.map((s) => {
      if (S.editSubject === s.id) return `<div class="card">${subjectForm(s)}</div>`;
      const pct = s.total ? Math.min(1, (s.current || 0) / s.total) : null;
      return `
      <div class="card subject" style="--c:${s.color}">
        <div class="row between">
          <div><span class="chip" style="--c:${s.color}">${esc(s.name)}</span></div>
          <button class="btn link small" data-act="edit-subject" data-id="${s.id}">수정</button>
        </div>
        <div class="goal">${esc(s.goal || "목표를 적어 주세요")}</div>
        ${pct !== null ? `
          <div class="bar"><div style="width:${pct * 100}%;background:${s.color}"></div></div>
          <div class="row between">
            <span class="muted small">${s.current || 0} / ${s.total} ${esc(s.unit || "")} (${Math.round(pct * 100)}%)</span>
            <span class="row gap-s">
              <button class="btn small" data-act="progress" data-id="${s.id}" data-n="-1">−1</button>
              <button class="btn small" data-act="progress" data-id="${s.id}" data-n="1">+1</button>
              <button class="btn small" data-act="progress" data-id="${s.id}" data-n="10">+10</button>
            </span>
          </div>` : ""}
      </div>`;
    }).join("")}
    ${S.editSubject === "new" ? `<div class="card">${subjectForm()}</div>` : `<button class="btn wide" data-act="new-subject">＋ 과목 추가</button>`}
  </section>

  <section>
    <h2 class="section-title">🔁 매일(반복) 할 일</h2>
    <p class="muted small pad">정한 요일마다 '오늘' 화면에 자동으로 나와요.</p>
    <div class="card">
      <ul class="routine-list">
        ${sortedRoutines().map((r) => `
          <li>
            <div class="row between">
              <span>${subj(r.subjectId) ? `<span class="chip" style="--c:${subj(r.subjectId).color}">${esc(subj(r.subjectId).name)}</span>` : ""}${esc(r.text)}</span>
              <button class="icon-btn sm" data-act="del-routine" data-id="${r.id}" title="삭제">×</button>
            </div>
            <div class="wd-toggle">
              ${WD.map((w, i) => `<button class="wd ${(r.days || []).includes(i) ? "on" : ""}" data-act="routine-day" data-id="${r.id}" data-wd="${i}">${w}</button>`).join("")}
            </div>
          </li>`).join("") || `<li class="empty">반복 할 일이 없어요</li>`}
      </ul>
      <form class="add-form wrap" data-form="routine">
        <select name="subjectId"><option value="">과목</option>${subs.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select>
        <input name="text" placeholder="예: 영어 단어 50개" autocomplete="off" required>
        <button class="btn primary">추가</button>
      </form>
      <p class="muted small">새로 추가하면 월~금에 나와요. 요일 버튼을 눌러 바꿀 수 있어요.</p>
    </div>
  </section>`;
}

// ───────── 화면: 주간 회고 ─────────
function viewWeeks() {
  const today = todayStr();
  const weeks = [];
  for (let w = mondayOf(PERIOD.start); w <= PERIOD.end; w = addDays(w, 7)) weeks.push(w);
  const cur = mondayOf(clampDate(today));
  const open = S.openWeek || cur;

  return `
  <h2 class="section-title">📊 주간 돌아보기</h2>
  ${weeks.slice().reverse().filter((w) => w <= cur || w === open).map((w) => {
    const end = addDays(w, 6);
    const st = rangeStats(w < PERIOD.start ? PERIOD.start : w, end > PERIOD.end ? PERIOD.end : end);
    const doc = S.weeks[w] || {};
    const isOpen = w === open;
    const n = weeks.indexOf(w) + 1;
    return `
    <section class="card week ${isOpen ? "open" : ""}">
      <button class="week-head" data-act="open-week" data-w="${w}">
        <div><b>${n}주차</b> <span class="muted small">${fmtDate(w).replace(/ \(.\)/, "")} ~ ${fmtDate(end).replace(/ \(.\)/, "")}</span></div>
        <div class="muted small">${st.avg === null ? "-" : Math.round(st.avg * 100) + "%"} · ${fmtMin(st.minutes)}${doc.good || doc.bad || doc.next ? " · ✍️" : ""}</div>
      </button>
      ${isOpen ? `
        <div class="week-days">
          ${[0, 1, 2, 3, 4, 5, 6].map((i) => {
            const ds = addDays(w, i);
            const s = dayStats(ds);
            const h = ds > today || s.pct === null ? 0 : Math.max(0.06, s.pct);
            return `<button class="wday" data-act="open-day" data-d="${ds}"><div class="col"><div style="height:${h * 100}%"></div></div><span>${WD[parse(ds).getDay()]}</span></button>`;
          }).join("")}
        </div>
        <form data-form="week" data-w="${w}" class="week-form">
          <label>😊 잘한 점<textarea name="good" rows="2">${esc(doc.good || "")}</textarea></label>
          <label>🤔 아쉬운 점<textarea name="bad" rows="2">${esc(doc.bad || "")}</textarea></label>
          <label>🎯 다음 주 목표<textarea name="next" rows="2">${esc(doc.next || "")}</textarea></label>
          <button class="btn primary">회고 저장</button>
          ${doc.updatedBy ? `<span class="muted small">마지막 수정: ${esc(doc.updatedBy)} ${fmtTime(doc.updatedAt)}</span>` : ""}
        </form>
        ${viewComments(doc.comments || [], "week:" + w)}
      ` : ""}
    </section>`;
  }).join("")}`;
}

// ───────── 화면: 주간 시간표 ─────────
const TT_DAYS = ["월", "화", "수", "목", "금", "토", "일"]; // 0=월요일
const TT_H = 46; // 1시간 높이(px)
// 새벽 5시 전 시각은 전날 밤의 연장으로 봄 (예: 00:30 → 24:30)
const TT_NIGHT = 5;
const toMin = (t) => { const [h, m] = t.split(":").map(Number); return (h < TT_NIGHT ? h + 24 : h) * 60 + m; };
// 지금 시각을 시간표 기준으로: 새벽 1시면 '어제' 날짜의 25:00
function ttNow() {
  const d = new Date();
  let min = d.getHours() * 60 + d.getMinutes();
  if (d.getHours() < TT_NIGHT) { d.setDate(d.getDate() - 1); min += 1440; }
  return { date: ymd(d), min };
}
const ttBlocks = (w) => (S.timetables[w] || {}).blocks || [];
const ttColor = (b) => subj(b.subjectId)?.color || b.color || "#868e96";
const ttDayIndex = (date) => (parse(date).getDay() + 6) % 7;
function ttRange(blocks) {
  let sh = 8, eh = 25; // 오전 8시 ~ 새벽 1시
  blocks.forEach((b) => { sh = Math.min(sh, Math.floor(toMin(b.start) / 60)); eh = Math.max(eh, Math.ceil(toMin(b.end) / 60)); });
  return [sh, Math.min(24 + TT_NIGHT, eh)];
}
// 겹치는 일정은 나란히 배치
function ttLayout(list) {
  const sorted = list.slice().sort((a, b) => toMin(a.start) - toMin(b.start) || toMin(b.end) - toMin(a.end));
  const out = [];
  let cluster = [], laneEnds = [], clusterEnd = -1;
  const flush = () => { cluster.forEach((x) => (x.lanes = laneEnds.length)); out.push(...cluster); cluster = []; laneEnds = []; };
  for (const b of sorted) {
    const s = toMin(b.start), e = toMin(b.end);
    if (s >= clusterEnd && cluster.length) flush();
    let lane = laneEnds.findIndex((end) => end <= s);
    if (lane < 0) { lane = laneEnds.length; laneEnds.push(e); } else laneEnds[lane] = e;
    cluster.push({ b, lane });
    clusterEnd = Math.max(clusterEnd, e);
  }
  if (cluster.length) flush();
  return out;
}

function viewTimetable() {
  const w = S.ttWeek;
  const blocks = ttBlocks(w);
  const prev = addDays(w, -7);
  const firstW = mondayOf(PERIOD.start), lastW = mondayOf(PERIOD.end);
  const weekNo = Math.round((parse(w) - parse(firstW)) / (7 * 864e5)) + 1;
  const [sh, eh] = ttRange(blocks);
  const { date: today, min: nowMin } = ttNow();

  // 과목별 계획 시간
  const bySub = {};
  blocks.forEach((b) => { const k = b.subjectId || ""; bySub[k] = (bySub[k] || 0) + (toMin(b.end) - toMin(b.start)); });
  const studyTotal = Object.entries(bySub).filter(([k]) => k).reduce((a, [, m]) => a + m, 0);

  const hours = [];
  for (let h = sh; h <= eh; h++) hours.push(h);

  return `
  <div class="date-nav">
    <button class="icon-btn" data-act="tt-week" data-n="-7" ${w <= firstW ? "disabled" : ""} aria-label="지난주">‹</button>
    <div class="date-title">
      <div class="date-main">${weekNo}주차 시간표</div>
      <div class="muted small">${fmtDate(w).replace(/ \(.\)/, "")} ~ ${fmtDate(addDays(w, 6)).replace(/ \(.\)/, "")}</div>
    </div>
    <button class="icon-btn" data-act="tt-week" data-n="7" ${w >= lastW ? "disabled" : ""} aria-label="다음 주">›</button>
  </div>

  <div class="row gap tt-actions">
    <button class="btn primary" data-act="tt-new">＋ 일정 추가</button>
    ${ttBlocks(prev).length ? `<button class="btn" data-act="tt-copy">지난주 시간표 복사</button>` : ""}
    ${blocks.length ? `<button class="btn danger" data-act="tt-clear">비우기</button>` : ""}
  </div>
  ${blocks.length ? "" : `<p class="muted small pad">빈 칸을 누르면 그 시간에 일정이 추가돼요.</p>`}

  <section class="card tt-card">
    <div class="tt">
      <div class="tt-head"></div>
      ${TT_DAYS.map((d, i) => { const ds = addDays(w, i); return `<div class="tt-head ${ds === today ? "today" : ""} ${i === 6 ? "sun" : i === 5 ? "sat" : ""}">${d}<small>${parse(ds).getDate()}</small></div>`; }).join("")}
      <div class="tt-times" style="height:${(eh - sh) * TT_H}px">
        ${hours.map((h) => `<div style="top:${(h - sh) * TT_H}px">${h > 24 ? h - 24 : h}</div>`).join("")}
      </div>
      ${TT_DAYS.map((_, i) => {
        const ds = addDays(w, i);
        const lay = ttLayout(blocks.filter((b) => b.day === i));
        return `<div class="tt-col ${ds === today ? "today" : ""}" data-act="tt-slot" data-day="${i}" data-sh="${sh}" style="height:${(eh - sh) * TT_H}px;background-size:100% ${TT_H}px">
          ${lay.map(({ b, lane, lanes }) => {
            const s = toMin(b.start), e = toMin(b.end);
            const now = ds === today && nowMin >= s && nowMin < e;
            return `<button class="tt-block ${now ? "now" : ""}" data-act="tt-edit" data-id="${b.id}"
              style="top:${((s - sh * 60) / 60) * TT_H}px;height:${Math.max(18, ((e - s) / 60) * TT_H - 2)}px;left:${(lane / lanes) * 100}%;width:${100 / lanes}%;--c:${ttColor(b)}">
              <b>${esc(b.title)}</b><span>${b.start}</span></button>`;
          }).join("")}
          ${ds === today && nowMin >= sh * 60 && nowMin < eh * 60 ? `<div class="tt-now" style="top:${((nowMin - sh * 60) / 60) * TT_H}px"></div>` : ""}
        </div>`;
      }).join("")}
    </div>
  </section>

  ${blocks.length ? `
  <section class="card">
    <h3>⏳ 이번 주 계획한 공부 시간 <span class="muted small">총 ${fmtMin(studyTotal)}</span></h3>
    <ul class="tt-sum">
      ${Object.entries(bySub).filter(([k]) => k && subj(k)).sort((a, b) => b[1] - a[1]).map(([k, m]) => `
        <li><span class="chip" style="--c:${subj(k).color}">${esc(subj(k).name)}</span>
          <div class="bar"><div style="width:${(m / Math.max(...Object.values(bySub))) * 100}%;background:${subj(k).color}"></div></div>
          <span class="small">${fmtMin(m)}</span></li>`).join("") || `<li class="empty">과목을 고른 일정이 없어요</li>`}
    </ul>
  </section>` : ""}

  ${S.ttEdit ? viewTtSheet() : ""}`;
}

function viewTtSheet() {
  const e = S.ttEdit;
  const b = e.id ? ttBlocks(S.ttWeek).find((x) => x.id === e.id) : null;
  const v = b || e;
  const days = b ? [b.day] : e.days || [];
  return `
  <div class="sheet-bg" data-act="tt-close"></div>
  <form class="sheet" data-form="tt" data-id="${b ? b.id : ""}">
    <h3>${b ? "일정 수정" : "일정 추가"}</h3>
    <label>무엇을 하나요?<input name="title" value="${esc(v.title || "")}" placeholder="예: 수학 학원, 자습, 점심" autocomplete="off"></label>
    <label>과목 (공부 일정이면 선택)
      <select name="subjectId"><option value="">없음 (식사·운동·휴식 등)</option>
        ${sortedSubjects().map((s) => `<option value="${s.id}" ${v.subjectId === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
      </select></label>
    <div class="row gap">
      <label>시작<input name="start" type="time" step="600" value="${v.start || "09:00"}" required></label>
      <label>끝<input name="end" type="time" step="600" value="${v.end || "10:00"}" required></label>
    </div>
    <div class="sheet-label">요일 ${b ? "" : "<span class='muted small'>(여러 개 고를 수 있어요)</span>"}</div>
    <div class="wd-toggle">
      ${TT_DAYS.map((d, i) => `<label class="wd-check"><input type="checkbox" name="days" value="${i}" ${days.includes(i) ? "checked" : ""}><span>${d}</span></label>`).join("")}
    </div>
    <div class="row gap sheet-btns">
      <button class="btn primary">${b ? "저장" : "추가"}</button>
      <button type="button" class="btn" data-act="tt-close">취소</button>
      ${b ? `<button type="button" class="btn danger" data-act="tt-del" data-id="${b.id}">삭제</button>` : ""}
    </div>
  </form>`;
}

function saveTimetable(w, blocks) {
  saveDoc("timetables", w, { ...(S.timetables[w] || {}), blocks });
}

// 오늘 화면용: 그날 시간표
function viewTodaySchedule(date) {
  const w = mondayOf(date);
  const list = ttBlocks(w).filter((b) => b.day === ttDayIndex(date)).sort((a, b) => toMin(a.start) - toMin(b.start));
  if (!list.length) return "";
  const { date: nowDate, min: nowMin } = ttNow();
  const isToday = date === nowDate;
  return `
  <section class="card">
    <div class="row between"><h3>⏰ 오늘 시간표</h3><button class="btn link small" data-act="tt-open" data-w="${w}">전체 보기</button></div>
    <ul class="sched">
      ${list.map((b) => {
        const s = toMin(b.start), e = toMin(b.end);
        const st = isToday ? (nowMin >= e ? "past" : nowMin >= s ? "now" : "") : "";
        return `<li class="${st}" style="--c:${ttColor(b)}"><span class="t">${b.start}–${b.end}</span><span class="n">${esc(b.title)}</span>${st === "now" ? `<span class="badge">지금</span>` : ""}</li>`;
      }).join("")}
    </ul>
  </section>`;
}

// ───────── 렌더 ─────────
const TABS = [
  { id: "today", icon: "📝", label: "오늘" },
  { id: "calendar", icon: "📅", label: "달력" },
  { id: "timetable", icon: "🕘", label: "시간표" },
  { id: "subjects", icon: "📚", label: "과목" },
  { id: "weeks", icon: "📊", label: "주간" },
];

function render() {
  const app = $("#app");
  if (!S.store) { app.innerHTML = `<div class="center-screen"><div class="logo">❄️</div><p class="muted">불러오는 중…</p></div>`; return; }
  if (S.error === "denied") { app.innerHTML = viewDenied(); return; }
  if (!S.user) { app.innerHTML = viewLogin(); return; }
  if (!S.me) { app.innerHTML = S.loaded.has("settings") ? viewPickName() : `<div class="center-screen"><div class="logo">❄️</div><p class="muted">불러오는 중…</p></div>`; return; }

  // 입력 중이면 다른 사람의 변경으로 화면이 바뀌어 글이 날아가지 않게 잠시 미룸
  const active = document.activeElement;
  if (active && app.contains(active) && /INPUT|TEXTAREA|SELECT/.test(active.tagName) && active.type !== "checkbox" && !S.forceRender) {
    S.dirty = true;
    return;
  }
  S.forceRender = false;
  S.dirty = false;
  const y = window.scrollY;
  const body = { today: viewToday, calendar: viewCalendar, timetable: viewTimetable, subjects: viewSubjects, weeks: viewWeeks }[S.view]();
  app.innerHTML = `
    <header class="top">
      <div class="title">❄️ ${esc(APP_TITLE)}</div>
      <button class="me" data-act="menu">${esc(S.me.name)} ▾</button>
    </header>
    ${S.store.mode === "local" ? `<div class="demo-bar">데모 모드 · 이 기기에만 저장돼요</div>` : ""}
    <main class="view-${S.view}">${body}</main>
    <nav class="tabs">
      ${TABS.map((t) => `<button class="${S.view === t.id ? "on" : ""}" data-act="tab" data-v="${t.id}"><span>${t.icon}</span>${t.label}</button>`).join("")}
    </nav>`;
  if (S.keepScroll) window.scrollTo(0, y);
  S.keepScroll = true;
}
document.addEventListener("focusout", () => setTimeout(() => { if (S.dirty) render(); }, 50));

function go(view) { S.view = view; S.editSubject = null; S.keepScroll = false; render(); window.scrollTo(0, 0); }

// ───────── 이벤트 ─────────
function commentTarget(scope) {
  if (scope === "day") return { list: (S.days[S.date] || {}).comments || [], save: (l) => saveDay(S.date, { comments: l }) };
  const w = scope.slice(5);
  const doc = S.weeks[w] || {};
  return { list: doc.comments || [], save: (l) => saveDoc("weeks", w, { ...doc, comments: l }) };
}

document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const { act, id } = el.dataset;
  const day = S.days[S.date] || {};
  switch (act) {
    case "login":
      try { await S.store.signIn(); } catch (err) {
        if (err.code === "auth/popup-closed-by-user" || err.code === "auth/cancelled-popup-request") break;
        const why = {
          "auth/unauthorized-domain": `Firebase 승인된 도메인에 ${location.hostname} 을(를) 추가해야 해요.`,
          "auth/operation-not-allowed": "Firebase에서 Google 로그인이 꺼져 있어요.",
          "auth/network-request-failed": "인터넷 연결을 확인해 주세요.",
          "auth/popup-blocked": "팝업이 차단됐어요. 팝업을 허용해 주세요.",
        }[err.code];
        alert("로그인하지 못했어요.\n" + (why ? why + "\n" : "") + "(" + (err.code || err.message) + ")");
      }
      break;
    case "demo-login": S.store.signIn(el.dataset.name); break;
    case "logout": S.error = null; await S.store.signOut(); break;
    case "pick-name": {
      const p = PEOPLE.find((x) => x.name === el.dataset.name);
      const members = { ...(S.settings.members?.members || {}) };
      members[S.user.email] = { name: p.name, role: p.role };
      S.me = p;
      S.forceRender = true;
      render();
      S.store.save("settings", "members", { members }).catch(fail);
      break;
    }
    case "menu":
      if (confirm(`${S.me.name}(으)로 로그인되어 있어요.\n로그아웃할까요?`)) { S.error = null; S.store.signOut(); }
      break;
    case "tab": go(el.dataset.v); break;
    case "day-move": S.date = clampDate(addDays(S.date, Number(el.dataset.n))); S.keepScroll = false; render(); break;
    case "go-today": S.date = clampDate(todayStr()); render(); break;
    case "open-day": S.date = el.dataset.d; go("today"); break;
    case "toggle-task":
      saveDay(S.date, { tasks: (day.tasks || []).map((t) => (t.id === id ? { ...t, done: el.checked, doneBy: el.checked ? S.me.name : null } : t)) });
      break;
    case "del-task":
      saveDay(S.date, { tasks: (day.tasks || []).filter((t) => t.id !== id) });
      break;
    case "move-task": {
      const next = addDays(S.date, 1);
      if (next > PERIOD.end) { toast("마지막 날이에요"); break; }
      const t = (day.tasks || []).find((x) => x.id === id);
      saveDay(next, { tasks: [...((S.days[next] || {}).tasks || []), { ...t, done: false }] });
      saveDay(S.date, { tasks: (day.tasks || []).filter((x) => x.id !== id) });
      toast("내일로 옮겼어요");
      break;
    }
    case "toggle-routine":
      saveDay(S.date, { routineDone: { ...(day.routineDone || {}), [id]: el.checked } });
      break;
    case "minutes":
      saveDay(S.date, { minutes: Math.max(0, (day.minutes || 0) + Number(el.dataset.n)) });
      break;
    case "stamp": {
      const t = commentTarget(el.dataset.scope);
      t.save([...t.list, { id: uid(), by: S.me.name, text: el.dataset.s, stamp: true, at: Date.now() }]);
      break;
    }
    case "del-comment": {
      const t = commentTarget(el.dataset.scope);
      if (confirm("이 코멘트를 지울까요?")) t.save(t.list.filter((c) => c.id !== id));
      break;
    }
    case "new-subject": S.editSubject = "new"; render(); break;
    case "edit-subject": S.editSubject = id; render(); break;
    case "cancel-edit": S.editSubject = null; render(); break;
    case "del-subject":
      if (confirm(`'${subj(id)?.name}' 과목을 지울까요?`)) { S.editSubject = null; removeDoc("subjects", id); }
      break;
    case "progress": {
      const s = subj(id);
      saveDoc("subjects", id, { ...s, current: Math.max(0, Math.min(s.total || Infinity, (s.current || 0) + Number(el.dataset.n))) });
      break;
    }
    case "routine-day": {
      const r = S.routines[id];
      const wd = Number(el.dataset.wd);
      const days = (r.days || []).includes(wd) ? r.days.filter((x) => x !== wd) : [...(r.days || []), wd].sort();
      saveDoc("routines", id, { ...r, days });
      break;
    }
    case "del-routine":
      if (confirm(`'${S.routines[id]?.text}' 반복 할 일을 지울까요?`)) removeDoc("routines", id);
      break;
    case "tt-week": S.ttWeek = addDays(S.ttWeek, Number(el.dataset.n)); render(); break;
    case "tt-open": S.ttWeek = el.dataset.w; go("timetable"); break;
    case "tt-new": S.ttEdit = { days: [ttDayIndex(clampDate(todayStr()))] }; render(); break;
    case "tt-slot": {
      if (e.target !== el) break; // 일정 블록 위가 아닌 빈 칸만
      const h = Number(el.dataset.sh) + Math.floor((e.clientY - el.getBoundingClientRect().top) / TT_H);
      S.ttEdit = { days: [Number(el.dataset.day)], start: `${pad(h % 24)}:00`, end: `${pad((h + 1) % 24)}:00` };
      render();
      break;
    }
    case "tt-edit": S.ttEdit = { id }; render(); break;
    case "tt-close": S.ttEdit = null; render(); break;
    case "tt-del":
      if (confirm("이 일정을 지울까요?")) { S.ttEdit = null; saveTimetable(S.ttWeek, ttBlocks(S.ttWeek).filter((b) => b.id !== id)); }
      break;
    case "tt-copy": {
      const cur = ttBlocks(S.ttWeek);
      if (cur.length && !confirm("이번 주 시간표를 지난주 시간표로 바꿀까요?")) break;
      saveTimetable(S.ttWeek, ttBlocks(addDays(S.ttWeek, -7)).map((b) => ({ ...b, id: uid() })));
      toast("지난주 시간표를 복사했어요");
      break;
    }
    case "tt-clear":
      if (confirm("이번 주 시간표를 모두 지울까요?")) saveTimetable(S.ttWeek, []);
      break;
    case "open-week": S.openWeek = S.openWeek === el.dataset.w ? "-" : el.dataset.w; render(); break;
  }
});

document.addEventListener("submit", (e) => {
  const f = e.target.closest("[data-form]");
  if (!f) return;
  e.preventDefault();
  const v = Object.fromEntries(new FormData(f));
  S.forceRender = true;
  document.activeElement?.blur();
  const day = S.days[S.date] || {};
  switch (f.dataset.form) {
    case "add-task":
      if (!v.text.trim()) return;
      saveDay(S.date, { tasks: [...(day.tasks || []), { id: uid(), subjectId: v.subjectId || "", text: v.text.trim(), done: false, by: S.me.name }] });
      setTimeout(() => $('[data-form="add-task"] input')?.focus(), 0);
      break;
    case "note": saveDay(S.date, { note: v.note }); toast("저장했어요"); break;
    case "comment": {
      if (!v.text.trim()) return;
      const t = commentTarget(f.dataset.scope);
      t.save([...t.list, { id: uid(), by: S.me.name, text: v.text.trim(), at: Date.now() }]);
      break;
    }
    case "subject": {
      const id = f.dataset.id || uid();
      const old = S.subjects[id] || { order: Date.now() };
      saveDoc("subjects", id, {
        ...old, name: v.name.trim(), goal: v.goal.trim(), unit: v.unit.trim(), color: v.color || COLORS[0],
        total: v.total === "" ? null : Number(v.total), current: Number(v.current || 0),
      });
      S.editSubject = null;
      render();
      break;
    }
    case "routine":
      if (!v.text.trim()) return;
      saveDoc("routines", uid(), { subjectId: v.subjectId || "", text: v.text.trim(), days: [1, 2, 3, 4, 5], from: clampDate(todayStr()), order: Date.now() });
      break;
    case "tt": {
      const fd = new FormData(f);
      const days = fd.getAll("days").map(Number);
      if (!days.length) { toast("요일을 골라 주세요"); return; }
      if (toMin(v.end) <= toMin(v.start)) { toast("끝나는 시간이 시작보다 늦어야 해요 (새벽 5시 전까지는 밤으로 쳐요)"); return; }
      const title = v.title.trim() || subj(v.subjectId)?.name || "";
      if (!title) { toast("무엇을 하는지 적어 주세요"); return; }
      const base = { title, subjectId: v.subjectId || "", start: v.start, end: v.end };
      let list = ttBlocks(S.ttWeek);
      const id = f.dataset.id;
      if (id) list = list.map((b) => (b.id === id ? { ...b, ...base, day: days[0] } : b));
      const extra = (id ? days.slice(1) : days).map((day) => ({ id: uid(), ...base, day }));
      S.ttEdit = null;
      saveTimetable(S.ttWeek, [...list, ...extra]);
      break;
    }
    case "week": {
      const w = f.dataset.w;
      saveDoc("weeks", w, { ...(S.weeks[w] || {}), good: v.good, bad: v.bad, next: v.next });
      toast("회고를 저장했어요");
      break;
    }
  }
});

// ───────── 로그인 상태 & 데이터 구독 ─────────
function stopWatching() { S.unsub.forEach((u) => u && u()); S.unsub = []; S.loaded.clear(); }

function startWatching() {
  for (const col of ["settings", "days", "subjects", "routines", "weeks", "timetables"]) {
    S.unsub.push(S.store.watch(col, (m) => {
      S[col] = m;
      S.loaded.add(col);
      if (col === "settings" && S.store.mode === "firebase") {
        const mine = m.members?.members?.[S.user.email];
        if (mine) S.me = mine;
      }
      render();
    }, (err) => {
      console.error(err);
      if (err.code === "permission-denied") { S.error = "denied"; render(); }
      else toast("연결 오류: " + (err.code || err.message));
    }));
  }
}

function seedDemo() {
  if (localStorage.getItem("winter-planner-seeded")) return;
  localStorage.setItem("winter-planner-seeded", "1");
  const subs = [
    ["math", "수학", "수학(상) 개념서 1회독 + 유형서", 320, "쪽", COLORS[1]],
    ["eng", "영어", "고2 모의고사 기출 20회분", 20, "회", COLORS[2]],
    ["kor", "국어", "문학 개념어 정리 + 비문학 매일 2지문", 60, "지문", COLORS[0]],
    ["sci", "과학", "통합과학 복습", 12, "단원", COLORS[3]],
  ];
  subs.forEach(([id, name, goal, total, unit, color], i) => S.store.save("subjects", id, { name, goal, total, current: 0, unit, color, order: i }));
  const from = clampDate(todayStr());
  S.store.save("routines", "r1", { subjectId: "eng", text: "영어 단어 50개", days: [1, 2, 3, 4, 5, 6], from, order: 1 });
  S.store.save("routines", "r2", { subjectId: "kor", text: "비문학 2지문", days: [1, 2, 3, 4, 5], from, order: 2 });
}

async function main() {
  render();
  try {
    S.store = await createStore(firebaseConfig);
  } catch (e) {
    console.error(e);
    $("#app").innerHTML = `<div class="center-screen"><div class="logo">⚠️</div><h2>연결할 수 없어요</h2><p class="muted">인터넷 연결을 확인하고 다시 열어 주세요.</p><button class="btn" onclick="location.reload()">다시 시도</button></div>`;
    return;
  }
  if (S.store.mode === "local") seedDemo();
  S.store.onUser((u) => {
    stopWatching();
    S.user = u;
    S.me = null;
    S.error = null;
    if (u) {
      if (S.store.mode === "local") S.me = PEOPLE.find((p) => p.name === u.demoName) || PEOPLE[0];
      startWatching();
    }
    S.forceRender = true;
    render();
  });
}

if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
main();
