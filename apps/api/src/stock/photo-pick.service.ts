import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { FREE_ROUTER } from '../ai/openrouter.provider';
import { AiService } from '../ai/ai.service';
import { MediaService } from '../brand/media.service';
import {
  describePrompt,
  describeSchema,
  MAX_LISTED,
  photoFileName,
  pickByWords,
  pickPrompt,
  pickSchema,
  readPicks,
} from '../brand/photo-pick';
import { PhotoLanguage } from './photo-words';

@Injectable()
export class PhotoPickService {
  constructor(
    private readonly ai: AiService,
    private readonly media: MediaService,
  ) {}

  /**
   * Looks at one of the client's photos and names it after what it shows, so it can be chosen for articles.
   * Uses one AI generation, on the free models that can see.
   */
  async describe(orgId: string, userId: string, assetId: string, language: PhotoLanguage) {
    const { asset, data } = await this.media.content(orgId, assetId);
    const { system, prompt, maxTokens } = describePrompt(language);
    const out = await this.ai.generateJson(
      { orgId, userId },
      {
        model: FREE_ROUTER,
        system,
        prompt,
        maxTokens,
        temperature: 0.1,
        schema: describeSchema,
        image: `data:${asset.mimeType};base64,${data.toString('base64')}`,
      },
    );
    const name = photoFileName(out.data.words);
    if (!name)
      throw new UnprocessableEntityException('The AI could not say what this photo shows.');
    await this.media.rename(orgId, assetId, name);
    return { name };
  }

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
