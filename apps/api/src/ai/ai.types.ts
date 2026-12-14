export type ProviderErrorKind =
  | 'quota' // provider's free allowance is exhausted
  | 'rate_limit'
  | 'timeout'
  | 'auth'
  | 'invalid'
  | 'unavailable'
  | 'not_configured'
  | 'not_free';

export class ProviderError extends Error {
  constructor(
    public readonly kind: ProviderErrorKind,
    message: string,
    public readonly retryable = false,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

export interface ModelInfo {
  id: string;
  name: string;
  contextLength: number;
  supportsJson: boolean;
  /** Does the model "think" before answering? 'on' models can spend their token budget reasoning. */
  reasoning?: 'off' | 'unknown' | 'on';
  /** Reasoning can be switched off for this model (OpenRouter: reasoning.mandatory is false). */
  reasoningOptional?: boolean;
  /** Can the model look at a picture? */
  vision?: boolean;
}

export interface TextRequest {
  system?: string;
  prompt: string;
  model: string;
  json?: boolean;
  maxTokens?: number;
  temperature?: number;
  /** A picture to look at, as a data: URL. Only models that can see are used. */
  image?: string;
}
export interface TextResult {
  text: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  /** The model that was asked, when the provider chose it itself. */
  candidate?: string;
}
export interface TextProvider {
  readonly id: string;
  isConfigured(): boolean;
  /** Throws ProviderError('not_free') unless the model is verifiably free. Fails closed. */
  assertFree(model: string): Promise<void>;
  listFreeModels(): Promise<ModelInfo[]>;
  generate(req: TextRequest): Promise<TextResult>;
  /** The caller could not use this model's answer: prefer another one for a while. */
  reportBadAnswer?(candidate: string): void;
}

export interface ImageRequest {
  prompt: string;
  steps: number;
}
export interface ImageResult {
  data: Buffer;
  mimeType: string;
  model: string;
}
export interface ImageProvider {
  readonly id: string;
  isConfigured(): boolean;
  generate(req: ImageRequest): Promise<ImageResult>;
}

export const TEXT_PROVIDERS = Symbol('TEXT_PROVIDERS');
export const IMAGE_PROVIDERS = Symbol('IMAGE_PROVIDERS');
