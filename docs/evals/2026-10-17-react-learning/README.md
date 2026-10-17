# Eval de aprendizado do modo React

Data: 17/10/2026 · Base: `0a674a4` (`main`) · Produto: `0.4.0` · Card: `UH-29`.

Pergunta: quem abre o modo React entende o que vê e sai sabendo React melhor? Os evals anteriores mediram se o React do Underhood **funciona** (27 de 33 cenários iguais ao React real em [08/10](../2026-10-08/README.md)). Este mede se ele **ensina**, para três leitores: o iniciante que sabe JS básico, o intermediário que usa hooks sem saber o porquê e o avançado que conhece o React por dentro.

**Resumo.** As frases centrais estão certas e chegam na hora certa: "setting state does not change the variable", "the state did not start over", "memo found the same props", e o escopo de cada render guardado em Memory ("Finished, still remembered"). Os três leitores disseram que isso não aparece em nenhum tutorial. O que atrapalha é outra coisa:

- **Ritmo:** 73% dos passos são mecânica de JavaScript. Entre o clique e o `setState` passam dez passos sobre o objeto do evento.
- **Erros clássicos:** aparecem na tela, mas a causa nunca é nomeada no momento em que acontece.
- **Afirmações erradas:** algumas um aluno desmente no DevTools, e uma delas os três leitores notaram (o efeito sem lista de dependências). Várias se corrigem só com texto.

Nenhuma correção foi aplicada ao produto.

## Método

1. **Percurso.** O Chrome dos agentes, controlado pelo browser-harness em `http://127.0.0.1:3117/` a 1440×900, percorreu os 12 exemplos React passo a passo, na ordem do seletor, e interagiu com a página como um aluno faria: cliques, digitação, checkbox, select e envio do formulário. Também percorreu seis programas com erros clássicos, que estão em [`programs/`](programs/). A cada passo foram guardados a linha, a explicação, os chips de mudança, o texto dos cards Components, DOM, Browser e Console, e uma captura (2.362 passos no total).
2. **Corte do texto.** O quanto de cada explicação cabe na tela foi medido na própria caixa do app, com a largura real de cada passo (de 492 a 636 px a 1440). A medida bate com as capturas, com diferença de poucos caracteres.
3. **Três revisores.** Cada um representava um leitor e recebeu só o percurso gravado e as capturas, sem acesso ao código. Os relatórios completos, em inglês, estão em [`reviews/`](reviews/).
4. **Conferência.** Cada achado dos revisores foi conferido no app ou nos registros. As afirmações sobre o React real foram testadas com React 19.3 em jsdom ([`react-facts.cjs`](react-facts.cjs); rodar com `node docs/evals/2026-10-17-react-learning/react-facts.cjs "$PWD"` na raiz).

**Limites:**

- Os três leitores são modelos fazendo o papel de alunos, não pessoas. Os achados deles valem como hipóteses bem fundamentadas, e só ficaram os que se confirmaram no app.
- As capturas usaram movimento reduzido, e cada interação de um exemplo foi feita uma vez. A conferência com animação normal foi pontual.
- Só a tela de 1440×900. Não houve teste em celular nem leitor de tela.

## Ritmo dos exemplos

Passos de "mecânica de JS": ler ou guardar variável, criar o objeto do evento, os props ou o array do `useState`, empilhar e desempilhar chamadas, calcular operador, entrar em `if`. Passos de React: os demais, ou seja, JSX virando elemento, render, hooks, `setState`, commit, efeitos e o "You clicked".

| Exemplo                        |    Passos | Mecânica de JS | Passos de React | React com o fim cortado na tela |
| ------------------------------ | --------: | -------------: | --------------: | ------------------------------: |
| First render                   |        32 |            63% |              12 |                               1 |
| State & a click (2 cliques)    |        95 |            71% |              28 |                               7 |
| Effects (2 cliques)            |       121 |            74% |              31 |                              11 |
| Lists & keys (clique + Rotate) |       267 |            76% |              64 |                              12 |
| A controlled input (2 teclas)  |        63 |            67% |              21 |                               4 |
| Checkbox & disabled            |       193 |            70% |              57 |                              10 |
| Refs (2 cliques)               |        62 |            71% |              18 |                               5 |
| useReducer (Add + Clear)       |       167 |            77% |              38 |                               6 |
| Forms (nome, plano, envio)     |       249 |            72% |              69 |                              11 |
| Why it rendered (3 cliques)    |       277 |            71% |              79 |                              28 |
| Map in state (2 cliques)       |       104 |            71% |              30 |                               8 |
| Props & lists                  |        76 |            76% |              18 |                               1 |
| **Total**                      | **1.706** |        **73%** |         **465** |                   **104 (22%)** |

