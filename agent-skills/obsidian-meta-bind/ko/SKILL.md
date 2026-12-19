---
name: Obsidian Meta Bind 가이드
description: Verbex Meta Bind Bridge로 Meta Bind 입력 필드·보기 필드·버튼을 쓰고 검사하며, 필드가 보여 주는 값을 읽거나 바꾸도록 돕습니다.
trigger_keywords: [meta bind, metabind, meta-bind, 메타 바인드, 메타바인드, 입력 필드, 보기 필드, input field, view field, "INPUT[", "VIEW[", "BUTTON[", meta-bind-button, 슬라이더, 선택 상자, 토글, 버튼, button, buttons]
applies_to: [markdown]
tools: [update_frontmatter]
preferred-tools:
  - plg__verbex-meta-bind-bridge__note_fields
  - plg__verbex-meta-bind-bridge__meta_bind_guide
required-plugins: [verbex-meta-bind-bridge, obsidian-meta-bind-plugin]
---

사용자가 노트에 Meta Bind 필드(입력 필드·보기 필드·버튼)를 넣으려 하거나, 그런 필드가 무엇을 보여 주고 하는지 묻거나, 필드가 보여 주는 값을 바꾸려 할 때 이 Skill을 쓴다.

Meta Bind 자체의 사용법(문법·인자·바인드 대상·보기·버튼 동작·템플릿·JavaScript·설정·필드가 안 보이는 까닭)을 묻는 질문에는, "할 수 있어?"·"돼?"처럼 되는지만 묻더라도, 기억으로 답하지 않는다. 먼저 `meta_bind_guide`를 불러 관련 문법과 이 볼트의 Meta Bind 상태를 확인하고, 그 사실을 바탕으로 답한다. 확인하지 못한 설치 상태·동작은 확실하지 않다고 말한다. 특정 노트나 초안은 `note_fields`로 검사한다.

Meta Bind에는 입력·보기 필드와 버튼 말고도 입력 필드 템플릿·버튼 템플릿(설정에 이름으로 저장), JS 보기(`meta-bind-js-view` — `js`·`inlineJS` 버튼 동작, `evaluate: true`처럼 JS Engine과 Meta Bind의 JavaScript 설정이 필요), 임베드(`meta-bind-embed`), 임시 저장(`memory^`·`globalMemory^`)이 있다. math VIEW는 JavaScript가 아니다. `toggle`도 true/false만이 아니라 `onValue`·`offValue`로 켜고 끈 값을 정한다. 입력 종류마다 인자가 따로 있으니 되는지 모르는 인자는 `meta_bind_guide`(`inputs`)로 확인한다.

## Meta Bind란

Meta Bind는 노트 안의 짧은 선언을 살아 있는 조작부로 바꾼다. 모든 값은 어떤 노트의 frontmatter 속성이다.

- `INPUT[종류(인자):속성]`은 속성을 고치는 입력(토글·슬라이더·선택 상자·날짜 등)을 보인다.
- `VIEW[식][종류:쓰기대상]`은 속성으로 계산한 값을 보인다. 예: `VIEW[{spent} / {budget} * 100]`.
- 버튼은 `meta-bind-button` 코드 블록(YAML)이고, `BUTTON[id]`로 줄 안에 놓을 수 있다.

## 도구: `note_fields`(Verbex Meta Bind Bridge)

`note_fields`는 Meta Bind 자신의 구문 분석기로 필드를 검사한다. 파일을 바꾸지 않고 버튼을 누르지 않는다.

- `{"path": "<노트>"}`: 그 노트의 필드를 모두 보인다 — 묶인 곳, 저장된 값, 허용 값, VIEW가 보이는 값, 버튼마다 하는 일, Meta Bind가 조용히 무시하는 문제.
- `{"path": "<노트>", "text": "<Markdown>"}`: 그 노트에 넣을 Markdown을 쓰기 전에 검사한다.
- 결과가 잘리면 결과가 알려 준 `from_line`으로 다시 부른다.

`meta_bind_guide`는 Meta Bind 사용법을 주제별로 돌려준다 — 이 볼트의 Meta Bind 상태와 설치된 파서로 검사한 예를 함께. 노트를 읽지 않는다.

## 처음 쓰는 사람·샘플 요청

"어떻게 써?"처럼 사용법만 물으면 `meta_bind_guide`로 답하고 샘플 노트는 권하기만 한다. "샘플 만들어 줘"처럼 직접 써 보려는 요청이면:

