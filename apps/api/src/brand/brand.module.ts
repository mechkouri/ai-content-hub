import { Module } from '@nestjs/common';
import { OrganizationsModule } from '../organizations/organizations.module';
import { BrandController } from './brand.controller';
import { BrandKitService } from './brand-kit.service';
import { MediaService } from './media.service';
import { defaultSiteFetch, SITE_FETCH, SiteBrandService } from './site-brand.service';

@Module({
  imports: [OrganizationsModule],
  controllers: [BrandController],
  providers: [
    BrandKitService,
    MediaService,
    SiteBrandService,
    { provide: SITE_FETCH, useValue: defaultSiteFetch },
  ],
  exports: [MediaService],
})
export class BrandModule {}
