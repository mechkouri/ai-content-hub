import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { PAGE_FETCHER, defaultPageFetcher } from '../sources/sources.service';
import { SavedController } from './saved.controller';
import { SavedService } from './saved.service';
import { StrategyController } from './strategy.controller';
import {
  PICTURE_FETCHER,
  SITEMAP_FETCHER,
  StrategyService,
  defaultPictureFetcher,
  defaultSitemapFetcher,
} from './strategy.service';

@Module({
  imports: [OrganizationsModule, AiModule],
  controllers: [StrategyController, SavedController],
  providers: [
    StrategyService,
    SavedService,
    { provide: PAGE_FETCHER, useValue: defaultPageFetcher },
    { provide: SITEMAP_FETCHER, useValue: defaultSitemapFetcher },
    { provide: PICTURE_FETCHER, useValue: defaultPictureFetcher },
  ],
})
export class StrategyModule {}
