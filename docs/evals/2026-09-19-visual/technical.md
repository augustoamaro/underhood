# Apêndice técnico — 19/09/2026

Avaliação sem alteração do código do produto. Os achados abaixo combinam leitura do código, execução do interpretador e renderização estática do componente; não dependem de confirmação visual no navegador.

## Verificações

| Comando | Resultado | Evidência |
| --- | --- | --- |
| `npm test` | 33 arquivos e 370 testes passaram | [test.log](evidence/test.log) |
| `npm run typecheck` | Passou | [typecheck.log](evidence/typecheck.log) |
| `npm run lint` | Passou | [lint.log](evidence/lint.log) |
| `npm run build` | Passou; rotas estáticas `/`, `/_not-found` e `/icon.svg` | [build.log](evidence/build.log) |

Não houve conflito observado entre build e servidor de desenvolvimento. O build regenerou os imports de `next-env.d.ts`, de `.next/dev/types` para `.next/types`; essa alteração gerada foi restaurada ao final para manter a entrega restrita à avaliação. Nos logs versionados, apenas espaços finais e linhas vazias ao final foram normalizados.

## P2 — A prévia React perde `checked` e `disabled` nos inputs

Programa mínimo no modo React:

```jsx
render(<input type="checkbox" checked={true} disabled={true} />);
```

O interpretador aceita o programa e registra ambos os atributos como `true`. Porém, [BrowserPanel.tsx:42–53](../../../src/visualization/BrowserPanel.tsx#L42) não os encaminha ao input real. A renderização estática produz `<input ... type="checkbox" readOnly="" value=""/>`, sem `checked` nem `disabled`: o resultado exibido contradiz o código ensinado. [Evidência](evidence/checkbox-probe.log).

Correção proposta: preservar os atributos suportados e representar mudanças de checkbox por `checked`, incluindo seu valor no evento simulado. Cobrir o componente real com um teste de renderização.

## P2 — Interações React acumulam objetos descartáveis e interrompem um contador

Programa mínimo no modo React:

```jsx
function App() {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{n}</button>;
}
render(<App />);
```

Reprodução: interpretar o programa com 51 interações `{ kind: "click", target: idDoBotao }`, usando o ID retornado no DOM da execução inicial. Também é possível repetir os cliques na interface, aguardando cada execução terminar.

Cada clique acumula quatro objetos no heap: 10 cliques deixam 40 objetos; 50 deixam 200. O clique 51 retorna o limite de 200 objetos, mantendo o contador em 50, com apenas 1.369 dos 5.000 eventos permitidos. [Evidência original](evidence/checkbox-probe.log).

O ciclo de interação termina o handler, a renderização e o event loop em [interpreter.ts:1477–1479](../../../src/interpreter/interpreter.ts#L1477), mas não coleta os objetos que perderam suas referências. A coleta só é acionada por statements na profundidade global em [interpreter.ts:4791–4792](../../../src/interpreter/interpreter.ts#L4791).

A hipótese foi verificada em memória, sem editar o produto: adicionar uma coleta ao final de cada interação permite 60 cliques, com heap vazio ao terminar cada interação e as mesmas contagens de eventos. [Verificação da causa](evidence/sweep-hypothesis.log). Correção proposta: coletar nesse ponto seguro, preservando os objetos alcançáveis pelo estado, handlers e efeitos.

## P3 — Limite silencioso de 60 interações

Achado de leitura estática, sem reprodução no navegador: [useExecutionSession.ts:189](../../../src/hooks/useExecutionSession.ts#L189) ignora qualquer interação após a sexagésima sem mensagem. O estado [waitingForClick:292](../../../src/hooks/useExecutionSession.ts#L292) não considera esse limite, então a interface pode continuar convidando o usuário a interagir. Uma mudança de texto também conta como interação.

Esse limite é independente do acúmulo de objetos acima, que pode interromper a execução antes. Exibir o limite e uma ação de reinício, ou usar um orçamento de execução com feedback consistente.

## Lacuna de cobertura

Os testes existentes não importam os componentes ou hooks da aplicação. A comparação com React em [react-parity.test.ts:9–22](../../../tests/react-parity.test.ts#L9) remove os atributos e compara o DOM simulado, sem renderizar `BrowserPanel`. Por isso, os 370 testes aprovados não verificam a fidelidade dos controles renderizados, atalhos de teclado ou limites da sessão.
