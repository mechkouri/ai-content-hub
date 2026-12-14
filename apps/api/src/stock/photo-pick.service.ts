import { Injectable } from '@nestjs/common';
import { AiService } from '../ai/ai.service';
import { MediaService } from '../brand/media.service';
import { MAX_LISTED, pickByWords, pickPrompt, pickSchema, readPicks } from '../brand/photo-pick';
import { PhotoLanguage } from './photo-words';

@Injectable()
export class PhotoPickService {
  constructor(
    private readonly ai: AiService,
    private readonly media: MediaService,
  ) {}

  /** One of the client's photos (or none) for each picture idea. `named` counts the photos it could choose from. */
  async pick(orgId: string, userId: string, ideas: string[], language: PhotoLanguage) {
    const photos = (await this.media.photos(orgId)).filter((p) => p.named).slice(0, MAX_LISTED);
    if (!photos.length) return { picks: ideas.map(() => null), named: 0 };
    try {
      const { system, prompt, maxTokens } = pickPrompt(ideas, photos, language);
      const out = await this.ai.generateJson(
        { orgId, userId },
        { step: 'read', system, prompt, maxTokens, temperature: 0.1, schema: pickSchema },
      );
      return { picks: readPicks(ideas, photos, out.data), named: photos.length };
    } catch {
      return { picks: pickByWords(ideas, photos), named: photos.length };
    }
  }
}
