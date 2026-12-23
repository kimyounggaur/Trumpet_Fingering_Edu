# 온라인 매뉴얼

앱 안에서 바로 읽는 사용 설명서다. 헤더의 `매뉴얼` 버튼(`#manual-open`)으로 열고, 16개 장과 부록 4개, 설명 삽화 83개, 표 12개로 이루어진다. 별도 파일이나 네트워크 없이 `app/index.html` 한 파일에 들어가며, 삽화는 모두 코드로 그리는 SVG다.

## 한눈에 보기

| 항목 | 내용 |
| --- | --- |
| 여는 곳 | 헤더 `매뉴얼` 버튼, 설정 창의 `설정 항목 자세히`, 도움말 창의 `단축키 자세히` |
| 구성 | 장 16개 + 부록 A–D, 삽화 83개, 표 12개, 이동 버튼 14개 |
| 이동 | 목차(좁은 화면은 서랍, 860px 이상은 왼쪽 고정), 검색, 그림 모아보기, 이전/다음 |
| 저장 | 마지막으로 읽은 장의 id 하나만 `localStorage` `trumpet-manual-v1`에 쓴다(매뉴얼을 열 때와 장을 옮길 때 쓰고, 앱이 시작할 때는 쓰지 않는다) |
| 크기 | 단일 파일 138,772 B → 286,695 B(+147,923 B). 한도 358,400 B(350 KiB)까지 71,705 B 여유 |
| 네트워크 | 없음. CSP `connect-src 'none'`을 그대로 지킨다 |
| 비용 | 삽화는 보이는 장의 것만 그린다. 시작 때 만드는 것은 버튼 연결뿐이다(`#manual-main`은 비어 있다) |

## 파일 구성

모두 `app/src/manual/` 아래이고, 스타일은 `app/src/manual.css`다. 빌드가 `manual.css`를 앱 CSS 뒤에 붙여 압축한다.

| 파일 | 역할 |
| --- | --- |
| `manual.js` | `createManual({ openDialog })`: 헤더 버튼, 대화상자, 목차·검색·그림 모아보기, 이전/다음, 깊은 링크, 이동 버튼. 블록을 HTML로 바꾸는 `block()` |
| `chapters.js` | `CHAPTERS` = `ch-a` … `ch-d`를 이어 붙인 목록 |
| `ch-a.js` … `ch-d.js` | 본문. 장마다 `{ id, n, t, s, b }` (id, 장 번호 또는 부록 문자, 제목, 한 줄 요약, 블록) |
| `registry.js` | `FIGS`(id → 삽화)와 `figureHTML(id, label)` |
| `figs-a.js` … `figs-f.js` | 삽화. 한 항목은 `[id, 너비, 높이, 제목, 설명, draw()]` |
| `kit.js` | 그리기 도구(`R Ci E Ln P G T TL Bx Nb Ar VD VN Kb`, 오선·건반·범례 도구), 색 `C`, 글자색 조합 `TONES` |
| `parts.js` | 트럼펫·밸브·키패드 같은 공통 부품 |
| `tables.js` | 표 데이터. 음 데이터(`NOTES`)와 `midiFor`에서 계산하므로 운지표를 손으로 옮겨 적지 않는다 |

## 장과 삽화

