# Correções do eval e continuidade do React

19/09/2026 · Branch `eval/visual-ux-review` · Continuação da [avaliação inicial](README.md).

A continuidade escolhida foi **paridade após interações e animação Browser → handler**. Context e novos hooks permanecem no roadmap.

**Verificação adicional:** o teste de [Follow the value com painéis distantes](follow-value/README.md) encontrou e corrigiu a perda do pacote durante o transporte e após mudanças de velocidade.

## Correções entregues

| Achado | Resultado |
| --- | --- |
| V1 — pouco espaço no celular | Controles compactos, explicação/timeline recolhíveis e rolagem interna dos cards. Em 320×568, o canvas passou de 128,5 para 325 px de altura. |
| V2 — código reduzido demais | Vista inicial prioriza leitura. O seletor **Show card** permite ir diretamente a um painel; **Fit all cards** oferece a visão geral. Tablet e notebook abrem com código em 100%. |
| F1 — checkbox/disabled divergentes | A prévia preserva `checked` e `disabled`; `onChange` recebe `target.checked` booleano, inclusive `false`. Novo exemplo **Checkbox & disabled** demonstra o fluxo. |
| F2 — atalhos atravessam o modal | Reprodução ignora atalhos globais enquanto um diálogo está aberto. `R` e setas não reiniciam nem avançam o prompt. |
| F3 — contador falha no clique 51 | Coleta após cada interação remove objetos temporários e preserva estado, handlers e efeitos. Regressão executa 60 cliques sem esgotar o heap. |
| V3 — ajuda/Share ausentes no celular | **More actions** mantém as três ações acessíveis. Fechar os diálogos devolve foco ao controle visível. |
| T1 — limite silencioso | Ao atingir 60 interações, a interface explica o limite e oferece **Start a new run**. Histórico continua disponível. |

Redimensionar o canvas preserva posições arrastadas e o painel selecionado. O resumo móvel mantém o passo atual em uma região de anúncio acessível, mesmo com os detalhes recolhidos.

## React: paridade e animação

Os testes montam React real e o componente BrowserPanel em um DOM de teste. Após cada interação, comparam a página: texto, atributos, valores e estado dos inputs, identidade dos nós com `key` e logs dos efeitos. Os cenários incluem batching de estado, atualizadores funcionais, reordenação, cleanup, desmontagem/remontagem, digitação e checkbox.

Cliques e mudanças agora geram uma transferência visual do elemento no Browser para a linha do callback no código. A origem do callback é verificada para handlers inline, declarações separadas e fallback de funções modeladas. O trace anterior permanece estável ao acrescentar interações.

Os fixtures confiáveis dos testes são executados pelo React real apenas no ambiente de testes. Programas fornecidos ao produto continuam restritos ao interpretador.

## Verificação no Chrome

Browser-harness no Chrome local, servidor em `http://localhost:3107/`.

| Cenário | Evidência |
| --- | --- |
| 320×568: código acessível e canvas com 325 px | [Tela pequena](followup-assets/01-mobile-320.png) |
| Ações móveis; retorno de foco após Escape | [Menu](followup-assets/02-mobile-actions.png) |
| Memory permanece selecionado ao abrir/fechar os detalhes | [Painel](followup-assets/03-mobile-memory.png) |
| 768×1024: leitura a 100%, antes cerca de 40% | [Tablet](followup-assets/04-tablet.png) |
| 1440×900 | [Desktop](followup-assets/05-desktop.png) |
| Checkbox desmarcado desabilita o campo de texto; estado final “Paused” | [Antes](followup-assets/06-react-checkbox-before.png), [interação](followup-assets/07-react-change-flight.png), [depois](followup-assets/08-react-checkbox-after.png) |
| 60 cliques reais na prévia, aviso de limite e reinício | [Limite](followup-assets/09-interaction-limit.png) |
| Prompt aberto resiste a `R` e seta; resposta 20 resulta em 21 | [Modal](followup-assets/10-modal-keyboard-protected.png) |
| 390×844: canvas com 601 px e sem overflow da página | [Celular](followup-assets/11-mobile-390.png) |
| 1366×768: código a 100%, antes cerca de 62% | [Notebook](followup-assets/12-laptop-1366.png) |

O caso de 60 cliques no navegador usou um botão com handler vazio para isolar o limite da sessão. O contador e a retenção de estado/efeitos foram verificados pelos testes do interpretador. As capturas são estados pontuais; a animação foi inspecionada no navegador, sem gravação de vídeo.

## Verificação técnica e limites

**407 testes em 38 arquivos passaram**, assim como typecheck, lint e build. Logs: [testes](followup-evidence/test.log), [tipos](followup-evidence/typecheck.log), [lint](followup-evidence/lint.log), [build](followup-evidence/build.log). A revisão independente levou a correções de foco, enquadramento após resize, anúncios do resumo móvel e precisão da linha do handler.

As telas móveis usam emulação de viewport no Chrome desktop. Não houve teste em aparelho físico, Safari, leitor de tela ou produção. A paridade cobre os cenários descritos, sem afirmar equivalência completa com React.

Context, `useReducer`, `useRef`, `useMemo` e `useCallback` continuam pendentes. Share carrega fonte e modo e inicia uma sessão nova; não carrega o histórico de interações. README, ROADMAP, ajuda e design foram atualizados para refletir esses limites.
