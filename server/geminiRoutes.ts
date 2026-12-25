import type { Express } from 'express';
import {
  formatFriendlyGeminiErrorAr,
  type ChatRequestPayload,
  type GeminiChatBridge,
} from './routes/geminiShared';
import { registerGeminiStatusRoutes } from './routes/geminiStatus';
import { executeGeminiChatStream, registerGeminiChatRoutes } from './routes/geminiChatRoutes';
import { registerGeminiGroundingRoutes } from './routes/geminiGroundingRoutes';

export type { ChatRequestPayload, GeminiChatBridge };

export function registerGeminiRoutes(app: Express): GeminiChatBridge {
  registerGeminiStatusRoutes(app);
  registerGeminiChatRoutes(app);
  registerGeminiGroundingRoutes(app);

  return { executeGeminiChatStream, formatErrorAr: formatFriendlyGeminiErrorAr };
}
