# Exclusão de conta

Procedimento para quando um usuário pede, pelo e-mail de contato da Política de Privacidade
(seção "Retenção e exclusão"), a exclusão da conta e dos dados associados.

O trabalho é feito pelo script `scripts/delete-account.mjs` (núcleo em
`api/_accountDeletion.js`, testado em `api/_accountDeletion.test.js`). Ele usa o Admin SDK, então
roda só na máquina do operador, com a service account.

## Antes de rodar

1. **Confirme que o pedido veio do dono da conta.** O pedido deve vir do mesmo e-mail da conta.
   Se vier de outro endereço, peça para o usuário escrever a partir do e-mail cadastrado (ou
   comprovar a titularidade de outro jeito) antes de excluir qualquer coisa.
2. Tenha no `.env.local` (ou no ambiente):
   - `FIREBASE_SERVICE_ACCOUNT`: o mesmo usado por `npm run admin:set` (JSON literal ou base64);
   - o bucket do Storage: `VITE_FIREBASE_STORAGE_BUCKET` (já existe no `.env.local` do app),
     `FIREBASE_STORAGE_BUCKET` ou o argumento `--bucket=<nome>`.
3. Rode na raiz do `john-styles-web`, com `npm ci` feito.

## Passo a passo

### 1. Dry-run (padrão)

```bash
npm run account:delete -- usuario@exemplo.com
# ou pelo uid
npm run account:delete -- AbC123uid
```

Sem `--yes` nada é alterado: o script só lê e lista o que seria apagado:

- uid, e-mail e se o usuário existe no Firebase Auth;
- `users/{uid}` e a contagem de documentos por subcoleção (`data`, `wardrobe`, `gallery`,
  `outfits`, `historyEvents`, `private`...);
- quantos arquivos existem em `users/{uid}/` no Storage;
- se a Google Agenda está conectada;
- comentários do blog enviados com o e-mail (id, status e post), e registros da auditoria de
  admins com o e-mail;
- o que é **mantido** (veja abaixo).

Confira se o uid/e-mail é o certo. Se houver comentários aprovados, leia-os no painel do blog
(`/admin/blog`): se o texto tiver dados pessoais (nome completo, telefone...), use
`--delete-comments` no passo 2.

### 2. Exclusão

```bash
npm run account:delete -- usuario@exemplo.com --yes
# apagando também os comentários aprovados em vez de anonimizá-los
npm run account:delete -- usuario@exemplo.com --yes --delete-comments
```

O script imprime o inventário, cada etapa com `[ok]`, `[skipped]`, `[warning]` ou `[failed]` e
o resultado: `exclusão concluída` ou `exclusão INCOMPLETA` (código de saída 1).

### 3. Se terminou incompleta

Rode **o mesmo comando de novo**. O script é idempotente: o que já foi apagado aparece como
`skipped` e ele termina o resto. O usuário do Firebase Auth só é apagado quando todas as outras
etapas deram certo, justamente para que o e-mail continue resolvendo o uid na segunda rodada.

Se o usuário já não existe no Auth (por exemplo, foi apagado à mão no console) e sobrou algo,
rode pelo **uid**: com o e-mail sozinho o script não tem como achar `users/{uid}` e só trata os
comentários do blog.

## O que é apagado, e em que ordem

| # | Onde | O quê |
|---|------|-------|
| 1 | Google | O refresh token da Google Agenda (`users/{uid}/private/googleCalendar`) é revogado em `https://oauth2.googleapis.com/revoke`, o que também tira o acesso do app na conta Google do usuário. Vem antes da etapa 5 porque o token mora em `private`. |
| 2 | Storage | Tudo em `users/{uid}/`: fotos das peças (original, recorte, miniatura), galeria, foto de modelo da prova virtual, imagens do histórico de looks. |
| 3 | Firestore `blogComments` | Comentários enviados com o e-mail da conta. Pendentes e rejeitados são apagados; aprovados são anonimizados (veja abaixo) ou apagados com `--delete-comments`. |
| 4 | Firestore `blogAdminAudit` | Se o usuário era admin do blog, o e-mail dele (`targetEmail`) é removido dos registros de concessão/revogação. |
| 5 | Firestore `users/{uid}` | O documento e **todas** as subcoleções, com `recursiveDelete`: perfil, histórico de chat e `usageLimits` (`data`), `wardrobe`, `gallery`, `outfits`, `historyEvents` e `private` (conexão com a agenda e contexto do dia em cache). O Firestore não apaga subcoleções em cascata; por isso o delete recursivo. |
| 6 | Firebase Auth | O usuário (login Google/Facebook/Apple, nome, e-mail, foto). Sempre por último. |

