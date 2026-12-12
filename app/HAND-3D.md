# 3D 손·손가락 모션

기존 2D SVG 장면 위에 3D 손 장면을 얹었다. 배포본(`dist/`)은 저장된 2D 선택이 없으면 3D로 열고(데이터 절약 모드, WebGL을 쓸 수 없는 기기, `file://` 주소에서는 2D로 연다), 단일 파일(`app/index.html`)은 3D 파일이 옆에 없으므로 2D로 연다. 장면 위의 `3D 손`과 `2D 장면` 버튼으로 언제든 바꿀 수 있다. 2D와 3D는 같은 타이밍 소유자(`MotionController`)가 보내는 진행도로 움직이므로 어느 쪽을 보든 같은 순간에 같은 밸브가 같은 깊이로 눌린다.

## 한눈에 보기

| 항목 | 내용 |
| --- | --- |
| 기본 상태 | 배포본: 3D 장면. 데이터 절약 모드·WebGL 없음·`file://`에서는 2D. 단일 파일: 2D 장면(3D 파일을 요청하지 않는다, 테스트로 확인) |
| 켜는 방법 | 장면 위 `2D 장면 \| 3D 손` 토글 |
| 시점 | `연주자`, `위에서`, `오른쪽`, `왼손 쪽` 칩 또는 화면 끌기 |
| 오른손 | 검지·중지·약지가 1·2·3번 밸브를 누른다 |
| 왼손 | 3번 슬라이드 시연(설정 > `3번 슬라이드`)에서 약지가 슬라이드를 민다 |
| 실패 시 | 안내 문구를 읽어 주고 2D 장면으로 돌아온다 |
| 메인 번들 증가 | `index.html` 124,053 B → 138,772 B (+14,719 B, 한도 358,400 B) |
| 3D 첫 사용 다운로드 | 8,177,758 B (약 7.8 MiB). 배포본은 저장된 2D 선택이 없는 방문마다 자동으로 요청한다. 단일 파일 옆에는 3D 파일이 없어 3D를 눌러도 실패한다 |

## 사용 방법

- 장면 위 `3D 손`을 누르면 손과 참조 트럼펫이 나타나고, `2D 장면`을 누르면 3D 프레임이 제거되고 2D로 돌아온다.
- 시점 칩으로 네 가지 고정 시점을 고르거나, 장면을 끌어서 자유롭게 돌려 볼 수 있다. 끌면 칩 선택이 해제된다.
- 숫자 키와 `Ctrl`·`Shift`·`Alt` 단축키는 3D 화면을 끌어 본 뒤에도 그대로 동작한다. 프레임이 포인터를 놓는 순간 키보드 포커스를 앱 페이지로 돌려주기 때문이다.
- `숫자 퀴즈`에서는 정답 운지를 보여 주지 않는다. 문제를 푸는 동안 3D 손은 중립 자세로 있고 질문 가림막이 3D 위에 놓인다.
- `밸브 퀴즈`에서는 답안 버튼이 3D 밸브 캡 위에 얹혀 있고, 눌린 밸브의 버튼은 캡과 함께 내려간다.
- `모션 줄이기`(시스템 설정 또는 앱 설정)를 켜면 시점 전환이 애니메이션 없이 바로 바뀐다.
- 브라우저의 데이터 절약(Save-Data) 모드에서는 기본이 3D여도 자동으로 열지 않고 2D로 연다. 직접 누르면 3D가 켜진다.
- 저장하는 것은 학습자가 직접 고른 `2d`/`3d`와 시점이다. `localStorage`의 `trumpet-fingering-view-v1`에 두며 설정 키(`trumpet-fingering-settings-v1`)와는 따로 둔다. 기본으로 자동 열린 3D는 저장하지 않으므로 나중에 기본값을 바꾸면 그대로 적용된다. 직접 고른 3D가 실패하면 저장된 선택은 그대로 둔다.

## 로컬에서 보기

3D 장면은 `dist/3d/` 파일을 http(s)로 내려받으므로 빌드한 결과물을 정적 서버로 열어야 한다.