1. 지금 열린 노트(일일 노트 등)를 고치지 않는다. 새 노트 `Meta Bind 샘플.md`(볼트 관행에 맞는 폴더가 있으면 그 폴더)를 frontmatter와 본문이 함께 든 한 파일로 만든다 — 승인을 거친다. 사용자가 열린 노트에 넣으라고 했을 때만 그 노트를 고친다.
2. 샘플은 작게: 속성 2~3개, 인라인 입력 2~3개(`inlineSelect`·`slider`·`toggle`·`date` 중), 그 값을 보이는 `VIEW` 하나. `math:` 쓰기 대상 VIEW, 날짜 계산, 버튼, JavaScript는 넣지 않는다.
3. 만든 뒤 `note_fields`(`path`)로 검사해 문제를 고친다. 검사 뒤에만 만들었다고 말한다.
4. 답은 세 부분만 짧게 쓴다.
   - 무엇인가: Meta Bind는 노트의 속성(frontmatter)을 화면의 선택 상자·슬라이더 같은 조작부로 바꾸고, 조작하면 속성 값이 바뀐다.
   - 보는 법: 읽기 보기나 실시간 미리보기에서 보인다(소스 모드에서는 글자 그대로 보인다).
   - 해 볼 일: 필드 하나를 바꾸고 속성 창의 값이 바뀌는지 본다.
   필드마다 무엇을 바꾸는지 한 줄씩 붙이되, 문법을 말로 되풀이하지 않는다.
