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
| 손의 모양 | 여러 악기 앱이 함께 쓰는 공용 손 v1. 실제 손 스캔으로 만든 공개 모델(MHR)에서 왔다. 출처와 고친 내용은 `assets/hand3d/README.md` |
| 피부 | 두 손이 같은 그림을 쓴다. 손등은 사진(Microsoft Rocketbox, MIT), 손바닥과 손톱은 그린 그림이다 |
| 3D 첫 사용 다운로드 | 2,668,274 B (약 2.5 MiB). 배포본은 저장된 2D 선택이 없는 방문마다 자동으로 요청한다. 단일 파일 옆에는 3D 파일이 없어 3D를 눌러도 실패한다 |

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
  - 보정 모양(morph)도 같은 진행도를 쓴다: 오른손 3개 = 밸브 1·2·3, 왼손 1개 = 슬라이드. 굽힌 관절이 얇아지지 않게 하고, 버튼에 눌린 손끝 살을 펴 준다
  - 액션은 모두 일시정지 상태로 두고 시간을 직접 지정한 뒤 `mixer.update(0)`으로 반영한다. 타이머를 따로 돌리지 않으므로 2D와 어긋날 수 없다.
- 프레임은 밸브 캡 중심의 화면 좌표와 눌림 방향을 측정해 `layout` 메시지로 알려 준다. `ui.setValveOverlayProvider`가 이 값을 받아 밸브 퀴즈 버튼을 3D 밸브 위에 놓는다. 3D가 꺼져 있거나 준비되지 않았으면 원래의 SVG 좌표 계산을 그대로 쓴다.
- 장면이 화면 밖으로 나가면(`IntersectionObserver`) 프레임에 `visible: false`를 보내 그리기를 멈춘다. 그리기는 값이 바뀔 때만 하고(render-on-demand), 화면 배율은 2배까지만 쓴다.
- 움직이는 동안 프레임이 느리면(가운데값 42ms 초과) 화질을 한 단계 낮춘다. 110ms를 넘으면 두 단계를 낮춘다. 단계는 `src/hand3d/look.js`의 `QUALITY_STEPS` 4개이고, 낮아진 화질은 그 방문 동안 유지된다.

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

### 피부가 그려지는 방법

`src/hand3d/skin.js`가 three.js의 `MeshPhysicalMaterial` 셰이더를 고쳐 쓴다.