```text
npm run build
python3 -m http.server 8080 --directory ../dist
```

그다음 `http://localhost:8080/`을 연다. `app/index.html`이나 `dist/index.html`을 파일로 직접 열면(`file://`) 2D 장면만 동작하고, 3D 버튼을 누르면 "3D 손은 웹 주소로 열었을 때만 쓸 수 있어요"라고 안내한다. 기존 오프라인 단일 파일 사용 방식은 그대로 유지된다.

## 구조

```text
MotionController (src/motion.js, DOM 없음, 타이밍의 유일한 소유자)
        ↓ snapshot
MirroredRenderer (src/scene-mirrors.js)
   ├─ 2D SVG 렌더러 (기본, 항상 동작)
   └─ Hand3DBridge (src/hand3d-bridge.js, 3D를 켠 동안만 연결)
          ↓ postMessage trumpet-hand3d/1 (중복 제거)
   <iframe src="3d/hand3d.html">  (같은 출처, 3D가 열릴 때만 생성. 배포본은 첫 방문에 열리고, 2D를 저장한 방문에서는 만들지 않는다)
          └─ frame.js → rig.js → three.js WebGLRenderer
```

- 2D 렌더러는 항상 기본 경로이고 3D는 거울(mirror)로만 붙는다. 3D 쪽에서 오류가 나면 거울만 떼어 내므로 2D 동작에는 영향이 없다.
- 프레임은 타이밍을 갖지 않는 순수 렌더러다. 부모가 보낸 밸브 진행도 `p[1..3]`(0..1)과 슬라이드 진행도 `s`(0..1)를 GLB 클립 시간으로 바꿔 보여 줄 뿐이다.
  - 오른손: `index-press`·`middle-press`·`ring-press` 클립(각 1초)의 시간 = 해당 밸브 진행도
  - 왼손: `slide3-extend` 클립 시간 = 슬라이드 진행도, 평소에는 `pose-grip`
  - 액션은 모두 일시정지 상태로 두고 시간을 직접 지정한 뒤 `mixer.update(0)`으로 반영한다. 타이머를 따로 돌리지 않으므로 2D와 어긋날 수 없다.
- 프레임은 밸브 캡 중심의 화면 좌표와 눌림 방향을 측정해 `layout` 메시지로 알려 준다. `ui.setValveOverlayProvider`가 이 값을 받아 밸브 퀴즈 버튼을 3D 밸브 위에 놓는다. 3D가 꺼져 있거나 준비되지 않았으면 원래의 SVG 좌표 계산을 그대로 쓴다.
- 장면이 화면 밖으로 나가면(`IntersectionObserver`) 프레임에 `visible: false`를 보내 그리기를 멈춘다. 그리기는 값이 바뀔 때만 하고(render-on-demand), 화면 배율은 2배까지만 쓴다.

### 메시지 규약 `trumpet-hand3d/1`

| 방향 | `type` | 내용 |
| --- | --- | --- |
| 부모 → 프레임 | `snap` | `p`(밸브 3개 진행도), `s`(슬라이드), `on`(목표 눌림), `reduced`(모션 줄이기) |
| 부모 → 프레임 | `camera` | 시점 이름 `player`·`top`·`side`·`left` |
| 부모 → 프레임 | `visible` | 그리기 on/off |
| 프레임 → 부모 | `hello`·`progress`·`ready` | 로딩 시작, 다운로드 진행, 준비 완료(삼각형 수 포함) |
| 프레임 → 부모 | `layout` | 밸브 캡 화면 중심 `centers`와 눌림 이동량 `travel` |
| 프레임 → 부모 | `camera` | 사용자가 끌어서 시점을 바꿈 |
| 프레임 → 부모 | `error` | 로딩·그리기 실패 사유 |

양쪽 모두 프로토콜 태그와 값의 형식을 확인하고, 부모는 `event.source`가 자기 iframe인지와 출처가 같은지까지 확인한다. 형식이 맞지 않거나 다른 창에서 온 메시지는 조용히 무시한다. 같은 진행도는 다시 보내지 않는다.

### 상태와 실패 처리

