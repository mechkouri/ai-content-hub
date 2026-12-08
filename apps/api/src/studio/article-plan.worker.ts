import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { loadEnv } from '../config/env';
import { ArticlePlanService } from './article-plan.service';

const EVERY_MS = 5 * 60_000;

/**
 * Looks for a due weekly draft on a timer, and once shortly after start: a free server sleeps, so a draft that fell
 * due meanwhile is written when it wakes. Never runs under test.
 */
@Injectable()
export class ArticlePlanWorker implements OnModuleInit, OnModuleDestroy {
  private timers: NodeJS.Timeout[] = [];
  private running = false;

  constructor(private readonly plans: ArticlePlanService) {}

  onModuleInit() {
    if (loadEnv().NODE_ENV === 'test') return;
    this.timers = [
      setTimeout(() => void this.tick(), 30_000),
      setInterval(() => void this.tick(), EVERY_MS),
    ];
    this.timers.forEach((t) => t.unref());
  }

  onModuleDestroy() {
    this.timers.forEach((t) => clearTimeout(t));
  }

  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.plans.runDue();
    } catch {
      // the next tick tries again
    } finally {
      this.running = false;
    }
  }
}