- 빛이 살 속에서 퍼지는 정도를 (표면의 굽음 × 빛의 각도) 표로 미리 계산해 두고 한 번만 읽는다. 여러 번 흐리게 그리는 방식보다 가볍다.
- 팔은 끝으로 갈수록 피부 그림의 평균색으로 바뀌면서 사라진다. 손목 안쪽의 붉은색이 번져 보이지 않게 하려는 것이다.
- 그림자는 가리는 물체와의 거리만큼 가장자리가 부드러워진다. 손가락 사이와 접힌 곳은 맞은편 살에서 되비치는 빛을 더한다.
- 손끝을 누르면 끝은 하얘지고 그 뒤쪽은 붉어진다. 손톱도 같다. 진행도(`press`)를 그대로 쓴다.
- 조명은 카메라를 따라 돈다(`look.js`). 어느 시점에서 봐도 손의 입체감이 비슷하다.
- 셰이더 문장을 바꿔 끼우는 방식이라 three.js 버전이 바뀌면 깨질 수 있다. 바꿀 문장을 찾지 못하면 바로 오류를 내고(`replaceOrThrow`), `tests/hand3d-rig.test.mjs`가 고정된 버전에서 모두 들어맞는지 확인한다.
- 그래픽 드라이버가 셰이더를 거부하면 같은 그림을 쓰는 기본 재질로 바꿔 그린다. 콘솔에 `3D hand shader failed`가 남는다.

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
| `assets/hand3d/trumpet_right_hand_web.glb`, `trumpet_left_hand_web.glb` | 두 손: 메시, 뼈, 클립, 보정 모양(그림 없음, meshopt 압축) |
| `assets/hand3d/skin_*_2k.webp`, `nail_*.webp` | 두 손이 함께 쓰는 피부 그림 3장(2048²)과 손톱 그림 2장(256²) |
| `assets/hand3d/LICENSES.txt`, `README.md` | 손 모양과 피부 사진의 라이선스, 출처와 고친 내용 |
| `src/hand3d/protocol.js` | 메시지 규약, 시점 이름·라벨(양쪽 번들이 공유, DOM·three.js 없음) |
| `src/hand3d/trumpet.js` | 앵커 위치에 맞춘 참조 트럼펫 형상(밸브 3개, 슬라이드, 금빛 접촉 표시) |
| `src/hand3d/rig.js` | 일시정지 클립 액션, 앵커 조회, 진행도 → 클립 시간·보정 모양 |
| `src/hand3d/skin.js` | 피부·손톱 재질(셰이더), 부드러운 그림자, 손을 비추는 스튜디오 |
| `src/hand3d/look.js` | 두 손에 재질 입히기, 조명, 화질 단계 |
| `src/hand3d/view.js` | WebGLRenderer, OrbitControls, 시점 프리셋, 레이아웃 측정, 그리기 제어, 느린 기기 감지 |
| `src/hand3d/frame.js`, `frame.html` | 프레임 진입점과 문서, 파일 내려받기 |
| `src/hand3d/vendor/meshopt-decoder.js` | meshopt 압축 풀이(순수 JavaScript, MIT). WebAssembly가 아니라서 CSP를 느슨하게 하지 않아도 된다 |
| `src/hand3d-bridge.js` | 부모 쪽 상태 기계, 시간 제한, 메시지 송수신, 프레임 생성 |
| `src/hand3d-view.js` | 토글·시점 칩·상태 문구·저장·가시성 연결 |
| `src/scene-mirrors.js` | 2D 렌더러에 거울을 붙이는 `MirroredRenderer` |
| `scripts/build-hand3d.mjs` | 프레임 번들(esbuild)과 손 파일을 `dist/3d/`로 내보내기 |
| `scripts/validate-hand3d.mjs` | GLB·피부 그림·라이선스·산출물·CSP·용량 검사 |
| `tests/hand3d.test.mjs`, `hand3d-view.test.mjs`, `hand3d-validate.test.mjs`, `hand3d-rig.test.mjs` | 단위 테스트 54개. `hand3d-rig`는 실제 손 파일을 열어 악기와의 간격을 잰다 |
| `tests/e2e/hand3d.spec.mjs` | 실제 Chrome e2e |

기존 파일은 `scene.js`(거울 연결), `ui.js`(밸브 오버레이 위치 공급자), `template.js`·`styles.css`·`main.js`(토글·칩·상태 문구), `build-single-file.mjs`(프레임 빌드 호출, CSP에 `frame-src 'self'`), `package.json`(three.js 0.181.0 고정, 스크립트)만 최소한으로 고쳤다.

빌드 결과

```text
dist/index.html                      286,961 B   (app/index.html과 동일)
dist/3d/hand3d.html                    1,123 B
dist/3d/hand3d.js                    653,351 B   (three.js 포함)
dist/3d/trumpet_right_hand_web.glb   584,192 B
dist/3d/trumpet_left_hand_web.glb    503,824 B
dist/3d/skin_color_2k.webp           161,128 B
dist/3d/skin_normal_2k.webp          694,282 B
dist/3d/skin_surface_2k.webp          65,458 B
dist/3d/nail_color.webp                  982 B
dist/3d/nail_normal.webp               3,934 B
dist/3d/LICENSES.txt                             (화면에서는 받지 않는다)
```

공용 손의 원본과 그것을 이 앱에 맞춰 굽는 도구(자세 풀기, 내보내기)는 크기가 커서 저장소에 넣지 않았다. 앱에 필요한 결과물만 `assets/hand3d/`에 있고, 빌드가 `dist/3d/`로 복사한다.

## 에셋 계약

`validate:3d`가 두 GLB와 피부 그림이 아래 약속을 지키는지 검사한다. 손을 다른 모양으로 바꿀 때도 이 약속만 지키면 앱 코드를 고치지 않아도 된다.

