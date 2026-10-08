# Correções P2 do eval do Underhood

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Corrigir `UH-15` a `UH-19`, encerrando os ajustes de precisão, custo e documentação apontados pelo eval.

**Architecture:** `split` continua sendo uma operação enumerada sobre primitivas. Eventos React percorrem o caminho DOM do alvo aos ancestrais em um único lote; `target` permanece fixo e `currentTarget` acompanha cada handler, usando os mesmos objetos DOM de refs. A Trace table mantém o estado completo e formata as versões imutáveis do heap sem repetir a construção do estado final de uma linha a cada passo intermediário.

**Tech Stack:** Next 16.3.5, React 19.3.0, TypeScript 6, Vitest 5.0.1 e jsdom.

**Spec:** `docs/evals/2026-10-08/README.md`, E4–E7 e Documentação e retomada; `docs/evals/2026-10-08/p1-fixes.md`; cards `UH-15` a `UH-19` no mise.

## Global Constraints

- Nenhuma dependência nova ou execução nativa do código do aluno.
- Manter eventos, proveniência, snapshots independentes, replay e batching.
- Corrigir os eventos já oferecidos (`click`, `change`, `submit`); os eventos novos de `UH-1` continuam no backlog.
- Manter a recusa explícita de campos e operações DOM fora do modelo.
- Baseline: `666/667`, falha relativa de tempo em `tests/trace-table.test.ts:232`.
- Trabalhar em `fix/p2-priority`, integrar localmente após revisão e atualizar o mise; publicação remota fora desta entrega.

## Review Focus

- `split` com limite zero, indefinido, negativo, fracionário e superior a 32 bits; separador ausente e texto vazio.
- Clique em um filho sem listener chega ao ancestral; evento não duplica na interface; botão desabilitado não executa seu handler.
- `stopPropagation` interrompe ancestrais, enquanto `preventDefault` preserva a propagação; atualizações dos handlers são um lote.
- `target` mantém identidade, `currentTarget` muda por handler e volta a `null` após dispatch; refs e valores de inputs continuam coerentes.
- Uma linha histórica da Trace table mantém o valor daquela versão do heap, inclusive após mutação e coleta posteriores.

## Task 1: Limite de split — UH-15

**Files:** `src/interpreter/primitives.ts`, `tests/primitives.test.ts`.
**Interfaces:** `stringMethods.split(self: string, args: Primitive[]): PrimitiveResult`; alocação do array e eventos continuam no interpretador.

- [x] Adicionar casos literais para limites `2`, `0`, `undefined`, `null`, booleanos, texto numérico, `NaN`, `Infinity`, negativo, fracionário e wrap em `2**32`, com separador ausente, vazio e bordas vazias.

```ts
expect(output('console.log("a,b,c".split(",", 2));')).toEqual(['["a", "b"]']);
expect(output('console.log("abc".split(undefined, 0));')).toEqual(["[]"]);
```

- [x] Executar `npx vitest run tests/primitives.test.ts`; esperado: falhas por ignorar `limit`.
- [x] Encaminhar o separador opcional e o limite convertido à operação primitiva enumerada.

```ts
split: (s, [by, limit]) => {
  const size = optional(limit);
  if (by === undefined)
    return size !== undefined && (size >>> 0) === 0 ? [] : [s];
  return s.split(text(by), size);
},
```

- [x] Executar o arquivo e `npm test`; esperado: novos testes passam e somente a falha relativa de tempo preexistente permanece.
- [x] Commit: `fix: honor split limits in the string model`.

## Task 2: Dispatch e alvos de eventos React — UH-16 e UH-17

**Files:** `src/interpreter/interpreter.ts`, `src/visualization/BrowserPanel.tsx`, `tests/react-events.test.ts` (novo), `tests/react-interaction-parity.test.ts`, `tests/react-inputs.test.tsx`.
**Interfaces:** Mantém as variantes de `Interaction` e `BrowserPanel.onInteract`, acrescentando campos opcionais `value`/`checked` ao clique de checkbox. Uma ativação é gravada uma vez; click/change de checkbox compartilham um lote, enquanto o submit padrão usa o DOM posterior ao render do click físico. Reutiliza `domBoxes`, `domOfBox`, `findDom`, `setProperty` e os controles de GC existentes.

- [x] Escrever regressões de ordem filho→pai→avô, filho sem listener, batching, stop/default separados, DOM removido durante o clique, replay, click/change/submit, identidade com ref, atributos aceitos, leitura posterior de `currentTarget` e mensagem de limitação para campo DOM desconhecido. Acrescentar cenários diferenciais com cliques reais no preview e React real.