| 장 | id | 제목 | 삽화 | 표 | 이동 버튼 |
| --- | --- | --- | --- | --- | --- |
| 1 | `start` | 시작하기 | 4 | 0 | 1 |
| 2 | `trumpet` | 트럼펫과 세 밸브 | 6 | 0 | 0 |
| 3 | `notes` | 음 이름과 악보 읽기 | 6 | 1 | 0 |
| 4 | `screen` | 화면 읽는 법 | 6 | 0 | 2 |
| 5 | `learn` | 배우기 모드 | 5 | 0 | 1 |
| 6 | `ranges` | 음역 분류와 변음 | 7 | 2 | 1 |
| 7 | `alts` | 대체 운지와 3번 슬라이드 | 7 | 1 | 1 |
| 8 | `scale` | 스케일 모드 | 4 | 0 | 1 |
| 9 | `quiznum` | 숫자 퀴즈 | 5 | 0 | 1 |
| 10 | `quizvalve` | 밸브 퀴즈 | 4 | 0 | 1 |
| 11 | `sound` | 소리와 음색 | 6 | 1 | 1 |
| 12 | `view3d` | 3D 손 | 6 | 0 | 2 |
| 13 | `shortcuts` | 키보드 단축키 | 4 | 1 | 1 |
| 14 | `settings` | 설정과 접근성 | 4 | 1 | 1 |
| 15 | `lesson` | 수업과 연습에 쓰기 | 3 | 0 | 0 |
| 16 | `faq` | 문제 해결과 자주 묻는 질문 | 3 | 0 | 0 |
| 부록 A | `glossary` | 용어 풀이 | 0 | 1 | 0 |
| 부록 B | `chart` | 전체 운지표 | 1 | 3 | 0 |
| 부록 C | `lookup` | 손 모양으로 찾기와 단축키 요약 | 1 | 1 | 0 |
| 부록 D | `about` | 한계와 참고 | 1 | 0 | 0 |

장별 삽화 id (그림 번호는 장 번호-순서, 예: 그림 6-3):

| 장 | 삽화 id |
| --- | --- |
| 1 | `map`, `first-min`, `route`, `use-manual` |
| 2 | `parts`, `valve-air`, `valve-len`, `valve-drop`, `valve-g4`, `harmonics` |
| 3 | `three-names`, `staff-degrees`, `steps`, `accidentals`, `enharm`, `written-concert` |
| 4 | `layout`, `header-buttons`, `card-anatomy`, `pose-codes`, `scene-anatomy`, `keypad-anatomy` |
| 5 | `learn-flow`, `finger-valve`, `fingering-text`, `press-cycle`, `replay` |
| 6 | `range-piano`, `range-staff`, `categories`, `kp-sets`, `why-37`, `octave-ctx`, `context-only` |
| 7 | `alt-concept`, `alt-list`, `alt-ui`, `alt-equiv`, `slide-what`, `slide-notes`, `slide-setting` |
| 8 | `scale-flow`, `scale-direction`, `scale-feedback`, `scale-demo` |
| 9 | `quiz-types`, `quiz-flow`, `quiz-attempts`, `quiz-session`, `quiz-lock` |
| 10 | `vq-flow`, `vq-overlay`, `vq-weight`, `vq-pool` |
| 11 | `sound-chain`, `timbre-three`, `dynamics-three`, `pitch-mode`, `sound-controls`, `sound-off` |
| 12 | `view-toggle`, `d3-flow`, `cameras`, `drag-rotate`, `d3-files`, `d3-quiz` |
| 13 | `kb-digits`, `kb-other`, `kb-disabled`, `kb-tab` |
| 14 | `settings-sheet`, `motion-reduce`, `a11y-features`, `storage-data` |
| 15 | `lesson-plan`, `practice-ladder`, `teacher-checklist` |
| 16 | `faq-nosound`, `faq-pitch-choice`, `offline-use` |
| 부록 B | `chart-saw` |
| 부록 C | `cheat-keys` |
| 부록 D | `limits` |

## 본문 블록

한 장의 `b`는 블록의 배열이다. 글은 합니다체로 쓰고 화면에는 표준 철자 `매뉴얼`을 쓴다.

| 블록 | 모양 | 설명 |
| --- | --- | --- |
| 문단 | `['p', html]` | 인라인으로 `<b>` `<kbd>` `<code>`와 장 링크 `{ch:id\|라벨}`를 쓸 수 있다 |
| 소제목 | `['h', text]` | `h3` |
| 목록 | `['ul'\|'ol', [html…]]` | |
| 삽화 | `['fig', id]` | 한 삽화는 한 장에 한 번만 놓는다. 그림 번호는 자동 |
| 알림 | `['tip'\|'warn'\|'try'\|'teach', html]` | 알아두기 · 주의 · 해 보기 · 수업 팁 |
| 이동 버튼 | `['go', 라벨, 선택자]` | 매뉴얼을 닫고 앱의 그 버튼을 누른다. 선택자는 `#id` 또는 `[data-x="값"]`만 쓴다 |
| 표 | `['table', 머리글[], 행[][], 캡션]` | 캡션은 표의 접근성 이름이다. 첫 열은 행 머리글이다 |

