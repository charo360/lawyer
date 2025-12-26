import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare, Scale, Users, ArrowRight } from 'lucide-react';

const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const [message, setMessage] = useState('');

  const handleGetStarted = () => {
    if (message.trim()) {
      localStorage.setItem('initialMessage', message);
      navigate('/register');
    } else {
      navigate('/register');
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleGetStarted();
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-blue-50">
      <header className="fixed top-0 left-0 right-0 bg-white/80 backdrop-blur-sm border-b border-gray-200 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <button className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <button
              onClick={() => navigate('/login')}
              className="px-4 py-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors font-medium"
            >
              Log in
            </button>
          </div>
        </div>
      </header>

      <main className="pt-24 pb-16 px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-12">
            <div className="flex justify-center mb-6">
              <div className="relative">
                <div className="w-20 h-20 bg-gradient-to-br from-blue-600 to-blue-700 rounded-full flex items-center justify-center shadow-lg">
                  <Scale className="w-10 h-10 text-white" />
                </div>
                <div className="absolute -top-1 -right-1 w-8 h-8 bg-white rounded-full flex items-center justify-center shadow-md">
                  <Users className="w-5 h-5 text-blue-600" />
                </div>
              </div>
            </div>

            <h1 className="text-5xl font-bold text-gray-900 mb-4">
              Hi, I'm LawAssist Kenya
            </h1>

            <div className="space-y-3 text-lg text-gray-600 mb-6">
              <p>I'm your private and personal AI legal assistant.</p>
              <p>
                As an AI legal assistant, my service is fast and accessible. I've already helped people{' '}
                <span className="font-semibold text-gray-900">get legal guidance</span> across Kenya!
              </p>
              <p className="text-base">
                After we chat, if you want you can connect with a qualified lawyer for personalized advice.
              </p>
            </div>

            <p className="text-xl font-medium text-gray-900 mb-8">
              What can I help you with today?
            </p>
          </div>

          <div className="bg-white rounded-2xl shadow-xl border border-gray-200 overflow-hidden">
            <div className="p-6">
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder="Describe your legal issue... (e.g., 'My landlord won't return my deposit' or 'I need help with a contract')"
                className="w-full min-h-[120px] px-4 py-3 text-lg border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
              />
              <div className="flex justify-end mt-4">
                <button
                  onClick={handleGetStarted}
                  className="px-8 py-3 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors flex items-center gap-2 font-medium text-lg shadow-lg shadow-blue-600/30"
                >
                  Get Started
                  <ArrowRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
              <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center mb-4">
                <MessageSquare className="w-6 h-6 text-blue-600" />
              </div>
              <h3 className="font-semibold text-gray-900 mb-2">Instant AI Guidance</h3>
              <p className="text-gray-600 text-sm">
                Get immediate answers to your legal questions from our AI assistant
              </p>
            </div>

            <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
              <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center mb-4">
                <Users className="w-6 h-6 text-green-600" />
              </div>
              <h3 className="font-semibold text-gray-900 mb-2">Connect with Lawyers</h3>
              <p className="text-gray-600 text-sm">
                Book consultations with qualified lawyers when you need expert advice
              </p>
            </div>

            <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
              <div className="w-12 h-12 bg-purple-100 rounded-lg flex items-center justify-center mb-4">
                <Scale className="w-6 h-6 text-purple-600" />
              </div>
              <h3 className="font-semibold text-gray-900 mb-2">Document Generation</h3>
              <p className="text-gray-600 text-sm">
                Generate legal documents and get help with your case paperwork
              </p>
            </div>
          </div>

          <div className="mt-8 text-center text-sm text-gray-500">
            <p>
              Free to start • Secure & Confidential • Available 24/7
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};

export default LandingPage;
