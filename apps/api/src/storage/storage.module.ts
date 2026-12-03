import { Global, Module } from '@nestjs/common';
import { STORAGE } from './storage';
import { createStorage } from './supabase-storage';

@Global()
@Module({
  providers: [{ provide: STORAGE, useFactory: () => createStorage() }],
  exports: [STORAGE],
})
export class StorageModule {}
