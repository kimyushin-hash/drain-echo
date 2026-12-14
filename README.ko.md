# Drain Echo · 주택 배수관 음향 반사 분석

2026 Green AI 공모전에서 개발한 배수관 진단 프로젝트의 신호 분석 코드와 테스트입니다. 기준 녹음과 현재 녹음의 차이를 검사음과 대조해 반사가 달라진 거리 후보를 찾습니다.

## 실행

Node.js 22 이상에서 추가 패키지나 계측 장비 없이 실행할 수 있습니다.

```sh
git clone https://github.com/kimyushin-hash/drain-echo.git
cd drain-echo
npm run demo
npm test
npm run benchmark
```

데모는 변화 없음, 반사 하나, 반사 둘, 과도한 잡음 순으로 합성 신호를 분석합니다. 각 줄의 expectedM은 설정한 거리, candidatesM은 계산한 거리 후보입니다. 단위는 미터입니다.

- **no_change** — 관측 범위에서 유의한 변화가 검출되지 않았습니다.
- **suspected** — 반사 변화 후보가 있습니다. 녹음 위치나 결합 상태가 변해도 발생할 수 있습니다.
- **inconclusive** — 잡음이나 측정 범위 등으로 판단을 보류합니다. warnings를 확인하세요.

[독립 회귀 검사](tools/benchmark.cjs)는 별도로 만든 반사 신호 96건과 변화 없는 대조군 24건을 사용합니다. 결과는 benchmark-results.json에 저장합니다. 단일 반사 시험은 가장 가까운 후보의 오차를 보므로 불필요한 추가 후보까지 평가하지 않습니다.

실배관에서의 탐지 정확도, 누수 여부, 분기 구분, 폐기물 절감 효과는 검증되지 않았습니다. JSON 입력 형식과 실험 재현 방법은 [영문 안내](README.md)를 참고하세요. 문제를 제보할 때는 개인 녹음이나 로컬 경로 대신 재현 가능한 합성 예제를 사용해 주세요.

[MIT 라이선스](LICENSE)
