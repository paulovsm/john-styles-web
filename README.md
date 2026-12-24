# John Styles — Personal Fashion Assistant

Assistente pessoal de moda: organize seu guarda-roupa, receba recomendações de
estilo por IA, prove looks (prova virtual) e converse com o "John". Powered by
Google Gemini + Firebase.

## Features

- **Onboarding guiado**: passos visuais (arquétipos, cores, ocasiões, tipo de corpo).
- **Guarda-roupa**: upload + análise automática de peças por IA; closet de exemplo opt-in.
- **Prova virtual (image-first)**: foto-modelo persistente, geração do look e compartilhamento.
- **Looks salvos**: combinações reutilizáveis + galeria.
- **Dashboard/hub**: "look do dia" (com clima e, opcionalmente, sua Google Agenda), atividade recente e insights do guarda-roupa.
- **Chat com o John**: assistente (via n8n) que pode sugerir ações (provar um look, etc.).
- **Avaliação do look vestido**: envie uma foto no chat; John avalia a composição e, quando houver ganho real, sugere e gera trocas com peças do guarda-roupa.
- **Dark mode** (sistema + toggle) e **multilíngue** (en/pt/es).

## Tech stack

- **Frontend**: React 19, Vite, Tailwind CSS, react-i18next.
- **Backend**: Vercel Serverless Functions (`api/*.js`), Express só para dev (`server.js`).
- **Dados/Auth**: Firebase (Auth, Firestore, Storage) + Firebase Admin no servidor.
- **IA**: Google Gemini (`@google/genai`); chat via webhook n8n.
- **Testes**: Vitest + React Testing Library.

## Arquitetura (resumo)

- Os endpoints `api/*.js` exigem um **Firebase ID token** (`Authorization: Bearer`),
  aplicam **limites de uso server-side** e mantêm segredos (chave Gemini, webhook
  n8n) fora do cliente. Helpers compartilhados começam com `_` (ex.: `api/_auth.js`).
- Regras de acesso versionadas em `firestore.rules` / `storage.rules`
  (`firebase.json`). O caminho `users/{uid}/private/**` é somente-servidor.
- Integração de agenda: OAuth 2.0 server-side (ver `docs/google-calendar-setup.md`).

## Design e experiência

Consulte [`DESIGN.md`](DESIGN.md) antes de criar ou alterar telas, componentes ou
conteúdo de interface. O guia consolida a estratégia da marca Fleek Authority,
tokens, tipografia, componentes, responsividade, acessibilidade e critérios de
revisão do produto.

O John Styles é **mobile first**: toda funcionalidade e interface deve ser
projetada, implementada e validada primeiro em 360 px, preservando o fluxo a
partir de 320 px. Desktop é uma evolução progressiva do mesmo conteúdo e da
mesma funcionalidade, não uma experiência principal separada.

### Piloto universal

A nova visão de John Styles como personal stylist para mulheres e homens, em
ocasiões profissionais e pessoais, está isolada em `/teste-novo-app`. O prefixo
funciona como `basename` do React Router: landing, login e rotas autenticadas
permanecem dentro do piloto enquanto `/` continua servindo a experiência atual.

Decisões, contrato de conteúdo, riscos e critérios de validação estão em
[`docs/UNIVERSAL_EXPERIENCE.md`](docs/UNIVERSAL_EXPERIENCE.md).

## Getting started

### Pré-requisitos
- Node.js 18+ (dev usa Node 22).

### Instalação
```bash
npm install
cp .env.example .env.local   # preencha os valores (ver abaixo)
npm run dev                  # sobe Vite + o proxy de API (server.js)
```

### Variáveis de ambiente
Preencha `.env.local` a partir de `.env.example`. Server-side (nunca com prefixo `VITE_`):
- `GOOGLE_AI_API_KEY` — chave do Gemini.
- `FIREBASE_SERVICE_ACCOUNT` — JSON (ou base64) da service account do Firebase Admin. **Obrigatório** para auth dos endpoints + limites.
- `N8N_WEBHOOK_URL` — webhook do agente de chat (proxied por `/api/chat`).
- `ALLOWED_ORIGINS` — origens permitidas para CORS em produção.
- Agenda (opcional): `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`, `OAUTH_STATE_SECRET`, `APP_BASE_URL` — ver `docs/google-calendar-setup.md`.

Client-side (`VITE_` — vão no bundle; chaves Firebase web não são segredo): `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`.

## Scripts
- `npm run dev` — frontend + proxy de API.
- `npm run build` — build de produção.
- `npm run lint` — ESLint.
- `npm test` / `npm run test:watch` — testes (Vitest).

## Deploy (Vercel)
1. Configure as variáveis de ambiente no projeto Vercel (mesmos nomes acima; use a URL de produção em `ALLOWED_ORIGINS`/`APP_BASE_URL`/`GOOGLE_OAUTH_REDIRECT_URI`).
2. Publique as regras do Firebase: `firebase deploy --only firestore:rules,storage`.
3. Aplique o CORS do bucket: `gcloud storage buckets update gs://$VITE_FIREBASE_STORAGE_BUCKET --cors-file=cors.json`.
   O `cors.json` precisa listar **todo domínio que serve o app** (incluindo o domínio próprio, não só o `*.vercel.app`).
   O guarda-roupa e a prova virtual leem as imagens do Storage via `fetch` no browser; sem a origem no CORS
   do bucket o `fetch` é bloqueado e a UI mostra "Falha de conexão ao gerar o look".