`idle → loading → ready`가 정상 경로이고 어느 단계에서든 `error`가 되면 거울을 떼고, 선택을 `2d`로 저장하고, 안내 문구를 화면에 표시하고 보조기기에도 알린 뒤 2D로 돌아온다. 원인은 콘솔에 `3D hand view: <reason> <detail>`로 한 줄 남긴다.

| 원인 | 안내 문구 |
| --- | --- |
| `fileProtocol` | 3D 손은 웹 주소로 열었을 때만 쓸 수 있어요. |
| `noWebGL` | 이 기기에서는 3D(WebGL)를 쓸 수 없어요. |
| `frameMissing` | 3D 손 파일을 찾지 못했어요. |
| `nested` | 3D 손 파일 대신 앱 화면이 열렸어요. |
| `stalled` | 3D 손을 불러오는 데 너무 오래 걸려 2D 장면으로 돌아왔어요. |
| `frameError` | 3D 손을 표시하는 중 문제가 생겨 2D 장면으로 돌아왔어요. |

이 저장소의 Vercel 설정은 없는 경로를 모두 `index.html`로 돌려주므로(`rewrites`), 3D 파일이 배포에서 빠지면 프레임 안에 앱 자신이 열려 끝없이 중첩될 수 있다. 이를 막으려고 프레임에 이름을 붙여 두고, 앱이 프레임 안에서 실행되면 `nested`로 즉시 중단한다. 프레임이 아예 응답하지 않는 경우를 위해 `3D 손` 버튼을 누른 순간부터 시간 제한(문서 로드 후 첫 메시지 8초, 다운로드 진행 없이 25초)을 건다.

## 파일 구성

새로 만든 파일

| 파일 | 역할 |
| --- | --- |
| `assets/hand3d/trumpet_right_hand_web.glb`, `trumpet_left_hand_web.glb` | 웹용 손 GLB(텍스처 1K) |
| `src/hand3d/protocol.js` | 메시지 규약, 시점 이름·라벨(양쪽 번들이 공유, DOM·three.js 없음) |
| `src/hand3d/trumpet.js` | 앵커 위치에 맞춘 참조 트럼펫 형상(밸브 3개, 슬라이드, 금빛 접촉 표시) |
| `src/hand3d/rig.js` | GLB 로딩, 일시정지 클립 액션, 앵커 조회, 진행도 → 클립 시간 |
| `src/hand3d/view.js` | WebGLRenderer, OrbitControls, 시점 프리셋, 레이아웃 측정, 그리기 제어 |
| `src/hand3d/frame.js`, `frame.html` | 프레임 진입점과 문서 |
| `src/hand3d-bridge.js` | 부모 쪽 상태 기계, 시간 제한, 메시지 송수신, 프레임 생성 |
| `src/hand3d-view.js` | 토글·시점 칩·상태 문구·저장·가시성 연결 |
| `src/scene-mirrors.js` | 2D 렌더러에 거울을 붙이는 `MirroredRenderer` |
| `scripts/build-hand3d.mjs` | 프레임 번들(esbuild)과 GLB를 `dist/3d/`로 내보내기 |
| `scripts/validate-hand3d.mjs` | GLB·산출물·CSP·용량 검사 |
| `tests/hand3d.test.mjs`, `tests/hand3d-validate.test.mjs` | 단위 테스트 36개 |
| `tests/e2e/hand3d.spec.mjs` | 실제 Chrome e2e |

기존 파일은 `scene.js`(거울 연결), `ui.js`(밸브 오버레이 위치 공급자), `template.js`·`styles.css`·`main.js`(토글·칩·상태 문구), `build-single-file.mjs`(프레임 빌드 호출, CSP에 `frame-src 'self'`), `package.json`(three.js 0.181.0 고정, 스크립트)만 최소한으로 고쳤다.

빌드 결과

```text
dist/index.html                      138,520 B   (app/index.html과 동일)
dist/3d/hand3d.html                    1,123 B
dist/3d/hand3d.js                    632,579 B   (three.js 포함)
dist/3d/trumpet_right_hand_web.glb 3,787,540 B
dist/3d/trumpet_left_hand_web.glb  3,756,516 B
```

