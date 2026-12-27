import { fetchApi } from '../lib/api';
import { ChatMessage, Conversation } from '../types/chat';

export const chatService = {
  listConversations: async (): Promise<Conversation[]> => {
    return fetchApi<Conversation[]>('/conversations');
  },

  createConversation: async (title?: string): Promise<Conversation> => {
    return fetchApi<Conversation>('/conversations', {
      method: 'POST',
      body: JSON.stringify(title ? { title } : {}),
    });
  },

  deleteConversation: async (conversationId: number): Promise<void> => {
    await fetchApi(`/conversations/${conversationId}`, {
      method: 'DELETE',
    });
  },

  getMessages: async (conversationId: number): Promise<ChatMessage[]> => {
    return fetchApi<ChatMessage[]>(
      `/conversations/${conversationId}/messages`,
    );
  },

  sendMessage: async (
    conversationId: number,
    content: string,
  ): Promise<ChatMessage> => {
    return fetchApi<ChatMessage>(
      `/conversations/${conversationId}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({ content }),
      },
    );
  },
};
