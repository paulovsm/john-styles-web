# Loja headless Fleek Authority — proposição do protótipo

> **Status:** histórico. As seções 1 a 7 são a proposição da Fase 1, escrita
> antes do código. O que mudou na implementação está em
> [Desvios da implementação](#desvios-da-implementação). A loja foi lançada em
> 23/12/2026 (PR 43) e a revisão crítica do dia 24 mudou partes deste desenho:
> para saber o que vale hoje, leia [`loja-revisao-critica.md`](loja-revisao-critica.md).
>
> **Autores:** Claude Code com Napoleon (agente do Guilherme). Revisão: PV.
>
> **Data:** 20/12/2026

## 1. O problema em uma frase

A Fleek vende **três peças** (Camiseta Algodão Egípcio R$ 139,90, Camiseta Tech
Modal R$ 139,90, Polo Piquet Pima Lisa R$ 249,99), em **preto e azul marinho**,
com **~19 unidades em estoque no total**, para um homem que precisa resolver a
semana de trabalho. A loja Nuvemshop (tema Amazonas) apresenta isso como um
catálogo genérico. A nova loja precisa fazer uma coisa: **levar esse homem da
dúvida ("qual das duas camisetas? qual tamanho? vale R$ 139?") ao checkout
da Nuvemshop no menor número de toques**, sem prometer nada que o estoque não
cumpra.

A Nuvemshop continua dona de estoque, pagamento, frete e checkout. A loja nova
é só a vitrine e a decisão.

## 2. O que o repositório já decide por nós

Estudo feito antes da proposta (o que pesa na arquitetura):

| Fato do repo | Consequência para a loja |
|---|---|
| React 19 + Vite + React Router 6 (`createBrowserRouter`), rotas lazy em `src/router.jsx`; landing é a única rota eager. | A loja entra como **rotas lazy novas** (`/loja`, `/loja/:handle`) — o JS da loja não pesa na landing nem no app logado, e vice-versa. |
| Backend = funções `api/*.js` estilo Vercel; `server.js` registra todas automaticamente em dev; plano de migração para Coolify em `docs/migracao-coolify.md`. | A camada da Storefront API vira **uma** função `api/store.js` (com helpers `_storefront.js`), que roda igual na Vercel e no container Coolify. Uma função, não seis, para não inflar o número de funções. |
| SEO: `useDocumentMeta` (meta/OG/JSON-LD no cliente) + SSR de `<head>`/corpo para o blog em `api/blog-page.js` via rewrite no `vercel.json`; `api/sitemap.js` dinâmico; `src/utils/seo.js` com schemas da organização. | A loja reaproveita os três: meta no cliente, **SSR leve do `<head>`** para `/loja*` (título, descrição, OG, canonical e JSON-LD `Product` com preço/estoque reais) e entrada no sitemap atrás de uma flag. |
| `DESIGN.md`: mobile first (360 px, sem overflow em 320 px), Montserrat + Inter, monocromático, raio 4 px em controles / 8 px em cards, sem sombra, WCAG 2.2 AA, sem urgência falsa, tokens em vez de hex no JSX. | A referência aprovada (cinza `#E8E9EB`, grafite `#111827`) é **compatível** com o sistema: entra como dois **tokens escopados** à loja (`--store-canvas`, `--store-ink`) documentados no `DESIGN.md`, não como hex espalhado. |
| Provador (`TryOnPage`) gera a imagem via `api/gemini-image-generate`, que **exige Firebase ID token** e cota por uid; recebe peças do guarda-roupa por `location.state.preselect`. Look do dia (`pickOutfitOfTheDay`) é determinístico sobre o guarda-roupa do usuário. | Provador de convidado **não existe no backend** e abrir geração anônima tem custo e risco de abuso (Gemini). No protótipo, o provador é **entrada visual** (explica e leva ao John Styles); nada é gerado sem conta. |
| `App.jsx` monta Auth/Profile/Wardrobe/Conversation providers em volta do router inteiro. | As rotas da loja ficam dentro deles (sem alterar o `App`), mas **não dependem** deles: visitante sem conta navega e compra. O carrinho tem provider próprio montado só no layout da loja. |
| Rate limit público (`_rateLimit.js`) é persistido no Firestore. | Não usamos no caminho de compra: se o Firestore falhar, a compra não pode cair junto. A função da loja usa limite em memória (lombada, não muro) e só aceita operações de uma lista fechada. |
| `robots.txt` bloqueia `/teste-novo-app/`; `ExperienceProvider` aplica `noindex` no piloto. | A loja nasce em `/loja` com **`noindex` até aprovação** (flag única `STORE_INDEXABLE`). Ligar a flag publica meta `index`, sitemap e JSON-LD sem outra mudança. |
| Landing aponta para `https://loja.fleekauthority.com` (Nuvemshop). | **Não mexemos** nesse link no protótipo. Trocar para `/loja` é decisão de lançamento. |

## 3. Crítica da referência

A referência acerta o tom (limpo, preto, cinza claro, sem foto com texto, sem
degradê) e acerta a tese (vender a semana, não a peça). Onde ela é fraca para
converter **com três produtos e estoque baixo**:

1. **A home "que vende a semana" atrasa a peça.** Com três produtos o catálogo
   *é* o argumento. Um hero narrativo grande empurra as peças para a segunda
   ou terceira tela no celular. **Mudança:** hero de uma frase, sem foto, e a
   vitrine das três peças começa ainda na primeira tela em 360 × 740.

2. **As duas camisetas custam o mesmo e parecem iguais na foto.** O maior
   bloqueio de decisão da loja é "egípcio ou modal?". Um comparativo em tabela
   de especificações não resolve; o homem não decide por gramatura. **Mudança:**
   o comparativo vira **"Qual escolher"**, organizado por situação (dia quente
   e deslocamento, escritório com ar, reunião com cliente / por baixo do
   blazer, quer o mínimo de manutenção), com uma recomendação por linha e link
   direto para a peça. As afirmações sobre tecido ficam genéricas e
   verificáveis (propriedades conhecidas de algodão egípcio, modal e piquet
   pima); números (composição, gramatura) só aparecem se vierem da descrição
   do produto na API.

3. **"Complete sua semana" pressupõe estoque que não existe.** Um kit de cinco
   peças em um tamanho pode simplesmente não estar disponível com ~19 unidades
   distribuídas em 3 produtos × 2 cores × N tamanhos. Um montador que sugere
   um kit e depois falha no carrinho destrói confiança. **Mudança:** o
   montador parte do **tamanho do cliente**, monta a semana **só com o que há
   em estoque naquele tamanho**, mostra explicitamente o que falta ("Polo
   marinho M esgotada — trocamos por preto") e adiciona tudo à sacola numa
   chamada só. Sem desconto inventado: o kit custa a soma das peças. **Para
   produção recomendo** um preço de kit real criado como promoção na
   Nuvemshop — sem incentivo, o kit é só conveniência.

4. **Custo por uso pode soar como justificativa de preço caro.** Mantemos, mas
   como **uma linha** na página do produto, com a premissa explícita ("usando
   uma vez por semana durante um ano: R$ 2,69 por uso"), nunca como widget ou
   argumento central.

5. **Recomendador por altura/peso sem tabela de medidas real é chute.** A API
   não entrega tabela de medidas estruturada. Um recomendador com tabela
   inventada gera troca e devolução. **Mudança:** o recomendador lê uma tabela
   de configuração (`src/storefront/sizeGuide.js`) que **precisa ser
   validada com a tabela oficial da Fleek antes de produção**; a sugestão
   aparece como "sugestão", com o motivo e o que fazer entre dois tamanhos.
   Se a tabela de um produto não existir, o recomendador não aparece.

6. **Provador como convidado é a promessa mais forte e a menos pronta.** Gerar
   imagem sem conta exige endpoint anônimo, limite por IP/dispositivo,
   moderação de foto e custo de Gemini sem dono — nada disso existe. **No
   protótipo:** a entrada aparece na página do produto ("Veja em você"), abre
   uma folha que explica o fluxo e oferece o caminho que funciona hoje (provar
   no John Styles, com conta). Fica claro para o revisor que é visual.

7. **Escassez é real, então não precisa ser encenada.** Com estoque tão baixo,
   "Últimas unidades" é verdade — mas `DESIGN.md` proíbe urgência artificial.
   **Regra:** mostramos disponibilidade por tamanho (disponível / esgotado) e
   "Últimas unidades" apenas quando o estoque real da variante é ≤ 2. Sem
   contador, sem cronômetro, sem número exato.

8. **Bloco John Styles no meio da compra compete com a compra.** **Mudança:** o
   bloco vai **depois** de "Qual escolher" e do montador — quando a decisão de
   peça já foi feita — e vende o pós-compra: "a peça chega; o John monta a
   semana com ela e com o que você já tem".

9. **Frete ausente da referência.** No Brasil, frete é a principal objeção
   antes do checkout. **Acréscimo:** calculadora de CEP na página do produto e
   na sacola, usando `POST /shipping-options` (valor e prazo reais).

10. **Página única sem barra de categorias — correto.** Com três produtos,
    navegação de categorias é ruído. Categorias de ocasião ficam fora da
    navegação (SEO futuro).

## 4. Desenho da experiência

### 4.1 Rotas

| Rota | O que é | Indexação no protótipo |
|---|---|---|
| `/loja` | Página única da loja | `noindex` (flag) |
| `/loja/:handle` | Página de produto (handle = slug da Nuvemshop) | `noindex` (flag) |
| Sacola | Painel (bottom sheet no mobile, lateral no desktop) sobre qualquer rota da loja; `?sacola=1` abre direto | — |
| Checkout | `checkout_url` da Nuvemshop, mesma aba | — |

As rotas da loja são **separadas** das rotas do app logado: não usam
`ProtectedRoute`, `MainLayout` nem o header do app. Têm layout próprio
(`StoreLayout`) com header da loja.

### 4.2 Página única `/loja` — ordem das seções e por quê

Desenhada em 360 px. Cada seção responde a uma pergunta que o cliente faz,
na ordem em que ele a faz.

1. **Header fixo-no-fluxo (sticky, não sobreposto).** Logo Fleek Authority
   legível (ícone + nome), botão "Sacola (n)". Sticky com altura reservada:
   o conteúdo nunca fica por baixo; âncoras usam `scroll-margin-top` igual à
   altura do header, então nenhum título corta atrás dele.
   *Pergunta: "onde estou e onde está minha compra?"*

2. **Abertura (sem foto).** Uma frase de posicionamento + uma linha de apoio +
   CTA "Ver as peças" (âncora). Curta de propósito: no 360 × 740 a vitrine
   começa visível.
   *"Isto é para mim?" — "Básicos para a semana de trabalho."*

3. **Vitrine das três peças.** Cards com foto 4:5 uniforme (imagem da API,
   sem texto sobre a foto), nome, uma linha de uso, preço real, cores
   disponíveis (amostras com rótulo de texto) e estado de estoque real
   ("Esgotado" se nenhuma variante tiver estoque). Card inteiro leva à página
   do produto. Mobile: uma coluna; ≥ 768 px: três colunas.
   *"O que vocês vendem e quanto custa?"*

4. **Faixa de confiança curta.** Três itens em uma linha cada: troca, Pix e
   cartão no checkout seguro da Nuvemshop, frete calculado pelo CEP. Detalhe
   fica no FAQ.
   *"É seguro comprar aqui?" — respondido cedo, sem ocupar tela.*

5. **Qual escolher.** Decisão por situação (ver crítica 2). Cada linha termina
   em link para a peça.
   *"Egípcio ou modal? Polo ou camiseta?"*

6. **Monte sua semana.** Escolha de tamanho → proposta de cinco dias com o
   estoque real naquele tamanho → ajuste de cor por dia → "Adicionar semana à
   sacola" (uma ação). Mostra total e o que foi substituído/indisponível.
   *"Quantas eu levo e como combino?"*

7. **John Styles.** Pós-compra: guarda-roupa digital, look do dia, provador.
   CTA secundário "Conhecer o John Styles" (vai para `/`). Não é rota de
   compra.
   *"E depois que chegar?"*

8. **FAQ.** Troca, prazo, pagamento, tamanho, lavagem, contato
   (contato@fleekauthority.com). `<details>` nativo — acessível e sem JS.
   *Objeções restantes.*

9. **Rodapé.** Contato, link para o app, política de privacidade, CNPJ/razão
   social quando a Fleek fornecer (não inventamos).

### 4.3 Página de produto `/loja/:handle`

Ordem do DOM (= ordem visual no mobile):

1. Voltar à loja (breadcrumb `Loja / Nome`).
2. **Galeria em ordem de decisão.** Ordem = `position` das imagens na
   Nuvemshop. A ordem de decisão recomendada (peça de frente → vestida/caimento
   → detalhe de tecido/gola → costas → outra cor) é **tarefa de catálogo**:
   reordenar as fotos no painel da Nuvemshop, sem código. Mobile: carrossel
   com swipe (scroll-snap nativo) e indicador "1 de 5"; desktop: imagem grande
   + miniaturas. Proporção 4:5 uniforme, `object-fit: cover`, dimensões
   reservadas (sem layout shift). Quando a variante de cor tem imagem
   associada, a galeria pula para ela.
3. **Nome (h1), preço real**, parcelamento só se vier da API (não calculamos
   parcela).
4. **Cor** (botões com rótulo de texto, `aria-pressed`) e **tamanho** (grade de
   botões; esgotado fica visível, riscado e desabilitado com texto "esgotado"
   para leitor de tela; "Últimas unidades" com estoque ≤ 2).
5. **"Qual meu tamanho?"** — recomendador inline (altura + peso + preferência
   de caimento) que seleciona o tamanho sugerido. Ver crítica 5.
6. **Adicionar à sacola** (ação primária única). No mobile, quando o botão sai
   da tela, aparece uma barra fixa inferior com preço + "Adicionar" (respeita
   safe area). Adicionar abre a sacola.
7. **Frete:** CEP → opções reais (nome, prazo, valor).
8. **Custo por uso** (uma linha).
9. **Veja em você** — entrada do provador (folha explicativa; ver crítica 6).
10. **Descrição** vinda da API (HTML sanitizado para um conjunto pequeno de
    tags).
11. **Complete a semana** — as outras duas peças em cards compactos.
12. FAQ curto (troca, lavagem, prazo).

### 4.4 Sacola

- Painel modal (`role="dialog"`, foco preso, Escape fecha, foco volta ao
  acionador). Bottom sheet no mobile, lateral ≥ 768 px.
- Linhas com foto, nome, cor/tamanho, preço unitário, quantidade (− / +) e
  remover. Tudo que mostra preço vem da última resposta da API.
- Subtotal; frete por CEP; **"Finalizar compra"** → `POST /carts/{id}/checkout`
  → `window.location.assign(checkout_url)`.
- Estados: vazia (convite + "Ver as peças"), carregando, erro honesto com
  "Tentar de novo", item que esgotou ("Esta variante esgotou; remova para
  continuar").

### 4.5 O que fica fora do protótipo, e por quê

| Fora | Por quê |
|---|---|
| Provador gerando imagem sem conta | Exige endpoint anônimo, limite, moderação e orçamento de IA. Desenho ainda não aprovado para produção. |
| Login/conta na loja, lista de desejos | A conta é do John Styles; a loja não precisa dela para vender. |
| Preço de kit / cupom / desconto Pix | Regra comercial vive na Nuvemshop; não calculamos nem inventamos desconto. |
| Trocar o link "Loja" da landing e publicar domínio | Decisão de lançamento (PV/Guilherme). |
| Busca, filtros, páginas de categoria/ocasião | Três produtos; categorias de ocasião ficam para SEO futuro. |
| Inglês/espanhol | Catálogo e checkout são em português. Textos da loja em pt-BR; i18n quando houver demanda. |
| Avaliações de clientes | Não existem dados reais; não inventamos. |
| Integração John Styles → recomendar peça da loja dentro do app | Item do backlog ("Connect the app to the store"); o protótipo deixa a camada de dados pronta para isso. |
| Dark mode na loja | A referência aprovada é clara; a loja fixa o tema claro no seu escopo. |

## 5. Arquitetura

### 5.1 Visão geral

```
Navegador (rotas lazy /loja, /loja/:handle)
  └─ src/storefront/storeApi.js  ── fetch ──▶  /api/store?op=…   (mesma origem)
                                                       │
                                           api/store.js (lista fechada de operações,
                                           validação, cache, normalização)
                                                       │
                                                       ▼
                         https://storefront-api.tiendanube.com/2026-11/stores/3645415
```

**Por que um proxy próprio em vez de o navegador chamar a Nuvemshop direto?**

- **Mesma origem:** não dependemos da política de CORS da Nuvemshop.
- **Cache controlado** para leitura de catálogo (CDN + memória) e **nenhum
  cache** em operações de carrinho.
- **Contrato estável:** a normalização acontece no servidor; se a Nuvemshop
  mudar a versão da API (`2026-11`), muda um arquivo.
- **Lista fechada:** a função aceita só as operações da loja — não é proxy
  aberto.
- **SSR do `<head>`** reutiliza a mesma camada.

Custo: um salto a mais por requisição (~dezenas de ms) e uma função a mais.

### 5.2 Camada de dados (`api/_storefront.js` + `api/store.js`)

Operações aceitas (`op`):

| op | Método | Storefront API | Cache |
|---|---|---|---|
| `products` | GET | `GET /products` | memória 60 s + `s-maxage=60, stale-while-revalidate=300` |
| `product` | GET | `GET /products/{id}?fields=variants` (ou por handle) | idem |
| `cart` | GET | carrinho atual | sem cache |
| `cart-create` | POST | `POST /carts` | sem cache |
| `cart-add` | POST | `POST /carts/{id}/line-items` | sem cache |
| `cart-update` / `cart-remove` | POST | endpoints de linha, se existirem | sem cache |
| `checkout` | POST | `POST /carts/{id}/checkout` | sem cache |
| `shipping` | POST | `POST /shipping-options` | sem cache |

Regras:

- **Nunca inventar preço/estoque.** Não existe catálogo estático de fallback
  no código. Se a API falhar e não houver resposta em cache válida, a função
  responde `503 STORE_UNAVAILABLE` e a interface mostra erro honesto ("Não
  conseguimos carregar as peças agora. Tente de novo em instantes." + botão +
  e-mail de contato).
- **Stale controlado:** o cache em memória pode servir uma resposta real de
  até 10 min durante uma falha da API (stale-if-error), marcada `stale: true`.
  Preço desatualizado por minutos é aceitável para *vitrine*; **adicionar à
  sacola e checkout sempre vão ao vivo**, e a Nuvemshop revalida estoque no
  checkout. Passado o limite, erro.
- **Novos produtos aparecem sozinhos:** a vitrine lista o que `GET /products`
  devolve (publicados), ordenado pelos três IDs conhecidos primeiro e o resto
  depois. Textos editoriais ("uma linha de uso", "Qual escolher") são
  indexados por ID; produto novo sem texto editorial usa a descrição curta da
  API e simplesmente não aparece no comparativo.
- **Timeout** de 8 s para a Nuvemshop; erros da Nuvemshop viram códigos
  nossos sem vazar detalhes.
- **Limite em memória** para operações de escrita (por IP, janela de 1 min).

### 5.3 Carrinho persistido

- `localStorage['fleek-store-cart']` guarda **apenas o id do carrinho**. Tudo
  o que a sacola mostra (preço, quantidade, disponibilidade) vem da API,
  relida ao abrir a loja e de novo antes do checkout.
- Primeira adição cria o carrinho (`cart-create`) e adiciona a linha.
- Se o carrinho expirou/foi finalizado (404 da API), o id é descartado e um
  novo carrinho é criado na próxima adição — o cliente vê a sacola vazia com
  aviso, nunca uma sacola fantasma.
- Estado no `StoreCartProvider` (montado só no `StoreLayout`), com operações
  serializadas para não haver corrida entre cliques.

### 5.4 SEO

- **Meta no cliente** via `useDocumentMeta` (título, descrição, canonical
  `https://fleekauthority.com/loja…`, OG com imagem real do produto).
- **JSON-LD:** `Organization`, `WebSite`, `BreadcrumbList`; na home da loja
  `ItemList` dos produtos; na página de produto `Product` com
  `offers` (`AggregateOffer` ou `Offer` por variante) com preço, `priceCurrency`
  BRL e `availability` reais. Sem `aggregateRating` (não temos avaliações).
- **SSR do `<head>`** (`api/store-page.js` + rewrite `/loja` e
  `/loja/:handle` no `vercel.json`): lê `dist/index.html`, troca título,
  descrição, OG, canonical, robots e JSON-LD pelos do produto e devolve o
  HTML. O corpo continua sendo o SPA. Garante preview correto em WhatsApp/
  Instagram e meta correta para crawlers que não executam JS. Se a API cair,
  devolve o `index.html` padrão (nunca meta com preço inventado).
- **Sitemap:** `/loja` e as páginas de produto entram quando
  `STORE_INDEXABLE=true`.
- **Robots:** enquanto a flag estiver desligada, `noindex, nofollow` em meta
  (cliente e SSR).
- **Categorias de ocasião:** fora da navegação; quando houver, serão
  landing pages próprias (`/loja/para/reuniao-com-cliente`) — fora do
  protótipo.

### 5.5 Acessibilidade e mobile

- 360 px primeiro, nada quebra em 320 px, sem `100vw`.
- Header sticky com altura fixa conhecida; `scroll-margin-top` nas seções;
  título da página de produto nunca atrás do header.
- Um `h1` por página; seções com `h2`; cards com `h3`.
- Seletores de cor/tamanho como grupos de botões com `aria-pressed` e rótulo
  textual (cor nunca só por amostra); esgotado comunicado em texto.
- Alvos ≥ 44 × 44 px; inputs de CEP/altura/peso com 16 px, `inputMode`
  numérico e `autoComplete="postal-code"`.
- Sacola e folhas: diálogo com foco preso, Escape, retorno do foco.
- Mudanças de estado (item adicionado, frete calculado, erro) anunciadas em
  região `aria-live="polite"`.
- `prefers-reduced-motion` respeitado (herdado do global).
- Imagens: `width`/`height` reservados, `loading="lazy"` exceto a primeira,
  `decoding="async"`, `srcset` quando a API oferecer tamanhos.

### 5.6 Visual

> Substituído em 24/12: a loja usa os tokens globais do app, com fundo branco.
> Ver `DESIGN.md` §7.5.

- Escopo `.store` com tokens próprios documentados no `DESIGN.md`:
  `--store-canvas: #E8E9EB` (fundo uniforme), `--store-surface: #FFFFFF`
  (cards), `--store-ink: #111827` (texto e ação), `--store-muted` (apoio,
  contraste ≥ 4,5:1 sobre o canvas).
- Montserrat em títulos e preço; Inter no corpo (já carregadas).
- Botões: preto/grafite preenchido para a ação primária, contorno para a
  secundária, raio 4 px. Cards raio 8 px, sem sombra, sem degradê, sem azul.
- Fotos sempre limpas, sem texto sobreposto.

### 5.7 Testes

- `api/_storefront.test.js`: normalização (preço, estoque por variante,
  imagens, handle), erro/timeout → `STORE_UNAVAILABLE`, cache e stale-if-error,
  lista fechada de operações, validação de entrada.
- `storeApi`/carrinho: criação, adição, expiração do carrinho, persistência
  só do id.
- Utilitários puros: disponibilidade de variantes, recomendador de tamanho,
  montador da semana (com estoque parcial), custo por uso, JSON-LD.
- Componentes: vitrine (loading/erro/sucesso), seletor de variante
  (esgotado desabilitado), página de produto (adicionar à sacola), sacola
  (vazia, checkout).

## 6. Riscos e trade-offs

| Risco | Mitigação |
|---|---|
| Storefront API tokenless é recente; contrato pode mudar. | Versão fixada (`2026-11`) em uma constante; normalização num único arquivo com testes. |
| Estoque muito baixo → kit indisponível, oversell. | Montador só propõe o que há; checkout da Nuvemshop é a verdade final. |
| Tabela de medidas provisória gera troca. | Bloqueio de produção explícito; recomendador some sem tabela. |
| Custo/latência de uma função extra. | Cache de CDN e memória para leitura; escrita é rara. |
| SEO de SPA. | SSR do `<head>` + JSON-LD; corpo em SPA é aceitável para 4 URLs. |
| Rate limit em memória não protege contra abuso distribuído. | Escritas só criam carrinho na Nuvemshop (sem custo para nós); aceitável no protótipo. |

## 7. Plano da Fase 2

1. Camada de dados (`api/_storefront.js`, `api/store.js`) com testes.
2. Cliente (`src/features/store/storeApi.js`) e `StoreCartProvider`.
3. Layout, home `/loja`, página de produto, sacola.
4. Recomendador, montador, frete, provador (entrada visual), custo por uso.
5. SEO (meta, JSON-LD, SSR de head, sitemap atrás da flag).
6. Revisão crítica em 320/360/768/1280 px, estados vazio/erro, teclado.
7. PR contra `main`, sem merge.

## Desvios da implementação

O que a API real mostrou na Fase 2 e mudou o desenho (respostas capturadas em
20/12/2026 estão em `src/storefront/__fixtures__/storefront.js`).

1. **Sacola, frete e checkout vão direto do navegador para a Storefront API;
   só o catálogo passa por `/api/store`.** A API responde
   `Access-Control-Allow-Origin: *` e limita **120 requisições por janela, por
   endereço** (`x-ratelimit-limit: 120`). Pelo proxy, todos os compradores
   dividiriam o limite do IP do servidor. A §5.2 previa proxy para tudo; o
   proxy ficou só de leitura (cache, SSR, stale-if-error) e o limite em
   memória deixou de ser necessário — não há escrita passando por nós.

2. **A API aceita no carrinho variante esgotada e quantidade acima do
   estoque** (devolve a linha com `availability.status` =
   `out_of_stock` / `insufficient_stock`). Consequências: a página de produto
   bloqueia tamanho esgotado e não adiciona além do estoque real menos o que
   já está na sacola; a sacola desabilita "+" no limite, marca a linha com
   problema e **não abre o checkout** enquanto houver linha bloqueada; antes
   de abrir o checkout a sacola é revalidada na API.

3. **Frete é cotado por variante (`variant_id` + `quantity`), não por
   carrinho** (`/carts/{id}/shipping-options` não existe; vários itens no
   corpo são recusados). Somar cotações de itens daria um valor falso. Por
   isso a calculadora fica na página do produto; a sacola diz "Frete
   calculado no checkout, antes do pagamento".

4. **Cores sem nenhum estoque são escondidas.** A API lista Branco (3
   peças), Verde Escuro (polo) e Azul Royal (modal) com estoque zero em todos
   os tamanhos. Mostrar essas cores leva a beco sem saída; elas reaparecem
   sozinhas quando houver estoque. Tamanhos esgotados de uma cor disponível
   continuam visíveis (riscados), porque saber que o tamanho existe é
   informação.

5. **Fotos:** desde 23/12 são dez fotos do fornecedor Sua Fábrica, em PNG com
   fundo transparente, escolhidas e aprovadas pelo Guilherme. O quadro é 11:14
   com `object-fit: contain` sobre `--c-subtle`: uniforme e sem cortar a peça. O
   CDN da Nuvemshop entrega WebP redimensionado trocando o sufixo do arquivo
   (`-320-0.webp`, `-480-0.webp`, `-640-0.webp`), e a vitrine baixa cerca de
   20 KB por foto. No painel, cada cor tem uma foto ligada, a da frente. O que
   cada foto mostra, inclusive as costas, está em `PHOTO_VIEWS`
   (`src/storefront/config.js`). Se os dois discordarem, vale o painel.

6. **Descrição:** as três peças têm texto próprio, aprovado pelo Guilherme, em
   `PRODUCT_EDITORIAL` (`src/storefront/config.js`). Uma peça nova, sem texto
   próprio, mostra a descrição da Nuvemshop, que vem com marcação colada do Word.
   A loja não injeta HTML de terceiros (`dangerouslySetInnerHTML`): converte em
   parágrafos de texto e remove "Código do produto / Ref". "Composição:" sai do
   texto e aparece em linha própria, só na página do produto, nunca nos blocos da
   página inicial.

7. **Produto pelo endereço:** a URL da loja usa o mesmo slug da Nuvemshop
   (`/loja/<handle>`), o que facilita redirecionar as URLs antigas. O servidor
   procura o produto na lista que já tem em memória: endereço inventado não vira
   consulta à API.

8. **Botões da loja** usam classes próprias (`.st-btn`, raio 4 px, conforme
   `DESIGN.md` §4.6) em vez de `components/common/Button` (pill, dívida
   conhecida). Convergir os dois quando o `Button` adotar o raio do sistema.

9. **A loja não espera o Firebase Auth** (desde 24/12). As rotas continuam dentro
   do `AuthProvider`, mas quem entra por `/loja` vê a página antes da resposta do
   login. As telas que precisam da sessão esperam por conta própria
   (`ProtectedRoute`, `AdminRoute`). A página inicial ainda espera.

10. **`/loja#semana` e outras âncoras** só existem depois que o catálogo
    chega; a página rola até a âncora quando os dados carregam.

### Pendências de conteúdo e catálogo (sem código)

- **Tabela de medidas oficial** para substituir a provisória em
  `src/storefront/sizeGuide.js` — bloqueio para produção.
- **Validar com a Fleek** os textos de política (`STORE_FAQ`,
  `TRUST_POINTS` em `src/storefront/config.js`): prazo de troca, cuidados de
  lavagem, formas de pagamento.
- **Fotos na Nuvemshop:** o Algodão Egípcio tem só a frente, e nenhuma peça tem
  foto de detalhe.
- Os `alt` das imagens vêm vazios da API; a loja gera um texto a partir do
  nome e da cor. Preencher o alt no painel melhora SEO de imagem.
