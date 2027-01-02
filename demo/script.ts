/** One save of the document by the AI. */
type Edit = [from: string, to: string]

interface Ask {
  ask: string
  /** The AI saves the document after each of these. */
  saves: Edit[][]
  /** Where the changes are, as a selector in the document. */
  place: string
  answer: string
}

interface Script {
  title: string
  lead: string
  note: string
  /** Over the chat, which is another program. */
  chat: string
  /** What Markblink is. */
  app: string
  send: string
  working: string
  saved: string
  again: string
  compare: string
  install: string
  file: string
  document: string
  asks: Ask[]
}

const en: Script = {
  title: 'See what the AI changed',
  lead: 'Ask the AI to edit this plan. Markblink marks every change with a green line.',
  note: 'The AI is not part of Markblink, and its replies here were written in advance. Markblink itself is the real thing, running on a sample document.',
  chat: 'The AI you use',
  app: 'Markdown viewer',
  send: 'Ask',
  working: 'Editing plan.md…',
  saved: 'Saved plan.md',
  again: 'Start over',
  compare:
    'Now hover over a green line to see the old text, or click one of the two compare buttons at the top of the Markblink window.',
  install: 'Add to Chrome',
  file: 'plan.md',
  document: `# Launch plan

Our online shop opens on **12 May**. This page lists what is decided and what is left to do.

> [!NOTE]
> Prices are final. They do not change before the opening.

## This week

- [x] Agree on the design
- [x] Load test with 10,000 visitors
- [ ] Translate the help pages

| Task          | Owner | Days |
| ------------- | ----- | ---: |
| Payment check | Mia   |    2 |
| Help pages    | Noah  |    3 |

## From order to delivery

\`\`\`mermaid
graph LR
  A[Cart] --> B{In stock?}
  B -->|yes| C[Pack]
  B -->|no| D[Notify]
  C --> E[Ship]
\`\`\`
`,
  asks: [
    {
      ask: 'We need another week. Push back the opening, and run the load test again with 20,000 visitors.',
      saves: [
        [['**12 May**', '**19 May**']],
        [['- [x] Load test with 10,000', '- [ ] Load test with 20,000']],
      ],
      place: 'h1',
      answer: 'The shop now opens on 19 May, and the load test is back on the list.',
    },
    {
      ask: 'Emma will translate the help pages into 12 languages. It will take her 4 days.',
      saves: [
        [
          [
            '| Help pages    | Noah  |    3 |',
            '| Help pages    | Noah  |    3 |\n| Translation   | Emma  |    4 |',
          ],
        ],
        [['- [ ] Translate the help pages', '- [ ] Translate the help pages into 12 languages']],
      ],
      place: 'table',
      answer: 'I added her to the table, and the 12 languages to the list.',
    },
    {
      ask: 'If something is out of stock, people should be able to pre-order it.',
      saves: [
        [['D[Notify]\n  C --> E[Ship]', 'D[Pre-order]\n  D -->|arrives| C\n  C --> E[Ship]']],
      ],
      place: 'h2:nth-of-type(2)',
      answer: 'I added pre-orders to the diagram.',
    },
  ],
}

const ja: Script = {
  title: 'AI が変えた所が、線で分かる',
  lead: 'AI に、計画書の修正を頼んでみてください。変わった所に、Markblink が緑の線を付けます。',
  note: 'AI は Markblink の機能ではありません。ここでの AI の返事は、あらかじめ用意したものです。このデモでは、本物の Markblink が見本の文書を表示しています。',
  chat: 'いつも使っている AI',
  app: 'Markdown ビューア',
  send: '頼む',
  working: '計画.md を書き換えています…',
  saved: '計画.md を保存しました',
  again: '最初からやり直す',
  compare:
    '緑の線にマウスを重ねると、変更前の文が出ます。Markblink の上のほうにある2つの比較ボタンでは、変更前と変更後を並べて見られます。',
  install: 'Chrome に追加',
  file: '計画.md',
  document: `# ネットショップの開店計画

**5月12日**に開店します。決まったことと残っていることを、このページにまとめます。

> [!NOTE]
> 価格は決定済みです。開店まで変わりません。

## 今週の作業

- [x] デザインを決める
- [x] 1万人のアクセスでテストする
- [ ] ヘルプを翻訳する

| 作業       | 担当 | 日数 |
| ---------- | ---- | ---: |
| 支払い確認 | 佐藤 |    2 |
| ヘルプ     | 鈴木 |    3 |

## 注文が届くまで

\`\`\`mermaid
graph LR
  A[カート] --> B{在庫は?}
  B -->|ある| C[梱包]
  B -->|ない| D[お知らせ]
  C --> E[発送]
\`\`\`
`,
  asks: [
    {
      ask: '開店を1週間延ばして。テストは、2万人がアクセスする想定でやり直して。',
      saves: [
        [['**5月12日**', '**5月19日**']],
        [['- [x] 1万人のアクセス', '- [ ] 2万人のアクセス']],
      ],
      place: 'h1',
      answer: '開店日を5月19日に変え、テストを「まだ」に戻しました。',
    },
    {
      ask: 'ヘルプの翻訳は、田中さんの担当にして。12か国語で、4日かかる。',
      saves: [
        [
          [
            '| ヘルプ     | 鈴木 |    3 |',
            '| ヘルプ     | 鈴木 |    3 |\n| 翻訳       | 田中 |    4 |',
          ],
        ],
        [['- [ ] ヘルプを翻訳する', '- [ ] ヘルプを12か国語に翻訳する']],
      ],
      place: 'table',
      answer: '表に翻訳の行を足し、作業の一覧にも12か国語と書きました。',
    },
    {
      ask: '在庫がないときは、予約できるようにしたい。',
      saves: [[['D[お知らせ]\n  C --> E[発送]', 'D[予約]\n  D -->|入荷| C\n  C --> E[発送]']]],
      place: 'h2:nth-of-type(2)',
      answer: '図に、予約して入荷を待つ流れを足しました。',
    },
  ],
}

/** Asked for in the address, or else as the browser says. */
const asked = new URLSearchParams(window.location.search).get('lang') ?? navigator.language
export const language = asked.startsWith('ja') ? 'ja' : 'en'
export const script: Script = { en, ja }[language]