14MB급 원본 마스터 GLB는 저장소에 넣지 않았다. 웹용 두 파일만 `assets/hand3d/`에 있고, 빌드가 `dist/3d/`로 복사한다.

## 에셋 계약

`validate:3d`가 두 GLB가 아래 약속을 지키는지 검사한다.

- glTF 2.0, Y-up, 미터 단위, 확장 없음, 외부 URI 없음. 원점은 2번 밸브 버튼 상단 중심이고 1번 밸브는 +Z(25.5mm), 3번은 −Z, 오른손은 +X
- 손마다 뼈 26개, 피스톤 이동 15mm, 3번 슬라이드 이동 12mm
- 오른손 클립 11개: `index-press`·`middle-press`·`ring-press`(각 1초, 클립 시간 = 눌림 진행도)와 `pose-000`…`pose-111`
- 왼손 클립 2개: `slide3-extend`, `pose-grip`
- 앵커: `*-finger-pad`, `thumb-pad`, `ref-valve-N-button-top`(`valve_travel_m` 0.015), `ref-slide3-ring-center`(`slide_travel_m` 0.012), `ref-slide1-saddle`
- 삼각형 합계 158,780개

## 보안

- 메인 페이지 CSP는 기존과 같고 `frame-src 'self'`만 추가했다. `connect-src 'none'`, `script-src 'unsafe-inline'`도 그대로이며 메인 번들에는 3D 로딩 코드(`fetch` 등)가 없다.
- 프레임은 자체 CSP를 갖는다: `default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self' blob:; img-src 'self' blob: data:; font-src 'none'; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`. `unsafe-eval`은 쓰지 않는다.
- 3D가 켜져 있는 동안에도 같은 출처 밖으로 나가는 요청은 없다(e2e가 모든 요청을 검사한다). 프레임은 `referrerpolicy="no-referrer"`, `tabindex="-1"`로 만든다.
- 외부 CDN을 쓰지 않는다. three.js는 빌드 때 번들에 포함하며 `0.181.0`으로 고정했다.

## 용량과 성능

- 2D를 저장해 둔 방문과 단일 파일(기본 2D)은 3D 프레임을 만들지 않고 3D 파일(three.js 번들·GLB 포함)을 받지 않는다. 3D e2e는 2D를 저장한 방문에서 긴 작업(longtask)이 150ms를 넘지 않는 것을 확인하고, 2D e2e는 중앙값 FPS 55 이상과 50ms를 넘는 긴 작업 0건을 확인한다. 배포본은 저장된 2D 선택이 없으면 시작 직후 3D 파일을 요청한다.
- 3D가 열릴 때 `hand3d.html`, `hand3d.js`, GLB 2개를 한 번씩 내려받는다(합계 약 7.8 MiB). 배포본은 저장된 2D 선택이 없는 방문마다 자동으로 3D를 열어 이 다운로드를 요청한다(데이터 절약 모드, WebGL 없음, `file://`은 제외). 오프라인 캐시는 없다.
- 이 작업 환경에는 GPU가 없어서 3D는 소프트웨어 렌더링(SwiftShader)으로만 측정했다. 이 환경에서는 한 프레임을 그리는 데 0.5–0.7초, 시작 때 최대 약 2.1초 메인 스레드가 멈춰 보였지만 실제 GPU 기기의 값이 아니므로 성능 근거로 쓰지 말아야 한다. 같은 출처 iframe은 부모와 메인 스레드를 공유하므로 3D를 처음 켜는 순간 짧은 끊김이 생길 수 있다. 실제 폰·태블릿에서의 체감은 확인하지 못했다.

## 검증 결과

```text
npm run qa
  = build → npm test → test:e2e → test:e2e:3d → validate → validate:3d
```

