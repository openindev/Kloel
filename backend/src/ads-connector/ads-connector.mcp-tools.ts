import type { ChatCompletionTool } from 'openai/resources/chat';

export type McpToolDefinition = {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
};

const PLATFORM_PROPERTY = {
  type: 'string',
  enum: ['meta', 'google'],
  description: 'Plataforma de anuncios: meta ou google',
};

export const ADS_CONNECTOR_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'ads.connection_status',
    description:
      'Consulta o status das conexoes Meta Ads e Google Ads do workspace, incluindo contas conectadas.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'ads.list_accounts',
    description: 'Lista as contas de anuncios Meta Ads e/ou Google Ads conectadas.',
    inputSchema: {
      type: 'object',
      properties: { platform: PLATFORM_PROPERTY },
    },
  },
  {
    name: 'ads.list_campaigns',
    description: 'Lista campanhas de uma conta de anuncios Meta Ads ou Google Ads.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: PLATFORM_PROPERTY,
        accountId: { type: 'string', description: 'ID da conta de anuncios ou customer ID' },
      },
      required: ['platform'],
    },
  },
  {
    name: 'ads.list_adsets',
    description: 'Lista conjuntos de anuncios (ad sets / ad groups) de uma campanha ou conta.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: PLATFORM_PROPERTY,
        accountId: { type: 'string' },
        campaignId: { type: 'string' },
      },
      required: ['platform'],
    },
  },
  {
    name: 'ads.list_ads',
    description: 'Lista anuncios de uma conta, campanha ou conjunto.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: PLATFORM_PROPERTY,
        accountId: { type: 'string' },
        campaignId: { type: 'string' },
        adSetId: { type: 'string' },
      },
      required: ['platform'],
    },
  },
  {
    name: 'ads.get_insights',
    description:
      'Busca metricas de performance (spend, impressions, clicks, CTR, CPC, conversions, ROAS) por intervalo de datas.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: PLATFORM_PROPERTY,
        accountId: { type: 'string' },
        campaignId: { type: 'string' },
        since: { type: 'string', description: 'Data inicial YYYY-MM-DD' },
        until: { type: 'string', description: 'Data final YYYY-MM-DD' },
      },
      required: ['platform'],
    },
  },
  {
    name: 'ads.pause_entity',
    description:
      'Pausa uma campanha, conjunto ou anuncio. Acao sensivel: use dryRun=true para simular ou confirm=true para executar.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: PLATFORM_PROPERTY,
        entityType: { type: 'string', enum: ['campaign', 'adset', 'ad'] },
        entityId: { type: 'string' },
        accountId: { type: 'string' },
        dryRun: { type: 'boolean' },
        confirm: { type: 'boolean' },
      },
      required: ['platform', 'entityType', 'entityId'],
    },
  },
  {
    name: 'ads.activate_entity',
    description:
      'Ativa uma campanha, conjunto ou anuncio. Pode gerar gasto. Exige confirm=true; dryRun=true apenas simula.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: PLATFORM_PROPERTY,
        entityType: { type: 'string', enum: ['campaign', 'adset', 'ad'] },
        entityId: { type: 'string' },
        accountId: { type: 'string' },
        dryRun: { type: 'boolean' },
        confirm: { type: 'boolean' },
      },
      required: ['platform', 'entityType', 'entityId'],
    },
  },
  {
    name: 'ads.update_daily_budget',
    description:
      'Atualiza o orcamento diario em centavos, respeitando o teto de seguranca. Exige confirm=true.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: PLATFORM_PROPERTY,
        entityType: { type: 'string', enum: ['campaign', 'adset'] },
        entityId: { type: 'string' },
        accountId: { type: 'string' },
        dailyBudgetCents: { type: 'number' },
        dryRun: { type: 'boolean' },
        confirm: { type: 'boolean' },
      },
      required: ['platform', 'entityType', 'entityId', 'dailyBudgetCents'],
    },
  },
  {
    name: 'ads.create_campaign',
    description:
      'Cria uma campanha nova sempre em PAUSED para nao gastar dinheiro. Exige confirm=true; dryRun=true apenas simula.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: PLATFORM_PROPERTY,
        accountId: { type: 'string' },
        name: { type: 'string' },
        dailyBudgetCents: { type: 'number' },
        objective: { type: 'string' },
        dryRun: { type: 'boolean' },
        confirm: { type: 'boolean' },
      },
      required: ['platform', 'name'],
    },
  },
];

export const ADS_CONNECTOR_TOOL_NAMES = ADS_CONNECTOR_MCP_TOOLS.map((tool) => tool.name);

export function toChatCompletionTools(
  tools: McpToolDefinition[] = ADS_CONNECTOR_MCP_TOOLS,
): ChatCompletionTool[] {
  return tools.map((tool) => ({
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema,
    },
  }));
}

export function isAdsConnectorToolName(name: string): boolean {
  return ADS_CONNECTOR_TOOL_NAMES.includes(name);
}
