# Answer check v1 — 채팅 답에 보인 플러그인 문법의 결정론 검사

정형 원본: Verbex. 이 멤버를 구현하는 플러그인(지금은 Verbex Meta Bind Bridge)은 같은 경로에 바이트 동일 사본을 두고 `manifest.json` 해시로 대조한다.

근거: [설계 v0.2](../../../docs/plans/meta-bind-beginner-answer-check-2026-12-01.md) §4, DECISIONS §4 A16(사용자 결정 2026-12-01).

## 범위

agentinterop v1·v2 provider 객체의 **새 선택 멤버** `answerCheck` 하나다. `describe()`의 descriptor와 host-capabilities-v1은 바꾸지 않는다. 구버전 Verbex는 provider 객체의 정해진 멤버만 읽으므로 이 멤버를 무시한다.

이 멤버는 host 전용이다. 모델 도구가 아니고, 모델에 정의를 보이지 않으며, 모델이 부를 수 없다.

## 1. host 광고

- 이 계약을 아는 host는 광고(host-capabilities-v1 §6)의 `contracts`에 `'answer-check-v1'`을 넣는다.
- provider는 `contracts`에 `'answer-check-v1'`이 있을 때만 `answerCheck`를 단다. 광고가 나중에 생기거나 바뀌면 다음 동기화에서 붙이거나 뗀다(다른 host 멤버와 따로 판단한다).

## 2. 멤버

```ts
answerCheck: {
  version: 1
  triggers: string[]
  check(request: { text: string }): AnswerCheckResult
}
```

- 데이터 속성으로 둔다(getter 아님). `check`도 데이터 속성인 함수다.
- `triggers`: 1~8개, 중복 없음, 각 2~32 UTF-16 코드 단위, 제어 문자 없음. host는 답 글에 이 중 하나라도 (대소문자 그대로) 들어 있을 때만 `check`를 부른다. host 내부 비교에만 쓰고 모델·사람에게 보이지 않는다.
- `check`: **동기** 함수. I/O, 볼트 노트 내용·설정 파일 읽기, 렌더링, 코드 실행, 상태 변경을 하지 않는다. 대상 플러그인이 메모리에 든 설정(그 플러그인이 실제로 그릴지를 바꾸는 값)과 볼트의 노트 경로 목록은 참조할 수 있다. Promise를 돌려주면 결함이다. 던지지 않는 것이 원칙이고, 던지면 host는 검사 없음으로 본다.
- `request.text`: 모델이 쓴 채팅 답 원문(1~20,000 UTF-16 코드 단위, CR 없음 — host가 CRLF를 LF로 바꾸고, 단독 CR이 남으면 provider는 공백으로 보고 줄 번호는 LF로만 센다). 볼트 경로·노트 내용은 넘기지 않는다.

## 3. 결과

```ts
type AnswerCheckResult = {
  version: 1
  checked: number                 // 0 이상 정수. 검사한 선언 수(자리표시자 제외)
  problems: AnswerCheckProblem[]  // 0~20개, line 오름차순(같은 줄은 여럿 가능)
}
type AnswerCheckProblem = { line: number; code: AnswerCheckCode }
type AnswerCheckCode =
  | 'not_closed'
  | 'block_only_inline'
  | 'unknown_type'
  | 'invalid_argument'
  | 'parse_error'
  | 'block_invalid'
  | 'not_wrapped'
```

- `line`: `text`를 `\n`으로 나눈 1부터의 줄 번호. 그 줄이 `text`에 있어야 한다(1 ≤ line ≤ 줄 수).
- 코드 뜻(사람·모델에게 보이는 문장은 host가 쓴다):
  - `not_closed`: 선언 뒤에 다른 글자가 붙어 플러그인이 그리지 않는다.
  - `block_only_inline`: 플러그인의 코드 블록에서만 쓰는 종류를 인라인 코드로 썼다.
  - `unknown_type`: 플러그인이 모르는 필드 종류다.
  - `invalid_argument`: 모르는 인자이거나 인자 형식이 틀렸다(플러그인이 경고만 하고 무시하는 경우 포함).
  - `parse_error`: 그 밖의 구문 분석 실패.
  - `block_invalid`: 플러그인 코드 블록(설정 YAML 등)의 검증 실패.
  - `not_wrapped`: 붙여 넣을 샘플(`text`·`markdown`·`md` 펜스나 언어 없는 펜스) 안에서 인라인 선언을 백틱 없이 써서, 붙여 넣으면 그려지지 않는다. 펜스 밖 산문의 맨글 언급은 세지 않는다.
- **결과에 자유 글은 없다.** 문제 선언의 발췌는 host가 `text`의 그 줄에서 직접 뽑는다. 그래서 승인 digest 밖의 provider 문자열이 모델 요청에 들어가지 않는다(DECISIONS §14).
- 검사 범위는 provider가 정한다. 권장: 인라인 코드, 자기 언어 펜스, `text`·`markdown`·`md` 펜스와 언어 없는 펜스 안의 선언. 설명용 자리표시자(`...`·`…`가 든 선언 등)는 세지 않는다. 묶는 대상의 존재·값은 보지 않는다(답의 샘플은 보통 다른 노트용이다).
- 대상 플러그인이 꺼졌거나 준비 전이면 `{ version: 1, checked: 0, problems: [] }`.

## 4. host 읽기와 결함 처리

- 멤버와 `check`를 getter 없이(`readDataMember`) 읽는다. **승인·활성·현재 provider만** 부른다. 호출 직후 인스턴스가 바뀌었으면 결과를 버린다.
- 결과는 손실 없는 JSON 사본(`copyJson`, 깊이 4·노드 200·16 KiB)으로 만든 뒤 위 형식으로 엄격히 검사한다. 키가 더 있거나 빠짐, 모르는 `code`, 범위 밖 `line`, 21개 이상, 정렬 위반, `checked`가 정수가 아님 → 그 호출은 **검사 없음**으로 본다. 진단에 남기고 Notice는 띄우지 않는다.
- 같은 프로세스의 동기 함수라 host가 시간 제한으로 끊을 수 없다. 걸린 시간을 진단에 남긴다(provider는 20,000자에서 100ms 안을 목표로 한다).
- 멤버·결과는 저장하지 않고 승인 digest·승인 기록에 넣지 않는다.

## 5. host 동작(요약, 정본은 DECISIONS §4 A16)

채팅 route의 무도구 최종 답에 문제가 있으면 host가 쓴 고정 문장(provider 이름은 승인된 descriptor의 `name`, 줄 번호, host가 뽑은 발췌, 코드별 고정 설명)으로 턴당 한 번 교정을 요청한다. 교정 뒤에도 남으면 답을 그대로 두고 끝에 같은 꼴의 사실을 붙인다.

## 파일

- `protocol.ts`: 타입과 한도.
- `fixtures.json`: 합성 정상·거절 결과 사례(`scope: "contract"`).
- `manifest.json`: 자신을 제외한 파일의 SHA-256(UTF-8, CRLF→LF 정규화).
