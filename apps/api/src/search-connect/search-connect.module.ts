import { Module } from '@nestjs/common';
import { SecretsService } from '../channels/secrets.service';
import { OrganizationsModule } from '../organizations/organizations.module';
import { SearchConnectController } from './search-connect.controller';
import { SEARCH_FETCH, SearchConnectService } from './search-connect.service';

@Module({
  imports: [OrganizationsModule],
  controllers: [SearchConnectController],
  providers: [SearchConnectService, SecretsService, { provide: SEARCH_FETCH, useValue: fetch }],
})
export class SearchConnectModule {}
