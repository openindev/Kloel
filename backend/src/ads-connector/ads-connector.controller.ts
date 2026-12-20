import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { resolveWorkspaceId } from '../auth/workspace-access';
import { WorkspaceGuard } from '../common/guards/workspace.guard';
import { AuthenticatedRequest } from '../common/interfaces/authenticated-request.interface';
import { RouteClass } from '../common/throttler/route-class.decorator';
import { AdsConnectorService } from './ads-connector.service';
import { AdsConnectorToolsService } from './ads-connector.tools.service';
import type { AdsPlatform } from './ads-connector.types';
import type { UnknownRecord } from '../common/types';

@Controller('ads-connector')
@UseGuards(JwtAuthGuard, WorkspaceGuard)
@RouteClass('mutate')
export class AdsConnectorController {
  constructor(
    private readonly connector: AdsConnectorService,
    private readonly tools: AdsConnectorToolsService,
  ) {}

  @Get('access')
  access(@Req() req: AuthenticatedRequest) {
    return this.connector.getAccess(resolveWorkspaceId(req), req.user?.email);
  }

  @Get('status')
  status(@Req() req: AuthenticatedRequest) {
    return this.connector.getStatus(resolveWorkspaceId(req), req.user?.email);
  }

  @Get('meta/url')
  metaUrl(@Req() req: AuthenticatedRequest) {
    return this.connector.getMetaAuthUrl(resolveWorkspaceId(req), req.user?.email);
  }

  @Post('meta/complete')
  completeMeta(
    @Req() req: AuthenticatedRequest,
    @Body() body: { code?: string; state?: string; redirectUri?: string },
  ) {
    return this.connector.completeMetaOAuth(resolveWorkspaceId(req), body, req.user?.email);
  }

  @Post('meta/test-token')
  metaTestToken(
    @Req() req: AuthenticatedRequest,
    @Body() body: { accessToken?: string; adAccountId?: string },
  ) {
    return this.connector.connectMetaTestToken(resolveWorkspaceId(req), body, req.user?.email);
  }

  @Get('google/url')
  googleUrl(@Req() req: AuthenticatedRequest) {
    return this.connector.getGoogleAuthUrl(resolveWorkspaceId(req), req.user?.email);
  }

  @Post('google/complete')
  completeGoogle(
    @Req() req: AuthenticatedRequest,
    @Body() body: { code?: string; state?: string; redirectUri?: string },
  ) {
    return this.connector.completeGoogleOAuth(resolveWorkspaceId(req), body, req.user?.email);
  }

  @Post('google/test-account')
  googleTestAccount(
    @Req() req: AuthenticatedRequest,
    @Body()
    body: {
      refreshToken?: string;
      accessToken?: string;
      customerId?: string;
      loginCustomerId?: string;
    },
  ) {
    return this.connector.connectGoogleTestAccount(resolveWorkspaceId(req), body, req.user?.email);
  }

  @Post(':platform/test')
  test(@Req() req: AuthenticatedRequest, @Param('platform') platform: string) {
    return this.connector.testConnection(
      resolveWorkspaceId(req),
      platform === 'google' ? 'google' : 'meta',
      req.user?.email,
    );
  }

  @Delete(':platform')
  disconnect(@Req() req: AuthenticatedRequest, @Param('platform') platform: string) {
    const resolved: AdsPlatform = platform === 'google' ? 'google' : 'meta';
    return this.connector.disconnect(resolveWorkspaceId(req), resolved, req.user?.email);
  }

  @Get('mcp/tools')
  async listMcpTools(@Req() req: AuthenticatedRequest) {
    await this.connector.getStatus(resolveWorkspaceId(req), req.user?.email);
    return this.tools.listTools();
  }

  @Post('mcp/call')
  callMcpTool(
    @Req() req: AuthenticatedRequest,
    @Body() body: { name?: string; arguments?: UnknownRecord },
  ) {
    return this.tools.callTool(
      resolveWorkspaceId(req),
      String(body.name || ''),
      body.arguments || {},
    );
  }
}
