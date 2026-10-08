# Correções P1 — 08/10/2026

As três prioridades do [eval original](README.md) foram corrigidas: `UH-12`, `UH-13` e `UH-14`. Esta comparação usa o mesmo corpus de 126 casos, na versão `b325266`. O relatório e os resultados originais continuam preservados.

## Correções

| Card              | Resultado                                                                                                                                                                                                                           | Commit    |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `UH-12`           | O tooltip pertence aos passos do trace que o gerou e é invalidado quando eles mudam; a renderização consulta somente um passo existente. Trocas para traces menores, vazios e do mesmo tamanho deixam de reutilizar o hover antigo. | `21bdffe` |
| `UH-13`           | `finally` chama o cleanup sem argumentos, espera sua conclusão e preserva o valor ou a rejeição original. Throw/rejeição do cleanup substitui esse resultado.                                                                       | `aa587d2` |
| `UH-13` · revisão | Handlers enfileirados de `then`, `catch` e `finally` mantêm suas capturas como raízes da coleta até executar.                                                                                                                       | `b325266` |
| `UH-14`           | Os nove métodos com callback limitam as visitas ao comprimento inicial, lendo cada valor no momento da visita. Entradas removidas são puladas, exceto em `find`/`findIndex`, que as visitam como `undefined`.                       | `f46adf3` |

A reação de `finally` normaliza o resultado do cleanup em uma promessa, cria a continuação do resultado original e faz a promessa externa seguir essa continuação. Isso mantém a espera e a ordem relativa das microtarefas. [Algoritmo de `finally`](https://tc39.es/ecma262/multipage/control-abstraction-objects.html#sec-promise.prototype.finally).

O intervalo dos callbacks é capturado uma vez, mas os valores continuam vindo do heap durante a iteração. `for...of` mantém sua regra distinta e continua visitando itens acrescentados. [Algoritmo de `map`](https://tc39.es/ecma262/multipage/indexed-collections.html#sec-array.prototype.map).

## Validação

| Verificação                         | Resultado                                                                         | Evidência                                         |
| ----------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------- |
| Suíte original antes das alterações | 614/615; falha relativa de tempo da Trace table                                   | [Baseline](evidence/p1-priority/baseline.log)     |
| Suíte final                         | **666/667**, com **52 testes novos passando**; somente a mesma falha preexistente | [Log final](evidence/p1-priority/final-suite.log) |
| TypeScript                          | Passa                                                                             | [Log](evidence/p1-priority/typecheck.log)         |
| Lint                                | Passa, 0 erros e 1 aviso preexistente de `logs` em `tests/react-r9.test.ts:21`    | [Log](evidence/p1-priority/lint.log)              |
| Build de produção                   | Passa com Turbopack, sem dependências ou configuração novas                       | [Log](evidence/p1-priority/build.log)             |
| Avaliador                           | 4/4 verificações concluem, incluindo a reprodução da timeline                     | [Log](evidence/p1-priority/corpus.log)            |
| Exemplos incluídos                  | 29/29 geram trace sem erro                                                        | [Resultados finais](p1-results.json)              |

Os testes novos foram observados falhando antes de cada correção: [timeline](evidence/p1-priority/timeline-red.log), [finally](evidence/p1-priority/finally-red.log), [arrays](evidence/p1-priority/arrays-red.log) e [capturas enfileiradas](evidence/p1-priority/queued-captures-red.log). O teste de desempenho continua em `tests/trace-table.test.ts:232`, card `UH-18`; esta entrega não altera sua exigência relativa de tempo.

## Comparação do mesmo corpus

| Modo  | Concordância antes → depois | Divergências antes → depois | Recusas | Erros de execução | Total |
| ----- | --------------------------- | --------------------------- | ------- | ----------------- | ----- |
| JS/TS | **61 → 71**                 | **12 → 2**                  | 18      | 2                 | 93    |
| React | **27 → 27**                 | **1 → 1**                   | 3       | 2                 | 33    |

As seis divergências de callbacks de arrays e as quatro de `finally` desapareceram. Os dois casos JS ainda divergentes são de `split` (`UH-15`). Os resultados React restantes são os mesmos do eval original; os P2 de propagação e `currentTarget` continuam em `UH-16` e `UH-17`. Não apareceu nova divergência no corpus. [Resultados originais](results.json), [resultados finais](p1-results.json).

No build de produção local, o Chrome confirmou cinco reproduções: troca de timeline de 7 para 3 passos sem queda; `finally` preservando `2`; rejeição preservando `bad`; cleanup com objeto capturado imprimindo `cleanup` e depois `2`; e `map` com push retornando `[1, 2]`. A checagem esperou a conclusão das transições da interface e usou movimento reduzido. [Resultados do navegador](evidence/p1-priority/browser-results.json).

## Revisão e limites

A revisão independente do range `0acf3a5..f46adf3` encontrou um problema importante preexistente: o handler de uma promessa já resolvida era enfileirado sem manter suas capturas vivas. A reprodução virou quatro testes de `then`/`catch`/`finally`; todos passaram após `b325266`, junto à suíte final. A revisão não apontou outros problemas concretos críticos ou menores. A correção foi validada por testes; não houve segunda rodada de revisão independente.

Decisões de escopo mantidas:

- Arrays esparsos continuam fora do heap atual. Se um callback de `map` remove entradas e o resultado teria buracos, a execução explica essa limitação. O custo dessa escolha é recusar esse programa, em vez de representar arrays esparsos nesta entrega.
- Assimilação geral de objetos thenable e especializações de Promise continuam como expansão do modelo. A paridade dessas formas avançadas não está coberta por esta correção.
- O critério de desempenho da Trace table permanece no P2 `UH-18`. A suíte continua com essa falha até a revisão do custo e da medição.

Próximo ajuste pela ordem do eval: `UH-15`, aplicar o argumento `limit` de `split`.
