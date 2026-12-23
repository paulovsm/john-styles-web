# Base histórica de looks (v1)

Registro append-only do que acontece com os looks e com o guarda-roupa de cada pessoa, para gerar
insights sobre o guarda-roupa real (uso, peças esquecidas, repetição, eficiência, sobra/falta,
vender para comprar, retrospectiva) e, no futuro, um look do dia que aprende.

Código:
- `src/services/storage/lookHistoryModel.js`: builders, sanitização, validação, IDs e derivações. É puro, sem Firebase.
- `src/services/storage/lookHistoryService.js`: escrita e leitura no Firestore e os emissores.
- Regras: `firestore.rules` (`match /historyEvents/{eventId}`).

## Princípios

1. **Sinal não é fato.** Sugerido ≠ escolhido ≠ usado. Cada tipo tem um nível de confiança
   (abaixo), e nenhum insight afirma mais do que o tipo prova. Trocar de look é a rejeição daquela
   combinação naquele contexto, não um desgosto definitivo das peças.
2. **Os eventos são a única fonte da verdade.** Os agregados são derivados na leitura
   (`deriveItemStats`, `deriveCooccurrence`, `deriveDayContext`). O cliente não grava agregado.
   Quando houver consumidor, o rollup roda no servidor (Admin SDK).
3. **Contexto por whitelist.** Nada que não esteja listado no schema chega ao evento.
4. **Nunca quebra a experiência.** Todo emissor é fire-and-forget: não lança erro, não bloqueia
   a interface e não faz nada para quem não está logado.

## Coleção

`users/{uid}/historyEvents/{eventId}`. É append-only: o dono lê e cria; ninguém atualiza nem
apaga pelo cliente.

### Campos comuns (todos presentes em todo evento; `null` quando não se aplicam)

| Campo | Tipo | Observação |
|---|---|---|
| `schemaVersion` | int | `1` |
| `type` | enum | ver tipos |
| `origin` | `live` \| `backfill` | backfill fica para uma PR futura |
| `createdAt` | timestamp | `serverTimestamp()`; as regras exigem `== request.time` (relógio do servidor) |
| `clientAt` | string ISO | relógio do cliente, para ordenar o que foi feito offline |
| `localDate` | `YYYY-MM-DD` | dia a que o fato se refere, no fuso do usuário (nunca UTC) |
| `localHour` | int 0-23 | |
| `timezone` | string IANA \| null | |
| `app` | `{ build, experience, surface }` | build = `VITE_VERCEL_GIT_COMMIT_SHA` (12 caracteres) ou null; experience = `legacy`\|`universal`; surface = `dashboard`\|`tryon`\|`wardrobe`\|`chat`\|`system` |
| `profileVersion` | string(12) \| null | hash dos campos de gosto do perfil |
| `journeyId` | string \| null | `daily_{localDate}`, `tryon_{uuid}` ou `chat_{uuid}` |
| `parentEventId` | string \| null | causa direta (ex.: `tryon_opened` → `suggestion_shown`) |
| `look` | bloco \| null | ver abaixo |
| `context` | bloco \| null | |
| `algorithm` | bloco \| null | |
| `wardrobe` | `{ size, byCategory }` \| null | só peças reais, sem demo |
| `item` | bloco \| null | ciclo de vida |
| `profile` | bloco \| null | |
| `snapshot` | `{ items[] }` \| null | até 500 peças |
| `worn`, `swap`, `feedback` | bloco \| null | reservados |

### Blocos