```ts
// Um clique: filho soma 2, pai soma 1; uma renderização após o lote.
function App() {
  const [n, setN] = useState(0);
  return <div onClick={() => setN(v => v + 1)}>
    <button id="child" onClick={() => setN(v => v + 2)}>Go</button><p>{n}</p>
  </div>;
}
```

- [x] Executar `npx vitest run tests/react-events.test.ts tests/react-interaction-parity.test.ts`; esperado: divergência da página, erros de `currentTarget` e handler ausente para filho sem listener.
- [x] Construir o caminho antes do dispatch, buscar os listeners correspondentes, criar os alvos DOM e o evento, atualizar `currentTarget` por handler, reter o evento durante todo o lote e limpar `currentTarget` ao terminar. Implementar `stopPropagation` e manter `preventDefault` independente.

```ts
for (const current of path) {
  if (stopped) break;
  // currentTarget aponta para current; target permanece no nó da ação.
  yield * this.callFunction(node as unknown as Call, fn, [event]);
}
yield * this.flushRenders();
```

- [x] Fazer o preview registrar o alvo DOM real uma vez, inclusive sem listener próprio, mantendo isolamento do app e comportamento de formulários.
- [x] Executar regressões React e `npm test`; esperado: sem novas falhas, somente tempo preexistente.
- [x] Commit: `fix: propagate modeled React events with DOM targets`.

## Task 3: Custo da Trace table — UH-18

**Files:** `src/trace/traceTable.ts`, `tests/trace-table.test.ts`, `docs/evals/2026-10-08/` (evidências e comparação).
**Interfaces:** Mantém `TraceTable`, `TraceRow.live` e leitura por cursor; usa snapshots imutáveis de `TraceStep.state` para os valores históricos.

- [x] Medir o fixture de 180 objetos com aquecimento e amostras alternadas, separando interpretação e tabela; registrar baseline.
- [x] Cobrir snapshots de linhas anteriores a mutação/coleta e o trabalho de formatação por versão do heap. Substituir a comparação entre algoritmos por um orçamento absoluto de responsividade e registrar também passos, linhas e células.

```ts
expect(rows.find((r) => r.line === 2)!.live["#1"]).toBe("{value: 1}");
// Medianas aquecidas do fixture limitado, com orçamento de 100 ms.
expect(median(samples)).toBeLessThan(100);
```

- [x] Evitar reconstruir `row.live` nos passos intermediários: ao concluir a passagem de eventos, preencher cada linha a partir de `steps[row.last].state`. Reutilizar o texto de cada versão imutável de objeto ao preencher writes e estado final.
- [x] Executar `npx vitest run tests/trace-table.test.ts` e `npm test`; esperado: todos passam, histórico preservado e orçamento atendido.
- [x] Repetir a medição, registrar as medianas e commit: `perf: build complete trace-table state once per row`.

## Task 4: README e verificação final — UH-19

**Files:** `README.md`, `docs/evals/2026-10-08/p2-fixes.md` (novo), `p2-results.json` (novo), evidências `p2-priority/` e este plano.
**Interfaces:** Documentação segue comportamento final, exemplos em `src/examples/` e fronteiras do parser; o corpus continua com os mesmos 126 casos.

- [ ] Atualizar suporte React R1–R10/DOM, contagens 18 JS/TS e 11 React, campos de eventos, erros como objetos e fronteiras reais de TypeScript. Conferir cada afirmação com código e testes.
- [ ] Rodar `npm test`, `npm run typecheck`, `npm run lint` e `npm run build`; esperado: suíte/tipos/build passam e lint mantém no máximo o aviso preexistente.
- [ ] Rodar o mesmo corpus sem substituir o resultado original; esperado: as divergências de `split`, propagação e o erro de `currentTarget` desaparecem; lacunas de expansão permanecem explícitas.
- [ ] Chrome via browser-harness: verificar limite de `split`, clique propagado, interrupção da propagação, `currentTarget` e leitura da tabela em passos históricos; encerrar somente recursos da tarefa.
- [ ] Revisão independente final, corrigir achados importantes com testes e revalidar. Registrar resultados no relatório e marcar o plano.
- [ ] Commit: `docs: refresh supported behavior and record P2 verification`.

Ao fechar a unidade, integrar localmente, atualizar `UH-15` a `UH-19` no mise e escolher o próximo card entre as expansões existentes.