## Prioridades

- **P1:** distorce ou esconde a ideia central de um exemplo para um dos leitores.
- **P2:** prejudica o aprendizado, a fidelidade ao React ou a leitura.
- **P3:** melhoria, ou detalhe que só o leitor avançado nota.

| ID  | P   | Achado                                                                                | Pesa mais para          | Evidência                                                |
| --- | --- | ------------------------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------- |
| L1  | P1  | Um clique passa por ~10 passos de mecânica antes do primeiro passo de React           | todos                   | percurso + [captura](assets/01-first-click-plumbing.png) |
| L2  | P1  | Os erros clássicos aparecem, mas a causa nunca é nomeada                              | intermediário           | 5 programas                                              |
| L3  | P1  | Efeito sem lista de dependências explicado pela regra das dependências                | todos                   | [captura](assets/02-effect-no-deps.png)                  |
| L4  | P2  | O commit afirma coisas que o React real contradiz                                     | avançado                | React 19 em jsdom                                        |
| L5  | P2  | Card DOM e texto mostram props como atributos HTML                                    | avançado, iniciante     | [captura](assets/06-boolean-as-text.png) + jsdom         |
| L6  | P2  | O efeito é invisível no render e numerado pelo hook                                   | intermediário           | percurso                                                 |
| L7  | P2  | No exemplo de `key`, a key não aparece e um texto diz o contrário da lição            | iniciante               | percurso + [captura](assets/03-index-key.png)            |
| L8  | P2  | A fila de updates não aparece; a função de update vira JS solto                       | intermediário           | percurso                                                 |
| L9  | P2  | A explicação é cortada em duas linhas, às vezes na parte que ensina                   | todos                   | medida + [captura](assets/04-map-fix-hidden.png)         |
| L10 | P2  | Depois de um clique, o commit destaca a linha errada                                  | todos                   | [captura](assets/05-commit-wrong-line.png)               |
| L11 | P2  | Valores aparecem como ids do heap no texto e no card Components                       | iniciante               | percurso                                                 |
| L12 | P2  | "Why is `n` 2?" para no array do `useState`                                           | intermediário           | [captura](assets/07-why-is-n-2.png)                      |
| L13 | P2  | O loop infinito não deixa dar Step e mostra a mensagem de outro erro                  | intermediário, avançado | [captura](assets/08-loop-blocked.png)                    |
| L14 | P2  | A ordem dos exemplos não é um caminho, e o vocabulário chega antes da definição       | iniciante               | seletor + ajuda                                          |
| L15 | P3  | Identidade de objetos instável onde o React a mantém, e "no new render" absoluto      | avançado                | percurso + jsdom                                         |
| L16 | P3  | `ref` e `preventDefault` narrados como escrita genérica                               | intermediário           | percurso                                                 |
| L17 | P3  | Textos errados ou estranhos                                                           | todos                   | percurso                                                 |
| L18 | P3  | Leitura na tela: linha fora da vista, chip no lugar do código, contorno fora do lugar | todos                   | capturas                                                 |

### L1 — O clique chega ao React dez passos depois

![Primeiro passo depois do clique: o heap com HTMLButtonElement](assets/01-first-click-plumbing.png)

No contador (`State & a click`), o passo 25 diz "You clicked `<button>`: run its onClick". Os passos 26 a 35 tratam de outras coisas:

- criar um `HTMLButtonElement` no heap (uma caixa de 6 campos);
- criar o objeto do evento (8 campos, com `stopPropagation` e `isPropagationStopped`);
- gravar `currentTarget`;
- empilhar a função anônima e criar o contexto dela;
- ler `setN`, ler `n`, ler `step` e somar.

Só no passo 36 aparece "Ask React for a new render". Depois do `setState`, mais 3 passos desfazem o evento, e o novo render repete a mecânica: props novos, array `[valor, setter]` desmontado de novo para cada hook. Em formulários, cada tecla custa uns 60 passos. A câmera também vai até o Heap, e o código e o Browser saem de vista. O tempo de React do aluno se perde em plumbing de JS.

