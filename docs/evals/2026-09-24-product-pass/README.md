# Passada de produto: QA, design e produto

Data: 24/09/2026 · Versão: 0.4.0 · Base: `93b6138` · Chrome controlado pelo
browser-harness em `http://localhost:3100/`.

Objetivo: descobrir o que separa o Underhood de hoje de um produto acabado.
Cada passagem do fluxo foi percorrida três vezes, com três perguntas: funciona
(QA), está bem feito (design), e é a coisa certa (produto). Nenhuma correção
foi aplicada.

Cobertura: os 18 exemplos JS·TS e os 7 React, de ponta a ponta, em 1440×900;
toda interação da interface (transporte, breakpoints, Predict, `prompt()`,
Replay, Focus path, timeline, Explain, Share, ferramentas do canvas, arrastar
cards, editor com erro de sintaxe, recurso não suportado, erro de execução,
ajuda, atalhos); e as vistas 2560×937, 1366×768, 1280×720, 1024×768, 768×1024
e 390×844. Erros de console, textos truncados e transbordos foram coletados
por script a cada exemplo. Não houve teste em aparelho físico nem em Safari.

A auditoria do sistema visual (tokens, cor, tipografia, alturas) feita no
mesmo dia está resumida na última seção, para o relatório ficar completo.

## Estado das correções (primeira leva, mesmo dia)

| ID | Estado | O que mudou |
| --- | --- | --- |
| C1 | Corrigido | Com Follow desligado, a câmera só se move quando a origem ou o destino do passo está fora da vista (`engagedOutOfView`, 6 testes). Em 60 passos de State & a click, nenhum card envolvido ficou cortado |
| C3 | Por design | Os 55% duram só o voo; na entrega a câmera volta a 100% (medido: 55% → 84% → 100% em 2 s) |
| C4 | Corrigido | O cartucho ocupa a largura do valor; a barra compacta mostra lugares, não "From/To"; o que cabe depende da largura do próprio dock (container queries), não da janela. Nada vaza de 390 a 1920 px |
| C5 | Corrigido | Rótulos do header não quebram; "Explore an example" só para leitor de tela; "MVP 0.4" foi para o rodapé da ajuda; badge JS/JSX removido; todos os controles do header com 32 px |
| C6 | Não é bug | Com mouse o anel não aparece; ele vinha dos testes por teclado, onde é correto. O problema real era outro: o Predict abria com foco em "true", e Enter respondia pelo aluno. Agora o foco vai para a pergunta |
| C7 | Corrigido | Atribuição do React Flow escondida (`proOptions.hideAttribution`) |
| C9 | Corrigido | O slider de execuções longas é desenhado como as marcas: trilho de 10 px, parte tocada preenchida, passo atual como barra na cor do passo |
| C10 | Corrigido | "Unexpected token, at column 5." no lugar de "Unexpected token (2:4)" (1 teste) |
| C11 | Corrigido | O Console escreve `L4`, como o Steps |
| C12 | Parcial | A página ganhou um `h1` (visualmente oculto); o caminho de Tab até os cards continua longo |
| C13 | Corrigido | O cabeçalho do passo mostra a linha ("Line 6") em vez de repetir o contador |
| C14 | Corrigido | "Your turn, in the Browser" e "Click or type in the Browser card" |
| C16 | Corrigido | Breakpoint marcado é uma etiqueta rosa atrás do número; o número tem hover |
| — | Corrigido | Predict com 34 px entre controles de 32 |

C7 mudou depois: esconder o crédito do React Flow é permitido pela licença,
mas os autores pedem que só assinantes do Pro façam isso. Ele voltou, abaixo
dos cards. C8 foi decidido como inglês: os exemplos foram traduzidos.

## Sistema visual (segunda leva)

| Antes | Depois |
| --- | --- |
| 360 cores literais, 97 cinzas de texto, duas famílias de matiz | 13 neutros e 5 tons em tokens, com variantes -soft e -muted; 39 literais restantes são a própria definição dos tokens, sombras, a marca e a página simulada |
| Três cores de ação (violeta, azul, ciano) | Violeta |
| 16 tamanhos de texto, 10 raios, controles de 27 a 36 px | 6 tamanhos, 5 raios, 2 alturas (32 e 28) |
| 81 declarações sempre sobrescritas, regras de elementos que não existem mais | Removidas, verificado pixel a pixel em 22 estados |

Método de verificação: 22 estados capturados com movimento reduzido num
Chromium headless (a janela do Chrome minimizada parava a renderização e
fazia as capturas mentirem), comparados pixel a pixel antes e depois de
cada etapa.