- glTF 2.0, Y-up, 미터 단위, 외부 URI 없음. 쓸 수 있는 확장은 `KHR_mesh_quantization`과 `EXT_meshopt_compression`뿐이다. 원점은 2번 밸브 버튼 상단 중심이고 1번 밸브는 +Z(25.5mm), 3번은 −Z, 오른손은 +X
- 손마다 뼈 26개, 피스톤 이동 15mm, 3번 슬라이드 이동 12mm
- 오른손 클립 11개: `index-press`·`middle-press`·`ring-press`(각 1초, 클립 시간 = 눌림 진행도)와 `pose-000`…`pose-111`
- 왼손 클립 2개: `slide3-extend`, `pose-grip`
- 앵커: `*-finger-pad`, `thumb-pad`, `ref-valve-N-button-top`(`valve_travel_m` 0.015), `ref-slide3-ring-center`(`slide_travel_m` 0.012), `ref-slide1-saddle`
- 메시 1개에 두 부분: 재질 이름이 `Skin`과 `Nail`이어야 한다. GLB 안에는 그림을 넣지 않는다
- 정점마다 셰이더가 읽는 값: `COLOR_0`은 색이 아니라 R 그늘, G 살 두께/25mm, B 굽은 정도/0.4, A 손끝 정도. `_FINGER`는 엄지 1~새끼 5, 팔은 6+(끝으로 갈수록 0이 되는 값)
- 보정 모양: 오른손 3개(클립 `index`·`middle`·`ring-press` 순서), 왼손 1개(`slide3-extend`)
- 두 손의 펼침(UV)이 같다. 피부 그림은 `skin_color`(색), `skin_normal`(주름과 결), `skin_surface`(G 거칠기, B 잔그늘)이고 한 변이 2048이다
- `asset.copyright`에 손 모양의 출처가 있고, `LICENSES.txt`(손 모양은 Apache-2.0, 손등 사진은 MIT)가 `dist/3d/`에 함께 나간다
- 용량 한도: 손 하나 900,000 B, 그림 합계 1,800,000 B, 3D 전체 4,000,000 B
- 삼각형 합계 123,990개

## 보안

- 메인 페이지 CSP는 기존과 같고 `frame-src 'self'`만 추가했다. `connect-src 'none'`, `script-src 'unsafe-inline'`도 그대로이며 메인 번들에는 3D 로딩 코드(`fetch` 등)가 없다.
- 프레임은 자체 CSP를 갖는다: `default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self' blob:; img-src 'self' blob: data:; font-src 'none'; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`. `unsafe-eval`과 `wasm-unsafe-eval`은 쓰지 않는다(압축을 JavaScript로 푸는 이유다).
- 3D가 켜져 있는 동안에도 같은 출처 밖으로 나가는 요청은 없다(e2e가 모든 요청을 검사한다). 프레임은 `referrerpolicy="no-referrer"`, `tabindex="-1"`로 만든다.
- 외부 CDN을 쓰지 않는다. three.js는 빌드 때 번들에 포함하며 `0.181.0`으로 고정했다.

## 용량과 성능

- 2D를 저장해 둔 방문과 단일 파일(기본 2D)은 3D 프레임을 만들지 않고 3D 파일(three.js 번들·GLB 포함)을 받지 않는다. 3D e2e는 2D를 저장한 방문에서 긴 작업(longtask)이 150ms를 넘지 않는 것을 확인하고, 2D e2e는 중앙값 FPS 55 이상과 50ms를 넘는 긴 작업 0건을 확인한다. 배포본은 저장된 2D 선택이 없으면 시작 직후 3D 파일을 요청한다.
- 3D가 열릴 때 `hand3d.html`, `hand3d.js`, GLB 2개, 피부·손톱 그림 5장을 한 번씩 내려받는다(합계 약 2.5 MiB). 배포본은 저장된 2D 선택이 없는 방문마다 자동으로 3D를 열어 이 다운로드를 요청한다(데이터 절약 모드, WebGL 없음, `file://`은 제외). 오프라인 캐시는 없다.
- 이 작업 환경에는 GPU가 없어서 3D는 소프트웨어 렌더링(SwiftShader)으로만 측정했다. 이 환경에서는 한 프레임을 그리는 데 약 0.4–0.7초, 시작 때 최대 약 4.8초 메인 스레드가 멈춰 보였지만 실제 GPU 기기의 값이 아니므로 성능 근거로 쓰지 말아야 한다. 같은 출처 iframe은 부모와 메인 스레드를 공유하므로 3D를 처음 켜는 순간 짧은 끊김이 생길 수 있다. 실제 폰·태블릿에서의 체감은 확인하지 못했다.

