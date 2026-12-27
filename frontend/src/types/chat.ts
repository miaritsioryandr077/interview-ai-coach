export interface Conversation {
  id: number;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ChatSource {
  document_id: number;
  filename: string;
  document_type: string;
  excerpt: string;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant' | string;
  content: string;
  sources: ChatSource[];
  created_at: string;
}
