# 3D 손 파일

| 파일 | 내용 |
| --- | --- |
| `trumpet_right_hand_web.glb` | 오른손: 메시, 뼈 26개, 클립 11개, 보정 모양 3개 |
| `trumpet_left_hand_web.glb` | 왼손: 메시, 뼈 26개, 클립 2개, 보정 모양 1개 |
| `skin_color_2k.webp`, `skin_normal_2k.webp`, `skin_surface_2k.webp` | 두 손이 함께 쓰는 피부 그림(색, 주름과 결, 거칠기와 잔그늘) |
| `nail_color.webp`, `nail_normal.webp` | 손톱 그림 |
| `LICENSES.txt` | 손 모양과 피부 사진의 라이선스 전문 |

## 출처와 고친 내용

손의 형태는 여러 악기 앱이 함께 쓰는 공용 손 v1이다. Meta의 [Momentum Human Rig(MHR)](https://github.com/facebookresearch/MHR)에서 오른손과 아래팔을 가져와 주름, 손마디, 힘줄, 손톱을 새기고 굽힘을 고친 것이다(Apache License 2.0). 손등 피부는 [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) 아바타의 사진 텍스처를 옮긴 것이다(MIT). 전문은 모두 `LICENSES.txt`에 있다.

이 앱을 위해 바꾼 것은 다음과 같다.

- 트럼펫을 쥔 자세로 관절을 다시 풀고, 그 자세를 기본 모양으로 구웠다. 밸브를 누르거나 슬라이드를 미는 동안 달라지는 살은 보정 모양에 담았다.
- 손끝, 엄지, 왼손가락이 악기에 닿은 살을 눌러 폈다. 손톱 밑의 살은 손톱 아래로 넣었다.
- 아래팔을 손목 뒤 19cm까지 이어 붙였다. 왼손은 같은 손을 좌우로 뒤집은 모양이다.
- 뼈대 이름, 클립, 정점마다 넣은 그늘·살 두께·굽은 정도는 이 앱의 약속에 맞췄다.

손바닥, 손톱, 지문 무늬는 그린 그림이다. 지문은 지어낸 무늬이며 실제 사람의 것이 아니다. 강사 손 사진으로 바꿀 때는 같은 펼침으로 세 장을 갈아 끼우되, 실제 지문은 넣지 않는다.

파일이 지켜야 할 약속은 `../../HAND-3D.md`의 "에셋 계약"에 있고 `npm run validate:3d`가 검사한다.
