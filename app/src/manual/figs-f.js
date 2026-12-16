import { C, R, Ci, Ln, P, G, T, TL, Nb, Ar, Ll, Pl, Kb, Ck } from './kit.js';
import { TpAt } from './parts.js';
import { NOTES } from '../data.js';

const card = (x, y, w, h, f = C.white) => R(x, y, w, h, f, { r: 10, s: '#c9d3d0', w: 1.2 });
const cross = (x, y, k = 1) => Ln(x - 5 * k, y - 5 * k, x + 5 * k, y + 5 * k, C.red, 2.4) + Ln(x + 5 * k, y - 5 * k, x - 5 * k, y + 5 * k, C.red, 2.4);
const SEMI = { 1: 2, 2: 1, 3: 3 };
const drop = valves => valves.reduce((sum, v) => sum + SEMI[v], 0);

/** Chapters 15–16 and the appendices: lessons, questions, the fingering sawtooth, cheat sheet, limits. */
export default [
  /* ------------------------------------------------------------ 15. 수업·연습 */
  ['lesson-plan', 320, 204, '45분 수업 구성 예시', '도입 5분, 따라하기 10분, 스케일 10분, 퀴즈 15분, 정리 5분으로 나눈 한 가지 제안입니다. 학급과 목표에 맞게 시간을 바꿔 쓰세요.', () => {
    const parts = [[5, '#e6eef8'], [10, C.mint], [10, C.pale], [15, C.greenBg], [5, '#e6eef8']];
    let x = 8, o = T(10, 16, '수업 시간 배분 (분)', 1, 'm', 'start');
    parts.forEach(([min, fill], i) => {
      const w = Math.round(min * 6.755 * 10) / 10;
      o += R(x, 26, w - 2, 46, fill, { r: 8, s: '#a9bdb8', w: 1.2 }) + Nb(x + (w - 2) / 2, 42, i + 1, C.velvet, 'w', 8) + T(x + (w - 2) / 2, 63, min, 2, 'k B');
      x += w;
    });
    return o + Ll(14, 96, ['도입 — 트럼펫과 밸브 원리 (2장)', '따라하기 — 배우기 모드, 낮은 계이름', '스케일 — 오름·내림으로 이어 누르기', '퀴즈 — 숫자 퀴즈, 이어서 밸브 퀴즈', '정리 — 틀린 음을 배우기에서 다시 보기'], 21);
  }],

  ['practice-ladder', 320, 246, '연습 단계 사다리', '낮은 계이름 8음에서 시작해 스케일, 숫자 퀴즈, 높은 음과 반음, 대체 운지, 밸브 퀴즈 순서로 넓혀 가는 연습 순서를 제안합니다.', () => {
    const steps = [
      ['낮은 계이름 8음 익히기', '배우기'], ['스케일로 이어 누르기', '스케일'], ['숫자 퀴즈로 확인', '숫자 퀴즈'],
      ['높은 계이름·반음으로 넓히기', '분류 바꾸기'], ['대체 운지와 3번 슬라이드', '전체 음역'], ['밸브 퀴즈로 마무리', '밸브 퀴즈'],
    ];
    let o = '';
    steps.forEach(([t, chip], i) => {
      const y = 8 + i * 39;
      if (i) o += Ln(26, y - 7, 26, y + 4, C.brassD, 2);
      o += R(8, y, 304, 33, i % 2 ? C.white : '#f4f7f6', { r: 9, s: '#d9e1e4', w: 1 }) + Nb(26, y + 17, i + 1, C.velvet, 'w', 10) + T(46, y + 21, t, 2, 'k B', 'start')
        + Pl(226, y + 6, 80, 21, chip, { f: C.pale, s: C.brassD, tone: 'b', z: 1 });
    });
    return o;
  }],

  ['teacher-checklist', 320, 236, '수업 전 점검표', '소리, 음높이, 장면, 입력, 보조 그림, 화면 방향을 수업 전에 한 번씩 확인합니다.', () => {
    const rows = [['소리 켜기', '머리글 ♪ 버튼과 기기 볼륨'], ['음높이 맞추기', '기보음 또는 B♭ 실음 선택'], ['장면 고르기', '기기가 느리면 2D 장면'], ['입력 확인', '키보드 단축키와 터치 진동'], ['보조 그림', '매뉴얼 ‘그림 모아보기’'], ['화면 방향', '가로·세로 모두 사용 가능']];
    let o = '';
    rows.forEach(([a, b], i) => {
      const y = 8 + i * 37;
      o += R(8, y, 304, 32, i % 2 ? C.white : '#f4f7f6', { r: 8 }) + R(18, y + 7, 18, 18, C.white, { r: 4, s: C.green, w: 2 }) + Ck(27, y + 17, C.green, .8)
        + T(46, y + 21, a, 2, 'k B', 'start') + T(300, y + 21, b, 1, 'm', 'end');
    });
    return o;
  }],

  /* ------------------------------------------------------------ 16. 자주 묻는 질문 */
  ['faq-nosound', 320, 240, '소리가 나지 않을 때', '머리글의 소리 버튼, 기기의 볼륨과 무음, 탭 음소거, 화면을 한 번 누르기, 다른 브라우저 순서로 확인합니다.', () => {
    const steps = [
      ['머리글에 ♪ 대신 ×가 보이나요?', '눌러서 소리를 켭니다'],
      ['기기 볼륨·무음 모드·이어폰은요?', '기기 쪽 설정을 확인합니다'],
      ['브라우저 탭이 음소거인가요?', '탭의 스피커 표시를 확인합니다'],
      ['화면을 한 번 눌러 보았나요?', '‘♪ 트럼펫 듣기’를 눌러 봅니다'],
      ['그래도 안 나면', '다른 최신 브라우저로 엽니다'],
    ];
    let o = '';
    steps.forEach(([q, a], i) => {
      const y = 8 + i * 46;
      if (i) o += Ar(26, y - 10, 26, y + 1, C.brassD, 1.8);
      o += R(8, y, 304, 38, i % 2 ? C.white : '#f4f7f6', { r: 9, s: '#d9e1e4', w: 1 }) + Nb(26, y + 19, i + 1, C.red, 'w', 10) + T(46, y + 16, q, 2, 'k B', 'start') + T(46, y + 31, '→ ' + a, 1, 'm', 'start');
    });
    return o;
  }],

  ['faq-pitch-choice', 320, 196, '재생 음높이, 무엇을 고를까', '내 트럼펫 소리와 맞춰 들을 때는 B♭ 실음, 화면의 음 이름과 운지를 익힐 때는 기보음을 고릅니다.', () => {
    let o = '';
    [['내 트럼펫 소리와 맞춰 들을 때', ['C4를 누르면 실제 트럼펫처럼', 'B♭3이 울립니다'], 'B♭ 실음', 0], ['음 이름과 운지를 익힐 때', ['C4를 누르면 화면과 같은', 'C4가 울립니다'], '기보음 (기본)', 1]].forEach(([t, lines, chip, on], i) => {
      const y = 8 + i * 74;
      o += card(8, y, 304, 66) + T(20, y + 24, t, 2, 'k B', 'start') + TL(20, y + 42, lines, 1, 'm', 'start', 14)
        + Pl(222, y + 17, 82, 32, chip, on ? { f: C.velvet, s: C.velvet, tone: 'w' } : { f: C.pale, s: C.brassD, tone: 'b' });
    });
    return o + R(8, 158, 304, 30, C.pale, { r: 10 }) + T(160, 177, '악보의 C는 B♭ 트럼펫에서 B♭ 소리가 납니다', 1, 'b');
  }],

  ['offline-use', 320, 206, '인터넷 없이 쓰기', '앱은 파일 하나로 동작하고 외부 글꼴·음원·서버를 쓰지 않습니다. 파일을 기기에 저장해 열면 인터넷이 없어도 2D 장면과 소리, 퀴즈를 쓸 수 있고, 3D 손은 웹 주소에서만 열립니다.', () => {
    let o = card(8, 8, 104, 112) + P('M36 26H68L82 40V92H36Z', C.white, C.ink, 1.8) + P('M68 26V40H82', 'none', C.ink, 1.6) + T(60, 112, 'index.html', 1, 'k B');
    o += Ln(44, 52, 74, 52, C.steel, 2) + Ln(44, 62, 74, 62, C.steel, 2) + Ln(44, 72, 62, 72, C.steel, 2);
    o += Ar(116, 64, 138, 64, C.brassD, 1.8);
    // Wi-Fi symbol with a cross
    o += P('M146 54Q164 40 182 54M152 62Q164 52 176 62', 'none', C.mute, 2.2) + Ci(164, 71, 2.8, C.mute) + Ln(148, 38, 180, 84, C.red, 2.6);
    o += Ar(190, 64, 206, 64, C.brassD, 1.8) + R(210, 8, 102, 112, C.white, { r: 10, s: '#c9d3d0', w: 1.2 });
    o += Ck(226, 34, C.green, .9) + TL(240, 30, ['2D 장면', '소리·퀴즈', '매뉴얼'], 1, 'k', 'start', 14);
    o += cross(226, 92, .8) + TL(240, 88, ['3D 손은', '웹 주소만'], 1, 'k', 'start', 14);
    return o + R(8, 134, 304, 62, C.pale, { r: 10 }) + TL(160, 156, ['파일 하나로 동작해 글꼴·음원·서버가 필요 없습니다.', '파일을 기기에 저장해 두면 인터넷 없이 열 수 있습니다.'], 1, 'b', 'middle', 18);
  }],

  /* ------------------------------------------------------------ 부록 */
  ['chart-saw', 320, 206, '운지의 톱니 모양', '낮은 음부터 올라가며 관이 길어지는 정도를 막대로 나타냈습니다. 밸브를 누르지 않는 개방 음이 나올 때마다 처음으로 돌아가는 톱니 모양이며, 밸브를 많이 누를수록 막대가 깁니다.', () => {
    const base = 130, unit = 16, x0 = 22, pitch = 9.2;
    const fills = ['#8fc7b4', C.brass, '#e59a6a', '#8a4a1f'];
    let o = T(10, 16, '관이 길어지는 정도 (반음 개수)', 1, 'm', 'start');
    [0, 3, 6].forEach(v => { o += Ln(x0 - 4, base - v * unit, 312, base - v * unit, v ? '#d9e1e4' : C.mute, v ? 1 : 1.2) + T(x0 - 8, base - v * unit + 4, v, 1, 'm', 'end'); });
    NOTES.forEach((n, i) => {
      const h = drop(n.valves) * unit, x = x0 + i * pitch;
      if (h) o += R(x, base - h, 7.4, h, fills[n.valves.length], { r: 1.5, s: C.ink, w: .8 });
      else o += R(x, base - 3, 7.4, 3, fills[0], { r: 1.5, s: C.ink, w: .8 });
    });
    ['F♯3', 'C4', 'G4', 'C5', 'E5', 'G5', 'C6'].forEach(name => {
      const i = NOTES.findIndex(n => n.name === name);
      o += T(x0 + i * pitch + 3.7, base + 15, name, 1, 'k');
    });
    ['개방', '밸브 1개', '밸브 2개', '밸브 3개'].forEach((t, i) => {
      const x = 8 + i * 78;
      o += R(x, 160, 72, 22, C.white, { r: 11, s: '#b9c5c1', w: 1.2 }) + Ci(x + 12, 171, 5.5, fills[i], { s: C.ink, w: .8 }) + T(x + 22, 175, t, 1, 'k', 'start');
    });
    return o + T(160, 198, '개방 음에서 처음으로 돌아가는 톱니 모양입니다', 1, 'm');
  }],

  ['cheat-keys', 320, 276, '단축키 한눈에', '숫자 1–8은 계이름이고 Ctrl·Shift·Alt가 분류를 정합니다. Space·R·S·화살표는 수정키 없이 누릅니다.', () => {
    const groups = [
      ['계이름 (키보드 위쪽 숫자 줄)', [['1–8', 40, '지금 고른 분류'], ['Ctrl+1–8', 68, '낮은 계이름 C4–C5'], ['Shift+1–8', 76, '높은 계이름 C5–C6'], ['Alt+1–8', 62, '반음 C4 기준']]],
      ['그 밖의 키 (수정키 없이)', [['Space', 56, '♪ 트럼펫 듣기'], ['R', 30, '↻ 동작 다시 보기'], ['S', 30, '♯ 변음 켜고 끄기'], ['↑ ↓', 44, '음역 올리기·내리기']]],
    ];
    let o = '', y = 6;
    groups.forEach(([title, rows]) => {
      o += T(10, y + 12, title, 2, 'k B', 'start');
      y += 20;
      rows.forEach(([k, w, label]) => { o += Kb(12, y, k, w, 1) + T(106, y + 16, label, 2, 'k', 'start'); y += 27; });
      y += 6;
    });
    return o;
  }],

  ['limits', 320, 232, '이 앱이 하는 일과 하지 않는 일', '이 앱은 계이름과 운지를 눈과 손으로 익히는 도구입니다. 입술과 호흡, 음정, 실제 트럼펫 음색은 지도자와 악기로 익혀야 합니다.', () => {
    let o = '';
    [['하는 일', C.greenBg, C.green, 'g', [['계이름과 운지를', '연결해 익히기'], ['손가락과 밸브의', '움직임 보기'], ['스케일·퀴즈로', '반복 확인']]],
      ['하지 않는 일', C.redBg, C.red, 'r', [['입술·호흡·음정', '지도'], ['실제 트럼펫', '음색 재현'], ['연주를 듣고', '채점하기']]]].forEach(([head, bg, col, tone, rows], c) => {
      const x = 8 + c * 156;
      o += Pl(x, 8, 148, 28, head, { f: bg, s: col, tone, z: 2 });
      rows.forEach((lines, i) => {
        const y = 46 + i * 58;
        o += card(x, y, 148, 52) + (c ? Ci(x + 20, y + 26, 10, C.redBg, { s: C.red, w: 1.2 }) + cross(x + 20, y + 26, .7) : Ci(x + 20, y + 26, 10, C.greenBg, { s: C.green, w: 1.2 }) + Ck(x + 20, y + 27, C.green, .8))
          + TL(x + 40, y + 24, lines, 1, 'k', 'start', 15);
      });
    });
    return o;
  }],
];