```
look: {
  lookId: 'lk_' + hash das peças ORDENADAS  (mesma combinação = mesmo lookId, em qualquer dia)
  itemIds: string[1..12]                     (deduplicado, na ordem exibida, sem peças demo)
  items: [{ id, category, type, colors[≤5], styles[≤5] }]
  source: 'daily' | 'chat_john' | 'saved_outfit' | 'manual'
  swapIndex: int                             (0 até existir o botão de trocar)
  diff: null | { addedItemIds[], removedItemIds[] }   em relação aos IDs PEDIDOS na chegada
  outcome: null | 'ok' | 'failed' | 'limit'           só em tryon_generated
  refs: null | { outfitId, galleryId }
}
context: {
  tempC: int | null, weatherCondition: 'clear'|'cloudy'|'fog'|'rain'|'snow'|'storm' | null,
  hemisphere: 'N' | 'S' | null,
  calendar: { connected: bool, hasEvents: bool | null, occasion: string | null, formality: 1-5 | null }
}
algorithm: { name: 'ootd', version: int, seed: string, explain: null }
item: {
  snapshot: { id, name, category, type, colors, styles, brand, taxonomyVersion },
  addedAt: ISO | null, addedAtSource: 'event' | 'id_timestamp' | null,
  changedFields: string[] | null,  reason: null   (vendida/doada/descartada no futuro)
}
profile: { stylePreference, styleArchetypes[], favoriteColors[], dislikes[], occasions[] }
snapshot: { items: [{ id, category, type, colors, styles, brand, addedAt }] }
worn:     { coverage: 'full' | 'partial', plannedLookId }       (reservado)
swap:     { reason: null }                                      (reservado)
feedback: { value: 'like' | 'dislike', scope: 'look' | 'item', itemId }   (reservado)
```

Coisas derivadas na leitura, que **não são gravadas**:
- dia da semana e fim de semana (de `localDate`);
- faixa de temperatura: `cold` < 18, `mild` 18-26, `hot` > 26 (de `tempC`, para que o limiar possa mudar);
- estação (`localDate` + `hemisphere`);
- feriado (`localDate` + país pelo fuso).

## Tipos e semântica

| Tipo | Emissor (v1) | Confiança | Significa |
|---|---|---|---|
| `suggestion_shown` | card do look do dia | exposição | o look foi visto: contexto estabilizado (ou 4 s), o mesmo look por 1,5 s na tela, com a aba visível |
| `suggestion_swapped` | **reservado** | exposição | a pessoa pediu outro look; rejeição daquela combinação naquele contexto |
| `tryon_opened` | provador, ao chegar com pré-seleção (do look do dia ou do chat) | intenção | quis ver aquele look em si |
| `tryon_generated` | provador, ao gerar | intenção | escolheu aquelas peças; `diff` mostra o que tirou ou pôs; `outcome` diz se a imagem saiu |
| `outfit_saved` | provador, ao salvar o look | endosso | guardou a combinação |
| `gallery_saved` | provador, ao salvar na galeria | endosso | guardou a imagem (as peças são as da **última geração**) |
| `look_feedback` | **reservado** | endosso | gostei/não gostei, do look ou de uma peça |
| `worn_confirmed` | **reservado** | confirmado | usou de fato; `localDate` = dia em que usou (vale registro retroativo); `coverage: partial` com só as peças usadas |
| `item_added` / `item_updated` / `item_removed` | guarda-roupa | fato | ciclo de vida; `item_updated` só quando muda categoria, tipo, cores, estilos ou marca |
| `profile_snapshot` | perfil | fato | uma vez por versão do perfil |
| `wardrobe_snapshot` | dashboard | fato | uma vez por mês (o primeiro é a linha de base), alguns segundos depois do sync |

Ignorar uma recomendação **não** é recusa e não gera evento. Selecionar e desmarcar peças no
provador é ruído e não gera evento. A falha de geração não é um tipo: é o `outcome`.

## Jornada e IDs

- `suggestion_shown` tem ID `sug_{localDate}_{hash(lookId|versão|swapIndex)}`. É determinístico:
  reload, re-render e outro dispositivo produzem o mesmo ID, e a regra create-only recusa a
  segunda escrita.
- `wardrobe_snapshot` tem ID `snap_{YYYY-MM}`, e `profile_snapshot` tem ID `prof_{profileVersion}`.
  Depois de gravados, também viram flag no `localStorage`, para não repetir a tentativa.
- Os demais tipos usam `ev_{uuid}`. Na mesma visita ao provador, `tryon_generated` é deduplicado
  por `lookId` + `outcome`.
- O look do dia leva para o provador, pelo state de navegação (sem nada visual),
  `{ source: 'daily', journeyId: 'daily_{data}', parentEventId: <id do suggestion_shown> }`.
  O chat leva `{ source: 'chat_john', journeyId: 'chat_{uuid}' }`.
