import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { BrandModule } from '../brand/brand.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { StockImagesController } from './stock-images.controller';
import { PhotoPickService } from './photo-pick.service';
import { PhotoWordsService } from './photo-words.service';
import { StockImagesService } from './stock-images.service';

@Module({
  imports: [OrganizationsModule, BrandModule, AiModule],
  controllers: [StockImagesController],
  providers: [StockImagesService, PhotoWordsService, PhotoPickService],
  exports: [StockImagesService, PhotoWordsService],
})
export class StockModule {}
