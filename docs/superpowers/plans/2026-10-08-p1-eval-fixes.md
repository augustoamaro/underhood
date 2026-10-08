# Correções P1 do eval do Underhood

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Corrigir `UH-12`, `UH-13` e `UH-14`, preservando os eventos didáticos e o modelo explícito do interpretador.

**Architecture:** O tooltip pertence aos passos do trace que o gerou. `finally` precisa de uma reação específica que execute o cleanup sem argumentos e espere sua conclusão antes de preservar o resultado original. Os callbacks de arrays usam o comprimento inicial e consultam as entradas atuais a cada visita.

**Tech Stack:** Next 16.3.5, React 19.3.0, TypeScript 6 e Vitest 5.0.1.

**Spec:** `docs/evals/2026-10-08/README.md`, achados E1–E3. O relatório e o corpus originais permanecem na raiz do checkout principal; a cópia no worktree é usada para a comparação posterior.

## Global Constraints

- Corrigir os três P1 autorizados; os P2 continuam no mise.
- Nenhuma dependência nova, execução nativa do código do aluno ou remodelagem ampla do motor.
- Arrays com buracos continuam fora do modelo: uma operação que os produzir deve explicar a limitação.
- Preservar a ordem de execução do cleanup, espera de promessas, rejeições e snapshots.
- Baseline: `614/615` testes; a falha relativa de tempo em `tests/trace-table.test.ts:232` já existe e deve ser informada na validação final.
- Fazer alterações em `fix/p1-priority`; integrar o resultado localmente no checkout original depois da revisão, sem publicação remota.

## Review Focus

- Tooltip da versão A não reaparece depois de A → B → A; mudanças do cursor no mesmo trace mantêm o tooltip.
- `finally` não chamável preserva ambos os estados sem lançar erro.
- Cleanup assíncrono atrasa a cadeia; throw/rejeição do cleanup substitui o resultado original.
- Valores de objeto e capturas permanecem vivos durante o cleanup e a espera.
- Truncar arrays distingue visitas a entradas removidas em `find`/`findIndex` das demais operações; `map` explica resultados com buracos.

## Task 1: Tooltip da timeline — UH-12

**Files:** Modificar `src/components/ExecutionTimeline.tsx`; criar `tests/execution-timeline.test.tsx`.
**Interfaces:** Consome `Trace.steps`; não muda props nem eventos de navegação.

- [x] Escrever testes reais de React DOM para foco e ponteiro seguidos de trace menor, vazio e do mesmo tamanho, incluindo A → B → A e o controle de seek no mesmo trace.

```ts
await render(original);
await pointAtLastStep("focus");
await expect(render(replacement)).resolves.toBeUndefined();
expect(host.querySelector("[role=tooltip]")).toBeNull();
```

- [x] Executar `npx vitest run tests/execution-timeline.test.tsx`; esperado: quatro falhas, incluindo `TypeError` ao encurtar os passos.
- [x] Associar o hover à identidade dos passos, descartá-lo quando ela muda e consultar somente um passo existente.

```ts
const [hovered, setHovered] = useState<{
  steps: Trace["steps"];
  index: number;
}>();
if (hovered && hovered.steps !== trace.steps) setHovered(undefined);
const hoveredStep =
  hovered?.steps === trace.steps ? trace.steps[hovered.index] : undefined;
```

- [x] Executar novamente o arquivo e a suíte; esperado: cinco testes novos passam e a falha conhecida de desempenho pode permanecer.
- [x] Commit: `fix: invalidate timeline tooltip when the trace changes`.

## Task 2: Resultado de Promise.finally — UH-13

**Files:** Modificar `src/interpreter/interpreter.ts`; ampliar `tests/async.test.ts`.
**Interfaces:** Usa `makePromise`, `settle`, `follow`, `scheduleReaction` e `callFunction`; não altera `Trace`.

- [x] Cobrir fulfillment/rejection com cleanup retornando valor e sem retorno, callback sem argumentos, pending/timer, cleanup lançando erro, cleanup rejeitado, cleanup não chamável e referências de objetos/capturas.

```ts
expect(
  output("Promise.resolve(2).finally(() => 77).then(v => console.log(v));"),
).toEqual(["2"]);
expect(
  output('Promise.reject("bad").finally(() => 77).catch(e => console.log(e));'),
).toEqual(['"bad"']);
```

- [x] Executar `npx vitest run tests/async.test.ts`; esperado: novos casos expõem o valor `77`, recuperação incorreta da rejeição e argumento indevido.
- [x] Adicionar `onFinally?: FunctionValue` às reações, chamar esse handler com `[]`, normalizar/esperar seu resultado e encaminhar o estado/valor original só depois da conclusão normal. A rejeição do cleanup segue para a promessa resultante. Rastrear `onFinally` na coleta de capturas, como os outros handlers.

```ts
const handler =
  reaction.onFinally ?? (rejected ? reaction.onRejected : reaction.onFulfilled);
const args = reaction.onFinally
  ? []
  : [
      {
        value: record.value,
        source: { kind: "code" as const, line: this.line(reaction.node) },
      },
    ];
```

- [x] Executar `npx vitest run tests/async.test.ts tests/await.test.ts tests/react-r3.test.ts tests/react-r10.test.ts` e a suíte completa; esperado: sem nova regressão além da falha de tempo documentada.
- [x] Commit: `fix: preserve promise outcomes through finally cleanup`.

## Task 3: Comprimento inicial dos callbacks de array — UH-14

**Files:** Modificar `src/interpreter/interpreter.ts`; ampliar `tests/heap-callbacks.test.ts`.
**Interfaces:** Mantém `invokeCallback`, leituras de heap, escritas e valores dos métodos. `for...of` permanece com sua regra própria.

- [x] Cobrir push no primeiro callback dos nove métodos (`map`, `flatMap`, `filter`, `forEach`, `reduce`, `some`, `every`, `find`, `findIndex`), leitura de valor modificado antes da visita, truncamento, posições repostas e o controle de `for...of`.

```ts
expect(
  output(
    "const xs=[1,2]; const ys=xs.map((n,i)=>{ if(i===0) xs.push(3); return n; }); console.log(ys);",
  ),
).toEqual(["[1, 2]"]);
```

- [x] Executar `npx vitest run tests/heap-callbacks.test.ts`; esperado: callbacks extras e resultados incorretos dos métodos que usam `size()` dinamicamente.
- [x] Capturar `const length = size()` uma vez. Limitar ambos os loops a esse comprimento, ler a entrada no momento da visita e pular posições que foram removidas, exceto em `find`/`findIndex`. Explicar a limitação caso o `map` produza buracos.

```ts
for (let i = start; i < length; i++) {
  if (!object.entries.has(String(i))) continue;
  total = yield * invoke(i, [total]);
}
```

- [x] Executar arquivos de arrays/heap, suíte completa, `npm run typecheck`, `npm run lint` e `npm run build`; esperado: regressões passam, build/tipos passam, aviso de lint preexistente e somente falha de desempenho conhecida.
- [x] Executar o corpus diferencial e confirmar que E1–E3 desaparecem; preservar a avaliação original e registrar a comparação em artefato separado.
- [x] Validar os três sintomas no Chrome via browser-harness; encerrar somente a aba e o servidor criados pela tarefa.
- [x] Commit: `fix: bound array callbacks to their initial length`.
- [x] Revisão independente final e integração local.

Ao fechar esta unidade, atualizar o mise com os três cards concluídos e `UH-15` como próximo passo.