## 검증 결과

```text
npm run qa
  = build → npm test → test:e2e → test:e2e:3d → validate → validate:3d
```

| 단계 | 결과 |
| --- | --- |
| `npm test` | 122개 통과(3D 관련 54) |
| `npm run test:e2e` (기존 2D) | 통과. 60fps, 긴 작업 0건, 콘솔 오류 0 |
| `npm run test:e2e:3d` | 통과. 아래 항목 전부 |
| `npm run validate` | `app/index.html` 286,961 B, 오류 0 |
| `npm run validate:3d` | 뼈 26·클립 11/2·보정 모양 3/1, 피부 그림 크기, `dist/3d`와 `assets` 해시 일치, 오류 0 |

3D e2e는 실제 Chrome 158(WebGL2, SwiftShader)로 `vercel.json` 규칙(`cleanUrls` 리다이렉트, 전 경로 `index.html` 재작성, `nosniff` 헤더)을 그대로 흉내 낸 서버에서 돌린다.

- 2D를 저장한 방문과 단일 파일은 3D 요청 0건. 3D가 열리면(기본 또는 직접 선택) 요청은 정확히 9개(`hand3d.html`, `hand3d.js`, GLB 2개, 그림 5장)이고 모두 같은 출처
- 1–8번 계이름 8개 운지에서 2D 진행도와 3D 밸브 깊이가 일치(눌림 15mm / 개방 0mm)
- 손끝 패드와 밸브 버튼 상단의 수직 오차 최대 0.0078mm(1번)·0.0082mm(2번)·0.0060mm(3번), 수평 어긋남 0.02mm 이하. 여러 밸브를 동시에 다른 진행도로 둘 때의 오차는 0.004mm 이하
- 실제 손 피부로 잰 값(단위 시험): 다 누르거나 뗀 손끝과 버튼 사이 0.1mm 이내, 밸브 통 속으로 들어간 깊이는 오른손 0.6mm·왼손 0.3mm 미만, 오른손 엄지는 1번과 2번 밸브 사이에서 리드 파이프 아래에 0.3mm 이내로 닿고, 두 손 사이는 5mm보다 멀고, 살이 손톱을 뚫고 나온 곳이 없다
- 3번 슬라이드 시연: 왼손 약지 표시점이 슬라이드와 똑같이 12.00mm 이동, 앱 상태와 확장 클립이 0mm 차이로 일치
- 피부 셰이더가 그려지는지, 셰이더를 일부러 망가뜨리면 기본 재질로 바뀌어 3D가 그대로 열려 있는지
- 시점 4종이 서로 구별되고 끌면 칩 선택이 해제됨, 3D를 끌어 본 뒤에도 단축키 동작
- 밸브 퀴즈 오버레이 중심이 프레임이 측정한 밸브 캡 중심과 0.1px 이내(눌림 이동량 1.81, 24.02px), 문제를 푸는 동안 3D 밸브 깊이 0(정답 노출 없음), 숫자 퀴즈 가림막이 3D 위(z 4 > 1)
- 2D ↔ 3D 전환, 새로고침 후 복원, 부모 창에서 위조한 `postMessage` 무시, 장면이 화면 밖일 때 그린 프레임 0개·돌아오면 재개, 모션 줄이기에서 시점 전환 즉시 적용
- 첫 방문은 3D로 열리고 파일 9개만 받는다. 시점을 바꾸면 시점만 저장되고(`mode` 없음), 2D를 고르면 `2d`가 저장되며, 리로드하면 그대로 복원된다. 2D를 저장한 방문은 리로드해도 3D가 열리지 않고, 직접 고른 3D가 실패하면 저장값은 그대로 남는다.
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
2. 피부는 손등만 사진이다. 손바닥, 손톱, 지문 무늬는 그린 것이다. 강사 손 사진으로 바꿀 때는 같은 펼침의 그림 3장만 갈아 끼운다. 실제 지문은 넣지 않는다.
3. 3D 그리기는 같은 출처 iframe이라 앱 메인 스레드와 경쟁한다. 실기기에서 끊김이 보이면 Worker와 OffscreenCanvas를 검토한다. 셰이더는 브라우저가 지원하면 뒤에서 미리 컴파일한다(`compileAsync`).
4. 손가락이 밸브 캡을 덮어서 캡 위의 숫자 표시는 3D에서 보이지 않는다. 밸브 번호는 퀴즈 오버레이와 2D 장면에서 확인한다.
   아래팔은 손목 뒤 약 19cm까지만 있다. 왼팔은 끝의 8cm, 오른팔은 끝의 13.5cm에 걸쳐 서서히 사라진다. `연주자` 시점에서는 사라지는 오른팔이 보이고, 화면을 크게 돌리면 왼팔 끝도 보인다.
