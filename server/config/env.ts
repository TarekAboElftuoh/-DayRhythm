import dotenv from 'dotenv';
import { calendar } from '@googleapis/calendar';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

export const PORT = Number(process.env.PORT || 3000);

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '';
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function getGoogleCalendarClient(authHeader: string) {
  return calendar({
    version: 'v3',
    headers: {
      Authorization: authHeader,
    },
  });
}
