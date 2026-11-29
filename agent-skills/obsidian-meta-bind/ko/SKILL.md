---
name: Obsidian Meta Bind 가이드
description: Verbex Meta Bind Bridge로 Meta Bind 입력 필드·보기 필드·버튼을 쓰고 검사하며, 필드가 보여 주는 값을 읽거나 바꾸도록 돕습니다.
trigger_keywords: [meta bind, metabind, meta-bind, 메타 바인드, 메타바인드, 입력 필드, 보기 필드, input field, view field, "INPUT[", "VIEW[", "BUTTON[", meta-bind-button, 슬라이더, 선택 상자, 토글, 버튼, button, buttons]
applies_to: [markdown]
preferred-tools:
  - plg__verbex-meta-bind-bridge__note_fields
required-plugins: [verbex-meta-bind-bridge, obsidian-meta-bind-plugin]
---

사용자가 노트에 Meta Bind 필드(입력 필드·보기 필드·버튼)를 넣으려 하거나, 그런 필드가 무엇을 보여 주고 하는지 묻거나, 필드가 보여 주는 값을 바꾸려 할 때 이 Skill을 쓴다.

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

## 순서

1. 노트에 어떤 필드가 있는지, 값이 무엇인지, 버튼이 무엇을 하는지 알려면 `path`로 `note_fields`를 부른다. `read_file`로 짐작하지 않는다 — 글로는 멀쩡해 보이는 실수가 많다.
2. 필드를 넣거나 고칠 때: Markdown을 쓰고, `path`와 `text`로 `note_fields`를 불러, `warning`·`error` 줄을 모두 고친다. 유효하다고 나올 때까지 되풀이한다. 노트가 먼저 있어야 하므로 새 노트는 만든 뒤 검사한다.
3. 검사한 글을 호스트의 파일 편집 도구로 넣는다(승인을 거친다). 그다음 `path`로 `note_fields`를 다시 부르고, 이 확인 뒤에만 넣었다고 말한다.
4. 필드가 보여 주는 값을 바꾸려면 그 값을 저장한 노트의 frontmatter를 `update_frontmatter`로 고친다. `note_fields`가 보인 허용 값 그대로(같은 철자, 같은 형: 슬라이더는 수, 토글은 true/false) 쓴다. 다른 노트에 묶인 필드(`다른 노트#속성`)면 그 노트를 고친다.
5. 결과가 "보일 때 노트를 쓰거나 JavaScript를 돌리는 필드"라고 하면 넣기 전에 사용자에게 알린다.

## 버튼

Verbex는 Meta Bind 버튼을 누를 수 없다. 눌렀다고 말하지 않는다. `note_fields`로 버튼이 하는 일을 설명한다. 같은 변경을 Verbex 도구로 승인을 거쳐 할 수 있으면(속성 변경은 `update_frontmatter`, 새 노트는 `create_from_template`·`write_file`) 제안하거나 한다. `command`·`js`·`inlineJS` 동작은 흉내 내지 않는다.

## 채팅에 문법을 보일 때

답에 Meta Bind 문법을 보일 때는 ```` ```text ```` 펜스 안에만 쓴다. 채팅 답의 인라인 코드는 지금 열린 노트에 묶인 살아 있는 필드가 될 수 있다.

## 맞는 문법

인라인 필드는 백틱 안에 통째로 쓴다: `` `INPUT[toggle:done]` ``. `%` 같은 글자는 백틱 밖에 둔다.

| 입력 종류 | 인라인 | 주요 인자 | 저장 값 |
| --- | --- | --- | --- |
| `toggle` | 됨 | `onValue(x)`, `offValue(y)` | true/false(또는 지정 값) |
| `slider` | 됨 | `minValue(0)`, `maxValue(100)`, `stepSize(5)`, `addLabels` | 수 |
| `number`, `text`, `textArea` | 됨 | `placeholder(...)` | 수 / 글 |
| `inlineSelect` | 됨 | 선택지마다 `option(값)` 또는 `option(값, 이름)` | 값 하나 |
| `select`, `multiSelect` | **블록만** | `option(...)` | 값 하나 / 목록 |
| `date`, `datePicker`, `time` | 됨 | | 날짜 글 |
| `inlineList` | 됨 | | 목록 |
| `list`, `progressBar`, `editor` | **블록만** | | 목록 / 수 / 글 |

- 블록만: 선언 하나만 든 ```` ```meta-bind ```` 코드 블록. 펜스는 따로 줄에 쓴다(인라인 코드로 흉내 내지 않는다):