Se a revogação na Google falhar (rede, Google fora), a exclusão **segue**: o token é apagado na
etapa 5 e ninguém mais consegue usá-lo. O resumo mostra um aviso; nesse caso, peça ao usuário para
conferir em https://myaccount.google.com/permissions e remover o acesso do John Styles, se ainda
aparecer. Um token que a Google já não reconhece (revogado antes, expirado) conta como sucesso.

O refresh token nunca é impresso.

## O que fica, e por quê

- **Comentários aprovados do blog** (padrão): o comentário é público e faz parte da conversa do
  post; apagá-lo pode deixar respostas sem contexto. Por isso ele é **anonimizado**: o nome vira
  "Leitor anônimo", o e-mail é removido (`email: null`, `anonymizedAt` registrado) e o texto fica.
  Sem nome e sem e-mail ele deixa de identificar a pessoa. Se o texto em si identificar (nome,
  telefone, endereço), use `--delete-comments`. Comentários não são ligados ao uid, só ao e-mail
  digitado no formulário; o script procura pelo e-mail da conta.
- **Posts e imagens do blog** (`blogPosts` com `createdBy`/`updatedBy` e Storage `blog/{uid}/`):
  só existem se o usuário era admin do blog. São conteúdo editorial publicado do site, não dados
  pessoais do usuário, e apagá-los quebraria posts no ar. O dry-run mostra as contagens. O uid que
  fica nesses campos é um identificador opaco que deixa de apontar para uma pessoa quando o Auth é
  apagado. Se for preciso remover, faça pelo painel do blog.
- **Auditoria de admins**: o registro fica (segurança), só o e-mail sai; `actorUid`/`targetUid`
  ficam pelo mesmo motivo acima.
- **`rateLimits`**: guarda só um hash do IP por janela de tempo, sem uid ou e-mail. Nada a apagar.

## Fora do alcance do script (conferir à mão)

- **n8n**: o chat envia `userId` e o histórico da conversa a cada mensagem. Se o workflow do n8n
  guardar memória ou logs por `userId`, apague lá também (as execuções antigas ficam no histórico
  de execuções do n8n).
- **Google Gemini**: as chamadas não guardam dados por usuário do nosso lado.
- **Dados no navegador**: o app guarda uma cópia local (localStorage) que é limpa quando o usuário
  sai da conta. Diga isso ao usuário (modelo abaixo).
- **E-mails recebidos**: a caixa de entrada do contato (o próprio pedido de exclusão, contatos do
  formulário "Para empresas") não é tocada. Guarde o pedido e a resposta como registro do
  atendimento.

## Resposta ao usuário

Responda depois de um `exclusão concluída`, no mesmo fio do pedido. Modelo:

> Olá, [nome].
>
> Sua conta no John Styles foi excluída em [data]. Apagamos seu perfil, guarda-roupa, fotos,
> looks salvos, galeria, histórico de looks e de conversas e o login. A conexão com a sua Google
> Agenda foi removida e o acesso do app foi revogado na sua conta Google.
> [Se houver comentários no blog: Seus comentários no blog foram anonimizados (sem nome e sem
> e-mail) / excluídos.]
>
> Se você usou o app neste navegador, saia da conta (ou limpe os dados do site) para apagar a
> cópia local. Se entrar de novo com o mesmo login, uma conta nova e vazia será criada.
>
> Qualquer dúvida, é só responder este e-mail.

Se a revogação da agenda falhou, troque a frase da agenda por: "A conexão com a sua Google Agenda
foi removida dos nossos servidores. Para garantir, confira em
https://myaccount.google.com/permissions e remova o acesso do John Styles, se ainda aparecer."

## Testes

```bash
npx vitest run api/_accountDeletion.test.js
```

Cobrem dry-run sem escrita, ordem (revogar antes de apagar `private`, Auth por último),
anonimização dos comentários, falha de revogação, idempotência depois de falha parcial e conta já
excluída, com o Admin SDK simulado em memória.
