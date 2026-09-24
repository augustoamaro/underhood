# Cobertura: o que um curso de JS e de React pede

Data: 24/09/2026 · Base: `f7ddf15`.

Pergunta: o Underhood cobre o JavaScript e o React que um aluno escreve de
fato? Em vez de opinar, dois corpora de programas típicos (do básico ao
intermediário: o que aparece num curso, no MDN, em exercícios de lógica e em
entrevistas) passaram pelo interpretador. Cada programa foi classificado como
**roda**, **recusado** (o visualizador diz que ainda não sabe) ou **erro de
execução**, e as saídas foram comparadas com o JavaScript e o React reais.

## JavaScript: 86 de 120 rodam

O núcleo roda inteiro, e em casos que costumam pegar alunos a saída é igual à
do JS: `var` e `let` em closures, `sort()` lexicográfico, ordem das chaves de
um objeto, `finally` que sobrescreve `return`, microtarefa antes de timer,
ordem do `await`, coerções de `+` e `*`.

| Tema | Rodam | Recusados ou com erro |
| --- | --- | --- |
| Operadores | 9 / 13 | vírgula no `for`, bits, `isFinite`, `BigInt` |
| Controle de fluxo | 6 / 7 | labels |
| Texto | 11 / 16 | `replaceAll`, `charCodeAt` / `fromCharCode`, tagged template, regex (2) |
| Números | 4 / 5 | `toLocaleString` |
| Arrays | 18 / 21 | `flatMap`, `new Array(n)`, `.entries()` |
| Objetos | 8 / 12 | `hasOwnProperty`, `Object.freeze`, `structuredClone`, getter literal |
| Funções | 12 / 14 | `arguments`, `call` / `apply` / `bind` |
| Classes | 5 / 8 | `static`, getter / setter, `#privado` |
| Erros | 3 / 3 | |
| Coleções | 0 / 3 | `Map`, `Set`, `Date` |
| Assincronia | 7 / 9 | `setInterval`, `Promise.allSettled` |
| Exercícios clássicos | 8 / 8 | |
| Outros | 0 / 5 | `console.error`, `confirm`, `Symbol`, generators, `defineProperty` |

### Defeitos: ensinam um comportamento que não é o do JS

| ID | Defeito | Exemplo |
| --- | --- | --- |
| D1 | Erro lançado pelo motor chega ao `catch` como texto | `try { JSON.parse("x") } catch (e) { e.message }` dá `undefined`; `e instanceof TypeError` dá `false` |
| D2 | O `toString()` do aluno é ignorado | `` `${new P(1)}` ``, `String(p)` e `"" + p` dão `[object Object]` |
| D3 | O Console mostra aninhados como endereço | `console.log({ a: 1, b: [2] })` imprime `{a: 1, b: → #1}` |

### Lacunas, por frequência num curso

- **Alta e barata:** `console.error/warn/info` e `.then(console.log)`;
  `alert` e `confirm`; vírgula no `for (i, j)`; `new Array(n).fill`;
  `.entries()` no `for…of`; `flatMap`; `replaceAll`; `charCodeAt` e
  `fromCharCode` (cifra de César); `hasOwnProperty`; `isFinite`;
  `setInterval`.
- **Média, pede desenho:** `Map` e `Set` (cards no heap); em classes,
  `static`, getter/setter e `#privado`; `call` / `apply` / `bind`;
  `Promise.allSettled`; `Object.freeze`; regex como cálculo.
- **Baixa:** `Date`, labels, operadores de bits, `BigInt`, `Symbol`,
  generators, tagged templates, `defineProperty`.

## React: 15 de 32 funcionam

Funcionam: renderização condicional (`&&` e ternário), elevar o estado por
callback, lista de tarefas (adicionar com input, remover com `filter`),
estado de objeto com spread, update funcional, `children`, props com valor
padrão, fragmentos, `return null`, `map` aninhado com `key`, filtro derivado,
`import` e `createRoot`, checkbox.

### Defeito

| ID | Defeito | Exemplo |
| --- | --- | --- |
| D4 | `setState` vindo de código assíncrono não renderiza de novo | Num `setTimeout`, depois de um `await` ou num `.then`, o estado entra na fila e a página fica como estava. Direto no `useEffect` funciona. Quebra "carregar dados no `useEffect`" |

### Lacunas, em ordem

1. Hooks: `useRef`, `useReducer`, `useContext` (com `<Theme.Provider>`),
   `useMemo`, `useCallback`, e o `useState(() => valor)`, que hoje falha
   com "ƒ anonymous() is not valid as a React child".
2. Formulários: `<form onSubmit>` com `e.preventDefault()`, `<select>`,
   `<textarea>`.
3. JSX do dia a dia: `style={{…}}`, `{...props}`, `import React` com
   `React.useState`, eventos além de click e change (`onMouseEnter`,
   `onKeyDown`, `onBlur`).
4. Produto: Trace table no modo React; compartilhar os cliques gravados.

## Estado (mesmo dia)

| ID | Commit | O que mudou |
| --- | --- | --- |
| D1 | `5a4abf2` | Cada erro do motor diz sua classe (`ReferenceError`, `TypeError`, `RangeError`, `SyntaxError`), e o `catch` recebe uma instância, visível no heap. `e.name` vem da classe, como `Error.prototype.name` |
| D2 | `5361984` | Template, `String()` e `+` chamam o `toString` do objeto ou da classe, como uma chamada que se vê; um erro vira "TypeError: mensagem" |
| D3 | `0192bcf` | O Console mostra o conteúdo aninhado, até cinco níveis, com `[Circular]`; memória e heap seguem com um nível e a flecha |
| D4 | `63016f1` | Quando uma tarefa e suas microtarefas terminam, os componentes com estado pedido renderizam juntos, antes do próximo timer |

### Leva barata do JS (mesmo dia)

`25e025d` texto e números (`replaceAll`, `charCodeAt`, `fromCharCode`,
`isFinite`) · `3b4353a` arrays (`flatMap`, `entries`, `new Array(n).fill`) ·
`9e0dc4c` `hasOwnProperty` · `7d6758b` vírgula · `07cac19` `setInterval` ·
`78a1743` `console.error/warn/info` e `console.log` como valor · `488367e`
`alert` e `confirm`.

O mesmo corpus de JS passou de **86 para 98 de 120**. O que falta é a faixa
média e a baixa: `Map`, `Set`, `Date`; em classes, `static`, getter/setter e
`#privado`; `call` / `apply` / `bind` e `arguments`; regex; `Object.freeze`,
`structuredClone`, `defineProperty`; `Promise.allSettled`; labels, bits,
`BigInt`, `Symbol`, generators, tagged templates, `toLocaleString`.

Fora do escopo, visto no caminho: um teste de desempenho do Trace table
(`costs less than running the program`) comparava tempos e às vezes falhava
com a suíte inteira em paralelo. Corrigido em `66bd26c`: as duas medições se
alternam e enfrentam a mesma carga.

## Ordem proposta

1. Os quatro defeitos (D1 a D4).
2. A leva alta e barata do JS.
3. Hooks e formulários do React.
4. `Map` e `Set`, e o resto das classes.
