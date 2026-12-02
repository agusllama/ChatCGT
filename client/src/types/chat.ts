export type ChatRole = 'user' | 'assistant';

export type ChatMode = 'moyano' | 'yate' | 'fit';
export type ChatModeOptionId = ChatMode | 'baradel';

export interface ModeOption {
  id: ChatModeOptionId;
  label: string;
  badge: string;
  description: string;
  disabled?: boolean;
  disabledToast?: string;
}

export interface UIMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: number;
  error?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  messages: UIMessage[];
  updatedAt: number;
}
