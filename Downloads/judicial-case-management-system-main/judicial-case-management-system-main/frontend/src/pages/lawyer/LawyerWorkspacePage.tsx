import React, { useState } from 'react';
import { 
  MessageSquare, FileText, Calendar, CheckCircle, Users, Search, 
  Clock, Sparkles, Plus, Download, Send, Mic, Paperclip, Scale,
  AlertCircle, ArrowRight, TrendingUp
} from 'lucide-react';

const LawyerWorkspacePage: React.FC = () => {
  const [activeView, setActiveView] = useState<'dashboard' | 'cases' | 'calendar' | 'tasks' | 'clients' | 'documents' | 'research' | 'time' | 'messages' | 'chat'>('dashboard');

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="px-6">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-blue-600 rounded-lg flex items-center justify-center">
                <Scale className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-gray-900">Lawyer Workspace</h1>
                <p className="text-xs text-gray-500">Complete Legal Practice Management</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-sm text-gray-600">Adv. John Kamau</span>
              <div className="w-8 h-8 bg-blue-600 rounded-full flex items-center justify-center text-white font-semibold">
                JK
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className="flex h-[calc(100vh-64px)]">
        {/* Sidebar Navigation */}
        <div className="w-64 bg-white border-r border-gray-200 flex flex-col">
          <nav className="flex-1 p-4 space-y-1">
            <button
              onClick={() => setActiveView('dashboard')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                activeView === 'dashboard' ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <MessageSquare className="w-5 h-5" />
              <span className="font-medium">Dashboard</span>
            </button>

            <button
              onClick={() => setActiveView('cases')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                activeView === 'cases' ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <FileText className="w-5 h-5" />
              <span className="font-medium">My Cases</span>
              <span className="ml-auto bg-blue-600 text-white text-xs px-2 py-1 rounded-full">12</span>
            </button>

            <button
              onClick={() => setActiveView('calendar')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                activeView === 'calendar' ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <Calendar className="w-5 h-5" />
              <span className="font-medium">Calendar</span>
            </button>

            <button
              onClick={() => setActiveView('tasks')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                activeView === 'tasks' ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <CheckCircle className="w-5 h-5" />
              <span className="font-medium">Tasks</span>
              <span className="ml-auto bg-orange-600 text-white text-xs px-2 py-1 rounded-full">5</span>
            </button>

            <button
              onClick={() => setActiveView('clients')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                activeView === 'clients' ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <Users className="w-5 h-5" />
              <span className="font-medium">Clients</span>
            </button>

            <button
              onClick={() => setActiveView('documents')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                activeView === 'documents' ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <FileText className="w-5 h-5" />
              <span className="font-medium">Documents</span>
            </button>

            <button
              onClick={() => setActiveView('research')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                activeView === 'research' ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <Search className="w-5 h-5" />
              <span className="font-medium">Research</span>
            </button>

            <button
              onClick={() => setActiveView('time')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                activeView === 'time' ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <Clock className="w-5 h-5" />
              <span className="font-medium">Time Tracker</span>
            </button>

            <button
              onClick={() => setActiveView('messages')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                activeView === 'messages' ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <MessageSquare className="w-5 h-5" />
              <span className="font-medium">Messages</span>
            </button>

            <div className="border-t border-gray-200 my-2"></div>

            <button
              onClick={() => setActiveView('chat')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                activeView === 'chat' ? 'bg-purple-50 text-purple-700' : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <Sparkles className="w-5 h-5" />
              <span className="font-medium">AI Assistant</span>
              <span className="ml-auto bg-purple-600 text-white text-xs px-2 py-1 rounded-full">NEW</span>
            </button>
          </nav>

          {/* Platform Requests */}
          <div className="p-4 border-t border-gray-200">
            <div className="bg-blue-50 rounded-lg p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-blue-900">Platform Requests</span>
                <span className="bg-blue-600 text-white text-xs px-2 py-1 rounded-full">2</span>
              </div>
              <p className="text-xs text-blue-700">New consultation requests</p>
              <button className="mt-2 w-full text-xs bg-blue-600 text-white px-3 py-2 rounded-lg hover:bg-blue-700">
                View Requests
              </button>
            </div>
          </div>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 overflow-y-auto">
          {/* Dashboard View */}
          {activeView === 'dashboard' && (
            <div className="p-6">
              <div className="mb-6">
                <h2 className="text-2xl font-bold text-gray-900">Today - {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
                <p className="text-gray-600">Here's what's happening today</p>
              </div>

              {/* Urgent Items */}
              <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
                <h3 className="font-semibold text-red-900 mb-3 flex items-center gap-2">
                  <AlertCircle className="w-5 h-5" />
                  🔴 Urgent (3)
                </h3>
                <ul className="space-y-2">
                  <li className="flex items-center gap-2 text-red-800">
                    <span className="w-2 h-2 bg-red-600 rounded-full"></span>
                    Court hearing in 2 hours - Case #HC/123/2024
                  </li>
                  <li className="flex items-center gap-2 text-red-800">
                    <span className="w-2 h-2 bg-red-600 rounded-full"></span>
                    Deadline today - File response in Case #456
                  </li>
                  <li className="flex items-center gap-2 text-red-800">
                    <span className="w-2 h-2 bg-red-600 rounded-full"></span>
                    Client meeting at 2:00 PM
                  </li>
                </ul>
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-4 gap-4 mb-6">
                <div className="bg-white rounded-lg shadow-sm p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-gray-600">Active Cases</p>
                      <p className="text-2xl font-bold text-gray-900">12</p>
                    </div>
                    <FileText className="w-8 h-8 text-blue-600" />
                  </div>
                </div>
                <div className="bg-white rounded-lg shadow-sm p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-gray-600">Pending Tasks</p>
                      <p className="text-2xl font-bold text-gray-900">5</p>
                    </div>
                    <CheckCircle className="w-8 h-8 text-orange-600" />
                  </div>
                </div>
                <div className="bg-white rounded-lg shadow-sm p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-gray-600">Deadlines</p>
                      <p className="text-2xl font-bold text-gray-900">2</p>
                    </div>
                    <AlertCircle className="w-8 h-8 text-red-600" />
                  </div>
                </div>
                <div className="bg-white rounded-lg shadow-sm p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-gray-600">Hours Today</p>
                      <p className="text-2xl font-bold text-gray-900">3.5</p>
                    </div>
                    <Clock className="w-8 h-8 text-green-600" />
                  </div>
                </div>
              </div>

              {/* Today's Schedule */}
              <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
                <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                  <Calendar className="w-5 h-5" />
                  📅 Today's Schedule
                </h3>
                <div className="space-y-3">
                  <div className="flex items-center gap-4 p-3 bg-gray-50 rounded-lg">
                    <div className="text-center">
                      <p className="text-sm font-semibold text-gray-900">9:00 AM</p>
                    </div>
                    <div className="flex-1">
                      <p className="font-medium text-gray-900">Court Hearing</p>
                      <p className="text-sm text-gray-600">Criminal Case #HC/789/2024 - Milimani Law Courts</p>
                    </div>
                    <span className="px-3 py-1 bg-red-100 text-red-800 rounded-full text-xs font-medium">In 2 hours</span>
                  </div>
                  <div className="flex items-center gap-4 p-3 bg-gray-50 rounded-lg">
                    <div className="text-center">
                      <p className="text-sm font-semibold text-gray-900">11:00 AM</p>
                    </div>
                    <div className="flex-1">
                      <p className="font-medium text-gray-900">Client Consultation</p>
                      <p className="text-sm text-gray-600">New client - Employment dispute</p>
                    </div>
                    <span className="px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-xs font-medium">Upcoming</span>
                  </div>
                  <div className="flex items-center gap-4 p-3 bg-gray-50 rounded-lg">
                    <div className="text-center">
                      <p className="text-sm font-semibold text-gray-900">2:00 PM</p>
                    </div>
                    <div className="flex-1">
                      <p className="font-medium text-gray-900">Document Review</p>
                      <p className="text-sm text-gray-600">Contract review for ABC Corp</p>
                    </div>
                    <span className="px-3 py-1 bg-gray-100 text-gray-800 rounded-full text-xs font-medium">Later</span>
                  </div>
                </div>
              </div>

              {/* Active Cases */}
              <div className="bg-white rounded-lg shadow-sm p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-semibold text-gray-900">📊 Active Cases (12)</h3>
                  <button className="text-blue-600 hover:text-blue-700 text-sm font-medium flex items-center gap-1">
                    View All <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
                <div className="space-y-3">
                  <div className="p-4 border border-gray-200 rounded-lg hover:border-blue-300 cursor-pointer">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-medium text-gray-900">John Doe v. ABC Corporation</p>
                        <p className="text-sm text-gray-600">Employment Dispute - HC/123/2024</p>
                        <p className="text-xs text-gray-500 mt-1">Next hearing: Jan 20, 2025</p>
                      </div>
                      <span className="px-3 py-1 bg-green-100 text-green-800 rounded-full text-xs font-medium">Active</span>
                    </div>
                  </div>
                  <div className="p-4 border border-gray-200 rounded-lg hover:border-blue-300 cursor-pointer">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-medium text-gray-900">Land Dispute - Kiambu</p>
                        <p className="text-sm text-gray-600">Civil Case - ELC/456/2024</p>
                        <p className="text-xs text-gray-500 mt-1">Deadline: Jan 18, 2025</p>
                      </div>
                      <span className="px-3 py-1 bg-orange-100 text-orange-800 rounded-full text-xs font-medium">Pending</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* My Cases View */}
          {activeView === 'cases' && (
            <div className="p-6">
              <h2 className="text-2xl font-bold text-gray-900 mb-6">My Cases</h2>
              <p className="text-gray-600 mb-6">Manage all your active and archived cases</p>
              <div className="bg-white rounded-lg shadow-sm p-6">
                <p className="text-gray-500">Case management interface coming soon...</p>
              </div>
            </div>
          )}

          {/* Calendar View */}
          {activeView === 'calendar' && (
            <div className="p-6">
              <h2 className="text-2xl font-bold text-gray-900 mb-6">Calendar</h2>
              <p className="text-gray-600 mb-6">View and manage your schedule</p>
              <div className="bg-white rounded-lg shadow-sm p-6">
                <p className="text-gray-500">Calendar interface coming soon...</p>
              </div>
            </div>
          )}

          {/* Tasks View */}
          {activeView === 'tasks' && (
            <div className="p-6">
              <h2 className="text-2xl font-bold text-gray-900 mb-6">Tasks & Deadlines</h2>
              <p className="text-gray-600 mb-6">Track your to-dos and deadlines</p>
              <div className="bg-white rounded-lg shadow-sm p-6">
                <p className="text-gray-500">Task management interface coming soon...</p>
              </div>
            </div>
          )}

          {/* Clients View */}
          {activeView === 'clients' && (
            <div className="p-6">
              <h2 className="text-2xl font-bold text-gray-900 mb-6">Clients</h2>
              <p className="text-gray-600 mb-6">Manage your client relationships</p>
              <div className="bg-white rounded-lg shadow-sm p-6">
                <p className="text-gray-500">Client management interface coming soon...</p>
              </div>
            </div>
          )}

          {/* Documents View */}
          {activeView === 'documents' && (
            <div className="p-6">
              <h2 className="text-2xl font-bold text-gray-900 mb-6">Documents</h2>
              <p className="text-gray-600 mb-6">Access your document library and templates</p>
              <div className="bg-white rounded-lg shadow-sm p-6">
                <p className="text-gray-500">Document library coming soon...</p>
              </div>
            </div>
          )}

          {/* Research View */}
          {activeView === 'research' && (
            <div className="p-6">
              <h2 className="text-2xl font-bold text-gray-900 mb-6">Legal Research</h2>
              <p className="text-gray-600 mb-6">Search case law and statutes</p>
              <div className="bg-white rounded-lg shadow-sm p-6">
                <p className="text-gray-500">Research interface coming soon...</p>
              </div>
            </div>
          )}

          {/* Time Tracker View */}
          {activeView === 'time' && (
            <div className="p-6">
              <h2 className="text-2xl font-bold text-gray-900 mb-6">Time Tracker</h2>
              <p className="text-gray-600 mb-6">Track billable hours and productivity</p>
              <div className="bg-white rounded-lg shadow-sm p-6">
                <p className="text-gray-500">Time tracking interface coming soon...</p>
              </div>
            </div>
          )}

          {/* Messages View */}
          {activeView === 'messages' && (
            <div className="p-6">
              <h2 className="text-2xl font-bold text-gray-900 mb-6">Messages</h2>
              <p className="text-gray-600 mb-6">Communicate with clients and colleagues</p>
              <div className="bg-white rounded-lg shadow-sm p-6">
                <p className="text-gray-500">Messaging interface coming soon...</p>
              </div>
            </div>
          )}

          {/* AI Chat View */}
          {activeView === 'chat' && (
            <div className="p-6">
              <div className="bg-gradient-to-br from-purple-50 to-blue-50 rounded-lg p-8 text-center mb-6">
                <Sparkles className="w-16 h-16 text-purple-600 mx-auto mb-4" />
                <h2 className="text-2xl font-bold text-gray-900 mb-2">AI Legal Assistant</h2>
                <p className="text-gray-600 mb-6">Draft documents, research case law, and get instant legal assistance</p>
                <button className="px-6 py-3 bg-purple-600 text-white rounded-lg hover:bg-purple-700 font-medium">
                  Start Chatting
                </button>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div className="bg-white rounded-lg shadow-sm p-6">
                  <FileText className="w-8 h-8 text-blue-600 mb-3" />
                  <h3 className="font-semibold text-gray-900 mb-2">Draft Documents</h3>
                  <p className="text-sm text-gray-600">Generate pleadings, contracts, and legal letters</p>
                </div>
                <div className="bg-white rounded-lg shadow-sm p-6">
                  <Search className="w-8 h-8 text-green-600 mb-3" />
                  <h3 className="font-semibold text-gray-900 mb-2">Legal Research</h3>
                  <p className="text-sm text-gray-600">Find relevant case law and precedents</p>
                </div>
                <div className="bg-white rounded-lg shadow-sm p-6">
                  <TrendingUp className="w-8 h-8 text-purple-600 mb-3" />
                  <h3 className="font-semibold text-gray-900 mb-2">Case Analysis</h3>
                  <p className="text-sm text-gray-600">Get AI-powered insights and strategy</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LawyerWorkspacePage;
