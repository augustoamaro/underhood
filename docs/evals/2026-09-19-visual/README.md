# Avaliação visual e funcional do Underhood

Data: 19/09/2026 · Versão: 0.4.0 · Base: `1c92bc9` · Branch: `eval/visual-ux-review`.

**Atualização:** as correções e a continuidade do React estão no [relatório de implementação](FOLLOWUP.md). Abaixo permanece o registro da avaliação inicial, antes das correções.

O Underhood tem uma identidade visual consistente e um fluxo didático útil: acompanhar valores entre código, memória e saída funciona nos cenários básicos testados. A prioridade é tornar esse conteúdo legível em telas menores e corrigir divergências de interação. Não há necessidade de começar por uma reformulação estética.

Esta entrega contém avaliação e evidências. Nenhuma correção foi aplicada ao código do produto.

## Método e cobertura

Chrome já aberto, controlado pelo **browser-harness**, em `http://localhost:3107/`. Chrome 153.0.8010.47, Linux, Node 24.15.0, Next.js 16.3.5. O servidor foi iniciado para a avaliação; a página que estava aberta apontava para uma porta sem servidor ativo.

Fluxo avaliado: escolher/editar programa → gerar trace local → avançar ou buscar eventos → acompanhar painéis → responder entrada ou interagir com a prévia React. Não há API, autenticação ou serviço externo nesse fluxo.

| Tela em CSS px | Observação principal | Captura |
| --- | --- | --- |
| 2560×937 | Mais espaço para os painéis; inclui o histórico Steps | [Desktop amplo](assets/01-desktop-initial.png) |
| 1440×900 | JS abre em cerca de 78%; React ficou em cerca de 63% | [JS](assets/02-desktop-1440.png), [React](assets/12-react-counter.png) |
| 1366×768 | Enquadramento inicial em cerca de 62% | [Notebook](assets/15-laptop-1366.png) |
| 768×1024 | Todos os painéis reduzidos a cerca de 40%, com grande área vazia | [Tablet](assets/16-tablet-768.png) |
| 390×844 | Canvas ocupa 404,5 px de altura; topo e rodapé consomem o restante | [Inicial](assets/04-mobile-390-initial.png), [passo](assets/05-mobile-390-step.png) |
| 320×568 | Canvas com 128,5 px; código fora da região útil inicial | [Celular pequeno](assets/06-mobile-320-initial.png) |

As telas móveis são emulação de viewport no Chrome desktop. Não houve teste em aparelho físico, teclado virtual, Safari, leitor de tela, produção ou auditoria completa de contraste/performance. Não se deve interpretar o build aprovado como teste visual de produção. O caso de 51 cliques foi reproduzido diretamente no interpretador, não por 51 cliques no navegador.

## Prioridades

P1: bloqueia a tarefa principal em um contexto suportado. P2: prejudica aprendizado, fidelidade ou operação. P3: melhoria ou achado ainda limitado à leitura estática.

| ID | Prioridade | Achado | Evidência |
| --- | --- | --- | --- |
| V1 | P1 | Tela de 320×568 abre sem código legível na área do canvas | Navegador + medidas + captura |
| V2 | P2 | Fit inicial reduz excessivamente o conteúdo, especialmente no tablet | Navegador + escala CSS + capturas |
| F1 | P2 | Prévia React ignora `checked` e `disabled` de inputs | Navegador + renderização estática |
| F2 | P2 | Atalho `R` reinicia a sessão durante um diálogo modal | Reprodução pelo teclado no navegador |
| F3 | P2 | Contador React simples para no clique 51 por objetos não coletados | Probe do interpretador e verificação da causa |
| V3 | P2 | Compartilhamento e ajuda desaparecem no celular | Árvore de acessibilidade + CSS + captura |
| T1 | P3 | Sessão ignora interações após 60 sem feedback | Leitura estática; ver apêndice |

### V1 — Preservar espaço para o código em telas baixas

**Reprodução:** abrir `/` em 320×568, sem alterar o zoom do canvas. O topo termina em `y=264`; o canvas tem 128,5 px de altura e termina em `y=392,5`. A reserva superior para ferramentas empurra o cabeçalho do código para aproximadamente `y=349`. A área restante não mostra as linhas do programa.