5. 일반형을 설명할 때 `INPUT[...]`, `INPUT[종류:속성]` 같은 자리표시자를 백틱에 넣지 않는다. 백틱에는 실제로 쓸 수 있는 선언만 넣는다.
6. 노트를 만들 수 없거나 사용자가 채팅으로만 원하면, 복사할 노트 전체(frontmatter 포함)를 바깥 펜스가 백틱 네 개인 `text` 펜스 **하나**에 넣고 "새 노트에 통째로 붙여 넣기"라고 적는다(안에 ```` ```meta-bind ```` 블록이 있어도 닫히지 않게).

## 순서

1. 노트에 어떤 필드가 있는지, 값이 무엇인지, 버튼이 무엇을 하는지 알려면 `path`로 `note_fields`를 부른다. `read_file`로 짐작하지 않는다 — 글로는 멀쩡해 보이는 실수가 많다.
2. 필드를 넣거나 고칠 때: Markdown을 쓰고, `path`와 `text`로 `note_fields`를 불러, `warning`·`error` 줄을 모두 고친다. 유효하다고 나올 때까지 되풀이한다. 노트가 먼저 있어야 하므로 새 노트는 만든 뒤 검사한다. `error`가 남은 글은 노트에 넣지 않는다. 고칠 수 없으면 넣지 말고 무엇이 막혔는지 말한다.
3. 검사한 글을 호스트의 파일 편집 도구로 넣는다(승인을 거친다). 그다음 `path`로 `note_fields`를 다시 부르고, 이 확인 뒤에만 넣었다고 말한다.
4. 필드가 보여 주는 값을 바꾸려면 그 값을 저장한 노트의 frontmatter를 `update_frontmatter`로 고친다. `note_fields`가 보인 허용 값 그대로(같은 철자, 같은 형: 슬라이더는 수, 토글은 true/false) 쓴다. 다른 노트에 묶인 필드(`다른 노트#속성`)면 그 노트를 고친다.
5. 결과가 "보일 때 노트를 쓰거나 JavaScript를 돌리는 필드"라고 하면 넣기 전에 사용자에게 알린다.

## 버튼

Verbex는 Meta Bind 버튼을 누를 수 없다. 눌렀다고 말하지 않는다. `note_fields`로 버튼이 하는 일을 설명한다. 같은 변경을 Verbex 도구로 승인을 거쳐 할 수 있으면(속성 변경은 `update_frontmatter`, 새 노트는 `create_from_template`·`write_file`) 제안하거나 한다. `command`·`js`·`inlineJS` 동작은 흉내 내지 않는다.

## 채팅에 문법을 보일 때

답에 Meta Bind 문법을 보일 때는 ```` ```text ```` 펜스 안에만 쓴다. 채팅 답의 인라인 코드는 지금 열린 노트에 묶인 살아 있는 필드가 될 수 있다.

이 규칙은 채팅 답에만 해당한다. 노트에서 작동해야 하는 선언과, 그것을 검사하는 `note_fields`의 `text`에는 블록을 바깥 펜스 없이 그대로 쓴다. 다른 펜스 안의 Meta Bind 블록은 버튼·필드가 아니라 글로 보인다(사용법 예제로 남길 것만 펜스에 둔다).

## 맞는 문법

인라인 필드는 백틱 안에 통째로 쓴다: `` `INPUT[toggle:done]` ``. `%` 같은 글자는 백틱 밖에 둔다.

인라인으로 쓸 수 있는 입력: `toggle`·`slider`·`number`·`text`·`textArea`·`inlineSelect`·`date`·`datePicker`·`time`·`dateTime`·`suggester`·`inlineList`·`inlineListSuggester`. **블록만**: `select`·`multiSelect`·`list`·`listSuggester`·`progressBar`·`editor`·`imageListSuggester`.

- 블록만: 선언 하나만 든 ```` ```meta-bind ```` 코드 블록. 펜스는 따로 줄에 쓴다(인라인 코드로 흉내 내지 않는다):

````text
```meta-bind
INPUT[select(option(계획), option(진행), option(완료)):status]
```
````

- 필드는 노트 **본문**에 쓴다. frontmatter 값 자리에 선언을 쓰면 그려지지 않고 속성 값만 망가진다 — 속성 값은 그대로 둔다(`status: 진행`).
- 백틱 안에는 선언만 둔다. `상태 INPUT[...]`처럼 앞에 다른 글을 넣으면 그려지지 않는다.
- 묶는 대상: `속성`, `중첩.속성`, `다른 노트#속성`(링크처럼 찾음), `memory^이름`(임시, 저장 안 됨).
- VIEW: 식 안에 `{속성}`·`{다른 노트#속성}`. `VIEW[...][math:속성]`은 노트가 보일 때마다 결과를 그 속성에 **쓴다**.
- 버튼(채팅에 보일 때의 모양 — 노트에는 바깥 `text` 펜스 없이 넣는다):

````text
```meta-bind-button
label: 완료로
style: default
id: mark-done
hidden: true
actions:
  - type: updateMetadata
    bindTarget: status
    evaluate: false
    value: 완료
  - type: updateMetadata
    bindTarget: done
    evaluate: false
    value: true
```
`BUTTON[mark-done]`
````

`updateMetadata` 동작 하나는 속성 하나를 바꾼다. `bindTarget`·`evaluate`(값을 그대로 쓰면 `false`)·`value`가 모두 있어야 한다. 속성 둘이면 동작 둘을 쓴다.

`label`과 `style`(default·primary·destructive·plain)은 꼭 있어야 한다. 동작 종류와 키는 `meta_bind_guide`(`buttons`)가 알려 준다.

## 함정

- 선택지는 `option(값)`이다. `select(가, 나)`는 선택지가 없고 Meta Bind는 경고만 한다.
- 범위는 `minValue`·`maxValue`·`stepSize`다. `min(0)`은 무시된다.
- `createNote`는 템플릿을 받지 않는다. `template:` 같은 모르는 키는 조용히 버려진다. 템플릿으로 만드는 `templaterCreateNote`(`templateFile`)는 Templater 플러그인이 켜진 볼트에서만 작동한다. `note_fields`가 Templater가 없다고 하면 사용자에게 알리고, 템플릿 없는 `createNote`나 Verbex의 `create_from_template`(승인을 거침)을 제안한다.
- `hidden: true`는 버튼 블록 자체를 숨긴다. 그러면 버튼은 같은 노트의 `` `BUTTON[id]` `` 줄이 그 id를 적은 곳에만 보인다. 그 줄에 id를 더하거나 `hidden`을 뺀다.
- 선택지 값은 노트들이 실제로 쓰는 값과 같아야 한다. `find_by_property`로 확인한다(`fields`가 값 분포를 보인다).
- `BIND[...]` 문법이나 Meta Bind 콜아웃은 없다. 위의 모양만 쓴다.

## Bases·Chart Hands와 함께

- Base 표와 Meta Bind 필드는 같은 frontmatter를 보인다. 대시보드에는 Base 보기 임베드(`![[Projects.base#Active]]`)와 다른 노트를 읽는 VIEW를 함께 둘 수 있다.
- 그룹별 합계·평균은 `render_base`로 Base에서 얻는다. `render_base`에 `summaries`가 있으면(예 `{"budget": "Sum"}`) 손으로 더하지 말고 그것을 넘긴다.
- Chart Hands는 `.base` 파일을 읽지 못한다. `render_base`가 준 수를 `build_chart`의 `labels`·`series` 값으로 넘긴다. 차트는 지금 값의 사본이므로 값이 바뀌면 다시 만들어야 한다고 알린다.
