import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../hooks/useAuth';

interface Message {
  id: string;
  sender: 'user' | 'ai';
  content: string;
  timestamp: Date;
  suggestions?: string[];
}

interface Document {
  id: string;
  name: string;
  type: string;
  uploadedAt: Date;
}

interface CaseData {
  progress: number;
  documents: Document[];
  caseType?: string;
  status: string;
}

interface ChatSession {
  id: string;
  title: string;
  lastMessage: string;
  timestamp: Date;
  messages: Message[];
  caseData: CaseData;
}

type RightPanelView = 'case' | 'lawyers' | 'documents';

const ChatInterface: React.FC = () => {
  const { user, logout } = useAuth();
  const [chatSessions, setChatSessions] = useState<ChatSession[]>([
    {
      id: '1',
      title: 'New Legal Case',
      lastMessage: "Hi! I'm here to help with your legal matter...",
      timestamp: new Date(),
      messages: [
        {
          id: '1',
          sender: 'ai',
          content: "Hi! I'm here to help with your legal matter. What brings you here today?",
          timestamp: new Date(),
          suggestions: ['Upload a document', 'Connect with a lawyer', 'Tell me about your case']
        }
      ],
      caseData: {
        progress: 0,
        documents: [],
        status: 'Building case'
      }
    }
  ]);
  const [activeChatId, setActiveChatId] = useState<string>('1');
  const [inputValue, setInputValue] = useState('');
  const [isAiTyping, setIsAiTyping] = useState(false);
  const [rightPanelView, setRightPanelView] = useState<RightPanelView>('case');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeChat = chatSessions.find(chat => chat.id === activeChatId);
  const messages = activeChat?.messages || [];

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const createNewChat = () => {
    const newChatId = Date.now().toString();
    const newChat: ChatSession = {
      id: newChatId,
      title: 'New Legal Case',
      lastMessage: "Hi! I'm here to help with your legal matter...",
      timestamp: new Date(),
      messages: [
        {
          id: '1',
          sender: 'ai',
          content: "Hi! I'm here to help with your legal matter. What brings you here today?",
          timestamp: new Date(),
          suggestions: ['Upload a document', 'Connect with a lawyer', 'Tell me about your case']
        }
      ],
      caseData: {
        progress: 0,
        documents: [],
        status: 'Building case'
      }
    };
    setChatSessions(prev => [newChat, ...prev]);
    setActiveChatId(newChatId);
    setRightPanelView('case');
  };

  const handleSendMessage = async () => {
    if (!inputValue.trim() || !activeChat) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      sender: 'user',
      content: inputValue,
      timestamp: new Date()
    };

    // Update the active chat with the new message
    setChatSessions(prev => prev.map(chat => 
      chat.id === activeChatId 
        ? {
            ...chat,
            messages: [...chat.messages, userMessage],
            lastMessage: inputValue,
            timestamp: new Date(),
            // Update title based on first user message
            title: chat.messages.length === 1 ? inputValue.slice(0, 50) + (inputValue.length > 50 ? '...' : '') : chat.title
          }
        : chat
    ));

    setInputValue('');
    setIsAiTyping(true);

    // Simulate AI response
    setTimeout(() => {
      const aiMessage: Message = {
        id: (Date.now() + 1).toString(),
        sender: 'ai',
        content: "I understand. Let me help you with that. Can you provide more details about your situation?",
        timestamp: new Date(),
        suggestions: ['Upload relevant documents', 'Connect with a lawyer', 'Continue explaining']
      };
      
      setChatSessions(prev => prev.map(chat => 
        chat.id === activeChatId 
          ? {
              ...chat,
              messages: [...chat.messages, aiMessage],
              lastMessage: aiMessage.content,
              timestamp: new Date()
            }
          : chat
      ));
      
      setIsAiTyping(false);
    }, 1500);
  };

  const switchChat = (chatId: string) => {
    setActiveChatId(chatId);
  };

  const deleteChat = (chatId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (chatSessions.length === 1) return; // Don't delete the last chat
    
    setChatSessions(prev => prev.filter(chat => chat.id !== chatId));
    
    if (activeChatId === chatId) {
      const remainingChats = chatSessions.filter(chat => chat.id !== chatId);
      if (remainingChats.length > 0) {
        setActiveChatId(remainingChats[0].id);
      }
    }
  };

  const handleSuggestionClick = (suggestion: string) => {
    if (suggestion.toLowerCase().includes('lawyer')) {
      setRightPanelView('lawyers');
    } else if (suggestion.toLowerCase().includes('document')) {
      setRightPanelView('documents');
      // Simulate document upload for demo
      simulateDocumentUpload();
    }
  };

  const simulateDocumentUpload = () => {
    if (!activeChat) return;
    
    const newDoc: Document = {
      id: Date.now().toString(),
      name: `Document-${activeChat.caseData.documents.length + 1}.pdf`,
      type: 'PDF Document',
      uploadedAt: new Date()
    };

    setChatSessions(prev => prev.map(chat => 
      chat.id === activeChatId 
        ? {
            ...chat,
            caseData: {
              ...chat.caseData,
              documents: [...chat.caseData.documents, newDoc],
              progress: Math.min(chat.caseData.progress + 20, 100)
            }
          }
        : chat
    ));
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  return (
    <div className="h-screen flex flex-col bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <svg className="w-8 h-8 text-primary-600" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M10 2a1 1 0 011 1v1.323l3.954 1.582 1.599-.8a1 1 0 01.894 1.79l-1.233.616 1.738 5.42a1 1 0 01-.285 1.05A3.989 3.989 0 0115 15a3.989 3.989 0 01-2.667-1.019 1 1 0 01-.285-1.05l1.738-5.42-1.233-.617a1 1 0 01.894-1.788l1.599.799L11 4.323V3a1 1 0 011-1zm-5 8.274l-.818 2.552c-.25.78.409 1.674 1.195 1.674.787 0 1.445-.894 1.195-1.674L7.5 10.274z" clipRule="evenodd" />
          </svg>
          <span className="text-xl font-bold text-gray-900">LawAssist Kenya</span>
        </div>
        <div className="flex items-center space-x-4">
          <span className="text-sm text-gray-600">Welcome, {user?.fullName || user?.firstName || 'User'}</span>
          <button
            onClick={logout}
            className="text-sm text-gray-600 hover:text-gray-900"
          >
            Logout
          </button>
        </div>
      </header>

      {/* Main Content with Sidebar */}
      <div className="flex-1 flex overflow-hidden">
        {/* Chat Sidebar */}
        <div className={`${isSidebarCollapsed ? 'w-16' : 'w-64'} bg-gray-900 text-white flex flex-col transition-all duration-300`}>
          {/* New Chat Button */}
          <div className="p-3 border-b border-gray-700">
            <button
              onClick={createNewChat}
              className="w-full flex items-center justify-center space-x-2 px-4 py-3 bg-gray-800 hover:bg-gray-700 rounded-lg transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              {!isSidebarCollapsed && <span className="font-medium">New Chat</span>}
            </button>
          </div>

          {/* Chat History */}
          <div className="flex-1 overflow-y-auto">
            {!isSidebarCollapsed && (
              <div className="p-2 space-y-1">
                {chatSessions.map((chat) => (
                  <div
                    key={chat.id}
                    onClick={() => switchChat(chat.id)}
                    className={`group relative px-3 py-3 rounded-lg cursor-pointer transition-colors ${
                      activeChatId === chat.id
                        ? 'bg-gray-700'
                        : 'hover:bg-gray-800'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{chat.title}</p>
                        <p className="text-xs text-gray-400 truncate mt-1">{chat.lastMessage}</p>
                      </div>
                      {chatSessions.length > 1 && (
                        <button
                          onClick={(e) => deleteChat(chat.id, e)}
                          className="ml-2 opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <svg className="w-4 h-4 text-gray-400 hover:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Collapse Button */}
          <div className="p-3 border-t border-gray-700">
            <button
              onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
              className="w-full flex items-center justify-center px-4 py-2 hover:bg-gray-800 rounded-lg transition-colors"
            >
              <svg className={`w-5 h-5 transition-transform ${isSidebarCollapsed ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
              </svg>
            </button>
          </div>
        </div>

        {/* Chat Panel */}
        <div className="flex-1 flex flex-col bg-gray-50 border-r border-gray-200">
          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {messages.map((message) => (
              <div key={message.id} className={`flex ${message.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[80%] ${message.sender === 'user' ? 'bg-primary-600 text-white' : 'bg-white text-gray-900'} rounded-lg px-4 py-3 shadow-sm`}>
                  <p className="text-sm">{message.content}</p>
                  {message.suggestions && message.suggestions.length > 0 && (
                    <div className="mt-3 space-y-2">
                      <p className="text-xs opacity-75">Suggestions:</p>
                      {message.suggestions.map((suggestion, idx) => (
                        <button
                          key={idx}
                          onClick={() => handleSuggestionClick(suggestion)}
                          className="block w-full text-left text-xs bg-white bg-opacity-20 hover:bg-opacity-30 rounded px-3 py-2 transition-colors"
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {isAiTyping && (
              <div className="flex justify-start">
                <div className="bg-white rounded-lg px-4 py-3 shadow-sm">
                  <div className="flex space-x-2">
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.4s' }}></div>
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Chat Input */}
          <div className="border-t border-gray-200 bg-white p-4">
            <div className="flex items-end space-x-2">
              <button className="p-2 text-gray-400 hover:text-gray-600">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
                </svg>
              </button>
              <textarea
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder="Type your message..."
                className="flex-1 resize-none border border-gray-300 rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                rows={1}
              />
              <button
                onClick={handleSendMessage}
                disabled={!inputValue.trim()}
                className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Send
              </button>
            </div>
          </div>
        </div>

        {/* Right Panel - Dynamic Content */}
        <div className="w-1/2 flex flex-col bg-white">
          {/* Panel Tabs */}
          <div className="border-b border-gray-200 px-6 py-3">
            <div className="flex space-x-4">
              <button
                onClick={() => setRightPanelView('case')}
                className={`px-4 py-2 text-sm font-medium rounded-lg ${
                  rightPanelView === 'case'
                    ? 'bg-primary-100 text-primary-700'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Case Documents
              </button>
              <button
                onClick={() => setRightPanelView('lawyers')}
                className={`px-4 py-2 text-sm font-medium rounded-lg ${
                  rightPanelView === 'lawyers'
                    ? 'bg-primary-100 text-primary-700'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Lawyers
              </button>
              <button
                onClick={() => setRightPanelView('documents')}
                className={`px-4 py-2 text-sm font-medium rounded-lg ${
                  rightPanelView === 'documents'
                    ? 'bg-primary-100 text-primary-700'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Case Summary
              </button>
            </div>
          </div>

          {/* Panel Content */}
          <div className="flex-1 overflow-y-auto p-6">
            {rightPanelView === 'case' && activeChat && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-4">Case Progress</h3>
                  <div className="bg-gray-100 rounded-lg p-4">
                    <div className="flex justify-between text-sm text-gray-600 mb-2">
                      <span>{activeChat.caseData.status}</span>
                      <span>{activeChat.caseData.progress}%</span>
                    </div>
                    <div className="w-full bg-gray-300 rounded-full h-2">
                      <div className="bg-primary-600 h-2 rounded-full" style={{ width: `${activeChat.caseData.progress}%` }}></div>
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-4">Documents ({activeChat.caseData.documents.length})</h3>
                  {activeChat.caseData.documents.length > 0 ? (
                    <div className="space-y-2">
                      {activeChat.caseData.documents.map((doc) => (
                        <div key={doc.id} className="border border-gray-200 rounded-lg p-3 hover:bg-gray-50">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center space-x-3">
                              <svg className="w-8 h-8 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                              </svg>
                              <div>
                                <p className="text-sm font-medium text-gray-900">{doc.name}</p>
                                <p className="text-xs text-gray-500">{doc.type}</p>
                              </div>
                            </div>
                            <button className="text-primary-600 hover:text-primary-700 text-sm">View</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-8 text-gray-500">
                      <svg className="w-16 h-16 mx-auto mb-4 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      <p>No documents yet</p>
                      <p className="text-sm mt-2">Upload documents in the chat to get started</p>
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-4">Next Steps</h3>
                  <ul className="space-y-2">
                    <li className="flex items-center text-sm text-gray-600">
                      <span className={`w-2 h-2 rounded-full mr-3 ${activeChat.messages.length > 1 ? 'bg-green-500' : 'bg-gray-300'}`}></span>
                      Tell the AI about your legal issue
                    </li>
                    <li className="flex items-center text-sm text-gray-600">
                      <span className={`w-2 h-2 rounded-full mr-3 ${activeChat.caseData.documents.length > 0 ? 'bg-green-500' : 'bg-gray-300'}`}></span>
                      Upload relevant documents
                    </li>
                    <li className="flex items-center text-sm text-gray-600">
                      <span className="w-2 h-2 bg-gray-300 rounded-full mr-3"></span>
                      Review AI-generated documents
                    </li>
                  </ul>
                </div>

                {activeChat.caseData.caseType && (
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900 mb-4">Case Type</h3>
                    <div className="bg-primary-50 border border-primary-200 rounded-lg p-3">
                      <p className="text-sm font-medium text-primary-900">{activeChat.caseData.caseType}</p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {rightPanelView === 'lawyers' && (
              <div className="space-y-4">
                <h3 className="text-lg font-semibold text-gray-900 mb-4">Available Lawyers</h3>
                
                {/* Lawyer Card Example */}
                <div className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center space-x-3">
                      <div className="w-12 h-12 bg-primary-100 rounded-full flex items-center justify-center">
                        <span className="text-primary-600 font-semibold">JK</span>
                      </div>
                      <div>
                        <h4 className="font-semibold text-gray-900">John Kamau</h4>
                        <p className="text-sm text-gray-600">Employment Law Specialist</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="flex items-center text-sm text-yellow-600">
                        <svg className="w-4 h-4 mr-1" fill="currentColor" viewBox="0 0 20 20">
                          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                        </svg>
                        4.9 (127)
                      </div>
                      <p className="text-sm text-gray-600 mt-1">KES 5,000/hr</p>
                    </div>
                  </div>
                  <div className="mt-4">
                    <p className="text-sm text-gray-600 mb-3">Next Available:</p>
                    <div className="flex flex-wrap gap-2">
                      <span className="px-3 py-1 bg-green-100 text-green-700 text-xs rounded-full">Today, 2:00 PM</span>
                      <span className="px-3 py-1 bg-green-100 text-green-700 text-xs rounded-full">Today, 4:30 PM</span>
                    </div>
                  </div>
                  <div className="mt-4 flex space-x-2">
                    <button className="flex-1 px-4 py-2 border border-primary-600 text-primary-600 rounded-lg hover:bg-primary-50 text-sm font-medium">
                      View Profile
                    </button>
                    <button className="flex-1 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 text-sm font-medium">
                      Book Now
                    </button>
                  </div>
                </div>

                {/* Add more lawyer cards as needed */}
                <div className="text-center py-8 text-gray-500">
                  <p className="text-sm">More lawyers available</p>
                  <p className="text-xs mt-1">Continue chatting to get personalized recommendations</p>
                </div>
              </div>
            )}

            {rightPanelView === 'documents' && (
              <div className="space-y-6">
                <h3 className="text-lg font-semibold text-gray-900 mb-4">Case Summary</h3>
                <div className="bg-gray-50 rounded-lg p-4">
                  <p className="text-sm text-gray-600">Start chatting with the AI to build your case summary</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChatInterface;