Os três leitores citaram isso como motivo para fechar a aba. O iniciante se perde, o intermediário perde o momento que veio ver, e o avançado não passa do terceiro clique.

**Melhoria proposta:** um modo de passo "React" (ou um botão "Next React step") que pula a mecânica. Outra opção é dobrar a criação do evento e a desmontagem do array do hook num passo só ("React passes the event to your handler"), com o detalhe disponível para quem quiser.

**Aceite:** do clique ao "Ask React for a new render" em no máximo 3 Steps, e um render sem os passos `Create an array` / `Read #N[0]` / `Read #N[1]` para cada hook.

### L2 — Os erros clássicos aparecem, mas ninguém diz o nome deles

Os programas de [`programs/`](programs/) reproduzem os bugs que mais aparecem no dia a dia. O efeito de cada um está na tela; a causa, nunca:

| Programa         | O que a tela mostra                                                                                           | O que falta dizer                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `m1-double-set`  | Dois "Ask React for a new render of Counter, with 1" seguidos (passos 39 e 44), depois "0 → 1"                | "As duas chamadas leram o mesmo `n` deste render; as duas pedem 1"                                     |
| `m5-stale-timer` | O segundo timer lê `n = 0` depois que a página já mostra 1 (passo 63), e depois "already has this same value" | "Este timer foi criado no render em que `n` era 0" (closure velha) e a correção com `setN(n => n + 1)` |
| `m4-index-key`   | Depois do Rotate, a contagem de Ana fica com Caio ("Caio: 1")                                                 | "A key 0 continua sendo o mesmo Item, então o estado dele fica na posição"                             |
| `effect`         | O cleanup imprime "cleaning up 0" com a página em 1 (passo 63)                                                | "Este cleanup pertence ao render em que `n` era 0"                                                     |
| `mapstate`       | Depois de "Change in place" e "Copy, then change", a página pula de 0 para 2 (passo 100)                      | "A mudança in place era real, só não foi renderizada; a cópia a levou junto"                           |

O mutar estado (`m3-mutate`) é a exceção: "already has this same value: no new render… changed in place is still the same box". Esse é o modelo a seguir.

**Melhoria proposta:** quando o padrão for detectável (dois `setState` com o mesmo valor no mesmo handler, closure de um render anterior lendo estado, key igual ao índice com estado local, cleanup lendo valor antigo), uma frase que nomeie o problema no passo em que ele acontece.

### L3 — O efeito sem lista de dependências é explicado com a regra das dependências

![Efeito sem lista roda depois de clicar em other](assets/02-effect-no-deps.png)

Em `m2-effect-no-deps`, clicar em **other** faz o efeito rodar de novo (passo 120 de 127). O texto diz: "React waits until the page matches the description, then runs the effects whose dependencies changed (all of them, the first time)". Só que esse efeito não tem lista, e nada do que ele lê mudou. O aluno conclui que alguma dependência mudou. O card Components acerta ("useEffect #3 every render"); o texto do passo erra. No exemplo `Effects`, o texto é o mesmo e serve; o problema é usá-lo em todos os efeitos.

**Melhoria proposta:** três textos, um para cada caso: sem lista ("no dependency list, so it runs after every render"), lista vazia (só depois do primeiro render) e lista com valores (dizendo qual dependência mudou, de quanto para quanto).

### L4 — O commit afirma coisas que o React real contradiz

Conferido com React 19.3 ([`react-facts.cjs`](react-facts.cjs)):

1. **Quando o `ref` é ligado.** Em `Refs`, `field.current` recebe o `<input>` no passo 22, antes de "Commit: create `<input>`" (passo 23) e antes de o `<button>` existir (passo 24). No React, o ref é ligado depois de todas as mudanças do commit, quando os irmãos já estão na página (resultado do script: `button already in DOM: true`).
2. **A página montada nó a nó.** No primeiro render, o Browser mostra "Hello, Ana" sozinho antes de o `<p>` existir. No React, os nós do primeiro render são criados fora da página e inseridos de uma vez, e o navegador só pinta depois do commit. Desacelerar o commit é legítimo, desde que esteja sinalizado.
3. **"This text is the only thing it touches on the page"** aparece em cada mudança de um commit com várias: `Why it rendered`, passos 139 e 140 (dois textos diferentes, cada um "the only thing"), e `m4`, passos 263 a 265.
4. **O Rotate move o item errado.** Ao girar `[Ana, Bia, Caio]` para `[Caio, Ana, Bia]`, o app diz "Commit: move `<li>` to position 1" e move Caio. O React mantém Caio e move Ana e Bia (resultado do script: `appendChild <li "Ana">`, `appendChild <li "Bia">`). O app fez a edição mínima; o React segue o algoritmo `lastPlacedIndex`. É o detalhe que ensinaria algo até a um sênior.