주의:

- 본문 문자열에 `id="…"`를 쓰지 않는다. 앱 전체 HTML에서 id가 겹치는지 검사하기 때문이다(필요하면 `data-*`).
- 본문에 `fetch(` 같은 네트워크 호출, 원격 URL, `url()`을 쓰지 않는다.
- 장 링크의 `id`는 실제 장 id여야 한다. 설정 창과 도움말 창이 `settings`, `shortcuts`를 직접 가리킨다.

## 삽화 규칙

- `draw()`는 SVG 조각 문자열을 돌려주는 함수다. 매뉴얼에서 그 장을 열 때만 실행된다.
- 쓸 수 있는 요소는 `g path rect circle ellipse text` 등이다. `id`, `url()`, `href`, `<image>`, `<defs>`, `<marker>`, `<use>`, 스타일·스크립트는 쓰지 않는다. 앱의 id 검사와 CSP를 지키기 위해서다.
- 글자는 `T`/`TL`로 쓰고 크기 `z1`–`z5`(11–26px 기준), 색 `k m w b g r y`만 쓴다. 글자색과 바탕은 `kit.js`의 `TONES`에 있는 짝만 쓴다. 단위 시험이 모든 짝의 대비가 4.5:1 이상인지 확인한다.
- 제목과 설명은 `aria-label`로도 쓰이므로 `"` `<` `>` `&`를 쓰지 않는다. 삽화는 본문을 보조하는 그림이고, 본문과 표가 같은 정보를 글로 담는다.
- 삽화의 글자와 도형은 그림 가장자리(`viewBox`) 안에 있어야 한다. 단위 시험이 글자 폭을 어림해 가장자리를 넘는 글자를 잡고, 화면 시험이 실제로 그려진 도형·글자가 틀 밖으로 나가 잘리는지(0.5px 초과) 잡는다. 카드나 알약을 가로로 나란히 놓을 때는 `x + 너비`의 끝이 `viewBox` 너비를 넘지 않는지 계산해 둔다.
- 운지·음 이름이 나오는 그림과 표는 가능하면 `NOTES`에서 계산한다.

## 앱 데이터가 바뀌면 함께 고칠 곳

단위 시험이 아래 수치를 `NOTES`와 3D 에셋 파일에 맞춰 확인한다. 어긋나면 시험이 실패하며 메시지가 어디를 고칠지 알려 준다.

| 바뀌는 것 | 고칠 곳 |
| --- | --- |
| 음 개수(31음), 대체 운지가 있는 음 수(열 개), 음역 F♯3–C6 | 1·3·6·7장 본문, 부록 B |
| 운지 데이터, 숫자 키 매핑 | `tables.js`가 자동 계산하므로 표는 그대로. 그림 `range-*`, `categories`, `kp-sets`, `alt-*`는 확인 |
| 단축키 | 13장 표, 그림 `kb-*`, `cheat-keys`, 4장 `keypad-anatomy` |
| 설정 항목, 다이내믹 수치 | 14장 표와 `settings-sheet`, 11장 표(`resolveTrumpetProfile`에서 계산) |
| 3D 에셋 크기·파일 수 | 그림 `d3-files`와 12장 본문(시험이 모델 두 개와 피부 그림의 크기를 확인) |
| 화면 문구, 버튼 이름 | 4장과 그림 `card-anatomy`, `scene-anatomy`, `learn-flow` 등 |
| 앱의 `id`나 `data-*` 선택자 | 이동 버튼의 선택자(e2e가 실제 화면에서 하나씩 일치하는지 확인) |

## 점검

```text
npm test                    # 단위 시험 111개 중 매뉴얼 15개 (tests/manual.test.mjs)
npm run test:e2e:manual     # 실제 Chrome 화면 시험 (tests/e2e/manual.spec.mjs)
npm run validate            # 단일 파일 한도, 중복 id, 외부 자원, 필수 id
npm run qa                  # 위 전부와 앱·3D 시험
```

