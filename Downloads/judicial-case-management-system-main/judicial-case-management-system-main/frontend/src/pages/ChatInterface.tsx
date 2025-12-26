import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../hooks/useAuth';

interface Message {
  id: string;
  sender: 'user' | 'ai' | 'lawyer';
  content: string;
  timestamp: Date;
  suggestions?: string[];
  audioUrl?: string;
  attachments?: {
    id: string;
    name: string;
    type: string;
    size: number;
    url?: string;
  }[];
  senderName?: string;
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
  activeDocument?: {
    title: string;
    content: string;
    type: string;
    isGenerating: boolean;
  };
}

interface ChatSession {
  id: string;
  title: string;
  lastMessage: string;
  timestamp: Date;
  messages: Message[];
  caseData: CaseData;
  assignedLawyer?: {
    id: string;
    name: string;
    specialty: string;
    avatar?: string;
  };
  lawyerMessages: Message[];
}

type RightPanelView = 'summary' | 'documents' | 'lawyers' | 'manage';

interface ServiceType {
  id: string;
  name: string;
  description: string;
  icon: string;
  requiresMeeting: boolean;
  turnaroundDays?: number[];
  isHybrid?: boolean; // Requires both turnaround time AND meeting
}

interface BookingState {
  isOpen: boolean;
  lawyerId?: string;
  lawyerName?: string;
  step: 'select-chat' | 'select-service' | 'select-availability' | 'confirm';
  selectedChatIds: string[];
  selectedTimeSlot?: string;
  selectedService?: ServiceType;
  selectedTurnaroundDays?: number;
}

