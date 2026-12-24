# Loja antiga no Google: levar para a loja nova

> **Status:** pronto e desligado · **Decide:** Guilherme · **Revisa e mergeia:** PV
>
> Mergear esta PR não muda nada na loja antiga. O redirecionamento só começa
> quando alguém colar uma linha no painel da Nuvemshop.

## O problema

A vitrine antiga, `loja.fleekauthority.com`, continua no Google com as mesmas
peças da loja nova, `fleekauthority.com/loja`. Quem busca pode cair nela, e as
duas disputam o mesmo resultado.

## O que o script faz

[`public/loja-antiga.js`](../public/loja-antiga.js) roda dentro da loja antiga e
leva para a nova quem chega pela vitrine.

| Na loja antiga | Vai para |
|---|---|
| Página inicial, busca, lista de produtos e as sete categorias | `fleekauthority.com/loja` |
| `/produtos/<peça>` | `fleekauthority.com/loja/<peça>` |
| `/produtos/<peça>?variant=<id>` | a mesma peça, com a cor e o tamanho do link |

Todo o resto fica onde está: checkout, sacola, conta, pedidos, políticas e
contato. **O checkout da loja nova roda em `loja.fleekauthority.com/checkout`**,
por isso o domínio antigo continua ligado à Nuvemshop.

## Como ligar

Só com o "sim" do Guilherme e só **depois que a PR 42 estiver no ar**. Até lá, o
`robots.txt` não deixa o Google ler o catálogo da loja nova: ele trocaria uma
página que funciona por uma que diz "Loja indisponível".

1. Abra `https://fleekauthority.com/loja-antiga.js`. Precisa aparecer o código do
   script, não a página do app.
2. No Search Console, inspecione `https://fleekauthority.com/loja` e use "Testar
   URL publicada". A captura de tela precisa mostrar as peças.
3. No Google Tag Manager da loja antiga, crie uma tag do tipo "HTML
   personalizado" com a linha abaixo, acionada na exibição de todas as páginas, e
   publique. A Nuvemshop explica
   [como adicionar um script pelo Tag Manager](https://atendimento.nuvemshop.com.br/pt_BR/12313-codigos-externos/como-adicionar-um-script-na-nuvemshop-usando-o-google-tag-manager-gtm).

   ```html
   <script src="https://fleekauthority.com/loja-antiga.js"></script>
   ```

4. Faça a conferência abaixo, no celular e no computador.

## Como conferir

- `loja.fleekauthority.com` abre `fleekauthority.com/loja`.
- Um link antigo de peça, com cor e tamanho, abre a mesma escolha na loja nova.
- **Uma compra pela loja nova passa pelo checkout e termina normalmente.**
- As políticas e o contato da loja antiga continuam abrindo.

Nas semanas seguintes, a busca `site:loja.fleekauthority.com` deve mostrar cada
vez menos páginas.

## Como desligar

Pause a tag no Tag Manager e publique.

## Para sumir do Google mais rápido (opcional)

Depois que `/loja` aparecer no Google, a ferramenta
[Remoções](https://support.google.com/webmasters/answer/9689846) do Search Console
esconde tudo o que começa com `https://loja.fleekauthority.com/` por cerca de seis
meses. É tempo para o Google aprender o endereço novo.

## O que não fazer

- **Bloquear a loja antiga no `robots.txt`:** o Google não veria o
  redirecionamento.
- **Tirar o domínio antigo da Nuvemshop, ou apontá-lo para outro servidor:** o
  checkout para de funcionar.
- **Despublicar as peças na Nuvemshop:** a loja nova lê o catálogo de lá.

## Por que não um redirecionamento 301

É o que o Google prefere, mas a Nuvemshop só redireciona
[dentro da própria loja](https://atendimento.nuvemshop.com.br/pt_BR/12315-redirecionamento-301/como-fazer-um-redirecionamento-na-minha-loja).
O Google [aceita o redirecionamento por JavaScript](https://developers.google.com/search/docs/crawling-indexing/301-redirects)
quando não há outro caminho, mas avisa que pode deixar de ver algum.

## Limites

- Quem chega vê a loja antiga por um instante.
- Robôs que não rodam JavaScript continuam lendo a loja antiga.
- Os links de anúncios e catálogos ligados à Nuvemshop (Google Shopping, Meta)
  apontam para a loja antiga e passam a terminar em outro domínio. Antes de ligar,
  veja se algum desses canais está em uso.
- Categoria nova criada na Nuvemshop precisa entrar na lista do script.