## Terceira leva

| ID | Estado | O que mudou |
| --- | --- | --- |
| C2 | Corrigido | Next line (botão ao lado do Step, ou Shift + →) roda o resto de uma linha, com as funções que ela chama, e para antes num breakpoint dentro delas (5 testes). Template strings caiu de 873 passos para 81; cada exemplo se percorre em 2 a 26 linhas |
| C12 | Corrigido | O primeiro Tab mostra "Skip to the cards" e leva o foco ao card de código |
| Editor | Corrigido | O campo é transparente sobre as mesmas linhas destacadas e numeradas da vista: entrar em edição não move nada (medido: a linha 1 fica em 89, 259 nos dois modos) |
| C10 | Refinado | Mensagens do parser que já terminavam em ponto saíam com ponto e vírgula juntos |

Nada em aberto desta passada.

## Resultado em uma linha

Não há bug que bloqueie a tarefa principal: todos os 25 exemplos correm até
o fim sem erro de console além do `ResizeObserver` conhecido, e cada controle
faz o que diz. O que falta é acabamento: consistência (quatro pretos, três
cores de ação, três formatos para "linha 4"), alguns detalhes que denunciam
protótipo (MVP no header, "React Flow" no canto, anel de foco em dialog), e
três decisões de produto em aberto (idioma, comprimento dos exemplos, e a
câmera que deixa o card ativo fora da tela).

## Prioridades

P1: atrapalha aprender no fluxo principal. P2: fidelidade, consistência ou
operação. P3: acabamento e ideias.

| ID | Prio | Passagem | Achado |
| --- | --- | --- | --- |
| C1 | P1 | Transporte | Com Focus path ligado e Follow desligado (padrão), o card de destino pode ficar inteiro fora da tela: o aluno vê tudo escurecer e nada acontecer |
| C2 | P1 | Exemplos | Template strings tem 873 passos; Lists & keys 229; Effects 157; Break & continue 91. Não há "próxima linha" |
| C3 | P2 | Tablet | Em 768×1024 a transferência enquadra origem e destino a 55%: código com ~7 px |
| C4 | P2 | Dock | O cartucho From → To trunca valor e rótulo (`sa… → …`, `obj… → …`, rótulo `prompt` com 9 px de largura) |
| C5 | P2 | Header | Em 1024 px, "Explore an example", "How it works" e "MVP 0.4" quebram em duas linhas |
| C6 | P2 | Dialogs | Abrir qualquer dialog ou fechar o menu de exemplos deixa um anel de foco violeta no botão: parece destaque, é foco programático |
| C7 | P2 | Canvas | "React Flow" no canto sobrepõe o conteúdo do card (Console em 1440, rodapé do código em 390) |
| C8 | P2 | Idioma | Interface em inglês, exemplos em português (`Digite o valor inicial`, `Olá`, `Cliques`, `depositar`) |
| C9 | P2 | Timeline | Com muitos passos a barra vira um `<input type=range>` nativo e a legenda de cores fica ao lado sem nada para colorir |
| C10 | P3 | Erros | Mensagem do parser sai crua: `Unexpected token (1:14)` sob o título "Line 1" |
| C11 | P3 | Referências | Três formatos para a mesma linha: `L4` no Steps, `:4` no Console, `Line 5` no dock e `line 1` no Explain |
| C12 | P3 | Teclado | 31 Tabs até alcançar o primeiro card; a página não tem `h1` |
| C13 | P3 | HUD | "Step 08" no rodapé repete "08 / 19" da barra de cima |
| C14 | P3 | React | Estado "Waiting for your click" com um `<input>` de texto esperando digitação |
| C15 | P3 | Console | "ResizeObserver loop completed" em 7 dos 25 exemplos (conhecido, inofensivo) |
| C16 | P2 | Breakpoints | Um breakpoint marcado não tem marcador visual: o número recebe `aria-pressed`, mas nenhum CSS o estiliza |

## As passagens

### 1. Primeira tela (1440×900)

![Primeira tela](assets/01-home-1440.png)

- **QA.** Abre em "Code" a 100%; Expression lab e Console aparecem cortados
  pela borda direita, só com a primeira letra do título ("E", "C"). Nenhum
  erro de console. Carrega sem flash de layout.
- **Design.** A composição funciona: código à esquerda, memória e heap ao
  centro, resultado à direita, explicação embaixo. Mas a primeira linha tem
  quatro alturas de controle (mode switch 27 px, menu 36, nav 34, versão 29),
  e "Explore an example" é um rótulo solto antes de um menu que já se
  explica. O badge amarelo "JS" ao lado do logo repete o mode switch.
