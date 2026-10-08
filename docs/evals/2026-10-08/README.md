# Eval do Underhood — 08/10/2026

Base: `0acf3a5` (`main`, inicialmente limpa) · Produto: `0.4.0` · Node: `24.15.0` · Next: `16.3.5` · React: `19.3.0`.

O Underhood tem uma base útil para ensino: o interpretador produz eventos com origem dos valores e snapshots independentes; a interface transforma esses eventos em memória, heap, pilha, cálculos e página React. Os exemplos e a maior parte das verificações funcionam. A próxima prioridade é corrigir a precisão das operações já oferecidas e uma queda da timeline. Há seis grupos de falhas de comportamento confirmados, além da regressão de custo da Trace table.

Esta entrega contém avaliação, corpus, reproduções e evidências. O código da aplicação foi avaliado na base acima. O backlog e a retomada continuam no mise (`apps/underhood`).

## O que o projeto faz e como funciona

É um laboratório didático local para seguir a execução de JS, de um subconjunto de TS e de um modelo explícito de React. O aluno escolhe ou edita código, avança por evento ou linha, prevê resultados, fornece entradas e volta a estados anteriores. No modo React, também interage com uma página simulada e vê o motivo dos renders e as alterações do commit no DOM.

Não há API de aplicação, autenticação ou banco. A página principal é prerenderizada pelo Next; o trabalho interativo ocorre no cliente. Programas compartilhados viajam em fragmentos `#code=` e `#react=`. O motor recebe o texto como AST e não executa esse texto no runtime do navegador.

| Área                 | Arquivo principal                                         | Responsabilidade                                                    |
| -------------------- | --------------------------------------------------------- | ------------------------------------------------------------------- |
| Parsing              | `src/parser/parseCode.ts`                                 | Babel, validação explícita de sintaxe e limites de fonte/AST        |
| Execução             | `src/interpreter/interpreter.ts`                          | Ambientes, heap, chamadas, classes, promessas, event loop e React   |
| Operações primitivas | `src/interpreter/primitives.ts`                           | Métodos e conversões enumerados de texto e números                  |
| Contrato do trace    | `src/trace/events.ts`                                     | Eventos discriminados, valores, origens e snapshots                 |
| Sessão               | `src/hooks/useExecutionSession.ts`                        | Cursor, entradas e interações gravadas, playback, atalhos e Predict |
| Animação             | `src/animation/`                                          | Relógio compartilhado, geometria, caminhos e enquadramento          |
| Interface            | `src/App.tsx`, `src/visualization/ExecutionCanvas.tsx`    | HUD, editor, cards e canvas React Flow                              |
| Visualização React   | `BrowserPanel.tsx`, `ComponentsPanel.tsx`, `DomPanel.tsx` | Página, hooks/renders e marcas do commit                            |

As escolhas centrais fazem sentido: voltar seleciona um snapshot; fornecer uma entrada reinterpreta o programa com o histórico gravado; animação e layout consomem eventos sem determinar a semântica. O React é uma simulação sem concorrência e sem o render duplicado de StrictMode. Os testes existentes incluem comparações com React real, coleta de temporários e limites de execução.

O principal ponto de manutenção é a concentração de responsabilidades: `interpreter.ts` tem 6.306 linhas, incluindo JS, scheduler e React; `ExecutionCanvas.tsx`, 843; `App.tsx`, 683. Alterações no motor merecem testes diferenciais, pois uma implementação aparentemente pequena pode modificar uma regra comum a várias operações.

## Verificações executadas

| Verificação                               | Resultado                                                           | Evidência                                                                            |
| ----------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `npm test`                                | **614/615 passam**; 49/50 arquivos                                  | [Primeira execução](evidence/test.log), [segunda execução](evidence/test-repeat.log) |
| Trace table isolada                       | **23/24 passam**; a mesma falha de tempo                            | [Log](evidence/trace-table-isolated.log)                                             |
| `npm run typecheck`                       | Passa, incluindo o avaliador acrescentado                           | [Log](evidence/eval-typecheck.log)                                                   |
| `npm run lint`                            | 0 erros; 1 aviso de `logs` não usado em `tests/react-r9.test.ts:21` | [Log](evidence/lint.log)                                                             |
| `npm run build`                           | Passa; `/`, `/_not-found` e `/icon.svg` estáticos                   | [Log](evidence/build.log)                                                            |
| 29 exemplos incluídos                     | 18 JS/TS e 11 React geram trace sem erro                            | [Resultados](results.json), campo `examples`                                         |
| Eval diferencial e reprodução da timeline | 3 verificações concluem; 1 teste reproduz a queda da timeline       | [Log](evidence/corpus.log)                                                           |

