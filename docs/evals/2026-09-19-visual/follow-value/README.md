# Follow the value com painéis distantes

Continuação do eval em 19/09/2026, a partir do commit `3dd3af5`. Chrome local controlado por browser-harness em `localhost:3107`.

## Reprodução

- Exemplo **Value vs reference**, passo 13: duas transferências de Memory para Console, em 1440×900.
- Console arrastado pelo cabeçalho de `(1400, 495)` para `(2350, 637)` no espaço do canvas. Repetir o passo com **Follow the value** ligado.
- Em 390×844, passo 5: Código → Heap.
- Durante o início do replay, mudar velocidade de 0.25× para 3×.

O destino aparecia ao final, mas o pacote desaparecia durante a viagem. A câmera saía da origem enquanto o valor ainda estava em trânsito; o componente da conexão descarta o desenho quando uma das âncoras está fora do canvas. No celular, o pacote ficou ausente durante todas as 22 amostras da fase de transporte. No desktop, após afastar o Console, apareceu em apenas 3 das 71 amostras da primeira transferência.

A câmera também mantinha a duração calculada na velocidade anterior ao mudar de 0.25× para 3×. O relógio acelerava antes do enquadramento: as 7 amostras de transporte desse caso ficaram sem pacote visível.

## Ajuste

O acompanhamento enquadra temporariamente **os dois painéis ativos** durante a preparação e o transporte. Ao entregar o valor, aproxima o destino para leitura. A câmera termina a primeira transição antes da saída do pacote; a troca entre preparação e transporte conserva o enquadramento.

Mudar velocidade ou retomar a reprodução ajusta o enquadramento imediatamente à fase atual. Pausar ou desligar Follow interrompe a transição em curso. A interrupção respeita um novo comando manual, como escolher Memory no seletor.

Essa visão temporária pode reduzir o texto dos cards. O valor em trânsito e a faixa superior mantêm o tamanho de leitura; o destino retorna a 100% ao concluir a viagem nos cenários verificados.

## Evidências

Os arquivos JSON registram observações do DOM a cada aproximadamente 50 ms: fase, transferência ativa, câmera, caixas dos painéis e presença visível do pacote. São amostras, não uma garantia sobre cada frame. As capturas são estados pontuais, sem gravação de vídeo.

- [Celular antes](before-phone-heap.png), [transporte após o ajuste](after-phone-heap-travel.png), [chegada](after-phone-heap-arrival.png).
- [Console afastado: transporte](after-desktop-dragged-travel.png), [chegada](after-desktop-dragged-arrival.png).
- Baseline: [desktop](before-desktop-output.json), [Console afastado](before-desktop-dragged.json), [celular](before-phone-heap.json), [troca de velocidade](before-speed-change.json).
- Retestes: [Console afastado](after-desktop-dragged.json), [celular](after-phone-heap.json), [celular após carga nova](after-phone-fresh.json).

## Resultado dos retestes

| Cenário | Amostras de transporte com pacote visível |
| --- | --- |
| Console afastado, duas transferências no mesmo passo | 122/122 |
| Código → Heap no celular | 18/18 |
| Celular com Focus path desligado | 20/20 |
| Troca de 0.25× para 3× durante a preparação | 6/6 |
| Pausa, retomada e mudança de velocidade | 7/7 |
| Clique React: Browser → handler no desktop | 26/26 |
| Clique React no celular | 18/18 |

[Resumo calculado](summary.json), [troca de velocidade](after-speed-change.json), [pausa/retomada](after-pause-resume.json), [React desktop](after-react-click.json), [React celular](after-react-phone.json), [captura do clique](after-react-click-travel.png).

Também foi verificado que a câmera fica imóvel por 800 ms depois de Pause e depois de desligar Follow. Selecionar Memory em seguida enquadra o painel manualmente. Com movimento reduzido, o replay chega ao código a 100% sem pacote animado. Os destinos testados voltaram a 100% ao concluir a viagem.

**418 testes em 39 arquivos passaram**, assim como typecheck, lint e build. A cobertura nova inclui enquadramento entre cards afastados, mudanças nos controles e o componente MovingValue real em DOM de teste: a câmera anterior remove o pacote; o enquadramento corrigido mantém o valor e suas âncoras. Houve revisão independente da política de fases e da interrupção da câmera.

Logs: [testes](test.log), [tipos](typecheck.log), [lint](lint.log), [build](build.log).

Limites: viewport móvel emulado, Chrome desktop; não houve teste em aparelho físico ou em outros navegadores.
