# Ads Connector MVP — Meta Ads e Google Ads

MVP allowlisted para o Kloel AI conectar contas de anuncios e operar campanhas
via ferramentas no estilo MCP. O padrao libera somente
`parise.angelo@gmail.com`.

## Feature gate

| Variavel                               | Default                   | Efeito                                     |
| -------------------------------------- | ------------------------- | ------------------------------------------ |
| `ADS_CONNECTOR_MVP_EMAILS`             | `parise.angelo@gmail.com` | CSV de emails. Use `*` para liberar todos. |
| `ADS_CONNECTOR_MAX_DAILY_BUDGET_CENTS` | `10000`                   | Teto de orcamento diario em centavos.      |
| `ADS_CONNECTOR_STATE_SECRET`           | cai para `JWT_SECRET`     | Assina o `state` OAuth.                    |

Workspaces entram no MVP quando o email do usuario autenticado ou de qualquer
agente do workspace esta na allowlist.

## Variaveis de provedor

### Meta Ads

| Variavel                      | Obrigatoria | Uso                                                                  |
| ----------------------------- | ----------- | -------------------------------------------------------------------- |
| `META_APP_ID`                 | OAuth       | App ID                                                               |
| `META_APP_SECRET`             | OAuth       | App Secret                                                           |
| `META_GRAPH_API_VERSION`      | recomendada | Default `v21.0`                                                      |
| `META_TOKEN_ENCRYPTION_KEY`   | producao    | Criptografa o token em `IntegrationCredential` (`platform=meta_ads`) |
| `META_ADS_OAUTH_REDIRECT_URI` | recomendada | Default `{FRONTEND_URL}/integrations/meta-ads/callback`              |

Callback OAuth a cadastrar na Meta:

- `https://app.kloel.com/integrations/meta-ads/callback`
- local: `http://localhost:3000/integrations/meta-ads/callback`

Escopos: `ads_management`, `ads_read`, `business_management`.

Modo teste (sem App Review): Marketing API Access Token + Ad Account ID.

### Google Ads

| Variavel                                             | Obrigatoria     | Uso                                                       |
| ---------------------------------------------------- | --------------- | --------------------------------------------------------- |
| `GOOGLE_ADS_CLIENT_ID` ou `GOOGLE_CLIENT_ID`         | OAuth / refresh | Client ID                                                 |
| `GOOGLE_ADS_CLIENT_SECRET` ou `GOOGLE_CLIENT_SECRET` | OAuth / refresh | Client Secret                                             |
| `GOOGLE_ADS_DEVELOPER_TOKEN`                         | sim             | Header `developer-token`                                  |
| `GOOGLE_ADS_TOKEN_ENCRYPTION_KEY`                    | producao        | Criptografa tokens (`platform=google`)                    |
| `GOOGLE_ADS_LOGIN_CUSTOMER_ID`                       | opcional        | MCC                                                       |
| `GOOGLE_ADS_REDIRECT_URI`                            | recomendada     | Default `{FRONTEND_URL}/integrations/google-ads/callback` |
| `GOOGLE_ADS_API_VERSION`                             | recomendada     | Default `v18`                                             |

Callback OAuth a cadastrar no Google Cloud:

- `https://app.kloel.com/integrations/google-ads/callback`
- local: `http://localhost:3000/integrations/google-ads/callback`

Modo teste: refresh token + Customer ID (+ Login Customer ID opcional).

## Passos para `parise.angelo@gmail.com`

1. Entrar no Kloel com `parise.angelo@gmail.com`.
2. Abrir `/settings?section=apps`, secao **Marketing**, ou `/anuncios/conexoes`.
3. Meta Ads:
   - OAuth: clicar **Conectar com OAuth**, ou
   - Teste: colar Access Token + Ad Account ID e clicar **Conectar token de teste**.
4. Google Ads:
   - OAuth: clicar **Conectar com OAuth**, ou
   - Teste: colar refresh token + Customer ID e clicar **Conectar conta de teste**.
5. Clicar **Testar conexao** em cada plataforma.
6. No chat do Kloel, pedir por exemplo: "liste as campanhas Meta Ads" ou
   "quais foram spend e ROAS dos ultimos 7 dias no Google Ads?".
7. Mutacoes da IA exigem `confirm=true` ou `dryRun=true`. Campanhas novas nascem
   `PAUSED`.

## Ferramentas MCP

Leitura: `ads.connection_status`, `ads.list_accounts`, `ads.list_campaigns`,
`ads.list_adsets`, `ads.list_ads`, `ads.get_insights`.

Gestao: `ads.pause_entity`, `ads.activate_entity`, `ads.update_daily_budget`,
`ads.create_campaign`.

Endpoints HTTP do adapter MCP:

- `GET /ads-connector/mcp/tools`
- `POST /ads-connector/mcp/call` com `{ name, arguments }`

Toda acao da IA grava `AuditLog` (`ADS_CONNECTOR_TOOL`).