- Vários looks no mesmo dia geram `lookId`s diferentes com o mesmo `journeyId`. A sequência de
  trocas, quando existir, usa `swapIndex` + `parentEventId`.

## Explicabilidade

O algoritmo do look do dia é determinístico. Com `algorithm.{version, seed}`, as peças do look e o
`context` (e, para o armário inteiro, o `wardrobe_snapshot` + o ciclo de vida), dá para **refazer**
a escolha com o código daquela versão. A semente fica separada de `localDate` porque podem
divergir (a semente da main ainda usa a data em UTC).

**Ao mudar `pickOutfitOfTheDay`, suba `OOTD_ALGORITHM_VERSION`** em `lookHistoryModel.js` (ou na
constante que o algoritmo passar a exportar). O campo `explain` (score por peça) fica reservado
e nulo.

## Privacidade

Nunca entram no histórico:
- título, `headline` ou detalhes de eventos da agenda;
- latitude e longitude (só o hemisfério), cidade;
- prompt e descrição de look do chat;
- fotos e URLs de imagem;
- `description` da peça;
- `bodyType`, nome e foto do perfil.

O contexto do calendário guarda apenas a ocasião e a formalidade estimadas, e se havia eventos.
Isso está declarado na Política de Privacidade (PR da política, que precisa ser mergeada
**antes** desta base).

Itens de demonstração (`demo: true` ou id `sample-*`) nunca entram. Um look que contém um deles
é descartado inteiro.

**Retenção:** enquanto a conta existir. **Exclusão da conta:** o Firestore não apaga
subcoleções em cascata; o procedimento de exclusão ([exclusao-de-conta.md](exclusao-de-conta.md),
`npm run account:delete`) apaga `users/{uid}` com `recursiveDelete`, o que inclui
`historyEvents` e as demais subcoleções, e as imagens em `users/{uid}/look-history/` no Storage. Exportação para o usuário fica
para depois (endpoint com Admin SDK).

**Schema:** todo evento tem `schemaVersion`. Os eventos nunca são migrados no lugar (são
append-only); quem lê converte as versões antigas para o formato atual.

## Volumetria esperada

Por usuário ativo:
- 1–2 `suggestion_shown` por dia;
- alguns eventos de provador por semana;
- eventos de peça concentrados no cadastro;
- 1 snapshot por mês.

Isso dá cerca de 1–2 mil eventos por ano, ~0,5–1 KB cada (o snapshot mensal chega a dezenas de
KB). Ler 90 dias dá ~300 documentos, com consulta de um campo só (`createdAt`) e sem índice composto.

## Limitações conhecidas

- O Firestore roda sem persistência offline: um evento gravado sem rede vive só na memória da aba.
  As contagens são **limite inferior**; os snapshots mensais reconciliam o estado do armário.
- O provador resolve a pré-seleção sobre os itens **filtrados** do guarda-roupa (bug que já
  existia, a corrigir em PR separada). Por isso o `diff` compara com os IDs pedidos, não com os
  resolvidos.
- Quando o algoritmo passar a consumir o histórico, as contagens de "sugerido" passam a ser
  causadas por ele: os insights precisam normalizar pela exposição.

## Fora da v1

- Interface: os botões trocar look, usei hoje e gostei/não gostei, e o motivo da remoção de peça.
- Backfill de outfits e galeria (`origin: backfill`).
- Rollup e agregados no servidor, e o consumo pelo algoritmo e pelos insights.
- `worn_detected` (peças reconhecidas na foto da avaliação de look do chat).
- Compartilhamento, clique em sugestão de compra e clique em "ver troca" no chat.

## Depois do merge (obrigatório)

1. **Publicar as regras no Firebase**, senão toda escrita é recusada e nada é coletado em produção:

   ```bash
   firebase deploy --only firestore:rules
   ```

   Antes disso, os emissores falham em silêncio (`permission-denied`), sem efeito para o usuário.
   O snapshot inicial é tentado de novo na próxima visita ao dashboard.
2. ~~Incluir `historyEvents` no procedimento de exclusão de conta.~~ Feito: o procedimento de
   [exclusao-de-conta.md](exclusao-de-conta.md) apaga a subcoleção.