`tests/manual.test.mjs`가 확인하는 것: 장 번호·id, 설정·도움말의 깊은 링크, 삽화 id가 겹치지 않고 83개가 정확히 한 번씩 놓였는지, 삽화 마크업(금지 요소, NaN, 이름), 글자 클래스와 가장자리, `TONES` 대비, 본문 태그 짝과 장 링크, 이동 버튼 선택자, 표의 열 수와 캡션, 표와 `NOTES`의 일치, `reach()` 경로가 실제 키와 같은 음을 가리키는지, `d3-files` 수치와 3D 모델 파일 크기, 소스에 네트워크·원격 URL·`id=`가 없는지.

`tests/e2e/manual.spec.mjs`가 확인하는 것 (결과와 화면은 `app/.qa-artifacts/manual/`, git에서 제외):

1. 시작: 저장소를 쓰지 않고 본문을 만들지 않는다. 헤더 버튼이 320–1280px, 가로·세로 화면에서 화면 안에 있고 44px 이상이며 다른 버튼과 겹치지 않는다.
2. 대화상자: 모달, 열 때 본문으로 포커스, Esc로 닫으면 헤더 버튼으로 복귀, 마지막 장 복원, 이전/다음, 포커스가 뒤의 앱으로 새지 않는다. 열려 있는 동안에는 앱 단축키가 동작하지 않고(검색창에 숫자를 입력해도 음이 바뀌지 않는다) 닫으면 다시 동작한다.
3. 이동: 서랍과 고정 목차, 그림 모아보기 83개와 선택한 그림으로 스크롤, 검색(검색어는 글자로만 표시), 빈 결과.
4. 깊은 링크: 설정·도움말 창이 닫히고 14장·13장이 열리며 열린 대화상자는 하나뿐이다.
5. 이동 버튼 14개가 모두 화면에서 정확히 한 요소와 일치하고 높이가 44px 이상(46px)이며, 그중 대표 8개(숫자 키·분류·모드·도움말·설정)는 실제로 눌러 동작을 확인한다.
6. 배치: 20개 장을 320·390·768·1280px에서 열어 가로 넘침 없음, 삽화 83개 렌더, 삽화의 도형·글자가 그림 틀 밖으로 잘리지 않음(`getBBox`와 `viewBox` 비교), 표는 키보드로 닿는 영역·캡션·머리글 범위, 본문 최소 글자 11px, 삽화 글자 최소 크기.
7. 대비: 삽화 글자 1,270개와 화면 글자 3,049개를 실제로 그려진 배경과 비교해 4.5:1 이상인지 확인, 표 포커스 링.
8. 비용: 열기와 장 전환 시간, 긴 작업 없음, 앱이 매뉴얼 뒤에서 그대로 동작, 저장소에는 매뉴얼 키만 추가.
9. 배포본: `dist/`를 vercel.json과 같은 규칙으로 서빙해 3D 기본 화면에서 매뉴얼이 열리고, 12장 버튼이 2D/3D를 바꾸고, Esc로 닫힌다.

## 알려진 한계

- 삽화는 앱의 실제 화면과 규칙을 단순하게 줄여 그린 개념도다. 앱 화면이 바뀌면 삽화도 고쳐야 한다.
- 15장(수업과 연습)의 수업 구성과 연습 순서는 제안이고, 지도자의 검토가 필요하다.
- 320px 화면에서 삽화의 가장 작은 글자는 약 9px이다. 같은 정보가 본문과 표에도 있다.
- 검색은 장 제목·요약·본문 글자의 부분 일치다. 띄어쓰기나 철자 보정은 하지 않는다.
- 자동 점검은 Linux의 Chrome에서 했다. iOS Safari, Android Chrome, macOS Safari, 화면 읽기 프로그램(VoiceOver·NVDA), 200% 확대, 실제 휴대폰의 3D 손은 확인하지 못했다.
- 앱의 `MODE_HELP.scale` 문구에는 금색으로 안내되는 다음 계이름이 나오지만 화면에는 금색 강조가 없다(앱의 기존 불일치). 매뉴얼은 이 강조를 설명하지 않는다.