A suíte original permanece com uma falha. O corpus guarda divergências como resultados; os três testes concluídos do avaliador indicam que a medição foi executada, não que todos os programas concordaram com o runtime de referência.

## Corpus reproduzível

[`corpus.json`](corpus.json) contém 93 programas JS/TS e 33 cenários React. A comparação usa Node para os programas JS/TS e React real em jsdom para as páginas, logs e interações. Apenas fixtures fixas deste arquivo são executadas no runtime de referência. O Underhood usa sua entrada normal `interpret()`.

| Modo  | Igual à referência | Divergência | Recusa explícita | Erro de execução | Total |
| ----- | -----------------: | ----------: | ---------------: | ---------------: | ----: |
| JS/TS |                 61 |          12 |               18 |                2 |    93 |
| React |                 27 |           1 |                3 |                2 |    33 |

Em JS/TS, 20 casos foram incluídos para medir lacunas conhecidas: 18 recusas e os erros de `bind` e `arguments`. As 12 divergências se agrupam em três causas: iteração de arrays (6), `finally` (4) e `split` (2).

Em React, quatro casos medem lacunas: os três eventos pendentes em `UH-1` e contexto (`UH-4`). O outro erro é `event.currentTarget`; a divergência é propagação de clique. Os 27 cenários concordantes abrangem estado, batching, inicialização lazy, efeitos/cleanup, atualização após timer/await, hooks customizados, estado de objeto, keys, memo, useMemo/useCallback, refs, reducer, inputs, checkbox, select, textarea, submit, style/spread e `React.useState`.

O corpus atual é um conjunto novo, escolhido para incluir casos comuns e bordas semânticas. As contagens de 24/09 (`98/120` JS e `17/32` React) vêm de outro corpus, cujo código não está no relatório antigo; as duas medições não têm denominadores comparáveis.

Para reproduzir, na raiz do projeto:

```sh
npx vitest run --config docs/evals/2026-10-08/vitest.eval.config.mjs
```

O comando regrava `results.json` e atualmente sai com código 1 porque o teste da timeline exige que a mudança de trace não cause erro. O benchmark também lê a versão de `traceTable.ts` anterior a `3fcfbe2` pelo Git; um checkout raso precisa ter esse commit e seu pai.

A comparação ignora controles de isolamento do preview (`id`, `data-*`, `readOnly` e o tipo forçado dos botões) e o texto de estado vazio; compara o tipo efetivo de inputs e seus valores. Esses controles protegem a interface do app e não fazem parte do programa simulado.

## Achados prioritários

### E1 · P1 · Tooltip de passo antigo derruba a página com um trace menor

**Onde:** `src/components/ExecutionTimeline.tsx:104`.

Depois de focar ou apontar para uma marca perto do fim, a timeline mantém `hovered`. Se o programa muda e passa a ter menos passos, ela lê `trace.steps[hovered].event`, embora esse passo não exista. A consequência observada na produção local foi a tela do Next “This page couldn’t load” e `TypeError: Cannot read properties of undefined (reading 'event')`.

**Reprodução no navegador:** executar `const n=Number(prompt("Number?")); console.log(n+1);`, responder `42`, clicar no último passo e abrir no mesmo documento o fragmento compartilhado de `console.log(1+2);` mantendo o ponteiro sobre a marca antiga. A queda foi confirmada independentemente por foco de teclado e troca do `trace` em um teste de `ExecutionTimeline`; veja `results.json`, campo `ui`.

**Próxima correção:** invalidar o hover quando o trace muda e garantir que o passo consultado existe. O teste precisa continuar cobrindo a redução do trace.

### E2 · P1 · `Promise.finally` altera valor, estado e argumentos

**Onde:** `src/interpreter/interpreter.ts:3221` e `scheduleReaction`, em `:2266`.