| 단계 | 결과 |
| --- | --- |
| `npm test` | 89개 통과(기존 53 + 3D 31 + 검증기 5) |
| `npm run test:e2e` (기존 2D) | 통과. 60fps, 긴 작업 0건, 콘솔 오류 0 |
| `npm run test:e2e:3d` | 통과. 아래 항목 전부 |
| `npm run validate` | `app/index.html` 138,772 B, 오류 0 |
| `npm run validate:3d` | 뼈 26·클립 11/2, `dist/3d`와 `assets` 해시 일치, 오류 0 |

3D e2e는 실제 Chrome 158(WebGL2, SwiftShader)로 `vercel.json` 규칙(`cleanUrls` 리다이렉트, 전 경로 `index.html` 재작성, `nosniff` 헤더)을 그대로 흉내 낸 서버에서 돌린다.

- 2D를 저장한 방문과 단일 파일은 3D 요청 0건. 3D가 열리면(기본 또는 직접 선택) 요청은 정확히 4개(`hand3d.html`, `hand3d.js`, GLB 2개)이고 모두 같은 출처
- 1–8번 계이름 8개 운지에서 2D 진행도와 3D 밸브 깊이가 일치(눌림 15mm / 개방 0mm)
- 손끝 패드와 밸브 버튼 상단의 수직 오차 최대 0.0039mm(1번)·0.0005mm(2번)·0.0073mm(3번), 수평 어긋남 2.98mm·0.75mm·3.87mm. 여러 밸브를 동시에 다른 진행도로 둘 때의 오차는 0.003mm 이하
- 3번 슬라이드 시연: 왼손 약지 패드가 15.12mm 이동(벨 방향 14.72mm), 앱 상태와 확장 클립이 0mm 차이로 일치
- 시점 4종이 서로 구별되고 끌면 칩 선택이 해제됨, 3D를 끌어 본 뒤에도 단축키 동작
- 밸브 퀴즈 오버레이 중심이 프레임이 측정한 밸브 캡 중심과 0.1px 이내(눌림 이동량 1.81, 24.02px), 문제를 푸는 동안 3D 밸브 깊이 0(정답 노출 없음), 숫자 퀴즈 가림막이 3D 위(z 4 > 1)
- 2D ↔ 3D 전환, 새로고침 후 복원, 부모 창에서 위조한 `postMessage` 무시, 장면이 화면 밖일 때 그린 프레임 0개·돌아오면 재개, 모션 줄이기에서 시점 전환 즉시 적용
- 첫 방문은 3D로 열리고 파일 4개만 받는다. 시점을 바꾸면 시점만 저장되고(`mode` 없음), 2D를 고르면 `2d`가 저장되며, 리로드하면 그대로 복원된다. 2D를 저장한 방문은 리로드해도 3D가 열리지 않고, 직접 고른 3D가 실패하면 저장값은 그대로 남는다.
- 단일 파일(`app/index.html`)은 정적 서버에서도 문서 요청 1개만 낸다(2D e2e). 빌드가 `<meta name="hand3d-default" content="2d">`를 넣어 3D 파일이 없는 호스트에서 부팅 중 404를 내지 않게 한다. 배포본은 `content="3d"`다. `validate:3d`가 두 값과 나머지 HTML이 같은지 확인한다.
- 390×844 모바일에서 가로 넘침 0, 토글 88×44, 칩 63~66×44(터치 목표 44px 이상)
- 실패 시나리오가 모두 2D로 복귀: 프레임 404, 프레임이 배포되지 않아 전 경로 재작성에 걸린 경우(프레임 1개만 생성), 프레임 자리에 앱이 응답한 경우, 모델 404, 전 경로 재작성에 걸린 모델, 손상된 GLB, WebGL 없음, `file://`
- 콘솔 오류·경고·페이지 오류 0건. Chrome 소프트웨어 GL이 스스로 남기는 `GPU stall due to ReadPixels` 성능 알림만 허용하고, 페이지가 `readPixels`를 호출한 횟수가 0인지 따로 확인한다.

스크린샷과 측정값은 `.qa-artifacts/hand3d/`(`poses/`, `scenarios/`, `result.json`)에 저장된다. 이 폴더는 `.gitignore`에 넣었다.

```text
npm run test:e2e:3d     # WebGL2가 없으면 건너뛰고, REQUIRE_WEBGL=1이면 실패로 처리
npm run validate:3d
```