5. 폭 390px에서 밸브 퀴즈 답안 버튼(46px)이 서로 겹친다. 2D에서도 같은 상태라 3D가 새로 만든 문제는 아니다.
6. 두 손의 쥐는 모양은 사진 없이 계산으로 맞췄으므로 강사 확인이 필요하다. 왼손은 엄지를 1번 슬라이드 받침에 눕혀 걸치고 약지를 3번 슬라이드 고리에 끼웠다. 고리 안지름은 손가락이 비스듬히 지나가도록 21mm로, 위쪽 슬라이드 관은 조금 가늘고 높게 바꿨다. 오른손 엄지는 예전에 1번 밸브 앞쪽(마우스피스 쪽)에 있던 것을 개발서대로 1번과 2번 밸브 사이, 리드 파이프 아래로 옮겼다. 공용 손은 손목에서 중지 끝까지 174mm로, 예전 손보다 약 10% 작다.
7. Vercel은 GLB에 기본 캐시 헤더(`max-age=0, must-revalidate`)를 붙인다. 파일명에 해시를 넣거나 `vercel.json`의 `headers`로 `/3d/`의 GLB와 WebP에 긴 캐시를 주면 재방문이 빨라진다.
8. 이 환경은 GitHub Actions 러너와 같지 않다. CI의 `qa` 단계에는 3D e2e가 약 2분 더 추가되고, 러너에 WebGL이 없으면 3D e2e는 경고와 함께 건너뛴다. 실제로 돌았는지 확실히 하려면 워크플로의 QA 단계에 `REQUIRE_WEBGL=1`을 설정한다.

## 문제 해결

- 3D 버튼을 눌렀는데 곧바로 2D로 돌아온다: 장면 아래에 뜨는 안내 문구와 콘솔의 `3D hand view:` 줄을 확인한다. 가장 흔한 원인은 `file://`로 연 경우이고, 정적 서버로 `dist/`를 열면 해결된다.
- 로컬 서버에서만 3D가 안 보인다: `dist/3d/`가 있는지 확인한다. 없다면 `npm run build`를 다시 실행한다(`app/`을 그대로 서버에 올리면 3D 파일이 없다).
- 3D가 열리지 않고 2D만 보인다: 데이터 절약 모드이면 기본 3D를 자동으로 열지 않는다. `3D 손`을 누르면 켜진다. WebGL을 쓸 수 없는 기기에서는 `3D 손`을 눌렀을 때 이유가 안내 문구로 뜬다.
- 3D 대신 2D로 열리기를 원한다: `2D 장면`을 누르면 `2d`가 저장되어 다음 방문부터 2D로 연다. 기본 3D로 되돌리려면 `localStorage`의 `trumpet-fingering-view-v1` 값을 지운다.
