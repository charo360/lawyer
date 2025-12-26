import React, { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import api from '../lib/api';
import wsService from '../lib/websocket';
import {
  Send,
  Mic,
  Paperclip,
  FileText,
  Scale,
  ArrowLeft,
  Users,
  Calendar,
  Loader2,
} from 'lucide-react';

interface Message {
  role: 'user' | 'ai';
  content: string;
  timestamp: string;
  type: 'text' | 'voice';
}

interface Consultation {
  id: string;
  title: string;
  legalIssueType: string;
  status: string;
  conversationHistory: Message[];
  linkedCase?: {
    id: string;
    caseNumber: string;
    status: string;
  };
  assignedAdvocate?: {
    id: string;
    firstName: string;
    lastName: string;
    title: string;
  };
}

const ConsultationPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const [consultation, setConsultation] = useState<Consultation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [aiTyping, setAiTyping] = useState(false);

  useEffect(() => {
    if (id && user) {
      fetchConsultation();
      connectWebSocket();
    }

    return () => {
      wsService.disconnect();
    };
  }, [id, user]);

  useEffect(() => {
    scrollToBottom();
  }, [messages, aiTyping]);

  const fetchConsultation = async () => {
    try {
      const response = await api.get(`/public/consultations/${id}`);
      setConsultation(response.data);
      setMessages(response.data.conversationHistory || []);
    } catch (error) {
      console.error('Failed to fetch consultation:', error);
    } finally {
      setLoading(false);
    }
  };

  const connectWebSocket = () => {
    if (!id || !user) return;

    const socket = wsService.connect(id, user.id);

    wsService.onNewMessage((data) => {
      if (data.consultationId === id) {
        setMessages((prev) => [...prev, data.userMessage, data.aiMessage]);
        setSending(false);
        setAiTyping(false);
      }
    });

    wsService.onAITyping((data) => {
      if (data.consultationId === id) {
        setAiTyping(data.isTyping);
      }
    });

    wsService.onDocumentGenerated((data) => {
      if (data.consultationId === id) {
        console.log('Document generated:', data.document);
      }
    });

    wsService.onLawyerAssigned((data) => {
      if (data.consultationId === id) {
        setConsultation((prev) => prev ? { ...prev, assignedAdvocate: data.lawyer } : null);
      }
    });
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim() || sending || !id || !user) return;

    const userMessage: Message = {
      role: 'user',
      content: inputMessage,
      timestamp: new Date().toISOString(),
      type: 'text',
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputMessage('');
    setSending(true);
    setAiTyping(true);

    try {
      wsService.sendMessage(id, user.id, inputMessage);
    } catch (error) {
      console.error('Failed to send message:', error);
      setSending(false);
      setAiTyping(false);
    }
  };

  const handleConnectLawyer = () => {
    navigate('/lawyers', { state: { consultationId: id } });
  };

  const formatTime = (timestamp: string) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary-600" />
      </div>
    );
  }

  if (!consultation) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-gray-600 mb-4">Consultation not found</p>
          <button
            onClick={() => navigate('/dashboard')}
            className="text-primary-600 hover:text-primary-700"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <button
                onClick={() => navigate('/dashboard')}
                className="text-gray-600 hover:text-gray-900"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div>
                <h1 className="text-lg font-semibold text-gray-900">{consultation.title}</h1>
                <p className="text-sm text-gray-600">
                  {consultation.legalIssueType.replace(/_/g, ' ')}
                </p>
              </div>
            </div>
            <div className="flex items-center space-x-3">
              {consultation.linkedCase && (
                <div className="text-sm">
                  <span className="text-gray-600">Case:</span>{' '}
                  <span className="font-medium text-gray-900">
                    {consultation.linkedCase.caseNumber}
                  </span>
                </div>
              )}
              {consultation.assignedAdvocate ? (
                <div className="flex items-center space-x-2 px-3 py-1 bg-green-50 rounded-full">
                  <Users className="w-4 h-4 text-green-600" />
                  <span className="text-sm text-green-800">
                    {consultation.assignedAdvocate.title} {consultation.assignedAdvocate.lastName}
                  </span>
                </div>
              ) : (
                <button
                  onClick={handleConnectLawyer}
                  className="flex items-center space-x-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700"
                >
                  <Users className="w-4 h-4" />
                  <span>Connect Lawyer</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Chat Messages */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="space-y-4">
            {messages.map((message, index) => (
              <div
                key={index}
                className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[70%] rounded-2xl px-4 py-3 ${
                    message.role === 'user'
                      ? 'bg-primary-600 text-white'
                      : 'bg-white text-gray-900 shadow-sm border border-gray-200'
                  }`}
                >
                  {message.role === 'ai' && (
                    <div className="flex items-center space-x-2 mb-2">
                      <div className="w-6 h-6 bg-primary-100 rounded-full flex items-center justify-center">
                        <Scale className="w-4 h-4 text-primary-600" />
                      </div>
                      <span className="text-xs font-medium text-gray-600">AI Assistant</span>
                    </div>
                  )}
                  <p className="text-sm whitespace-pre-wrap">{message.content}</p>
                  <p
                    className={`text-xs mt-1 ${
                      message.role === 'user' ? 'text-primary-100' : 'text-gray-500'
                    }`}
                  >
                    {formatTime(message.timestamp)}
                  </p>
                </div>
              </div>
            ))}

            {aiTyping && (
              <div className="flex justify-start">
                <div className="bg-white rounded-2xl px-4 py-3 shadow-sm border border-gray-200">
                  <div className="flex items-center space-x-2">
                    <div className="w-6 h-6 bg-primary-100 rounded-full flex items-center justify-center">
                      <Scale className="w-4 h-4 text-primary-600" />
                    </div>
                    <div className="flex space-x-1">
                      <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                      <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce delay-100"></div>
                      <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce delay-200"></div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>
      </div>

      {/* Input Area */}
      <div className="bg-white border-t border-gray-200 sticky bottom-0">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          {/* Quick Actions */}
          <div className="flex items-center space-x-2 mb-3">
            <button
              className="flex items-center space-x-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-lg"
              title="Upload Document"
            >
              <Paperclip className="w-4 h-4" />
              <span>Upload</span>
            </button>
            <button
              className="flex items-center space-x-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-lg"
              title="Generate Document"
            >
              <FileText className="w-4 h-4" />
              <span>Generate</span>
            </button>
            <button
              className="flex items-center space-x-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-lg"
              title="Schedule Meeting"
            >
              <Calendar className="w-4 h-4" />
              <span>Meeting</span>
            </button>
          </div>

          {/* Message Input */}
          <form onSubmit={handleSendMessage} className="flex items-end space-x-2">
            <div className="flex-1 relative">
              <textarea
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                onKeyPress={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage(e);
                  }
                }}
                placeholder="Type your message... (Shift+Enter for new line)"
                rows={1}
                className="w-full px-4 py-3 pr-12 border border-gray-300 rounded-xl focus:ring-2 focus:ring-primary-500 focus:border-transparent resize-none"
                style={{ minHeight: '48px', maxHeight: '120px' }}
              />
              <button
                type="button"
                className="absolute right-3 bottom-3 text-gray-400 hover:text-gray-600"
                title="Voice Message"
              >
                <Mic className="w-5 h-5" />
              </button>
            </div>
            <button
              type="submit"
              disabled={!inputMessage.trim() || sending}
              className="px-4 py-3 bg-primary-600 text-white rounded-xl hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {sending ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Send className="w-5 h-5" />
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default ConsultationPage;