4. Se usar a agenda, adicione `https://<seu-domínio>/api/calendar-callback` aos redirect URIs do OAuth Client.

## Login social e o Safari do iPhone

O login usa **popup** (`signInWithPopup`) em todos os navegadores; o fluxo de **redirect**
só entra em webviews de apps (Instagram, Facebook, LinkedIn), onde o `window.open` é
bloqueado — e como fallback automático se o popup falhar.

O motivo é o ITP do Safari: ele particiona o storage de `<projeto>.firebaseapp.com`
quando o app é servido em outro domínio. O estado que o `signInWithRedirect` deixa
gravado some na volta do provedor, o `getRedirectResult` não acha nada, a sessão nunca
começa e o usuário volta para a tela de login em loop. No Safari do Mac isso não
aparecia porque lá o app já usava popup.

Para o redirect também funcionar no iOS (necessário nas webviews de apps), o handler de
auth precisa ser servido **no mesmo domínio** do app. O proxy já está em
[`vercel.json`](vercel.json) (`/__/auth/(.*)` → `https://<projeto>.firebaseapp.com/__/auth/$1`);
falta a parte de console, que não dá para versionar:

1. `VITE_FIREBASE_AUTH_DOMAIN=fleekauthority.com` nas env vars de produção (é build-time:
   exige novo build/deploy).
2. Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client: adicionar
   `https://fleekauthority.com/__/auth/handler` aos **Authorized redirect URIs**.
3. Mesma troca de redirect URI no app do Facebook e no Services ID da Apple, se esses
   provedores estiverem ativos.
4. Firebase Console → Authentication → Settings → Authorized domains: `fleekauthority.com`
   presente.

Sem os passos 2 e 3, trocar o `authDomain` derruba o login — faça os dois na mesma janela.
Bônus: a tela de consentimento do Google passa a mostrar o domínio próprio em vez de
`john-styles-web-78cc0.firebaseapp.com`.

## Blog e CMS

- Blog público: `/blog` e `/blog/:slug`.
- Painel editorial e dashboard: `/admin/blog`.
- Posts, destaques, métricas de visualização e comentários usam o Firestore como fonte única. Os posts ficam em `blogPosts` e os comentários em `blogComments`; ambas as coleções são server-only.
- Na primeira abertura local do CMS com o banco vazio, os três artigos iniciais são migrados automaticamente para `blogPosts`. Depois da migração, o blog público, a landing, o SSR e o sitemap não usam fallback estático.
- Comentários públicos entram como `pending`; somente comentários `approved` são exibidos aos leitores. O e-mail fica disponível apenas no painel de moderação.
- Em desenvolvimento (`npm run dev`), o painel e as APIs editoriais aceitam acesso direto somente por `localhost`, sem login. O Firestore ainda requer `FIREBASE_SERVICE_ACCOUNT` no `.env.local`.
- No modo local, imagens enviadas pelo painel ficam em `public/blog-uploads/` e podem ser usadas imediatamente pelo Vite.
- Em produção, o login e a custom claim `admin` continuam obrigatórios. Conceda acesso com `npm run admin:set -- editor@empresa.com`; use `--revoke` para remover. Imagens de produção ficam no Firebase Storage e dependem da publicação de `storage.rules`.
- Defina `PUBLIC_SITE_URL` na Vercel para fixar canonical, Open Graph e sitemap no domínio de produção. Sem essa variável, as funções usam o host da requisição.
- O dashboard reúne analytics editoriais, biblioteca de posts, editor, seleção dos destaques da home e fila de moderação.
- A área **Usuários e admins** lista somente a equipe administrativa do blog e permite conceder ou remover acesso por e-mail. O usuário precisa ter entrado uma vez com Google antes de receber a permissão.
- Permissões administrativas usam a custom claim `admin` do Firebase Auth, preservam outras claims do usuário e não permitem remover o último administrador.

## Loja

- Rotas públicas `/loja` e `/loja/:handle` (sem conta). A Nuvemshop continua
  dona de estoque, pagamento, frete e checkout; a loja usa a Storefront API
  pública (sem chave).
- Catálogo via `/api/store` (cache curto + resposta real recente se a API
  cair; nunca um catálogo inventado). Sacola, frete e checkout chamam a
  Storefront API direto do navegador.
- `api/store-page.js` entrega as páginas já com título, dados estruturados e o
  texto inteiro no HTML, para buscadores e assistentes. Sem `PUBLIC_SITE_URL`,
  vale o domínio oficial.
- `/loja?sacola=<variante>-<quantidade>,<variante>-<quantidade>` abre a loja com
  a sacola pronta para a pessoa conferir e pagar (`src/storefront/bagLink.js`).
  Serve para assistentes de IA e para mandar por mensagem.
- `STORE_INDEXABLE` em `src/storefront/config.js` liga ou desliga a loja nos
  buscadores e no sitemap. Está ligada desde 23/12/2026.
- O que vale hoje e por quê: [`docs/loja-revisao-critica.md`](docs/loja-revisao-critica.md).
  Desenho original: [`docs/loja-headless-prototipo.md`](docs/loja-headless-prototipo.md).

## Licença
[MIT](LICENSE)
