import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { BrandModule } from '../brand/brand.module';
import { ChannelsModule } from '../channels/channels.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { StockModule } from '../stock/stock.module';
import { AdsController } from './ads.controller';
import { AdsService } from './ad-copy';
import { ContentGapsController } from './content-gaps.controller';
import { ContentGapsService } from './content-gaps';
import { RefreshListController, RefreshListService } from './refresh-list';
import { OriginalityService } from './originality';
import { EmailsController } from './emails.controller';
import { EmailsService } from './email-copy';
import { ArticlePlanController } from './article-plan.controller';
import { ArticlePlanService } from './article-plan.service';
import { ArticlePlanWorker } from './article-plan.worker';
import { ApprovalsService } from './approvals.service';
import { AutomationController } from './automation.controller';
import { AutomationService } from './automation.service';
import { ImagesService } from './images.service';
import { ScheduleService } from './schedule.service';
import { ShareService } from './share.service';
import { SharedController } from './shared.controller';
import { StudioController } from './studio.controller';
import { StudioService } from './studio.service';

@Module({
  imports: [OrganizationsModule, AiModule, ChannelsModule, BrandModule, StockModule],
  controllers: [
    StudioController,
    AutomationController,
    SharedController,
    ArticlePlanController,
    AdsController,
    EmailsController,
    ContentGapsController,
    RefreshListController,
  ],
  providers: [
    StudioService,
    AdsService,
    EmailsService,
    ContentGapsService,
    RefreshListService,
    OriginalityService,
    ArticlePlanService,
    ArticlePlanWorker,
    ApprovalsService,
    ScheduleService,
    ImagesService,
    AutomationService,
    ShareService,
  ],
})
export class StudioModule {}