![Tela pequena sem espaço útil para o código](assets/06-mobile-320-initial.png)

A composição combina shell de altura fixa e overflow oculto ([01-shell.css](../../../src/app/styles/01-shell.css#L202)), barras que não encolhem e reserva de 84 px para ferramentas ([ExecutionCanvas.tsx](../../../src/visualization/ExecutionCanvas.tsx#L94)). É um problema de composição, não apenas de tamanho de fonte.

**Melhoria proposta:** modo compacto também por altura; agrupar ferramentas secundárias; permitir recolher explicação/timeline; oferecer alternância Código / Memória / Saída. Reduzir a reserva superior conforme o espaço real da barra de ferramentas.

**Aceite:** em 320×568 e 390×844, abrir o app e avançar um passo deve deixar código e estado atual acessíveis, sem exigir que o usuário descubra um gesto de pan para enxergar a primeira linha.

### V2 — Enquadrar para leitura, não apenas para caber tudo

**Reprodução:** abrir o exemplo inicial em 768×1024. O transform do canvas foi `scale(0.40114)`. O código usa fonte de 13 px: o tamanho aparente cai para cerca de **5,2 px**. Em 1366×768 a escala observada foi `0.615942` (cerca de 8 px); no exemplo React de contador a 1440×900, `0.625455` (cerca de 8,1 px).

![Tablet com conteúdo reduzido](assets/16-tablet-768.png)

O comportamento de uma carta por vez só é ativado abaixo de 720 px ([ExecutionCanvas.tsx](../../../src/visualization/ExecutionCanvas.tsx#L91)), deixando 768 px na composição ampla. O usuário pode ajustar o zoom, mas precisa fazê-lo para começar a ler.

**Melhoria proposta:** escolher a composição pela escala mínima de leitura e pela quantidade de painéis. Abrir no código e nas áreas relevantes, oferecer visão geral como ação explícita e recolher painéis vazios. Manter um controle de zoom acessível.

**Aceite proposto:** código com tamanho aparente de pelo menos 12 px na vista inicial em notebook/tablet; o fluxo React deve conservar legibilidade ao adicionar Components e Browser. É uma meta de produto proposta, não uma declaração de conformidade WCAG.

### F1 — Mostrar os atributos reais do input React

No modo React, executar:

```jsx
render(<input type="checkbox" checked={true} disabled={true} />);
```

Na prévia, o DOM real apresentou `checked: false` e `disabled: false`, apesar dos atributos simulados estarem corretos. Isso ensina um resultado diferente do código. [Captura](assets/13-react-checkbox-mismatch.png), [análise e evidência técnica](technical.md#p2--a-prévia-react-perde-checked-e-disabled-nos-inputs).

**Melhoria proposta:** encaminhar os atributos suportados ao controle e modelar mudanças de checkbox por seu estado booleano. **Aceite:** o programa acima mostra um checkbox marcado e desabilitado; um exemplo controlado mantém DOM e estado simulado sincronizados.

### F2 — Suspender atalhos globais enquanto um modal está aberto

**Reprodução verificada:**

1. Aplicar `const age = Number(prompt("Age?")); console.log(age + 1);` em JS · TS.
2. Avançar e aguardar o diálogo de entrada.
3. Pressionar Tab: o foco sai do input e vai para `Look around first`.
4. Pressionar `R`.

**Resultado:** o diálogo fecha e o programa volta do passo 01 para o estado inicial, sem resposta nem ação explícita de reinício. [Antes](assets/09-prompt.png), [depois](assets/10-modal-reset-shortcut.png).

O listener global protege inputs, edição e ajuda, mas não todos os diálogos ([useExecutionSession.ts](../../../src/hooks/useExecutionSession.ts#L212)). **Melhoria proposta:** centralizar o bloqueio de atalhos quando houver modal aberto. **Aceite:** `R` e setas não alteram a sessão com foco em qualquer controle de Prompt, Predict ou Explain; atalhos voltam ao fechar o modal. Prompt foi o caso reproduzido; os demais são cobertura proposta.

### F3 — Coletar objetos temporários entre interações React

Um contador mínimo acumula quatro objetos descartáveis por clique, atinge 200 após 50 cliques e falha no clique 51. Não é uma aplicação pesada: o trace tem 1.369 eventos, abaixo do orçamento de 5.000. [Programa, causa e logs](technical.md#p2--interações-react-acumulam-objetos-descartáveis-e-interrompem-um-contador).

**Melhoria proposta:** coleta em um ponto seguro após a interação, preservando referências de estado, handlers e efeitos. **Aceite:** 60 cliques no programa mínimo sem falso erro de objetos vivos, com Previous e replay consistentes. Depois, tratar explicitamente o limite separado de 60 interações da sessão.

### V3 — Manter ajuda e compartilhamento acessíveis no celular

Em 390 e 320 px, `Share`, `How it works` e `Shortcuts` não aparecem na árvore acessível; suas caixas têm dimensões zero. O CSS oculta todo o `.header-nav` abaixo de 600 px ([01-shell.css](../../../src/app/styles/01-shell.css#L198)). Não há substituto visível no cabeçalho.

**Melhoria proposta:** um menu compacto com Compartilhar e Ajuda; atalhos podem ficar dentro da ajuda. **Aceite:** no celular, compartilhar o código e consultar a explicação exigem no máximo duas ações, sem teclado físico.

## Fluxos que funcionaram

| Cenário | Resultado observado |
| --- | --- |
| Exemplo Value vs reference | Avanço, Previous, Reset e busca do último evento funcionaram; console final contém `1 2` e `[1, 2, 3] true` |
| Reprodução automática | Variables foi do início até Execution complete, com `score = 20` |
| Editor | Substituir o código por `render(<h1>Eval OK</h1>);` e Apply code produziu a prévia esperada |
| Erro sintático | Código com `const = ;` mostrou erro com linha e ação Edit code; execução bloqueada |
| Entrada | Responder `20` ao programa de Age produziu saída `21` após conversão e cálculo |
| Predict | Para `let n = 1; n++;`, responder `2` recebeu `Right` e score `1/1` |
| Breakpoint | Em `let n = 1; n++; console.log(n);`, marcar linha 3 e usar Run to next breakpoint chegou ao read de `n = 2` nessa linha |
| Modo React | First render mostrou saudação; State & a click passou de Valor: 0 para Valor: 2 ao clicar e avançar até a próxima espera |
| Share | Gerou hash `#react=…`; recarregar restaurou código e modo React. A leitura da área de transferência não foi verificada |
| Ajuda e atalhos | Diálogos abriram e fecharam com Escape no desktop |

## Direção visual recomendada

Preservar a paleta escura com acentos semânticos, a animação de origem/destino, o destaque preciso do código e a explicação vinculada ao passo. Esses elementos formam uma linguagem visual coerente.

Concentrar a próxima iteração na hierarquia: controles essenciais sempre próximos do código; painéis secundários progressivamente revelados; descrição curta do exemplo antes da primeira execução. O exemplo inicial aborda referências, enquanto Variables oferece uma entrada mais simples — uma escolha de percurso iniciante/avançado seria uma hipótese de produto a testar, não um bug comprovado.

A interface usa inglês e vários exemplos usam português. Uma futura escolha de idioma pode melhorar consistência para o público brasileiro; não foi tratada como falha funcional.

## Verificação técnica e próxima ordem de trabalho

**370 testes em 33 arquivos passaram; typecheck, lint e build passaram.** Os logs, reproduções técnicas e a lacuna de testes de componentes estão no [apêndice técnico](technical.md).

Ordem sugerida: (1) espaço e legibilidade em celular/tablet; (2) atributos de inputs e isolamento dos atalhos; (3) coleta entre interações e feedback dos limites; (4) testes do componente BrowserPanel e smoke tests no navegador cobrindo esses casos; (5) ajustes de onboarding e idioma.

As sugestões não foram implementadas nesta avaliação. O browser voltou à viewport original e ao exemplo inicial; o servidor local ficou disponível para inspeção. A CLI Vercel não foi necessária aos testes locais; para futura inspeção de deploy, recomenda-se `npm i -g vercel` para habilitar `vercel env pull`, `vercel deploy` e `vercel logs`.
