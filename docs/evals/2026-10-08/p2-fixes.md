# Correções P2 verificadas — Underhood

Data: 2026-10-08. Continuação da [avaliação original](README.md) e das [correções P1](p1-fixes.md). Escopo: `UH-15` a `UH-19`. Código final: `066336bed3cd8cd63072cd01572a5e32a6a826fb`; base P1: `d1c2f12`.

## Entregas

- **UH-15 — split:** respeita `limit`, conversão uint32 e separador ausente. 24 regressões incluem zero, negativos, frações, NaN/Infinity, null, booleanos e limites de 32 bits.
- **UH-16 — eventos React:** caminho alvo→ancestrais, handlers capturados antes do render, batching, stop/default independentes, e captura única do clique no preview. Click/change de checkbox compartilham o lote e os valores nativos; inputs, select e textarea aceitam `onChange` ancestral. O envio padrão pertence ao motor e aparece mesmo sem listener, sem enviar a página real.
- **UH-17 — DOM targets:** `target` e refs compartilham identidade, `currentTarget` muda por handler e vira null depois. Campos legíveis dos controles ficam coerentes com a edição e com o render; select/option usam o valor efetivo. Escritas DOM de aluno são recusadas por nome, incluindo `Object.assign`, sem impedir atualizações internas. GC conserva somente o que continua alcançável.
- **UH-18 — tabela:** calcula o estado completo uma vez por linha a partir de `row.last`. Formatação cacheada por versão imutável do objeto; snapshots de heap idênticos não são revisitados para diffs. Valores históricos, escopos e o contrato de `TraceRow.live` são preservados.
- **UH-19 — README:** 29 exemplos (18 JS/TS, 11 React), hooks e scheduling implementados, DOM, eventos, erros como objetos, `finally`, iteração de arrays, limites e fronteiras reais de TypeScript. Assertion `<T>value` pertence a JS·TS; React usa os mesmos brackets para JSX.

Commits de implementação: `54cc0ba` (split), `7bb77f3` (eventos/targets), `8cc8267` (tabela/eval) e `066336b` (achados finais de formulários e fronteira DOM).

## Resultado do mesmo corpus

O corpus permanece em **126 casos**, com os resultados anteriores intactos. [Resultado final](p2-results.json).

| Grupo | Casos | Match original | Match após P1 | Match após P2 | Divergências P2 | Unsupported | Runtime-error |
| ----- | ----: | -------------: | ------------: | ------------: | --------------: | ----------: | ------------: |
| JS/TS |    93 |             61 |            71 |            73 |               0 |          18 |             2 |
| React |    33 |             27 |            27 |            29 |               0 |           3 |             1 |

**102 matches, zero divergências e zero falhas de harness.** Isto não significa suporte a todos os casos: permanecem 21 recusas de funcionalidades fora do modelo e três lacunas classificadas como runtime-error (`gap-bind`, `gap-arguments`, `gap-context`). Os 29 exemplos oficiais não dão erro; a regressão de timeline que diminui de tamanho também passa.

## Tabela e desempenho

Fixture fixo: `let head=null;for(let i=0;i<180;i++){head={value:i,next:head};}`, com **1.987 passos, 542 linhas, 182 colunas e 49.954 células de estado completo**. Mesmo método: cinco aquecimentos e vinte amostras intercaladas. Mediana da construção da tabela: **6.84 ms → 2.92 ms**, queda de **57.3%** nesta máquina e neste fixture; não é promessa para todo programa. [Antes](evidence/p2-priority/before-table.json) e [depois](p2-results.json).

A regressão temporal agora usa orçamento absoluto de 100 ms no fixture, em vez de exigir que tabela sempre seja mais rápida que o interpretador. Os testes também medem leituras de variáveis/heap, cache por versão, mutação, coleta e estado antigo, evitando depender somente de relógio. A revisão comparou as tabelas antes/depois nos traces iniciais dos 126 programas e encontrou equivalência.

## Verificação

