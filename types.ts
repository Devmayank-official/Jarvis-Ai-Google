export interface GeminiError {
  message: string;
  status?: number;
}

export type LogType = 'input' | 'output' | 'system' | 'error' | 'success' | 'warning';

export interface TerminalLog {
  id: string;
  type: LogType;
  content: string;
  timestamp: number;
}

export enum LoadingState {
  IDLE = 'IDLE',
  LOADING = 'LOADING',
  SUCCESS = 'SUCCESS',
  ERROR = 'ERROR',
}

export interface ChatMessage {
  role: 'user' | 'model';
  content: string;
}

export interface Turn {
  id: number;
  role: 'user' | 'model';
  content: string;
  timestamp: number;
}

export interface ContextState {
  turns: Turn[];
  memory: Turn[];
  summaries: Turn[];
  nextTurnId: number;
  // Configuration for memory
  memoryEnabled: boolean;
  memoryLimit: number;
}

export interface TerminalError {
  id: string;
  command: string;
  message: string;
  timestamp: number;
  turnId?: number;
  model?: string;
  context?: string;
}