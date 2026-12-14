import { Injectable } from '@nestjs/common';
import { AiService } from '../ai/ai.service';
import { photoWords, photoWordsPrompt, photoWordsSchema } from './photo-words';

@Injectable()
export class PhotoWordsService {
  constructor(private readonly ai: AiService) {}

  /** English search words for each picture idea. Never fails: without the AI, words from the ideas are used. */
  async words(orgId: string, userId: string, ideas: string[]): Promise<string[]> {
    try {
      const { system, prompt, maxTokens } = photoWordsPrompt(ideas);
      const out = await this.ai.generateJson(
        { orgId, userId },
        { step: 'read', system, prompt, maxTokens, temperature: 0.2, schema: photoWordsSchema },
      );
      return photoWords(ideas, out.data);
    } catch {
      return photoWords(ideas, null);
    }
  }
}
