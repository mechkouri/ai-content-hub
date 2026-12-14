import { Injectable } from '@nestjs/common';
import { AiService } from '../ai/ai.service';
import { z } from 'zod';
import {
  PhotoLanguage,
  photoAlts,
  photoWords,
  photoWordsPrompt,
  photoWordsSchema,
} from './photo-words';

@Injectable()
export class PhotoWordsService {
  constructor(private readonly ai: AiService) {}

  /**
   * English search words for each picture idea, and a description of the searched scene in the article's language.
   * Never fails: without the AI, words from the ideas are used.
   */
  async words(orgId: string, userId: string, ideas: string[], language: PhotoLanguage = 'en') {
    let data: z.infer<typeof photoWordsSchema> | null = null;
    try {
      const { system, prompt, maxTokens } = photoWordsPrompt(ideas, language);
      const out = await this.ai.generateJson(
        { orgId, userId },
        { step: 'read', system, prompt, maxTokens, temperature: 0.2, schema: photoWordsSchema },
      );
      data = out.data;
    } catch {
      // words from the ideas below
    }
    return { queries: photoWords(ideas, data), alts: photoAlts(ideas, data) };
  }
}
