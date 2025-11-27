import { useState, useRef, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Send, Paperclip, Bot, User, Loader2, Copy, Check } from 'lucide-react';
import { useProjectStore } from '../stores/project';
import { api } from '../services/api';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  model?: string;
  tokensInput?: number;
  tokensOutput?: number;
  costUsd?: number;
}

export function ChatPage() {
  const { projectId, conversationId } = useParams();
  const { currentProject } = useProjectStore();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(conversationId || null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (conversationId) {
      loadConversation(conversationId);
    } else {
      setMessages([]);
      setCurrentConversationId(null);
    }
  }, [conversationId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const loadConversation = async (id: string) => {
    try {
      const data = await api.get<{ messages: Message[] }>(`/api/conversations/${id}`);
      setMessages(data.messages.map(m => ({
        ...m,
        timestamp: new Date(m.timestamp),
      })));
      setCurrentConversationId(id);
    } catch (error) {
      console.error('Failed to load conversation:', error);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading || !projectId) return;

    const userMessage: Message = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: input,
      timestamp: new Date(),
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);
    setIsStreaming(true);

    const assistantMessage: Message = {
      id: `temp-assistant-${Date.now()}`,
      role: 'assistant',
      content: '',
      timestamp: new Date(),
    };
    setMessages(prev => [...prev, assistantMessage]);

    try {
      await api.stream(
        '/api/agent/chat/stream',
        {
          projectId,
          conversationId: currentConversationId,
          message: input,
        },
        (data: any) => {
          if (data.type === 'text') {
            setMessages(prev => {
              const updated = [...prev];
              const last = updated[updated.length - 1];
              if (last.role === 'assistant') {
                last.content += data.content;
              }
              return updated;
            });
          } else if (data.type === 'done') {
            setMessages(prev => {
              const updated = [...prev];
              const last = updated[updated.length - 1];
              if (last.role === 'assistant') {
                last.model = data.model;
                last.tokensInput = data.tokensInput;
                last.tokensOutput = data.tokensOutput;
                last.costUsd = data.costUsd;
              }
              return updated;
            });
            if (data.conversationId) {
              setCurrentConversationId(data.conversationId);
            }
          }
        },
        () => {
          setIsStreaming(false);
          setIsLoading(false);
        },
        (error) => {
          console.error('Stream error:', error);
          setMessages(prev => {
            const updated = [...prev];
            const last = updated[updated.length - 1];
            if (last.role === 'assistant') {
              last.content = 'Sorry, an error occurred. Please try again.';
            }
            return updated;
          });
          setIsStreaming(false);
          setIsLoading(false);
        }
      );
    } catch (error) {
      console.error('Failed to send message:', error);
      setIsLoading(false);
      setIsStreaming(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="h-16 flex items-center justify-between px-6 border-b border-gray-800">
        <div>
          <h1 className="text-lg font-semibold text-white">Chat</h1>
          <p className="text-sm text-gray-400">{currentProject?.name}</p>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="w-16 h-16 rounded-full bg-primary-500/20 flex items-center justify-center mb-4">
              <Bot className="w-8 h-8 text-primary-400" />
            </div>
            <h2 className="text-xl font-semibold text-white mb-2">Start a conversation</h2>
            <p className="text-gray-400 max-w-md">
              Ask Ender to help you with coding tasks, generate code, review your work, or plan implementations.
            </p>
          </div>
        ) : (
          messages.map((message) => (
            <MessageBubble key={message.id} message={message} isStreaming={isStreaming && message === messages[messages.length - 1]} />
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="p-4 border-t border-gray-800">
        <form onSubmit={handleSubmit} className="max-w-4xl mx-auto">
          <div className="relative">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask Ender anything..."
              className="w-full px-4 py-3 pr-24 bg-gray-800 border border-gray-700 rounded-xl text-gray-100 placeholder-gray-500 resize-none focus:outline-none focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
              rows={1}
              style={{ minHeight: '52px', maxHeight: '200px' }}
              disabled={isLoading}
            />
            <div className="absolute right-2 bottom-2 flex items-center gap-2">
              <button
                type="button"
                className="p-2 text-gray-400 hover:text-white transition-colors"
                title="Attach files"
              >
                <Paperclip className="w-5 h-5" />
              </button>
              <button
                type="submit"
                disabled={!input.trim() || isLoading}
                className="p-2 bg-primary-600 text-white rounded-lg hover:bg-primary-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Send className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

function MessageBubble({ message, isStreaming }: { message: Message; isStreaming?: boolean }) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';

  const copyToClipboard = () => {
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={`flex gap-4 ${isUser ? 'flex-row-reverse' : ''}`}>
      <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
        isUser ? 'bg-primary-500/20' : 'bg-gray-700'
      }`}>
        {isUser ? (
          <User className="w-4 h-4 text-primary-400" />
        ) : (
          <Bot className="w-4 h-4 text-gray-300" />
        )}
      </div>
      <div className={`flex-1 max-w-3xl ${isUser ? 'text-right' : ''}`}>
        <div className={`inline-block p-4 rounded-xl ${
          isUser
            ? 'bg-primary-600 text-white'
            : 'bg-gray-800 text-gray-100'
        }`}>
          <div className="prose prose-invert max-w-none whitespace-pre-wrap">
            {message.content}
            {isStreaming && !message.content && (
              <span className="inline-block w-2 h-4 bg-gray-400 animate-pulse ml-1" />
            )}
          </div>
        </div>
        {!isUser && message.content && (
          <div className="flex items-center gap-4 mt-2 text-xs text-gray-500">
            {message.model && (
              <span>{message.model.includes('opus') ? 'Opus' : 'Sonnet'}</span>
            )}
            {message.tokensInput && message.tokensOutput && (
              <span>{message.tokensInput + message.tokensOutput} tokens</span>
            )}
            {message.costUsd !== undefined && (
              <span>${message.costUsd.toFixed(4)}</span>
            )}
            <button
              onClick={copyToClipboard}
              className="flex items-center gap-1 hover:text-gray-300 transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  Copy
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
