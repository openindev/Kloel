import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { PrismaModule } from '../prisma/prisma.module';
import { AdsConnectorAccessService } from './ads-connector.access';
import { AdsConnectorController } from './ads-connector.controller';
import { AdsConnectorService } from './ads-connector.service';
import { AdsConnectorStore } from './ads-connector.store';
import { AdsConnectorMutationsService } from './ads-connector.tools.mutations';
import { AdsConnectorToolsService } from './ads-connector.tools.service';
import { GoogleAdsConnectorClient } from './google-ads.client';
import { MetaAdsConnectorClient } from './meta-ads.client';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [AdsConnectorController],
  providers: [
    AdsConnectorAccessService,
    AdsConnectorStore,
    AdsConnectorService,
    AdsConnectorToolsService,
    AdsConnectorMutationsService,
    MetaAdsConnectorClient,
    GoogleAdsConnectorClient,
  ],
  exports: [AdsConnectorAccessService, AdsConnectorToolsService, AdsConnectorService],
})
export class AdsConnectorModule {}