```js
Promise.resolve(2)
  .finally(() => 77)
  .then((x) => console.log(x));
// JS: 2 · Underhood: 77
Promise.reject("bad")
  .finally(() => 77)
  .then(
    (x) => console.log("ok", x),
    (e) => console.log("error", e),
  );
// JS: "error", "bad" · Underhood: "ok", 77
```

O motor modela `finally` como um `then` com a mesma função nos dois lados. Isso também entrega ao callback um argumento que ele não deveria receber. Quatro fixtures confirmam o problema, incluindo callback sem retorno. A semântica esperada preserva o resultado original quando o cleanup conclui normalmente. [Referência do `finally`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise/finally).

**Próxima correção:** uma reação específica de `finally`, sem argumentos, que aguarde o cleanup e preserve fulfillment/rejection; throws e rejeições do cleanup substituem o resultado. A reprodução também foi observada no navegador: [estado com valor incorreto](assets/05-finally-repro.png).

### E3 · P1 · Métodos iterativos visitam itens acrescentados pelo callback

**Onde:** `src/interpreter/interpreter.ts:3695` e `:3706`.

```js
const xs = [1, 2];
console.log(
  JSON.stringify(
    xs.map((x, i) => {
      if (i === 0) xs.push(3);
      return x;
    }),
  ),
);
// JS: "[1,2]" · Underhood: "[1,2,3]"
```

