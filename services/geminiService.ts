import { GoogleGenAI, Content } from "@google/genai";
import { DEFAULT_MODEL, APP_CONFIG } from '../constants';
import { ChatMessage } from '../types';

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

interface GenerationOptions {
  temperature?: number;
  maxOutputTokens?: number;
  systemInstruction?: string;
}

export interface GenerateResponse {
  text: string;
  usage?: {
    promptTokenCount: number;
    candidatesTokenCount: number;
    totalTokenCount: number;
  };
}

/**
 * Generates text content with Jarvis persona using the specified model and options
 */
export const generateText = async (
  prompt: string, 
  modelId: string = DEFAULT_MODEL, 
  options?: GenerationOptions,
  history: ChatMessage[] = []
): Promise<GenerateResponse> => {
  try {
    // Construct the content payload. 
    // If history exists, we map it to the API's expected Content format.
    let contents: Content[] | string = prompt;

    if (history.length > 0) {
      contents = history.map(msg => ({
        role: msg.role,
        parts: [{ text: msg.content }]
      }));
      // Append the current prompt as the latest user message
      contents.push({ role: 'user', parts: [{ text: prompt }] });
    }

    const response = await ai.models.generateContent({
      model: modelId,
      contents: contents,
      config: {
        temperature: options?.temperature ?? APP_CONFIG.temperature,
        maxOutputTokens: options?.maxOutputTokens ?? APP_CONFIG.maxOutputTokens,
        systemInstruction: options?.systemInstruction ?? APP_CONFIG.systemInstruction,
      }
    });

    if (!response.text) {
      throw new Error('No text returned from model.');
    }

    return {
      text: response.text,
      usage: response.usageMetadata ? {
        promptTokenCount: response.usageMetadata.promptTokenCount,
        candidatesTokenCount: response.usageMetadata.candidatesTokenCount ?? 0,
        totalTokenCount: response.usageMetadata.totalTokenCount
      } : undefined
    };
  } catch (error) {
    console.error('Gemini API Error:', error);
    if (error instanceof Error) {
      throw new Error(`Failed to process command: ${error.message}`);
    }
    throw new Error('An unexpected connection error occurred.');
  }
};