**Melhoria proposta:** ligar o ref depois das mutações; dizer uma vez que o commit está "em câmera lenta" e que o navegador pinta só no fim; trocar "the only thing" por "only the changed nodes"; seguir o algoritmo de reconciliação do React nos moves.

### L5 — Props aparecem como atributos HTML

![Checkbox: disabled entre aspas](assets/06-boolean-as-text.png)

No exemplo cuja lição é "a checkbox sends a boolean, not its text value", o commit diz "set disabled to `"true"`" e "set checked to `"false"`", entre aspas (passos 135 e 136). O chip da barra mostra `commit "true"`. O card DOM mostra `<input … disabled="false">`, e em HTML a presença de `disabled` já desativa o campo. Também aparecem `<select value="pro">`, atributo que não existe, e `onclick` / `onchange` em todos os nós.

No React, `checked`, `disabled` e o `value` do select são propriedades: `disabled={false}` remove o atributo, e nenhum handler fica no nó, porque há um listener por tipo de evento na raiz (resultado do script: `checked attr: null`, `has disabled attr: false`, `select has value attr: false`, `onclick attr: null`).

**Melhoria proposta:** mostrar booleanos sem aspas, separar propriedade de atributo no card DOM e trocar `onclick` por uma marca que não pareça atributo HTML.

### L6 — O efeito é invisível no render

- A chamada de `useEffect` não tem passo. Durante o render aparecem só "Read n" e "Create an array `[0]`" (passos 14 e 15 de `Effects`). O `useMemo` ganha um passo com a comparação ("the dependencies are the same, so it keeps 2"); o `useEffect`, não. Por isso o aluno nunca vê "`[0]` → `[1]`: mudou, este efeito vai rodar depois do commit".
- O efeito é numerado pela posição do hook: "Run effect #2" num programa com um só efeito, e "#3" em `m2`.
- O cleanup que lê `n` antigo passa sem comentário (passo 63).
- Nenhum exemplo desmonta um componente, então o cleanup de saída e o ref voltando a `null` nunca aparecem, embora o texto do passo 59 os prometa ("or because the component is leaving the page").

**Melhoria proposta:** um passo "useEffect #k: React keeps this effect for after the commit; dependencies `[0]` → `[1]` changed"; numerar entre os efeitos; e um exemplo com `{show && <Child />}`.

### L7 — No exemplo de `key`, a key não aparece

![Index como key: a contagem de Ana fica com Caio](assets/03-index-key.png)

- O card Components mostra props e hooks de cada `<Item>`, mas não a key. No `m4`, "Caio: 1" está na tela, e nada liga a contagem à key `0`.
- Em `Lists & keys`, no passo em que Ana recebe de volta `times = 1` depois de mudar de lugar (passo 234), o texto visível é o genérico do `useState`: "React hands back what it kept, by the order of the useState calls". Para o iniciante, isso soa como "o estado segue a posição", o contrário da lição.
- O único passo de move diz "move `<li>` to position 1" sem dizer qual item.
- Em `m4`, a palavra "key" não aparece em nenhuma explicação.

**Melhoria proposta:** mostrar `key` no card Components; no render de um item que mudou de lugar, dizer "Item with key "Ana" keeps its state, wherever it is in the list"; nomear o item movido.

### L8 — A fila de updates não aparece

Em `m1`, o botão com updater (`setN(prev => prev + 1)` duas vezes) mostra "Ask React for a new render of Counter, with `ƒ anonymous(prev)`" (passos 78 e 81). No render, a aplicação dos updaters aparece como JS solto (`Call anonymous(1)`, `prev = 1`, `1 + 1`, `Call anonymous(2)`, passos 91 a 102), sem uma frase de React. É a resposta ao bug mais famoso do React, e passa como mecânica.

**Melhoria proposta:** mostrar no card Components a fila de cada hook ("queue: 1, 1" ou "queue: prev ⇒ prev + 1, prev ⇒ prev + 1") e narrar "React runs your updaters in order: 1 → 2 → 3".