- **Produto.** O convite ("Start here · Let's look under the hood · Press
  Step…") está certo, mas só no rodapé, longe do botão. O card cortado na
  borda transmite "tem mais para o lado" sem dizer como chegar lá. "MVP 0.4"
  no header é um aviso de obra. Sugestão: tirar a versão para o help, e na
  primeira visita fazer o Step pulsar uma vez ou mostrar três coach marks.

### 2. Transporte: Step, Play, Previous, Replay, velocidade

![Passo 8](assets/02-step-1440.png)
![Pacote em voo a 0,25×](assets/18-packet-025x.png)

- **QA.** Step, Previous e Play funcionam; Play chega ao fim e vira
  "Replay"; `R` dentro de um dialog não reinicia mais (F2 da avaliação
  anterior está corrigido). A 0,25× o cartucho `a 2` percorre o trilho e a
  Expression lab espera com `···`. **C4:** em 1440 o cartucho do dock mostra
  `sa… → …`; o rótulo `prompt` mede 9 px para um texto de 40; em 768 até
  `Line 5` trunca.
- **Design.** Predict tem 34 px entre vizinhos de 32 (1 px vazando em cima e
  embaixo). O dock e os controles disputam a mesma linha; a partir de 1024 o
  dock desce para uma segunda linha e a barra passa de 53 para 116 px.
- **Produto.** Após um clique no Browser card o app entra em "Running"
  sozinho (observado em State & a click e Checkbox & disabled): coerente com
  o `prompt()`, mas quem clicou não pediu Play. **C2:** a granularidade é
  "um evento", e não há "próxima linha". Em Template strings, `while (i <=
  100)` com passo 2 dá 873 eventos; Lists & keys, 229. O "Run to next
  breakpoint" cobre parte disso, mas exige marcar uma linha antes.

### 3. Focus path e câmera

![State & a click: destino fora da tela](assets/15-react-click-offscreen.png)
![Lists & keys: origem cortada, destino invisível](assets/16-react-lists-offscreen.png)

- **QA.** **C1.** Focus path escurece o que não participa do passo, mas
  Follow the value vem desligado. Em State & a click (passo 26) o Heap de
  destino está cortado na borda direita; em Lists & keys (passo 120) a origem
  está cortada e a Expression lab de destino está fora da tela. O aluno vê a
  tela escurecer e o rótulo "Destination" pela metade.
- **Design.** Os rótulos "Origin" / "Destination" / "Origin & destination"
  flutuando sobre o card são bons; a moldura de 2 px em `currentColor` e o
  brilho funcionam.
- **Produto.** Ou Follow vem ligado por padrão (a câmera garante que origem e
  destino estão à vista), ou Focus path vem desligado. Os dois juntos, como
  hoje, escondem a ação. O Follow desligado só faz sentido para quem
  arrastou os cards de propósito.

### 4. Breakpoints, timeline, Explain

![Explain: por que i é 0](assets/25-explain.png)

- **QA.** Clicar no número da linha marca o breakpoint; Play para em "Enter
  iteration 1" (05/33) e "Run to next breakpoint" salta para 14/33. Clicar na
  marca 5 da timeline vai ao passo 5. Clicar em um valor abre "Why is `i`
  `0`?" com os passos que o produziram; clicar em um passo vai até ele.
- **Design.** **C16:** o breakpoint é invisível. O número da linha vira um
  botão com `aria-pressed="true"` (`CodePanel.tsx:265`), mas nenhum dos 17
  CSS estiliza esse estado; quem clica não vê nada mudar até dar Play. Um
  ponto rosa no gutter, como em qualquer editor, resolve. **C9:** acima de
  ~60 passos a timeline vira `<input type=range>` com `accent-color`: o thumb
  é o do navegador, e a legenda "Store / Read & evaluate / Update & return /
  Output" continua ao lado, sem marcas para colorir.
- **Produto.** Explain é a melhor ideia escondida do app: só aparece para
  quem descobre que um chip é clicável (`cursor: help`). Merece um ícone ou
  uma dica no primeiro valor guardado.

### 5. Predict

![Predict](assets/06-predict.png)

- **QA.** Funciona: "What will `i < 3` be?" com dois botões, placar no
  botão Predict. **C6:** "true" abre com anel de foco violeta de 2 px + 4 px
  de offset, como se estivesse selecionado.
- **Design.** O dialog sentado embaixo, deixando memória e código legíveis,
  é a decisão certa. O âmbar do Predict é uma terceira cor de ação.
- **Produto.** Bom como está. Ideia do roadmap (Trace table como Predict de
  linha) encaixa aqui.

### 6. `prompt()` e Program input

![Dialog](assets/07-prompt.png)
![Look around first](assets/08-prompt-postponed.png)

- **QA.** O dialog aparece no passo 1; "Look around first" fecha e o card
  Program input aceita a resposta; Send retoma; o exemplo termina em 19/19.
- **Design.** O dialog é o mais bem acabado do app. Mas "Continue" é azul,
  "Send" no card é ciano (`#83bfd1`, fora dos tokens), Play é violeta: três
  cores de ação. O card Program input inteiro usa uma paleta teal própria.
- **Produto.** Dois lugares para responder (dialog e card) é deliberado e
  útil. **C8** aparece aqui com força: "Digite o valor inicial:" dentro de
  uma interface em inglês.

### 7. Editor, erro de sintaxe, não suportado, erro de execução

![Editor](assets/04-editor.png)
![Erro de sintaxe](assets/10-syntax-error.png)
![Erro de execução](assets/11-runtime-error.png)

- **QA.** Apply (Ctrl+Enter) funciona; erro de sintaxe bloqueia com banner
  e "Edit code"; generator é recusado por nome ("This syntax is not
  supported by the visualizer yet: generators."); `o.nome` em `null` para
  no passo 4 com "Cannot read properties of null (reading 'nome')", a
  timeline pinta o último passo de rosa e a Expression lab mostra "Program
  error". **C10:** a mensagem do parser sai crua, `Unexpected token (1:14)`,
  sob um título que já diz "Line 1".
- **Design.** Sair do código com cores e gutter para um `<textarea>` cru é o
  salto visual mais visível do app. Um `<pre>` destacado sob o textarea
  transparente mantém a aparência enquanto se edita. O banner rosa é bom.
- **Produto.** O estado de erro de execução é didático (o programa "desiste
  nesta linha"). Vale mostrar a mensagem no idioma da interface e apontar a
  coluna no código, não no texto.

### 8. Cards, um a um

![Closures no fim](assets/14-closures-end.png)
![map/filter com callback](assets/13-map-filter-callback.png)

- **QA.** Memory cresce e o card abaixo desce; Heap desenha flechas de cada
  referência; Call stack mostra "Frame reserved…" enquanto o callback é
  chamado; Console guarda a linha de origem. Nenhum transbordo.
- **Design.** O slot direito do cabeçalho muda de natureza por card: badge
  de contagem (Memory `4`), texto mudo (Expression lab "Live evaluation"),
  pill (Browser "localhost", "waiting for a click"). Dentro do card há três
  superfícies aninhadas (card → escopo → linha), cada uma com borda e fundo.
  **C11:** o Console escreve a linha como `:4`, o Steps como `L4`, o dock
  como `Line 5`. A grade fica serrilhada: a linha de cima termina em 532
  (Memory), 598 (Heap) e 780 (Code) e a de baixo começa fixa em 661.
- **Produto.** Os textos vazios ("Arrays and objects live here. Variables
  only hold the way to them.") são o melhor copy do app e ensinam sozinhos.
  A nota de rodapé de cada card ("A name stays put. Its value can change.")
  idem.

### 9. Ferramentas do canvas, Steps, Trace table

![Todos os cards a 69%](assets/19-all-cards-69.png)
![Atribuição sobre o Console](assets/09-attribution-overlap.png)

- **QA.** Zoom −/+, Fit all (84%), Show card, menu "…" (Focus active cards,
  Steps card, Trace table, Follow the value, Reset positions) e arrastar pelo
  título funcionam; Reset devolve as posições. Clicar numa linha do Trace
  table vai ao passo (07/14). Com Steps e Trace table abertos, Fit all cai a
  69% (código a ~9 px). **C7:** "React Flow" sobrepõe "Quiet, for now" do
  Console.
- **Design.** "Overview" no menu Show card e o botão "Fit all cards" fazem a
  mesma coisa. A pílula de ferramentas (27 px) tem sua própria escala,
  diferente dos 32 px da barra de cima.
- **Produto.** Steps e Trace table à esquerda do código formam uma coluna de
  "narrativa" que faz sentido; poderiam ser uma aba única com dois modos, e
  liberar espaço.

### 10. React

![Input controlado](assets/17-react-input.png)

- **QA.** Os 7 exemplos rodam; clique e digitação no Browser card são
  gravados; input controlado mostra "ab" no DOM, no `useState #1` e na
  memória. **C14:** com um `<input>` esperando, o status diz "Waiting for
  your click" e o passo diz "Click something in the Browser card".
- **Design.** O Browser card claro dentro do app escuro é a metáfora certa.
  O Components card com `useState #1 "ab"` é legível. Os exemplos mais longos
  (Effects, Lists & keys) empilham quatro escopos no Memory e o card passa a
  rolar por dentro: correto, mas o Explain e as flechas ficam escondidos.
- **Produto.** **C2** pesa mais aqui: 229 passos para uma lista de três
  nomes. Uma granularidade "por render" ou "por linha" faria o React
  aproveitável em aula.

### 11. Ajuda, atalhos, Share

- **QA.** Help rola e termina em "What it understands" (lista completa).
  Atalhos abre com `?`. Share copia e mostra "Link copied" por 2,4 s; o link
  reaberto carrega "Custom code" com o programa. `<title>` correto; favicon
  presente.
- **Design.** Os dois dialogs são os elementos mais consistentes do app.
  **C6** também aqui (× com anel de foco ao abrir).
- **Produto.** O favicon (`icon.svg`) é outro desenho que não o `⌘` do
  header. A marca precisa de um só símbolo. **C12:** sem `h1`, e 31 Tabs até
  o primeiro card.

### 12. Tamanhos de tela

![1366×768](assets/20-1366x768.png)
![1024×768](assets/21-1024x768.png)
![768×1024](assets/22-768x1024.png)
![390 inicial](assets/23-390-home.png)
![390 após um passo](assets/24-390-step.png)

| Tela | Canvas | Escala inicial | Observação |
| --- | --- | --- | --- |
| 1366×768 | 541 px | 100% | Linha de baixo dos cards cortada; usável |
| 1280×720 | 493 px | 100% | Idem; Fit cai a 94% |
| 1024×768 | 478 px | 100% | **C5:** header quebra três rótulos em duas linhas; barra de cima vai a 116 px |
| 768×1024 | 749 px | 100% | **C3:** a primeira transferência enquadra origem e destino a 55%; código a ~7 px |
| 390×844 | 601 px | 100% | Um card por vez, bem resolvido; "React Flow" sobre o rodapé do código; resumo do passo recolhido embaixo |

A tela de 390 está melhor do que a avaliação de 19/09 registrou: o código
abre legível e o Heap ocupa a tela inteira no passo. O problema migrou para o
tablet (C3), onde a composição ampla continua sendo escolhida.

## Sistema visual (auditoria do mesmo dia)

Origem da falta de acabamento, verificada no CSS e por medida no navegador:

1. `:root` define 12 tokens; o CSS usa **360 cores hex distintas**.
   `var(--border)` aparece 7 vezes contra ~15 cinzas de borda literais.
2. Os 17 arquivos são camadas de história: `main { padding-top }` é
   declarado 6 vezes (32 → 38 → 25 → 21 → 18 → 14); `.app-header` tem quatro
   alturas; `.panel-heading h2` é 11 px e depois 12.
3. Sem escala: 121 declarações de `11px`; raios 1/2/3/4/5/6/8/10/14; ícones
   lucide em 15 tamanhos.
4. Duas famílias de cinza: neutra-violeta (`#101115`, `#18191f`) e
   azul-ardósia (`#10151c` canvas, `#181b23` HUD, `#182030` heap). Header,
   HUD, canvas e card são quatro pretos de matiz diferente.
5. Três cores de ação: violeta (Play), azul (`prompt()`), ciano (Program
   input); âmbar no Predict.
6. Sintaxe do código é uma segunda paleta quase igual aos tons
   (`#b6a0ee` vs `#a596fa`, `#e9bb82` vs `#edbd7a`, `#a0ccaa` vs `#78d4b0`).
7. Contraste abaixo de 4,5:1 em texto de 11 px: `timeline-hint` 3,27,
   `syntax-comment` 3,72, valores gastos do Trace table 3,73, `panel-note`
   3,99, `heading-muted` 4,31.
8. Alturas de controle na mesma linha: 27 / 29 / 32 / 34 / 36.

O que fica como está: os cinco tons semânticos e seu uso em timeline, chips e
cards; Inter + JetBrains Mono com `cv11`, `ss03`, `tabular-nums` e ligaduras
desligadas no código; os empty states; os dialogs; o HUD inferior.

## Ordem sugerida

1. Tokens e escala, reescrevendo os CSS sem as camadas (itens 1–8 acima).
2. Câmera e comprimento: C1 (Follow por padrão), C2 (passo por linha ou
   exemplos mais curtos), C3.
3. Acabamento: C4–C7, C9–C14, versão fora do header, editor com destaque.
4. Decisão de produto: C8 (um idioma, ou i18n com os exemplos traduzidos).
