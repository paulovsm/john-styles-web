# Loja: revisão crítica de dezembro de 2026

> **Data:** 24/12/2026 · **PR:** 42 · **Decide:** Guilherme · **Revisa e mergeia:** PV
>
> Este arquivo diz o que vale hoje na loja e por quê. O desenho original está em
> [`loja-headless-prototipo.md`](loja-headless-prototipo.md).

## Como a revisão foi feita

Doze temas, um especialista (agente de IA) por tema. Dez entregaram: experiência,
acessibilidade, design system, conteúdo e fotos, busca (SEO), busca por IA (GEO),
compra por agentes, segurança e resiliência, código, e legal. **Performance** e
**conversão e medição** pararam no limite de uso e ficaram para outra PR, por
decisão do Guilherme.

Não houve rodada de discussão entre os especialistas nem revisor separado: o
limite chegou antes. Quem implementou consolidou os relatórios, e os conflitos
entre eles estão em [Descartado](#descartado-e-o-motivo). Muitos achados se
repetem de um tema para o outro; cada correção foi feita uma vez.

## Decisões do Guilherme

- **Composição:** valem os números do fornecedor Sua Fábrica. Egípcio 93%
  algodão egípcio e 7% elastano; Polo 95% algodão Pima e 5% elastano; Tech Modal
  91% modal e 9% elastano. A etiqueta física ainda vai confirmar. A Nuvemshop
  continua com os números antigos (100% e 97/3) e ninguém edita sem o "sim" dele.
- **Fotos:** as dez fotos do fornecedor que já estão na Nuvemshop, aprovadas.
- **Texto das peças:** "Sobre a peça" mostra o título e os três parágrafos que ele
  aprovou em 24/12/2026, palavra por palavra. Ficam em `PRODUCT_EDITORIAL`
  (`src/storefront/config.js`), e mudar a descrição no painel da Nuvemshop não
  muda mais essa seção. Os percentuais continuam só em "Composição". A frase curta
  para o Google é outro campo do painel e não mudou.
- **Semana de trabalho:** varia peça e cor, não repete a mesma peça e cor em dias
  seguidos e usa só estoque real.
- **Loja → provador:** abre com a peça da loja escolhida, sem guarda-roupa nesse
  caminho, e avisa do login antes de sair da loja.
- **Página inicial:** leva à loja desde a primeira tela.
- **Sacola pronta por link:** o assistente manda as peças num link, e a pessoa
  confere antes de pagar.
- **Quem vende:** nome empresarial, CNPJ e endereço no rodapé da loja. Os dados
  foram enviados e aprovados por ele em 24/12/2026 e ficam em `STORE_LEGAL`
  (`src/storefront/config.js`).
- **Um design system só** para loja, página inicial e app.

## O que mudou, por tema

| Tema | O que estava errado | O que foi feito |
|---|---|---|
| Experiência | A loja escolhia um tamanho pela pessoa. Falha ao adicionar não aparecia. "Voltar" e recarregar perdiam a escolha. | Tamanho só com escolha da pessoa. Erro ao lado do botão. Cor e tamanho no endereço. Tamanhos em estoque no cartão da vitrine. |
| Acessibilidade | Foco perdido ao mexer na sacola, conteúdo cortado com zoom, mudanças sem aviso para leitor de tela. | Foco sempre visível e no lugar certo, sacola que rola em janela baixa, avisos para leitor de tela, toque de 44 px. |
| Design system | Paleta própria com "preto" azulado, cabeçalho diferente, margens que não chegavam à tela. | Tokens globais do app, cabeçalho e botões da página inicial, `.theme-light` para o que nunca escurece. |
| Conteúdo e fotos | Frases que a composição desmente, foto de outra cor, promessa de caimento sem tabela oficial. | Textos corrigidos, texto próprio das três peças, foto acompanha a cor, sugestão de tamanho apresentada como referência. |
| Busca (SEO) | O `robots.txt` impedia o Google de ler o catálogo. Sem cor, tamanho nem "masculina" nos dados. | Leitura liberada, dados por cor e tamanho, títulos que dizem para quem é, `/loja/` com barra no fim, 503 quando a API cai. |
| Busca por IA (GEO) | Quem não roda JavaScript recebia uma página vazia. | A página inteira em texto e links no HTML, com as mesmas palavras da tela. |
| Compra por agentes | Link de tamanho esgotado abria outra cor. A quantidade não somava. | Cada cor e tamanho em estoque tem link próprio. Link de esgotado diz que esgotou. Preço, estoque e frete sem login. Um link só abre a sacola pronta. |
| Segurança e resiliência | Arquivo que não carregava virava erro em inglês. Google travado deixava a loja em branco. Endereço inventado gastava a cota da API. | Tela própria com "Recarregar". Loja sem esperar o login. Uma cópia do catálogo no servidor. |
| Código | Dois carrinhos com duas abas, sacola parada depois do pagamento, plano do Coolify sem as páginas da loja. | Uma sacola só, aviso depois do pagamento, uma lista de endereços para a Vercel e para o `server.js`. |
| Legal | "Troca em 7 dias" descrevia errado o direito. Privacidade não falava da loja. O site não dizia quem vende. | Devolução em 7 dias separada da troca. Seção da loja na página de privacidade. Nome empresarial, CNPJ e endereço no rodapé, como pede o Decreto 7.962/2013. |

## Monte sua semana

**Por que saía quase tudo azul marinho.** Foram duas causas. A primeira é
estoque: no tamanho M só a polo tem preto, e é uma unidade. A segunda era erro de
lógica: sem a peça do dia, o código pegava a variante com mais estoque e depois
"a mesma de ontem". Por isso o Egípcio se repetia na quinta e na sexta, com a
polo azul marinho livre.

**A regra agora, nesta ordem:**

1. Só estoque real, e o maior número de dias que ele permite.
2. Nunca a mesma peça na mesma cor em dias seguidos. Antes disso, o dia fica
   vazio e a tela avisa.
3. Cores alternadas. Se uma cor é escassa, ela quebra a sequência da outra.
4. Modelo diferente do dia anterior.
5. Mais peças diferentes, em vez de unidades repetidas.
6. Peça que combina com o dia: Tech Modal, leve, abre e fecha a semana; Egípcio,
   mais estruturado, na terça e na quinta, dias comuns de reunião; Polo na quarta.

**Resultado com o estoque de 24/12:**

| Tamanho | Segunda | Terça | Quarta | Quinta | Sexta |
|---|---|---|---|---|---|
| P | Egípcio preto | Egípcio marinho | – | – | – |
| M | Modal marinho | Egípcio marinho | Polo preta | Egípcio marinho | Polo marinho |
| G | Modal preto | Egípcio marinho | Polo preta | Egípcio marinho | Modal preto |
| GG | Polo preta | Egípcio preto | Polo marinho | Egípcio preto | – |

Em M continua com mais marinho porque não há outro preto. Repor preto em M é o que
muda isso.

## Desconto progressivo

Promoção da Nuvemshop, na loja inteira, com peças combinadas entre produtos:

| Peças na sacola | Desconto | Camiseta (R$ 169,90) | Polo (R$ 249,99) |
|---|---|---|---|
| 1 ou 2 | – | R$ 169,90 | R$ 249,99 |
| 3 ou 4 | 16% | R$ 142,72 | R$ 209,99 |
| 5 ou mais | 20% | R$ 135,92 | R$ 199,99 |

- **Onde aparece:** faixa e cartões de `/loja`, página da peça, "Monte sua
  semana", sacola e a versão sem JavaScript.
- **Regra num lugar só:** faixas em `DISCOUNT_TIERS` (`src/storefront/config.js`),
  contas em `src/storefront/discount.js`. O preço base vem sempre da API.
- **Quem desconta de verdade é a Nuvemshop.** A API não publica a regra da
  promoção. Mudou ou acabou no painel, é preciso mudar `DISCOUNT_TIERS` também.
- **Conta:** o desconto sai do subtotal de todas as peças, arredondado uma vez. O
  preço por peça é arredondado à parte, então preço por peça vezes quantidade pode
  diferir do total em um centavo (3 camisetas: total de R$ 428,15).
- **Na sacola:** se a API já responder com um desconto, vale o número dela, sem
  descontar duas vezes.

## Loja → provador

**Causa:** o link abria o provador comum. O botão de gerar precisa de uma foto e
de uma peça, e nenhuma peça vinha escolhida. Depois do login, a pessoa caía no
painel do app.

**Agora:** a peça vai no endereço
(`/try-on?loja=<peça>&cor=<cor>&tamanho=<tamanho>`) e passa por login,
confirmação de e-mail e cadastro. A pessoa confirma a foto dela e gera. O
provador sem conta continua fora.

## O que buscadores e assistentes recebem

- `/loja` e `/loja/<peça>` respondem com o texto inteiro no HTML e com dados
  estruturados por cor e tamanho. `api/_storeBody.js` e a tela leem os mesmos
  textos (`src/storefront/config.js`).
- `/loja/<peça>?variante=<id>` abre com cor e tamanho escolhidos.
- `/loja?sacola=<id>-<quantidade>,<id>-<quantidade>` abre a loja com a sacola
  pronta. Nome, preço e estoque vêm do catálogo, nunca do link. A sacola diz o que
  esgotou, e só o toque da pessoa leva ao checkout. O formato está na dúvida sobre
  assistentes, em `/loja`.
- `/api/store?op=products` devolve o catálogo ao vivo em JSON.
- `/loja/<peça>/foto.png` é a foto para prévia de link: a foto do fornecedor sobre
  o fundo claro da loja, porque a original tem preto por baixo da transparência.
- O texto não informa quantidade em estoque: ele é citado muito depois de lido.

## Descartado, e o motivo

- **`llms.txt`, guia para agentes e versões em Markdown:** sem efeito demonstrado.
  O HTML com texto resolve para todos, e uma dúvida na própria loja explica a
  compra com assistente.
- **MCP ou UCP próprios** (as portas de compra para assistentes): a Nuvemshop já
  tem as dela. Duplicar viraria manutenção para três produtos.
- **`FAQPage` nos dados estruturados:** segundo a revisão de busca, o Google deixou
  de mostrar esse resultado em 2026.
- **Página por ocasião:** com três peças seriam páginas rasas.
- **Escurecer a foto para "carimbar" no fundo:** as fotos novas são recortadas, e
  não precisa.
- **Frete na sacola:** a API cota por peça. Somar cotações daria um valor falso.
- **Filtro de tamanho na vitrine:** com três peças, o tamanho no cartão basta.
- **Quantidade exata em estoque na tela:** já havia decisão contrária.
- **Unir botão e campos da loja aos do app agora:** os do app ainda têm formato de
  pílula, contra o `DESIGN.md`. Virou pendência.
- **Banner de cookies:** a loja só usa o necessário para funcionar.
- **Travar o checkout em domínios conhecidos:** pararia as vendas se a Nuvemshop
  trocasse o domínio.

## Pendências da experiência e da venda

Por decisão do Guilherme, esta lista só tem o que muda a experiência ou a venda.
Nada abaixo foi implementado.

**Com o fornecedor**

1. Tabela de medidas oficial. O Guilherme já pediu; a da loja é provisória.
2. Foto da etiqueta de cada peça, para confirmar a composição. Depois, corrigir a
   Nuvemshop com o "sim" dele.
3. Fotos de detalhe das três peças e costas do Egípcio.

**Com o Guilherme**

4. Quem paga o envio da devolução, e se há troca além dos 7 dias.
5. Onde vale o "Frete grátis SP" que a cotação devolve.
6. Se há desconto no Pix ou no boleto.
7. Confirmar que comprar sem conta está liberado no checkout da Nuvemshop.

**No produto**

8. Quem vem da loja só para provar pular o cadastro de estilo.
9. Um botão e um logotipo só no app inteiro.
10. Tela de erro própria também nas outras páginas do app.

**Já resolvido na Nuvemshop**, conferido na API em 24/12/2026: SKU, peso e medidas
das três peças, e a foto da frente ligada a cada cor à venda.

## Para outra PR

Os dois relatórios ficaram em rascunho, sem revisão.

- **Performance.** A espera do login na loja já saiu nesta PR. Continuam abertos:
  catálogo dentro do HTML, conteúdo que pula enquanto a página carrega, página
  inicial que espera o login, código do app que a loja baixa sem usar e fontes
  servidas do próprio domínio.
- **Conversão e medição.** Nada mede visitas nem passos da compra hoje. O rascunho
  também sugere mostrar as parcelas com juros antes do checkout, dizer onde o frete
  é grátis e lembrar o tamanho de uma peça para outra.

## O que não deu para testar aqui

- Login real com Google, Facebook e Apple, e o link do e-mail de confirmação.
- Uma imagem gerada de verdade pelo provador.
- A prévia no WhatsApp e no Instagram.
- Uma compra real até o fim e a volta à sacola depois do pagamento.
- Leitores de tela em aparelho (TalkBack e VoiceOver).
- O site publicado: `fleekauthority.com` e a loja da Nuvemshop não são acessíveis
  do ambiente onde o código foi escrito.