const ChatInterface: React.FC = () => {
  const { user, logout } = useAuth();
  const [bookingState, setBookingState] = useState<BookingState>({
    isOpen: false,
    step: 'select-chat',
    selectedChatIds: []
  });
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
          suggestions: ['Create an NDA', 'Upload a document', 'Connect with a lawyer', 'Tell me about your case']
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
  const [rightPanelView, setRightPanelView] = useState<RightPanelView>('summary');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recognition, setRecognition] = useState<any>(null);
  const [isAiTyping, setIsAiTyping] = useState(false);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);
  const [audioChunks, setAudioChunks] = useState<Blob[]>([]);
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [lawyerSearchQuery, setLawyerSearchQuery] = useState('');
  const [lawyerSpecialtyFilter, setLawyerSpecialtyFilter] = useState('all');
  const [lawyerLocationFilter, setLawyerLocationFilter] = useState('all');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeChat = chatSessions.find(chat => chat.id === activeChatId);
  const messages = activeChat?.messages || [];

  // Sample lawyer data with specialties
  const allLawyers = [
    {
      id: '1',
      name: 'John Kamau',
      specialty: 'Land Law',
      location: 'Nairobi',
      rating: 4.9,
      reviews: 127,
      rate: 5000,
      initials: 'JK',
      nextAvailable: ['Today, 2:00 PM', 'Today, 4:30 PM']
    },
    {
      id: '2',
      name: 'Sarah Wanjiku',
      specialty: 'Land Law',
      location: 'Nairobi',
      rating: 4.8,
      reviews: 95,
      rate: 4500,
      initials: 'SW',
      nextAvailable: ['Tomorrow, 10:00 AM', 'Tomorrow, 2:00 PM']
    },
    {
      id: '3',
      name: 'David Omondi',
      specialty: 'Employment Law',
      location: 'Mombasa',
      rating: 4.7,
      reviews: 82,
      rate: 4000,
      initials: 'DO',
      nextAvailable: ['Today, 3:00 PM', 'Tomorrow, 11:00 AM']
    },
    {
      id: '4',
      name: 'Grace Muthoni',
      specialty: 'Family Law',
      location: 'Nairobi',
      rating: 4.9,
      reviews: 143,
      rate: 5500,
      initials: 'GM',
      nextAvailable: ['Tomorrow, 9:00 AM', 'Tomorrow, 3:00 PM']
    },
    {
      id: '5',
      name: 'Peter Njoroge',
      specialty: 'Corporate Law',
      location: 'Nairobi',
      rating: 4.8,
      reviews: 110,
      rate: 6000,
      initials: 'PN',
      nextAvailable: ['Today, 4:00 PM', 'Tomorrow, 10:00 AM']
    },
    {
      id: '6',
      name: 'Mary Akinyi',
      specialty: 'Land Law',
      location: 'Kisumu',
      rating: 4.6,
      reviews: 67,
      rate: 3500,
      initials: 'MA',
      nextAvailable: ['Tomorrow, 1:00 PM', 'Tomorrow, 4:00 PM']
    },
    {
      id: '7',
      name: 'James Mutua',
      specialty: 'Criminal Law',
      location: 'Nairobi',
      rating: 4.9,
      reviews: 156,
      rate: 7000,
      initials: 'JM',
      nextAvailable: ['Today, 1:00 PM', 'Tomorrow, 9:00 AM']
    },
    {
      id: '8',
      name: 'Lucy Wambui',
      specialty: 'Immigration Law',
      location: 'Nairobi',
      rating: 4.7,
      reviews: 89,
      rate: 5500,
      initials: 'LW',
      nextAvailable: ['Tomorrow, 11:00 AM', 'Tomorrow, 3:00 PM']
    },
    {
      id: '9',
      name: 'Robert Kipchoge',
      specialty: 'Tax Law',
      location: 'Nairobi',
      rating: 4.8,
      reviews: 102,
      rate: 6500,
      initials: 'RK',
      nextAvailable: ['Today, 2:00 PM', 'Tomorrow, 10:00 AM']
    },
    {
      id: '10',
      name: 'Anne Njeri',
      specialty: 'Intellectual Property',
      location: 'Mombasa',
      rating: 4.6,
      reviews: 74,
      rate: 5000,
      initials: 'AN',
      nextAvailable: ['Tomorrow, 2:00 PM', 'Tomorrow, 4:00 PM']
    }
  ];

  // Detect case type from conversation for AI-based filtering
  const detectedCaseType = activeChat?.messages.some(m => 
    m.content.toLowerCase().includes('land') || 
    m.content.toLowerCase().includes('property') ||
    m.content.toLowerCase().includes('title deed')
  ) ? 'Land Law' : null;

  // Filter lawyers based on search, specialty, location, and AI detection
  const filteredLawyers = allLawyers.filter(lawyer => {
    const matchesSearch = lawyer.name.toLowerCase().includes(lawyerSearchQuery.toLowerCase()) ||
                         lawyer.specialty.toLowerCase().includes(lawyerSearchQuery.toLowerCase());
    const matchesSpecialty = lawyerSpecialtyFilter === 'all' || lawyer.specialty === lawyerSpecialtyFilter;
    const matchesLocation = lawyerLocationFilter === 'all' || lawyer.location === lawyerLocationFilter;
    
    return matchesSearch && matchesSpecialty && matchesLocation;
  });

  // If AI detected a case type, prioritize those lawyers but still show all filtered results
  const sortedLawyers = detectedCaseType
    ? [...filteredLawyers].sort((a, b) => {
        if (a.specialty === detectedCaseType && b.specialty !== detectedCaseType) return -1;
        if (a.specialty !== detectedCaseType && b.specialty === detectedCaseType) return 1;
        return b.rating - a.rating;
      })
    : [...filteredLawyers].sort((a, b) => b.rating - a.rating);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Initialize speech recognition
  useEffect(() => {
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      const recognitionInstance = new SpeechRecognition();
      
      recognitionInstance.continuous = true; // Keep listening continuously
      recognitionInstance.interimResults = true;
      recognitionInstance.lang = 'en-US';
      recognitionInstance.maxAlternatives = 1;

      recognitionInstance.onresult = (event: any) => {
        let finalTranscript = '';
        let interimTranscript = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript += transcript + ' ';
          } else {
            interimTranscript += transcript;
          }
        }

        // Update input with both final and interim results
        setInputValue(prev => {
          const newValue = prev + finalTranscript;
          return newValue || interimTranscript;
        });
      };

      recognitionInstance.onend = () => {
        // Only set recording to false if user manually stopped it
        // Otherwise, restart to keep continuous recording
        if (isRecording) {
          try {
            recognitionInstance.start();
          } catch (e) {
            setIsRecording(false);
          }
        }
      };

      recognitionInstance.onerror = (event: any) => {
        console.error('Speech recognition error:', event.error);
        if (event.error === 'no-speech' || event.error === 'audio-capture') {
          // Don't stop on these errors, just continue
          return;
        }
        setIsRecording(false);
      };

      setRecognition(recognitionInstance);
    }
  }, [isRecording]);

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
      },
      lawyerMessages: []
    };
    setChatSessions(prev => [newChat, ...prev]);
    setActiveChatId(newChatId);
    setRightPanelView('summary');
  };

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files) {
      setSelectedFiles(Array.from(files));
    }
  };

  const handleSendMessage = async () => {
    if ((!inputValue.trim() && selectedFiles.length === 0) || !activeChat) return;

    // Create audio blob if we have recorded audio
    let audioUrl: string | undefined;
    if (audioChunks.length > 0) {
      const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
      audioUrl = URL.createObjectURL(audioBlob);
      setAudioChunks([]); // Clear chunks after creating blob
    }

    // Process file attachments
    const attachments = selectedFiles.map(file => ({
      id: Date.now().toString() + Math.random(),
      name: file.name,
      type: file.type || 'application/octet-stream',
      size: file.size,
      url: URL.createObjectURL(file)
    }));

    const userMessage: Message = {
      id: Date.now().toString(),
      sender: 'user',
      content: inputValue || '📎 Uploaded documents',
      timestamp: new Date(),
      audioUrl: audioUrl,
      attachments: attachments.length > 0 ? attachments : undefined
    };

    // Add uploaded files to case documents
    if (attachments.length > 0) {
      const newDocs: Document[] = attachments.map(att => ({
        id: att.id,
        name: att.name,
        type: att.type,
        uploadedAt: new Date()
      }));
      
      setChatSessions(prev => prev.map(chat => 
        chat.id === activeChatId 
          ? {
              ...chat,
              caseData: {
                ...chat.caseData,
                documents: [...chat.caseData.documents, ...newDocs],
                progress: Math.min(chat.caseData.progress + 10, 100)
              }
            }
          : chat
      ));
    }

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
    setSelectedFiles([]);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    setIsAiTyping(true);

    // Simulate AI response
    setTimeout(() => {
      const aiMessage: Message = {
        id: (Date.now() + 1).toString(),
        sender: 'ai',
        content: attachments.length > 0 
          ? `I've received your ${attachments.length} document(s). Let me analyze them to better understand your case.`
          : "I understand. Let me help you with that. Can you provide more details about your situation?",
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

  const startEditingChat = (chatId: string, currentTitle: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingChatId(chatId);
    setEditingTitle(currentTitle);
  };

  const saveEditedTitle = () => {
    if (!editingChatId || !editingTitle.trim()) return;
    
    setChatSessions(prev => prev.map(chat => 
      chat.id === editingChatId 
        ? { ...chat, title: editingTitle.trim() }
        : chat
    ));
    
    setEditingChatId(null);
    setEditingTitle('');
  };

  const cancelEditing = () => {
    setEditingChatId(null);
    setEditingTitle('');
  };

  const handleSuggestionClick = (suggestion: string) => {
    if (suggestion.toLowerCase().includes('lawyer')) {
      setRightPanelView('lawyers');
    } else if (suggestion.toLowerCase().includes('nda') || suggestion.toLowerCase().includes('create')) {
      // Start document generation
      startDocumentGeneration('Non-Disclosure Agreement', 'NDA');
    } else if (suggestion.toLowerCase().includes('upload') || suggestion.toLowerCase().includes('document')) {
      // Simulate document upload for demo
      simulateDocumentUpload();
    }
  };

  const startDocumentGeneration = (title: string, type: string) => {
    if (!activeChat) return;
    
    // Switch to documents tab
    setRightPanelView('documents');
    
    // Start generating document
    setChatSessions(prev => prev.map(chat => 
      chat.id === activeChatId 
        ? {
            ...chat,
            caseData: {
              ...chat.caseData,
              activeDocument: {
                title: title,
                content: '',
                type: type,
                isGenerating: true
              }
            }
          }
        : chat
    ));

    // Simulate document generation (in real app, this would be AI-generated)
    const sampleContent = `NON-DISCLOSURE AGREEMENT

This Non-Disclosure Agreement (the "Agreement") is entered into as of ${new Date().toLocaleDateString()} by and between:

PARTY A: [Company Name]
Address: [Company Address]

AND

PARTY B: [Recipient Name]
Address: [Recipient Address]

WHEREAS, the parties wish to explore a business opportunity of mutual interest and in connection with this opportunity, Party A may disclose to Party B certain confidential technical and business information which Party A desires Party B to treat as confidential.

NOW, THEREFORE, in consideration of the mutual covenants and agreements contained herein, the parties agree as follows:

1. DEFINITION OF CONFIDENTIAL INFORMATION
"Confidential Information" means any information disclosed by Party A to Party B, either directly or indirectly, in writing, orally, or by inspection of tangible objects.

2. NON-DISCLOSURE AND NON-USE OBLIGATIONS
Party B shall:
a) Hold and maintain the Confidential Information in strict confidence
b) Not disclose the Confidential Information to any third parties
c) Not use the Confidential Information for any purpose except as authorized by this Agreement

3. TERM
This Agreement shall remain in effect for a period of [X] years from the date of execution.

4. GOVERNING LAW
This Agreement shall be governed by and construed in accordance with the laws of Kenya.

IN WITNESS WHEREOF, the parties have executed this Agreement as of the date first written above.

_______________________          _______________________
Party A Signature                Party B Signature

Date: _______________            Date: _______________`;

    // Simulate typing effect
    let currentIndex = 0;
    const typingInterval = setInterval(() => {
      if (currentIndex < sampleContent.length) {
        const chunk = sampleContent.slice(0, currentIndex + 50);
        setChatSessions(prev => prev.map(chat => 
          chat.id === activeChatId 
            ? {
                ...chat,
                caseData: {
                  ...chat.caseData,
                  activeDocument: chat.caseData.activeDocument ? {
                    ...chat.caseData.activeDocument,
                    content: chunk
                  } : undefined
                }
              }
            : chat
        ));
        currentIndex += 50;
      } else {
        clearInterval(typingInterval);
        // Mark as complete
        setChatSessions(prev => prev.map(chat => 
          chat.id === activeChatId 
            ? {
                ...chat,
                caseData: {
                  ...chat.caseData,
                  activeDocument: chat.caseData.activeDocument ? {
                    ...chat.caseData.activeDocument,
                    isGenerating: false
                  } : undefined,
                  progress: Math.min(chat.caseData.progress + 30, 100)
                }
              }
            : chat
        ));
      }
    }, 100);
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

  const toggleVoiceRecording = async () => {
    if (!recognition) {
      alert('Voice recognition is not supported in your browser. Please use Chrome, Edge, or Safari.');
      return;
    }

    if (isRecording) {
      // Stop recording
      recognition.stop();
      if (mediaRecorder && mediaRecorder.state === 'recording') {
        mediaRecorder.stop();
      }
      setIsRecording(false);
    } else {
      // Start recording
      setInputValue(''); // Clear input before starting
      setAudioChunks([]);
      
      try {
        // Start audio recording
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        
        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) {
            setAudioChunks(prev => [...prev, event.data]);
          }
        };
        
        recorder.onstop = () => {
          stream.getTracks().forEach(track => track.stop());
        };
        
        recorder.start();
        setMediaRecorder(recorder);
        
        // Start speech recognition
        recognition.start();
        setIsRecording(true);
      } catch (error) {
        console.error('Error accessing microphone:', error);
        alert('Could not access microphone. Please check your permissions.');
      }
    }
  };

  // Available service types
  const availableServices: ServiceType[] = [
    { 
      id: 'live-consultation', 
      name: 'Live Consultation', 
      description: 'Real-time video/audio consultation with the lawyer', 
      icon: '📹',
      requiresMeeting: true
    },
    { 
      id: 'document-review', 
      name: 'Document Review Only', 
      description: 'Lawyer reviews your documents and provides written feedback', 
      icon: '📄',
      requiresMeeting: false,
      turnaroundDays: [1, 2, 3, 5, 7]
    },
    { 
      id: 'review-consultation', 
      name: 'Document Review + Consultation', 
      description: 'Lawyer reviews documents first, then explains findings in a meeting', 
      icon: '📋',
      requiresMeeting: true,
      isHybrid: true,
      turnaroundDays: [1, 2, 3, 5, 7]
    },
    { 
      id: 'legal-opinion', 
      name: 'Legal Opinion (Written Only)', 
      description: 'Written legal opinion on your case - no meeting', 
      icon: '⚖️',
      requiresMeeting: false,
      turnaroundDays: [2, 3, 5, 7, 10]
    },
    { 
      id: 'legal-opinion-consultation', 
      name: 'Legal Opinion + Consultation', 
      description: 'Written legal opinion, then meeting to discuss and answer questions', 
      icon: '⚖️',
      requiresMeeting: true,
      isHybrid: true,
      turnaroundDays: [2, 3, 5, 7, 10]
    },
    { 
      id: 'contract-drafting', 
      name: 'Contract Drafting (Written Only)', 
      description: 'Draft or review legal contracts - no meeting', 
      icon: '📝',
      requiresMeeting: false,
      turnaroundDays: [3, 5, 7, 10, 14]
    },
    { 
      id: 'contract-consultation', 
      name: 'Contract Drafting + Consultation', 
      description: 'Draft/review contract, then meeting to explain terms and answer questions', 
      icon: '📝',
      requiresMeeting: true,
      isHybrid: true,
      turnaroundDays: [3, 5, 7, 10, 14]
    },
    { 
      id: 'court-representation', 
      name: 'Court Representation', 
      description: 'Legal representation in court proceedings', 
      icon: '🏛️',
      requiresMeeting: true
    },
    { 
      id: 'notary-stamp', 
      name: 'Notary & Stamp', 
      description: 'Document notarization and official stamping', 
      icon: '✅',
      requiresMeeting: false,
      turnaroundDays: [1, 2, 3]
    },
    { 
      id: 'mediation', 
      name: 'Mediation Services', 
      description: 'Dispute resolution and mediation', 
      icon: '🤝',
      requiresMeeting: true
    },
    { 
      id: 'other', 
      name: 'Other Services', 
      description: 'Custom legal services - discuss requirements', 
      icon: '💼',
      requiresMeeting: true
    }
  ];

  const openBookingModal = (lawyerId: string, lawyerName: string) => {
    setBookingState({
      isOpen: true,
      lawyerId,
      lawyerName,
      step: 'select-chat',
      selectedChatIds: []
    });
  };

  const closeBookingModal = () => {
    setBookingState({
      isOpen: false,
      step: 'select-chat',
      selectedChatIds: []
    });
  };

  const toggleChatSelection = (chatId: string) => {
    setBookingState(prev => ({
      ...prev,
      selectedChatIds: prev.selectedChatIds.includes(chatId)
        ? prev.selectedChatIds.filter(id => id !== chatId)
        : [...prev.selectedChatIds, chatId]
    }));
  };

  const nextBookingStep = () => {
    if (bookingState.step === 'select-chat') {
      setBookingState(prev => ({ ...prev, step: 'select-service' }));
    } else if (bookingState.step === 'select-service') {
      // If service requires meeting (including hybrid), go to availability, otherwise skip to confirm
      if (bookingState.selectedService?.requiresMeeting) {
        setBookingState(prev => ({ ...prev, step: 'select-availability' }));
      } else {
        setBookingState(prev => ({ ...prev, step: 'confirm' }));
      }
    } else if (bookingState.step === 'select-availability') {
      setBookingState(prev => ({ ...prev, step: 'confirm' }));
    }
  };

  const previousBookingStep = () => {
    if (bookingState.step === 'confirm') {
      // Go back to availability if service requires meeting, otherwise to service selection
      if (bookingState.selectedService?.requiresMeeting) {
        setBookingState(prev => ({ ...prev, step: 'select-availability' }));
      } else {
        setBookingState(prev => ({ ...prev, step: 'select-service' }));
      }
    } else if (bookingState.step === 'select-availability') {
      setBookingState(prev => ({ ...prev, step: 'select-service' }));
    } else if (bookingState.step === 'select-service') {
      setBookingState(prev => ({ ...prev, step: 'select-chat' }));
    }
  };

  const selectTimeSlot = (timeSlot: string) => {
    setBookingState(prev => ({ ...prev, selectedTimeSlot: timeSlot }));
  };

  const selectService = (service: ServiceType) => {
    setBookingState(prev => ({ ...prev, selectedService: service, selectedTurnaroundDays: undefined, selectedTimeSlot: undefined }));
  };

  const selectTurnaroundDays = (days: number) => {
    setBookingState(prev => ({ ...prev, selectedTurnaroundDays: days }));
  };

  const confirmBooking = () => {
    // Here you would send the booking to the backend
    const bookingDetails = `Booking confirmed!\nLawyer: ${bookingState.lawyerName}\nChats shared: ${bookingState.selectedChatIds.length}\nService: ${bookingState.selectedService?.name}`;
    
    if (bookingState.selectedService?.isHybrid) {
      alert(`${bookingDetails}\n\nStep 1: Document Review\nTurnaround Time: ${bookingState.selectedTurnaroundDays} day(s)\nThe lawyer will review your documents first.\n\nStep 2: Consultation Meeting\nMeeting Time: ${bookingState.selectedTimeSlot}\nThe lawyer will explain the findings to you.\n\nYou'll receive notifications for both steps.`);
    } else if (bookingState.selectedService?.requiresMeeting) {
      alert(`${bookingDetails}\nMeeting Time: ${bookingState.selectedTimeSlot}`);
    } else {
      alert(`${bookingDetails}\nTurnaround Time: ${bookingState.selectedTurnaroundDays} day(s)\n\nThe lawyer will be notified and reminded to complete your request within the specified timeframe.`);
    }
    closeBookingModal();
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
                    onClick={() => editingChatId !== chat.id && switchChat(chat.id)}
                    className={`group relative px-3 py-3 rounded-lg cursor-pointer transition-colors ${
                      activeChatId === chat.id
                        ? 'bg-gray-700'
                        : 'hover:bg-gray-800'
                    }`}
                  >
                    {editingChatId === chat.id ? (
                      <div className="flex items-center space-x-2">
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onKeyPress={(e) => {
                            if (e.key === 'Enter') saveEditedTitle();
                            if (e.key === 'Escape') cancelEditing();
                          }}
                          className="flex-1 px-2 py-1 text-sm bg-gray-800 border border-gray-600 rounded focus:outline-none focus:border-primary-500"
                          autoFocus
                          onClick={(e) => e.stopPropagation()}
                        />
                        <button
                          onClick={saveEditedTitle}
                          className="p-1 text-green-400 hover:text-green-300"
                          title="Save"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          </svg>
                        </button>
                        <button
                          onClick={cancelEditing}
                          className="p-1 text-red-400 hover:text-red-300"
                          title="Cancel"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{chat.title}</p>
                          <p className="text-xs text-gray-400 truncate mt-1">{chat.lastMessage}</p>
                        </div>
                        <div className="flex items-center space-x-1 ml-2 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={(e) => startEditingChat(chat.id, chat.title, e)}
                            className="p-1"
                            title="Rename chat"
                          >
                            <svg className="w-4 h-4 text-gray-400 hover:text-primary-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                            </svg>
                          </button>
                          {chatSessions.length > 1 && (
                            <button
                              onClick={(e) => deleteChat(chat.id, e)}
                              className="p-1"
                              title="Delete chat"
                            >
                              <svg className="w-4 h-4 text-gray-400 hover:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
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
                  
                  {/* File attachments if message has uploaded files */}
                  {message.attachments && message.attachments.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-white border-opacity-20">
                      <p className="text-xs opacity-75 mb-2">📎 Attached files:</p>
                      <div className="space-y-2">
                        {message.attachments.map((attachment) => (
                          <div key={attachment.id} className="flex items-center space-x-2 bg-white bg-opacity-20 rounded px-2 py-1">
                            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" />
                            </svg>
                            <span className="text-xs flex-1">{attachment.name}</span>
                            <span className="text-xs opacity-75">{(attachment.size / 1024).toFixed(1)} KB</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  
                  {/* Audio playback if message has audio recording */}
                  {message.audioUrl && (
                    <div className="mt-3 pt-3 border-t border-white border-opacity-20">
                      <div className="flex items-center space-x-2">
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M7 4a3 3 0 016 0v4a3 3 0 11-6 0V4zm4 10.93A7.001 7.001 0 0017 8a1 1 0 10-2 0A5 5 0 015 8a1 1 0 00-2 0 7.001 7.001 0 006 6.93V17H6a1 1 0 100 2h8a1 1 0 100-2h-3v-2.07z" clipRule="evenodd" />
                        </svg>
                        <audio controls className="flex-1 h-8" style={{ maxWidth: '100%' }}>
                          <source src={message.audioUrl} type="audio/webm" />
                          Your browser does not support audio playback.
                        </audio>
                      </div>
                      <p className="text-xs opacity-75 mt-1">🎤 Voice recording available for lawyer review</p>
                    </div>
                  )}
                  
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
            {isRecording && (
              <div className="mb-3 px-4 py-2 bg-red-50 border border-red-200 rounded-lg">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <div className="w-3 h-3 bg-red-500 rounded-full animate-pulse"></div>
                    <span className="text-sm font-medium text-red-700">Recording in progress...</span>
                  </div>
                  <span className="text-xs text-red-600">Speak clearly - your voice is being transcribed</span>
                </div>
              </div>
            )}
            {selectedFiles.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {selectedFiles.map((file, idx) => (
                  <div key={idx} className="flex items-center space-x-2 bg-primary-50 border border-primary-200 rounded-lg px-3 py-2">
                    <svg className="w-4 h-4 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    <span className="text-sm text-primary-900">{file.name}</span>
                    <button
                      onClick={() => setSelectedFiles(prev => prev.filter((_, i) => i !== idx))}
                      className="text-primary-600 hover:text-primary-800"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-start space-x-2">
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileSelect}
                multiple
                className="hidden"
                accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png"
              />
              <button 
                onClick={() => fileInputRef.current?.click()}
                className="p-2 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg mt-2"
                title="Upload documents"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
                </svg>
              </button>
              <textarea
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder={isRecording ? "Your speech appears here as you talk..." : "Type your message or use voice..."}
                className={`flex-1 resize-none border rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-primary-500 ${
                  isRecording 
                    ? 'border-red-300 bg-red-50 text-gray-900 min-h-[120px]' 
                    : 'border-gray-300 min-h-[60px]'
                }`}
                style={{ 
                  maxHeight: '300px',
                  overflowY: 'auto'
                }}
                disabled={isRecording}
              />
              <button
                onClick={toggleVoiceRecording}
                className={`p-2 rounded-lg transition-all ${
                  isRecording 
                    ? 'bg-red-500 text-white animate-pulse' 
                    : 'text-gray-400 hover:text-primary-600 hover:bg-primary-50'
                }`}
                title={isRecording ? "Stop recording" : "Start voice input"}
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                </svg>
              </button>
              <button
                onClick={handleSendMessage}
                disabled={(!inputValue.trim() && selectedFiles.length === 0) || isRecording}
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
                onClick={() => setRightPanelView('summary')}
                className={`px-4 py-2 text-sm font-medium rounded-lg ${
                  rightPanelView === 'summary'
                    ? 'bg-primary-100 text-primary-700'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Summary
              </button>
              <button
                onClick={() => setRightPanelView('documents')}
                className={`px-4 py-2 text-sm font-medium rounded-lg ${
                  rightPanelView === 'documents'
                    ? 'bg-primary-100 text-primary-700'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Documents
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
                onClick={() => setRightPanelView('manage')}
                className={`px-4 py-2 text-sm font-medium rounded-lg ${
                  rightPanelView === 'manage'
                    ? 'bg-primary-100 text-primary-700'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Manage
              </button>
            </div>
          </div>

          {/* Panel Content */}
          <div className="flex-1 overflow-y-auto p-6">
            {rightPanelView === 'summary' && activeChat && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-4">Case Summary</h3>
                  <div className="bg-gray-50 rounded-lg p-4">
                    <p className="text-sm text-gray-700 leading-relaxed">
                      {activeChat.messages.length > 1 
                        ? "This is a summary of your conversation. The AI has analyzed your case details and uploaded documents to provide relevant legal guidance."
                        : "Start chatting to build your case summary. Upload documents and describe your legal situation to get personalized assistance."}
                    </p>
                  </div>
                </div>

                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-4">Uploaded Files ({activeChat.caseData.documents.length})</h3>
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
                    <div className="text-center py-8 text-gray-500 bg-gray-50 rounded-lg">
                      <svg className="w-16 h-16 mx-auto mb-4 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      <p>No files uploaded yet</p>
                      <p className="text-sm mt-2">Upload evidence, contracts, or case documents</p>
                    </div>
                  )}
                </div>

              </div>
            )}

            {rightPanelView === 'lawyers' && (
              <div className="space-y-4">
                <div className="mb-6">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-semibold text-gray-900">Available Lawyers</h3>
                    {detectedCaseType && (
                      <span className="px-3 py-1 bg-blue-100 text-blue-700 text-xs rounded-full">
                        🤖 AI Detected: {detectedCaseType}
                      </span>
                    )}
                  </div>
                  
                  {/* Search Bar */}
                  <div className="mb-4">
                    <div className="relative">
                      <input
                        type="text"
                        placeholder="Search by name or specialty..."
                        value={lawyerSearchQuery}
                        onChange={(e) => setLawyerSearchQuery(e.target.value)}
                        className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                      />
                      <svg className="absolute left-3 top-2.5 w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                      </svg>
                    </div>
                  </div>

                  {/* Filters */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Specialty</label>
                      <select
                        value={lawyerSpecialtyFilter}
                        onChange={(e) => setLawyerSpecialtyFilter(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
                      >
                        <option value="all">All Specialties</option>
                        <option value="Land Law">Land Law</option>
                        <option value="Employment Law">Employment Law</option>
                        <option value="Family Law">Family Law</option>
                        <option value="Corporate Law">Corporate Law</option>
                        <option value="Criminal Law">Criminal Law</option>
                        <option value="Immigration Law">Immigration Law</option>
                        <option value="Tax Law">Tax Law</option>
                        <option value="Intellectual Property">Intellectual Property</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Location</label>
                      <select
                        value={lawyerLocationFilter}
                        onChange={(e) => setLawyerLocationFilter(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
                      >
                        <option value="all">All Locations</option>
                        <option value="Nairobi">Nairobi</option>
                        <option value="Mombasa">Mombasa</option>
                        <option value="Kisumu">Kisumu</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Results Count */}
                {(lawyerSearchQuery || lawyerSpecialtyFilter !== 'all' || lawyerLocationFilter !== 'all') && (
                  <p className="text-sm text-gray-600 mb-4">
                    Found {sortedLawyers.length} lawyer{sortedLawyers.length !== 1 ? 's' : ''}
                  </p>
                )}
                
                {/* Lawyer Cards */}
                {sortedLawyers.length > 0 ? (
                  sortedLawyers.map((lawyer) => (
                    <div key={lawyer.id} className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center space-x-3">
                          <div className="w-12 h-12 bg-primary-100 rounded-full flex items-center justify-center">
                            <span className="text-primary-600 font-semibold">{lawyer.initials}</span>
                          </div>
                          <div>
                            <h4 className="font-semibold text-gray-900">{lawyer.name}</h4>
                            <p className="text-sm text-gray-600">{lawyer.specialty} • {lawyer.location}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="flex items-center text-sm text-yellow-600">
                            <svg className="w-4 h-4 mr-1" fill="currentColor" viewBox="0 0 20 20">
                              <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                            </svg>
                            {lawyer.rating} ({lawyer.reviews})
                          </div>
                          <p className="text-sm text-gray-600 mt-1">KES {lawyer.rate.toLocaleString()}/hr</p>
                        </div>
                      </div>
                      <div className="mt-4">
                        <p className="text-sm text-gray-600 mb-3">Next Available:</p>
                        <div className="flex flex-wrap gap-2">
                          {lawyer.nextAvailable.map((slot, idx) => (
                            <span key={idx} className="px-3 py-1 bg-green-100 text-green-700 text-xs rounded-full">{slot}</span>
                          ))}
                        </div>
                      </div>
                      <div className="mt-4 flex space-x-2">
                        <button className="flex-1 px-4 py-2 border border-primary-600 text-primary-600 rounded-lg hover:bg-primary-50 text-sm font-medium">
                          View Profile
                        </button>
                        <button 
                          onClick={() => openBookingModal(lawyer.id, lawyer.name)}
                          className="flex-1 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 text-sm font-medium"
                        >
                          Book Now
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-12 text-gray-500">
                    <svg className="w-16 h-16 mx-auto mb-4 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                    <p className="text-sm font-medium">No lawyers found</p>
                    <p className="text-xs mt-1">Try adjusting your search or filters</p>
                  </div>
                )}
              </div>
            )}

            {rightPanelView === 'manage' && (
              <div className="space-y-6">
                <h3 className="text-lg font-semibold text-gray-900 mb-4">Dashboard</h3>
                
                {/* Stats Grid */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-white border border-gray-200 rounded-lg p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs text-gray-600">Total Chats</p>
                        <p className="text-2xl font-bold text-gray-900">{chatSessions.length}</p>
                      </div>
                      <svg className="w-10 h-10 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                      </svg>
                    </div>
                  </div>

                  <div className="bg-white border border-gray-200 rounded-lg p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs text-gray-600">Documents</p>
                        <p className="text-2xl font-bold text-gray-900">
                          {chatSessions.reduce((sum, chat) => sum + chat.caseData.documents.length, 0)}
                        </p>
                      </div>
                      <svg className="w-10 h-10 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                    </div>
                  </div>

                  <div className="bg-white border border-gray-200 rounded-lg p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs text-gray-600">Messages</p>
                        <p className="text-2xl font-bold text-gray-900">
                          {chatSessions.reduce((sum, chat) => sum + chat.messages.length, 0)}
                        </p>
                      </div>
                      <svg className="w-10 h-10 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
                      </svg>
                    </div>
                  </div>

                  <div className="bg-white border border-gray-200 rounded-lg p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs text-gray-600">Active Chat</p>
                        <p className="text-2xl font-bold text-gray-900">1</p>
                      </div>
                      <svg className="w-10 h-10 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                  </div>
                </div>

                {/* Recent Activity */}
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-4">Recent Chats</h3>
                  <div className="space-y-2">
                    {chatSessions.slice(0, 5).map((chat) => (
                      <div
                        key={chat.id}
                        onClick={() => switchChat(chat.id)}
                        className={`border rounded-lg p-3 cursor-pointer transition-colors ${
                          chat.id === activeChatId
                            ? 'border-primary-600 bg-primary-50'
                            : 'border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex-1 min-w-0">
                            <h4 className="text-sm font-medium text-gray-900 truncate">{chat.title}</h4>
                            <p className="text-xs text-gray-600 truncate mt-1">{chat.lastMessage}</p>
                            <div className="flex items-center space-x-3 mt-2 text-xs text-gray-500">
                              <span className="flex items-center">
                                <svg className="w-3 h-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                                </svg>
                                {chat.messages.length} msgs
                              </span>
                              <span className="flex items-center">
                                <svg className="w-3 h-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                </svg>
                                {chat.caseData.documents.length} docs
                              </span>
                            </div>
                          </div>
                          {chat.id === activeChatId && (
                            <span className="ml-2 px-2 py-1 bg-primary-600 text-white text-xs rounded-full">Active</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Quick Actions */}
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-4">Quick Actions</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      onClick={createNewChat}
                      className="flex items-center justify-center space-x-2 px-4 py-3 border border-gray-300 rounded-lg hover:bg-gray-50 text-sm font-medium text-gray-700"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                      </svg>
                      <span>New Chat</span>
                    </button>
                    <button
                      onClick={() => setRightPanelView('documents')}
                      className="flex items-center justify-center space-x-2 px-4 py-3 border border-gray-300 rounded-lg hover:bg-gray-50 text-sm font-medium text-gray-700"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      <span>View Docs</span>
                    </button>
                    <button
                      onClick={() => setRightPanelView('lawyers')}
                      className="flex items-center justify-center space-x-2 px-4 py-3 border border-gray-300 rounded-lg hover:bg-gray-50 text-sm font-medium text-gray-700"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                      </svg>
                      <span>Find Lawyer</span>
                    </button>
                    <button
                      onClick={logout}
                      className="flex items-center justify-center space-x-2 px-4 py-3 border border-red-300 rounded-lg hover:bg-red-50 text-sm font-medium text-red-700"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                      </svg>
                      <span>Logout</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {rightPanelView === 'documents' && activeChat && (
              <div className="h-full flex flex-col">
                {activeChat.caseData.activeDocument ? (
                  <>
                    {/* Document Header */}
                    <div className="border-b border-gray-200 pb-4 mb-4">
                      <div className="flex items-center justify-between mb-3">
                        <div>
                          <h3 className="text-xl font-bold text-gray-900">{activeChat.caseData.activeDocument.title}</h3>
                          <p className="text-sm text-gray-600">{activeChat.caseData.activeDocument.type}</p>
                        </div>
                        <div className="flex space-x-2">
                          <button className="px-3 py-1.5 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">
                            Save Draft
                          </button>
                          <button className="px-3 py-1.5 text-sm bg-primary-600 text-white rounded-lg hover:bg-primary-700">
                            Download PDF
                          </button>
                        </div>
                      </div>
                      
                      {/* Formatting Toolbar */}
                      <div className="flex items-center space-x-1 p-2 bg-gray-50 rounded-lg">
                        <button className="p-2 hover:bg-gray-200 rounded" title="Bold">
                          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                            <path d="M11 3H5a1 1 0 000 2h6a1 1 0 100-2zM5 7h6a1 1 0 110 2H5a1 1 0 110-2zM5 11h6a1 1 0 110 2H5a1 1 0 110-2z" />
                          </svg>
                        </button>
                        <button className="p-2 hover:bg-gray-200 rounded" title="Italic">
                          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                            <path d="M10 3a1 1 0 011 1v12a1 1 0 11-2 0V4a1 1 0 011-1z" />
                          </svg>
                        </button>
                        <button className="p-2 hover:bg-gray-200 rounded" title="Underline">
                          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                            <path d="M10 2a1 1 0 011 1v8a3 3 0 11-6 0V3a1 1 0 112 0v8a1 1 0 102 0V3a1 1 0 011-1z" />
                          </svg>
                        </button>
                        <div className="w-px h-6 bg-gray-300 mx-2"></div>
                        <button className="p-2 hover:bg-gray-200 rounded" title="Align Left">
                          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M3 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h6a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h6a1 1 0 110 2H4a1 1 0 01-1-1z" clipRule="evenodd" />
                          </svg>
                        </button>
                        <button className="p-2 hover:bg-gray-200 rounded" title="Align Center">
                          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M3 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3 4a1 1 0 011-1h6a1 1 0 110 2H7a1 1 0 01-1-1zm0 4a1 1 0 011-1h6a1 1 0 110 2H7a1 1 0 01-1-1zm-3 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z" clipRule="evenodd" />
                          </svg>
                        </button>
                      </div>
                      
                      {activeChat.caseData.activeDocument.isGenerating && (
                        <div className="mt-3 flex items-center space-x-2 text-sm text-primary-600">
                          <div className="w-4 h-4 border-2 border-primary-600 border-t-transparent rounded-full animate-spin"></div>
                          <span>AI is generating your document...</span>
                        </div>
                      )}
                    </div>
                    
                    {/* Document Editor */}
                    <div className="flex-1 overflow-y-auto">
                      <div className="bg-white border border-gray-200 rounded-lg p-8 shadow-sm min-h-[600px]">
                        <div className="prose max-w-none">
                          <div 
                            className="whitespace-pre-wrap text-gray-900 leading-relaxed"
                            style={{ fontFamily: 'Georgia, serif', fontSize: '14px', lineHeight: '1.8' }}
                          >
                            {activeChat.caseData.activeDocument.content || 'Document content will appear here as it\'s generated...'}
                          </div>
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-center h-full">
                    <div className="text-center py-16">
                      <svg className="w-24 h-24 mx-auto mb-4 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      <h4 className="text-xl font-semibold text-gray-900 mb-2">No Active Document</h4>
                      <p className="text-gray-600 mb-4">
                        Ask the AI to create a document in the chat
                      </p>
                      <div className="text-sm text-gray-500 space-y-1">
                        <p>Try saying:</p>
                        <p className="font-medium">"Create an NDA"</p>
                        <p className="font-medium">"Draft a contract"</p>
                        <p className="font-medium">"Generate a legal opinion"</p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Booking Modal */}
      {bookingState.isOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-gray-900">Book Consultation</h2>
                <p className="text-sm text-gray-600 mt-1">with {bookingState.lawyerName}</p>
              </div>
              <button onClick={closeBookingModal} className="text-gray-400 hover:text-gray-600">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Step Indicator */}
            <div className="px-6 py-4 border-b border-gray-200">
              <div className="flex items-center justify-between">
                <div className={`flex items-center ${bookingState.step === 'select-chat' ? 'text-primary-600' : 'text-gray-400'}`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center ${bookingState.step === 'select-chat' ? 'bg-primary-600 text-white' : 'bg-gray-200'}`}>1</div>
                  <span className="ml-2 text-sm font-medium">Select Chats</span>
                </div>
                <div className="flex-1 h-0.5 bg-gray-200 mx-4"></div>
                <div className={`flex items-center ${bookingState.step === 'select-availability' ? 'text-primary-600' : 'text-gray-400'}`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center ${bookingState.step === 'select-availability' ? 'bg-primary-600 text-white' : 'bg-gray-200'}`}>2</div>
                  <span className="ml-2 text-sm font-medium">Availability</span>
                </div>
                <div className="flex-1 h-0.5 bg-gray-200 mx-4"></div>
                <div className={`flex items-center ${bookingState.step === 'select-service' ? 'text-primary-600' : 'text-gray-400'}`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center ${bookingState.step === 'select-service' ? 'bg-primary-600 text-white' : 'bg-gray-200'}`}>3</div>
                  <span className="ml-2 text-sm font-medium">Service</span>
                </div>
                <div className="flex-1 h-0.5 bg-gray-200 mx-4"></div>
                <div className={`flex items-center ${bookingState.step === 'confirm' ? 'text-primary-600' : 'text-gray-400'}`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center ${bookingState.step === 'confirm' ? 'bg-primary-600 text-white' : 'bg-gray-200'}`}>4</div>
                  <span className="ml-2 text-sm font-medium">Confirm</span>
                </div>
              </div>
            </div>

            {/* Modal Content */}
            <div className="px-6 py-6">
              {/* Step 1: Select Chat History */}
              {bookingState.step === 'select-chat' && (
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-2">Select Chat History to Share</h3>
                  <p className="text-sm text-gray-600 mb-4">Choose which case conversations you want to share with the lawyer. You can select multiple chats.</p>
                  
                  <div className="space-y-3 max-h-96 overflow-y-auto">
                    {chatSessions.map((chat) => (
                      <div
                        key={chat.id}
                        onClick={() => toggleChatSelection(chat.id)}
                        className={`border-2 rounded-lg p-4 cursor-pointer transition-all ${
                          bookingState.selectedChatIds.includes(chat.id)
                            ? 'border-primary-600 bg-primary-50'
                            : 'border-gray-200 hover:border-gray-300'
                        }`}
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <div className="flex items-center space-x-2">
                              <input
                                type="checkbox"
                                checked={bookingState.selectedChatIds.includes(chat.id)}
                                onChange={() => {}}
                                className="w-4 h-4 text-primary-600 rounded"
                              />
                              <h4 className="font-semibold text-gray-900">{chat.title}</h4>
                            </div>
                            <p className="text-sm text-gray-600 mt-2 ml-6">{chat.lastMessage}</p>
                            <div className="flex items-center space-x-4 mt-3 ml-6 text-xs text-gray-500">
                              <span>{chat.messages.length} messages</span>
                              <span>•</span>
                              <span>{chat.caseData.documents.length} documents</span>
                              <span>•</span>
                              <span>{chat.caseData.progress}% progress</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Step 2: Select Availability */}
              {bookingState.step === 'select-availability' && (
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-2">Select Time Slot</h3>
                  <p className="text-sm text-gray-600 mb-4">Choose when you'd like to meet with {bookingState.lawyerName}</p>
                  
                  <div className="space-y-4">
                    <div>
                      <h4 className="font-medium text-gray-900 mb-3">Today - December 26, 2025</h4>
                      <div className="grid grid-cols-2 gap-3">
                        {['2:00 PM', '4:30 PM', '6:00 PM'].map((time) => (
                          <button
                            key={time}
                            onClick={() => selectTimeSlot(`Today, ${time}`)}
                            className={`px-4 py-3 rounded-lg border-2 text-sm font-medium transition-all ${
                              bookingState.selectedTimeSlot === `Today, ${time}`
                                ? 'border-primary-600 bg-primary-50 text-primary-700'
                                : 'border-gray-200 hover:border-gray-300'
                            }`}
                          >
                            {time}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <h4 className="font-medium text-gray-900 mb-3">Tomorrow - December 27, 2025</h4>
                      <div className="grid grid-cols-2 gap-3">
                        {['9:00 AM', '11:00 AM', '2:00 PM', '4:00 PM'].map((time) => (
                          <button
                            key={time}
                            onClick={() => selectTimeSlot(`Tomorrow, ${time}`)}
                            className={`px-4 py-3 rounded-lg border-2 text-sm font-medium transition-all ${
                              bookingState.selectedTimeSlot === `Tomorrow, ${time}`
                                ? 'border-primary-600 bg-primary-50 text-primary-700'
                                : 'border-gray-200 hover:border-gray-300'
                            }`}
                          >
                            {time}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Step 2: Select Service Type */}
              {bookingState.step === 'select-service' && (
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-2">Select Service Type</h3>
                  <p className="text-sm text-gray-600 mb-4">What type of legal service do you need?</p>
                  
                  <div className="space-y-3">
                    {availableServices.map((service) => (
                      <div key={service.id}>
                        <button
                          onClick={() => selectService(service)}
                          className={`w-full text-left px-4 py-4 rounded-lg border-2 transition-all ${
                            bookingState.selectedService?.id === service.id
                              ? 'border-primary-600 bg-primary-50'
                              : 'border-gray-200 hover:border-gray-300'
                          }`}
                        >
                          <div className="flex items-start space-x-3">
                            <span className="text-2xl">{service.icon}</span>
                            <div className="flex-1">
                              <div className="flex items-center space-x-2">
                                <h4 className="font-semibold text-gray-900">{service.name}</h4>
                                {service.isHybrid ? (
                                  <span className="px-2 py-0.5 bg-purple-100 text-purple-700 text-xs rounded-full">
                                    Review + Meeting
                                  </span>
                                ) : !service.requiresMeeting ? (
                                  <span className="px-2 py-0.5 bg-blue-100 text-blue-700 text-xs rounded-full">
                                    No meeting required
                                  </span>
                                ) : null}
                              </div>
                              <p className="text-sm text-gray-600 mt-1">{service.description}</p>
                            </div>
                            {bookingState.selectedService?.id === service.id && (
                              <svg className="w-6 h-6 text-primary-600" fill="currentColor" viewBox="0 0 20 20">
                                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                              </svg>
                            )}
                          </div>
                        </button>

                        {/* Show turnaround time selection for async services OR hybrid services */}
                        {bookingState.selectedService?.id === service.id && (service.isHybrid || !service.requiresMeeting) && service.turnaroundDays && (
                          <div className="mt-3 ml-4 p-4 bg-gray-50 rounded-lg border border-gray-200">
                            <h5 className="text-sm font-semibold text-gray-900 mb-2">
                              {service.isHybrid ? 'Select Review Turnaround Time' : 'Select Turnaround Time'}
                            </h5>
                            <p className="text-xs text-gray-600 mb-3">
                              {service.isHybrid 
                                ? 'How long should the lawyer take to review before the meeting?' 
                                : 'How quickly do you need this completed?'}
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {service.turnaroundDays.map((days) => (
                                <button
                                  key={days}
                                  onClick={() => selectTurnaroundDays(days)}
                                  className={`px-4 py-2 rounded-lg border-2 text-sm font-medium transition-all ${
                                    bookingState.selectedTurnaroundDays === days
                                      ? 'border-primary-600 bg-primary-50 text-primary-700'
                                      : 'border-gray-200 hover:border-gray-300'
                                  }`}
                                >
                                  {days} {days === 1 ? 'day' : 'days'}
                                </button>
                              ))}
                            </div>
                            <p className="text-xs text-gray-500 mt-2">
                              {service.isHybrid 
                                ? '📋 The lawyer will review your documents, then meet with you to explain the findings.'
                                : '⏰ The lawyer will be notified and reminded to complete your request within the selected timeframe.'}
                            </p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Step 4: Confirm Booking */}
              {bookingState.step === 'confirm' && (
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-2">Confirm Your Booking</h3>
                  <p className="text-sm text-gray-600 mb-6">Please review your booking details before confirming</p>
                  
                  <div className="space-y-4">
                    <div className="bg-gray-50 rounded-lg p-4">
                      <h4 className="font-semibold text-gray-900 mb-3">Booking Summary</h4>
                      
                      <div className="space-y-3">
                        <div>
                          <p className="text-xs text-gray-500 uppercase">Lawyer</p>
                          <p className="text-sm font-medium text-gray-900">{bookingState.lawyerName}</p>
                        </div>

                        <div>
                          <p className="text-xs text-gray-500 uppercase">Service Type</p>
                          <p className="text-sm font-medium text-gray-900">{bookingState.selectedService?.name}</p>
                        </div>

                        {bookingState.selectedService?.isHybrid ? (
                          <>
                            <div>
                              <p className="text-xs text-gray-500 uppercase">Step 1: Document Review</p>
                              <p className="text-sm font-medium text-gray-900">{bookingState.selectedTurnaroundDays} {bookingState.selectedTurnaroundDays === 1 ? 'day' : 'days'}</p>
                              <p className="text-xs text-gray-500 mt-1">Lawyer reviews your documents first</p>
                            </div>
                            <div>
                              <p className="text-xs text-gray-500 uppercase">Step 2: Consultation Meeting</p>
                              <p className="text-sm font-medium text-gray-900">{bookingState.selectedTimeSlot}</p>
                              <p className="text-xs text-gray-500 mt-1">Lawyer explains findings to you</p>
                            </div>
                          </>
                        ) : bookingState.selectedService?.requiresMeeting ? (
                          <div>
                            <p className="text-xs text-gray-500 uppercase">Meeting Time</p>
                            <p className="text-sm font-medium text-gray-900">{bookingState.selectedTimeSlot}</p>
                          </div>
                        ) : (
                          <div>
                            <p className="text-xs text-gray-500 uppercase">Turnaround Time</p>
                            <p className="text-sm font-medium text-gray-900">{bookingState.selectedTurnaroundDays} {bookingState.selectedTurnaroundDays === 1 ? 'day' : 'days'}</p>
                            <p className="text-xs text-gray-500 mt-1">The lawyer will be notified and reminded to complete your request.</p>
                          </div>
                        )}

                        <div>
                          <p className="text-xs text-gray-500 uppercase">Chats to Share</p>
                          <div className="mt-2 space-y-1">
                            {bookingState.selectedChatIds.map(chatId => {
                              const chat = chatSessions.find(c => c.id === chatId);
                              return chat ? (
                                <div key={chatId} className="text-sm text-gray-900 flex items-center space-x-2">
                                  <svg className="w-4 h-4 text-primary-600" fill="currentColor" viewBox="0 0 20 20">
                                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                                  </svg>
                                  <span>{chat.title}</span>
                                </div>
                              ) : null;
                            })}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                      <div className="flex items-start space-x-3">
                        <svg className="w-5 h-5 text-yellow-600 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                        </svg>
                        <div>
                          <p className="text-sm font-medium text-yellow-900">Important</p>
                          <p className="text-sm text-yellow-700 mt-1">The lawyer will have access to all messages and documents in the selected chats.</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="sticky bottom-0 bg-gray-50 border-t border-gray-200 px-6 py-4 flex items-center justify-between">
              <button
                onClick={bookingState.step === 'select-chat' ? closeBookingModal : previousBookingStep}
                className="px-4 py-2 text-gray-700 hover:text-gray-900 font-medium"
              >
                {bookingState.step === 'select-chat' ? 'Cancel' : 'Back'}
              </button>
              
              <button
                onClick={bookingState.step === 'confirm' ? confirmBooking : nextBookingStep}
                disabled={
                  (bookingState.step === 'select-chat' && bookingState.selectedChatIds.length === 0) ||
                  (bookingState.step === 'select-service' && !bookingState.selectedService) ||
                  (bookingState.step === 'select-service' && !bookingState.selectedService?.requiresMeeting && !bookingState.selectedTurnaroundDays) ||
                  (bookingState.step === 'select-availability' && !bookingState.selectedTimeSlot)
                }
                className="px-6 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {bookingState.step === 'confirm' ? 'Confirm Booking' : 'Continue'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChatInterface;