주의: 기존 2D e2e(`npm run test:e2e`, `npm run qa`)는 추적 중인 `.qa-artifacts`의 2D 스크린샷을 덮어쓴다. 변경 내역에 섞이지 않게 하려면 실행 후 `git checkout -- app/.qa-artifacts`로 되돌린다.

## 알려진 한계와 다음 개선 후보

1. 오프라인에서는 3D를 쓸 수 없다. 서비스 워커로 `dist/3d/` 파일을 캐시하면 해결된다.
2. 첫 사용 다운로드(약 7.8 MiB)는 배포본에서 기본이 3D라 WebGL을 쓸 수 있고 데이터 절약 모드가 아니고 2D를 저장하지 않은 방문은 모두 이 파일을 요청한다. 텍스처를 KTX2로, 메시를 meshopt나 Draco로 압축하면 줄일 수 있고, 기본값을 3D로 둔 만큼 이 개선의 우선순위가 올라간다.
3. 3D 그리기는 같은 출처 iframe이라 앱 메인 스레드와 경쟁한다. 실기기에서 끊김이 보이면 Worker와 OffscreenCanvas, 셰이더 선컴파일(`compileAsync`)을 검토한다.
4. 손가락이 밸브 캡을 덮어서 캡 위의 숫자 표시는 3D에서 보이지 않는다. 밸브 번호는 퀴즈 오버레이와 2D 장면에서 확인한다.
   손 GLB에는 손목 아래 팔이 없으므로 `오른쪽`·`왼손 쪽` 시점이나 화면 끌기로 크게 돌리면 손목 끝 단면이 보인다.
5. 폭 390px에서 밸브 퀴즈 답안 버튼(46px)이 서로 겹친다. 2D에서도 같은 상태라 3D가 새로 만든 문제는 아니다.
6. 에셋 안의 차이: 왼손 약지 패드는 클립대로 15.12mm 움직이지만 3번 슬라이드 이동량 명세는 12mm다. 앱은 슬라이드를 명세대로 12mm 움직이므로 약지가 링 안쪽으로 약 3mm 더 들어간다. 눈에 띄는 정도는 아니지만, 정확히 맞추려면 클립이나 이동량 값을 에셋 쪽에서 맞춘다.
7. Vercel은 GLB에 기본 캐시 헤더(`max-age=0, must-revalidate`)를 붙인다. 파일명에 해시를 넣거나 `vercel.json`의 `headers`로 `/3d/*.glb`에 긴 캐시를 주면 재방문이 빨라진다.
8. 이 환경은 GitHub Actions 러너와 같지 않다. CI의 `qa` 단계에는 3D e2e가 약 2분 더 추가되고, 러너에 WebGL이 없으면 3D e2e는 경고와 함께 건너뛴다. 실제로 돌았는지 확실히 하려면 워크플로의 QA 단계에 `REQUIRE_WEBGL=1`을 설정한다.

## 문제 해결

- 3D 버튼을 눌렀는데 곧바로 2D로 돌아온다: 장면 아래에 뜨는 안내 문구와 콘솔의 `3D hand view:` 줄을 확인한다. 가장 흔한 원인은 `file://`로 연 경우이고, 정적 서버로 `dist/`를 열면 해결된다.
- 로컬 서버에서만 3D가 안 보인다: `dist/3d/`가 있는지 확인한다. 없다면 `npm run build`를 다시 실행한다(`app/`을 그대로 서버에 올리면 3D 파일이 없다).
- 3D가 열리지 않고 2D만 보인다: 데이터 절약 모드이면 기본 3D를 자동으로 열지 않는다. `3D 손`을 누르면 켜진다. WebGL을 쓸 수 없는 기기에서는 `3D 손`을 눌렀을 때 이유가 안내 문구로 뜬다.
- 3D 대신 2D로 열리기를 원한다: `2D 장면`을 누르면 `2d`가 저장되어 다음 방문부터 2D로 연다. 기본 3D로 되돌리려면 `localStorage`의 `trumpet-fingering-view-v1` 값을 지운다.