### L9 — A explicação é cortada em duas linhas

![Map in state: a correção fica fora da tela](assets/04-map-fix-hidden.png)

A explicação tem duas linhas fixas (`-webkit-line-clamp: 2` em [`11-step.css`](../../../src/app/styles/11-step.css#L66)), e nesta largura não há como ler o resto. A 1440×900 a caixa tem de 492 a 636 px, conforme o que ocupa a coluna ao lado; a partir de 1920 px, ela para em 689 px. 22% dos passos de React perdem o fim; no geral é a última oração, mas às vezes é a que ensina:

- `m3` e `Map in state`: some "Make a new one instead", a correção.
- `State & a click`, passo 59: some "it still sees that render's values", a ideia de closure.
- `Why it rendered`: 28 de 79 passos cortados.

**Melhoria proposta:** deixar expandir a explicação, ou mostrar o texto inteiro ao passar o mouse; para as mais longas, encurtar a frase.

### L10 — Depois de um clique, o commit destaca a linha errada

![Commit do Count destacando a linha do Kept](assets/05-commit-wrong-line.png)

No primeiro render, cada commit destaca a linha certa. Depois de uma interação, não:

- `Why it rendered`, passo 139: "the text "0" becomes "1"" destaca a linha 24 (`<Kept …>`), quando deveria destacar a 19.
- `State & a click`: o commit destaca a linha 12 (`render(...)`), não a 6.
- `Checkbox`: "the text "J" becomes "Paused"" destaca a 15, não a 21.

O From → To mostra "Source code → commit "1"" a partir dessa linha. Confirmado com animação normal.

### L11 — Ids do heap no lugar de valores

- O texto diz "Ask React for a new render of App, with → #17" (o array da fila), "Dispatch → #8 to App's reducer" (a ação) e "useReducer #1: … it is → #13".
- O card Components escreve `useState #1 #17` e `useRef #2 #3`, usando o mesmo `#` para a posição do hook e para o id da caixa.

O aluno precisa ir ao Heap para ler o card de React.

**Melhoria proposta:** mostrar uma prévia curta do valor (`["Caio", "Ana", "Bia"]`, `{ type: "add" }`) e dar outra marca para a posição do hook.

### L12 — "Why is `n` 2?" para no array do `useState`

![Explicação do valor de n](assets/07-why-is-n-2.png)

Clicar em `n` depois do primeiro clique mostra só três passos: "Create an array in the heap: #6", "Read #6[0]: 2" e "Give n a place in memory". A cadeia não atravessa o React até o clique, o `0 + 2` e o `setN(2)`, que são a resposta de verdade.

**Melhoria proposta:** ligar o valor do hook ao `setState` que o pediu.

### L13 — O loop infinito não deixa dar Step

![Too many re-renders, sem Step](assets/08-loop-blocked.png)

`m2b-effect-loop` (`useEffect(() => setN(n + 1))`) grava 653 passos, mas mostra "Cannot visualize this program. Too many re-renders" e desativa o Step. O aluno não consegue ver o loop se formando, justo num dos erros mais comuns. A mensagem também é a do `setState` durante o render; para um efeito, o React diz "Maximum update depth exceeded".

**Melhoria proposta:** deixar percorrer os primeiros ciclos, até o limite, e usar a mensagem do React para cada caso.

### L14 — Ordem dos exemplos e vocabulário

- **Ordem:** `Props & lists` (props e `map`) é o último, mas `Lists & keys` (quarto) depende dele. `Effects` é o terceiro, e `Map in state` (mesma caixa ou caixa nova) vem depois de `useReducer`, `Forms` e `Why it rendered`, que já usam essa ideia. Ordem sugerida pelo leitor iniciante: First render → Props & lists → State & a click → A controlled input → Checkbox → Forms → Map in state → Lists & keys → Effects → Refs → useReducer → Why it rendered.
- **Vocabulário:** o card Components fala de "hooks" desde o passo 0; "props" aparece no quinto passo de `State & a click` sem definição; "dependencies" aparece no passo 21 de `Effects` sem ligação com `[n]`; `Object.is` nunca é explicado.
- **Ajuda:** a seção "React mode" da ajuda é um parágrafo único de 243 palavras, e a lista "Reading the screen" não cita os cards Components, Browser e DOM.

### L15 — Identidade instável e "no new render" absoluto (avançado)

- Um render causado pelo próprio estado cria props novos (`#5 props {step: 2}`), quando o React reaproveita os mesmos.
- O mesmo botão vira uma caixa nova a cada evento (`#3`, depois `#7`), e o card DOM troca o rótulo do nó.
- Funções aparecem como `ƒ anonymous(name)`, sem identidade, então não dá para ver "mesma função" contra "função nova", que é o ponto do `useCallback`. Nenhum exemplo mostra o `memo` falhando com uma arrow escrita no JSX.
- Em `m5`, o segundo `setN(1)` vem depois de outro update, e o React chama o componente de novo antes de desistir; o app diz "no new render" (resultado do script: `after a second setN(1)=3`). Em `m3` e no Map, a frase está certa.

### L16 — `ref` e `preventDefault` narrados como escrita genérica

- Em `Refs`, o momento em que o React põe o nó no ref aparece como "Set #2[current] to → #4. The box itself changes…".
- `clicks.current++` aparece como "Set #3[current] to 1", sem lembrar que nada renderiza.
- Em `Forms`, `e.preventDefault()` aparece como "Set #21[defaultPrevented] to true", sem dizer que por isso a página não recarrega.

### L17 — Textos errados ou estranhos

- `ƒ setState(valor)`: português na interface, em todos os exemplos.
- "Create a props in the heap… The methods are not in it: they live with the class": o texto de instância de classe usado para props e para elementos do DOM.
- "Make a new one instead: `[...items, next]`" no exemplo do Map. Espalhar um Map dá um array de pares; a correção certa é `new Map(votes)`.
- "Ask React for a new render of Counter, with `ƒ anonymous(prev)`": soa como se o estado novo fosse a função.

### L18 — Leitura na tela

- No passo do Map (captura do L9), a linha 5, que o passo explica, está fora da área visível do card de código.
- Em `m4` ([captura do L7](assets/03-index-key.png)), o texto da linha 19 foi trocado por um chip `→ #26`.
- Linhas longas são cortadas com barra de rolagem horizontal.
- Com movimento reduzido (`prefers-reduced-motion`), o contorno de chegada do card Browser aparece fora do lugar, atravessando a explicação. Com animação normal ele fica no lugar certo.
- O arquivo `App.jsx` tem o selo "JS".

## O que funciona

Isto deve ser mantido em qualquer correção:

- **Estado como foto de cada render.** "Setting state does not change the variable: this render's value stays what it is", junto com os escopos tracejados "Finished, still remembered" de cada render em Memory.
- **Hooks como lista.** "The function ran again from the top, but the state did not start over: React hands back what it kept, by the order of the useState calls."
- **Por que renderizou.** O card Components marca `mount`, `state`, `parent` e `skipped`; os textos de `Plain` ("React.memo(Plain) would skip this render") e de `Kept` ("memo found the same props").
- **Mutação.** "Already has this same value… an array or object changed in place is still the same box." É o melhor exemplo de erro explicado na hora.
- **Commit mínimo.** "The node stays; only this attribute differs", o card DOM marcando o que mudou e o move com `key` mantendo o nó.
- **Interação gravada.** O clique vira passos que Previous e Replay repetem.

## Para abrir o repositório

Ordem sugerida, da mais barata e mais grave para a mais cara:

1. **Só texto:**
   - L3: os três textos de efeito;
   - L5: booleanos sem aspas;
   - L13: a mensagem do loop;
   - L17: `valor`, props e o Map;
   - L4.3: "the only thing";
   - L7: o texto do `useState` em item que mudou de lugar;
   - L6: numerar entre os efeitos.
2. **Pequeno no modelo ou na tela:**
   - L10: a linha do commit;
   - L9: expandir a explicação;
   - L11: prévia de valores;
   - L14: a ordem dos exemplos;
   - L7: a key no Components;
   - L4.1: o ref depois das mutações.
3. **Pede desenho:**
   - L1: passo de React;
   - L2: nomear os erros no momento;
   - L8: a fila de updates;
   - L6: o passo do `useEffect` no render;
   - L12: atravessar o React no "Why is";
   - L4.4 e L15: reconciliação e identidade fiéis ao React.

L1 e L2 respondem à pergunta deste eval. Sem eles, o iniciante se perde e o intermediário não acha o "ah, é por isso".