````text
```meta-bind
INPUT[select(option(계획), option(진행), option(완료)):status]
```
````

- 필드는 노트 **본문**에 쓴다. frontmatter 값 자리에 선언을 쓰면 그려지지 않고 속성 값만 망가진다 — 속성 값은 그대로 둔다(`status: 진행`).
- 백틱 안에는 선언만 둔다. `상태 INPUT[...]`처럼 앞에 다른 글을 넣으면 그려지지 않는다.
- 묶는 대상: `속성`, `중첩.속성`, `다른 노트#속성`(링크처럼 찾음), `memory^이름`(임시, 저장 안 됨).
- VIEW: 식 안에 `{속성}`·`{다른 노트#속성}`. 종류 `math`(기본)·`text`·`link`·`image`. `VIEW[...][math:속성]`은 노트가 보일 때마다 결과를 그 속성에 **쓴다**.
- 버튼:

````text
```meta-bind-button
label: 새 회의록
style: primary
id: new-meeting
hidden: true
actions:
  - type: templaterCreateNote
    templateFile: Templates/Meeting.md
    folderPath: Meetings
    fileName: 새 회의록
```
`BUTTON[new-meeting]`
````

`label`과 `style`(default·primary·destructive·plain)은 꼭 있어야 한다. 동작 종류: `command`, `js`, `inlineJS`, `open`, `input`, `sleep`, `createNote`, `templaterCreateNote`, `runTemplaterFile`, `updateMetadata`, `replaceInNote`, `replaceSelf`, `regexpReplaceInNote`, `insertIntoNote`.

## 함정

- 선택지는 `option(값)`이다. `select(가, 나)`는 선택지가 없고 Meta Bind는 경고만 한다.
- 범위는 `minValue`·`maxValue`·`stepSize`다. `min(0)`은 무시된다.
- `createNote`는 템플릿을 받지 않는다. 템플릿은 `templaterCreateNote`와 Templater 플러그인이 필요하다. `template:` 같은 모르는 키는 조용히 버려진다.
- `hidden: true`는 버튼 블록 자체를 숨긴다. 그러면 버튼은 같은 노트의 `` `BUTTON[id]` `` 줄이 그 id를 적은 곳에만 보인다. 그 줄에 id를 더하거나 `hidden`을 뺀다.
- `js`·`inlineJS`·JS 보기 필드·`evaluate: true`인 `updateMetadata`는 JS Engine 플러그인과 Meta Bind의 JavaScript 설정(기본 꺼짐)이 필요하다.
- 선택지 값은 노트들이 실제로 쓰는 값과 같아야 한다. `find_by_property`로 확인한다(`fields`가 값 분포를 보인다).
- `BIND[...]` 문법이나 Meta Bind 콜아웃은 없다. 위의 모양만 쓴다.

## Bases·Chart Hands와 함께

- Base 표와 Meta Bind 필드는 같은 frontmatter를 보인다. 대시보드에는 Base 보기 임베드(`![[Projects.base#Active]]`)와 다른 노트를 읽는 VIEW를 함께 둘 수 있다.
- 그룹별 합계·평균은 `render_base`로 Base에서 얻는다. `render_base`에 `summaries`가 있으면(예 `{"budget": "Sum"}`) 손으로 더하지 말고 그것을 넘긴다.
- Chart Hands는 `.base` 파일을 읽지 못한다. `render_base`가 준 수를 `build_chart`의 `labels`·`series` 값으로 넘긴다. 차트는 지금 값의 사본이므로 값이 바뀌면 다시 만들어야 한다고 알린다.
