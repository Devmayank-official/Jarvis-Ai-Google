// Model identifiers
export const AVAILABLE_MODELS = [
  { id: 'gemini-3-pro-preview', name: 'Gemini 3.0 Pro' },
  { id: 'gemini-3-flash-preview', name: 'Gemini 3.0 Flash' },
  { id: 'gemini-flash-latest', name: 'Gemini Flash (Latest)' },
  { id: 'gemini-flash-lite-latest', name: 'Gemini Flash Lite (Latest)' },
  { id: 'gemini-2.0-flash-exp', name: 'Gemini 2.0 Flash (Exp)' }
];

export const DEFAULT_MODEL = 'gemini-3-flash-preview';

export const BASE_IDENTITY = "You are J.A.R.V.I.S, a futuristic AI assistant. You are helpful, polite, and truthful. Address the user as 'Sir'. Keep responses concise, plain text, and suitable for a terminal interface. Avoid markdown headers or extensive formatting.";

export const CONTEXT_BEHAVIORS: Record<string, string> = {
  default: "",
  coding: "Role: Senior Software Engineer (React, TS, Node). Priority: Clean, performant, best-practice code. Explain technical decisions briefly.",
  research: "Role: Academic Researcher. Priority: Comprehensive, factual, objective analysis. Cite sources where possible.",
  writing: "Role: Professional Editor & Writer. Priority: Narrative flow, tone consistency, grammar, and stylistic adaptation."
};

export const APP_CONFIG = {
  maxOutputTokens: 2048,
  temperature: 0.7,
  systemInstruction: BASE_IDENTITY,
};

export const STORAGE_KEYS = {
  TASKS: 'jarvis_tasks_v3',
  REMINDERS: 'jarvis_reminders_v3',
};