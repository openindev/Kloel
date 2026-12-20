import {
  ADS_CONNECTOR_MCP_TOOLS,
  isAdsConnectorToolName,
  toChatCompletionTools,
} from './ads-connector.mcp-tools';

describe('ads connector MCP tools', () => {
  it('exposes MCP-compatible tool definitions for read and manage actions', () => {
    const names = ADS_CONNECTOR_MCP_TOOLS.map((tool) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'ads.list_accounts',
        'ads.list_campaigns',
        'ads.list_adsets',
        'ads.list_ads',
        'ads.get_insights',
        'ads.pause_entity',
        'ads.activate_entity',
        'ads.update_daily_budget',
        'ads.create_campaign',
      ]),
    );
    for (const tool of ADS_CONNECTOR_MCP_TOOLS) {
      expect(tool.inputSchema.type).toBe('object');
      expect(tool.description.length).toBeGreaterThan(10);
    }
  });

  it('maps MCP tools onto the chat completion tool shape used by Kloel', () => {
    const tools = toChatCompletionTools();
    expect(tools).toHaveLength(ADS_CONNECTOR_MCP_TOOLS.length);
    const firstTool = tools[0];
    const firstDefinition = ADS_CONNECTOR_MCP_TOOLS[0];
    expect(firstTool?.type).toBe('function');
    expect(firstDefinition?.name).toBe('ads.connection_status');
    if (firstTool && firstTool.type === 'function') {
      expect(firstTool.function.name).toBe(firstDefinition?.name);
    }
    expect(isAdsConnectorToolName('ads.get_insights')).toBe(true);
    expect(isAdsConnectorToolName('list_products')).toBe(false);
  });
});