Os loops consultam `size()` em cada volta. O comprimento inicial deve delimitar os callbacks, enquanto o valor de cada posição continua sendo lido quando ela é visitada. Foram confirmadas divergências em `map`, `forEach`, `filter`, `reduce`, `some` e `every`; a alteração de uma posição já existente funciona. [Especificação de arrays](https://tc39.es/ecma262/multipage/indexed-collections.html#sec-array.prototype.map).

**Próxima correção:** capturar o comprimento inicial nos métodos iterativos, mantendo leituras e regras de posições removidas. Preservar o comportamento distinto de `for...of`, que corretamente visita os itens acrescentados no fixture de controle. A mesma implementação compartilhada atende `flatMap`, `find` e `findIndex`, que merecem regressões adicionais na correção.

### E4 · P2 · `split(separator, limit)` ignora o segundo argumento

**Onde:** `src/interpreter/primitives.ts:40`.

`"a,b,c".split(",", 2)` retorna três entradas; `"abc".split("", 0)` e `"abc".split(undefined, 0)` também retornam conteúdo. O modelo só desestrutura `by` e não usa `limit`. [Referência de `split`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/split).

**Próxima correção:** aplicar o limite e sua conversão, inclusive `0`, sem ultrapassar os limites de entradas do visualizador.

### E5 · P2 · Clique React não propaga aos ancestrais

**Onde:** `src/visualization/BrowserPanel.tsx:83` e `src/interpreter/interpreter.ts:2070`.

Num `div` que soma 1 e contém um botão que soma 2, clicar no botão deve terminar em 3. O Underhood termina em 2: o preview interrompe o evento e o motor chama apenas o listener do alvo, sem representar o caminho pelos ancestrais. A propagação é parte do comportamento esperado do React. [Documentação de eventos React](https://react.dev/learn/responding-to-events#event-propagation).

**Próxima correção:** modelar o caminho dos listeners e o batching do clique, incluindo `stopPropagation`. A diferença foi confirmada com React real e no Chrome: [página e DOM](assets/09-react-bubbling.png).

### E6 · P2 · `event.currentTarget` vira erro do programa

**Onde:** `src/interpreter/interpreter.ts:2100`.

`onClick={e => setS(e.currentTarget.id)}` funciona em React, mas para a execução do Underhood com erro de leitura de `undefined`. O evento simulado tem `type`, `target` parcial e `preventDefault`; não tem `currentTarget`. [Contrato do evento React](https://react.dev/reference/react-dom/components/common#react-event-object).

**Próxima correção:** representar `currentTarget` e os campos do nó aceitos pelo modelo, aproveitando as referências de DOM existentes; cobrir click, change e submit. Quando algum campo permanecer fora do escopo, a mensagem precisa identificá-lo como limitação.

### E7 · P2 · A tabela completa ficou mais cara e invalidou o teste de tempo

**Onde:** `src/trace/traceTable.ts:226` e `tests/trace-table.test.ts:206`.

O teste exige que construir a tabela seja mais rápido do que interpretar uma lista de 180 objetos. Falhou nas duas suítes completas e isolado. O commit `3fcfbe2` acrescentou o estado completo (`row.live`) a cada linha, depois da mudança anterior que procurava estabilizar essa medição.

No benchmark desta avaliação, com 5 aquecimentos e 20 medições intercaladas, as medianas foram:

| Operação                    | Mediana |
| --------------------------- | ------: |
| Interpretar o fixture       | 6,34 ms |
| Tabela atual                | 7,23 ms |
| Tabela anterior a `3fcfbe2` | 2,85 ms |

A tabela atual levou cerca de 2,54 vezes o tempo da versão anterior nesse fixture. O dado mostra custo adicional real; não demonstra lentidão perceptível em todos os programas. A exigência de ser mais rápida que outro algoritmo é dependente da máquina e mudou de sentido depois da nova funcionalidade.

**Próxima correção:** medir custo e alocação com muitos objetos; manter o estado completo que foi decidido para a tabela e reavaliar o teste de desempenho com um critério relacionado à responsividade e ao tamanho do trabalho.

## Verificação de produto no Chrome

Build de produção local em `http://localhost:3100/`, pelo browser-harness. A porta 3000 já servia outro projeto e foi preservada. Verificação visual com movimento reduzido em 1440×900, 390×844 e checagem de geometria em 1366×768.

Confirmado pela interface:

- Step altera memória; timeline alcança a saída `[1, 2, 3]` do exemplo inicial.
- Previous restaura o cursor e Reset limpa o estado.
- Next line avança a declaração em um programa de três linhas; breakpoint na linha 3 recebe o cursor em `04/06`.
- O editor aplica código inválido, mostra linha/coluna e desabilita playback: [erro de sintaxe](assets/04-syntax-error.png).
- `prompt("Number?")` recebe `42` e a conversão produz saída `43`, em `08/08`: [resultado](assets/06-prompt-complete.png).
- Predict pergunta o resultado de `1+2`, aceita `3` como certo e avança em “Watch it happen”.
- Share produz um fragmento com o programa exato; esses fragmentos abrem o modo correspondente.
- Um clique no contador React muda Browser para `1`, Components para `×2` e a linha de texto do DOM de `0` para `1`: [visão geral explícita](assets/08-react-counter.png).
- O clique que deveria propagar produz `2` e a timeline com hover antigo causa a queda descrita em E1.

[Desktop inicial](assets/01-desktop.png) e [celular inicial](assets/03-phone-fresh.png). No celular, o código abre a 100%, legível; nas três geometrias medidas, o documento ocupa exatamente o viewport sem rolagem da página. “Fit all” no cenário React testado enquadra tudo a 54%, útil como visão geral; a leitura depende de escolher o card. Essa inspeção não cobre acessibilidade completa, Safari/Firefox, aparelho físico ou a animação de transporte com movimento pleno.

## Documentação e retomada

O README ainda descreve apenas R1–R3, sete exemplos React e a recusa de `style`, embora refs, reducer, formulários, memo, useMemo/useCallback e DOM já estejam implementados e haja onze exemplos React. Também lista quinze exemplos JS onde há dezoito. A explicação de erros do motor chegando ao `catch` como texto ficou desatualizada após `5a4abf2`.

O TypeScript suportado é bastante estreito: annotations primitivas funcionam, mas `number[]`, aliases, interfaces e genéricos são recusados. Isso merece estar explícito na apresentação de JS · TS.

O plano `2026-09-24-react-renders` ainda aparece no snapshot do mise como `0/46` checkboxes marcados, enquanto os commits e os testes mostram a implementação de R10. Para saber o próximo trabalho, a nota e os cards do mise são a fonte atual.

Ordem sugerida: E1, E2 e E3; depois E4–E6, E7 e atualização do README. As lacunas já registradas permanecem relevantes: eventos React (`UH-1`), Map/Set (`UH-2`), classes (`UH-3`), contexto (`UH-4`), fetch simulado (`UH-5`), Predict React (`UH-6`) e Trace table/compartilhamento de interações (`UH-7`). A suíte e o corpus devem verificar novamente a precisão após as correções.

Para futuras operações de deploy, o contexto desta sessão informa CLI Vercel `60.0.0` desatualizada em relação a `63.1.0`; recomendo atualizar com `npm i -g vercel@latest` antes de usá-la.
