import { Module } from '@nestjs/common';
import { ACCOUNT_REMOVER, createAccountRemover } from './account-remover';
import { InvitationsService } from './invitations.service';
import { MembersService } from './members.service';
import { OrgAccessGuard } from './org-access.guard';
import { OrganizationsController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';

@Module({
  controllers: [OrganizationsController],
  providers: [
    OrganizationsService,
    MembersService,
    InvitationsService,
    OrgAccessGuard,
    { provide: ACCOUNT_REMOVER, useFactory: () => createAccountRemover() },
  ],
  exports: [OrgAccessGuard],
})
export class OrganizationsModule {}