- `npm test`: **743/743**, 52 arquivos; 76 testes adicionais sobre a base de 667. [Log](evidence/p2-priority/final-suite.log) e [suíte no main após limpar o worktree](evidence/p2-priority/merged-suite.log).
- `npm run typecheck`: passa. [Log](evidence/p2-priority/final-typecheck.log).
- `npm run lint`: zero erros; um aviso preexistente em `tests/react-r9.test.ts:21` (`logs` não usado). [Log](evidence/p2-priority/final-lint.log).
- `npm run build`: passa com Next.js 16.3.5. [Log](evidence/p2-priority/final-build.log).
- Mesmo eval: quatro checagens do harness passam. [Log](evidence/p2-priority/final-corpus.log).

Browser-harness, Chromium 154 em segundo plano, build local de produção e movimento reduzido: **11 verificações** de split, bubbling/targets/batch, stop, checkbox, edição ancestral, select, submit sem listener, currentTarget após await, prevenção de submit, estado histórico da tabela e uma recusa DOM esperada. [Resultados](evidence/p2-priority/browser-results.json) e [tabela histórica](evidence/p2-priority/trace-table-history.png).

Também houve reprodução com **React real e clique físico por CDP**, fora de `act`: checkbox registra `click(true) → change(n=0,true) → render(1,true)`; form registra `render(0) → click(0) → render(1) → submit(1)`. [Checkpoint nativo](evidence/p2-priority/react-native-checkpoint.json).

## Revisão e rodada de correções

Revisão independente do range `d1c2f12..8cc8267`, sem editar o worktree: nenhum Critical, cinco Important e um Minor. Primitivas, eventos, GC e tabela passaram 95/95 nos testes isolados do revisor; não houve segunda revisão.

Os cinco Important foram reproduzidos e corrigidos em uma rodada RED→GREEN: clique de checkbox duplicado/batching incorreto; listener change somente ancestral ignorado; select.value implícito errado; mutações DOM aceitas sem alterar a página; envio sem onSubmit sem explicação. A rodada acrescentou 18 casos/controles, incluindo `Object.assign` e whitespace de option; os 98 testes focados e a suíte 743/743 passam. [RED inicial](evidence/p2-priority/review-red.log), [RED dos controles](evidence/p2-priority/review-controls-red.log), [RED dos limites DOM](evidence/p2-priority/review-dom-boundaries-red.log), [GREEN](evidence/p2-priority/review-green.log).

O pequeno achado documental sobre assertions foi corrigido ao finalizar o README já autorizado. Nenhum minor continua adiado. A hipótese click→submit em jsdom/act foi julgada com clique físico; novos eventos/campos de UH-1 permanecem fora desta entrega.

## Decisões e riscos registrados

1. Manter a falha temporal conhecida de UH-18 durante Tasks 1–2, examinando as suítes; resolvê-la em Task 3. Risco: mascarar outra regressão se a saída não fosse conferida. A suíte final está verde.
2. Levar o default submit para o motor e gravar um clique único: ações independentes no preview não observam preventDefault. Risco: mudar a representação interna do histórico de clicks em submit; coberto por paridade com React.
3. Usar ramo explícito para split sem separador: a sobrecarga TypeScript recusa undefined que o runtime aceita. Risco: converter limit errado; fronteiras uint32 cobertas.
4. Acrescentar value/checked opcionais ao clique gravado do checkbox, preservando edição e lote. Risco: clicks antigos em sessão sem payload dependem do toggle modelado; não há novo formato de histórico persistido.
5. Manter o checkpoint entre click físico e submit padrão, confirmado no Chromium. Risco: eventual suporte a DOM click programático precisará de contrato de scheduling separado.
6. Manter novos eventos e campos em UH-1. Risco: tutoriais mouse/key/blur ainda são recusados.
7. Corrigir a redação menor do README dentro do alinhamento autorizado em UH-19, sem testes que apenas espelhem prosa. Risco: uma afirmação de suporte errada confundir o leitor; nenhuma mudança de runtime.

## Retomada

As prioridades P1 e P2 da avaliação estão tratadas. Próxima expansão: UH-1, começando por onKeyDown, com campos do evento, limites explícitos e paridade diferencial com React real. Bind, arguments, context e outras expansões mantêm seus cards existentes no mise.
