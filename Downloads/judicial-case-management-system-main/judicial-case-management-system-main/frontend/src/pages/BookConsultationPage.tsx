import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import api from '../lib/api';
import { Scale, ArrowLeft, Calendar, Clock, CheckCircle } from 'lucide-react';

interface Lawyer {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  specialization?: string;
  experience?: string;
}

const BookConsultationPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { caseId, messages } = location.state || {};
  
  const [lawyers, setLawyers] = useState<Lawyer[]>([]);
  const [selectedLawyer, setSelectedLawyer] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedTime, setSelectedTime] = useState('');
  const [notes, setNotes] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isBooking, setIsBooking] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState(false);

  useEffect(() => {
    fetchLawyers();
  }, []);

  const fetchLawyers = async () => {
    setIsLoading(true);
    try {
      const response = await api.get('/users?role=ADVOCATE');
      const data = response.data.data || response.data;
      setLawyers(Array.isArray(data) ? data : data.users || []);
    } catch (error) {
      console.error('Failed to fetch lawyers:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleBookConsultation = async () => {
    if (!selectedLawyer || !selectedDate || !selectedTime) {
      alert('Please select a lawyer, date, and time');
      return;
    }

    setIsBooking(true);
    try {
      // Create booking/hearing
      await api.post(`/cases/${caseId}/hearings`, {
        scheduledDate: `${selectedDate}T${selectedTime}:00`,
        type: 'CONSULTATION',
        notes: notes || 'Initial consultation booking',
        judgeId: selectedLawyer, // Using judgeId field for lawyer assignment
      });

      setBookingSuccess(true);
      
      // Redirect after 2 seconds
      setTimeout(() => {
        navigate('/dashboard');
      }, 2000);
    } catch (error) {
      console.error('Failed to book consultation:', error);
      alert('Failed to book consultation. Please try again.');
    } finally {
      setIsBooking(false);
    }
  };

  if (bookingSuccess) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-green-50 to-blue-50 flex items-center justify-center">
        <div className="bg-white rounded-2xl shadow-xl p-8 max-w-md text-center">
          <CheckCircle className="w-16 h-16 text-green-600 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Consultation Booked!</h2>
          <p className="text-gray-600">
            Your consultation has been successfully scheduled. You'll receive a confirmation email shortly.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-blue-50">
      <header className="fixed top-0 left-0 right-0 bg-white/80 backdrop-blur-sm border-b border-gray-200 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 bg-primary-600 rounded-lg flex items-center justify-center">
                <Scale className="w-6 h-6 text-white" />
              </div>
              <h1 className="text-xl font-bold text-gray-900">Book Consultation</h1>
            </div>
            <button
              onClick={() => navigate(-1)}
              className="flex items-center space-x-2 text-gray-600 hover:text-gray-900"
            >
              <ArrowLeft className="w-5 h-5" />
              <span>Back to Chat</span>
            </button>
          </div>
        </div>
      </header>

      <main className="pt-24 pb-16 px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-8">
            <h1 className="text-4xl font-bold text-gray-900 mb-4">
              Choose Your Lawyer
            </h1>
            <p className="text-lg text-gray-600">
              Select a qualified lawyer and schedule your consultation
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-8">
            {/* Lawyer Selection */}
            <div className="bg-white rounded-2xl shadow-xl border border-gray-200 p-6">
              <h2 className="text-xl font-bold text-gray-900 mb-4">Available Lawyers</h2>
              
              {isLoading ? (
                <div className="text-center py-8">
                  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
                  <p className="text-gray-600 mt-4">Loading lawyers...</p>
                </div>
              ) : lawyers.length === 0 ? (
                <div className="text-center py-8">
                  <p className="text-gray-600">No lawyers available at the moment.</p>
                </div>
              ) : (
                <div className="space-y-3 max-h-[400px] overflow-y-auto">
                  {lawyers.map((lawyer) => (
                    <button
                      key={lawyer.id}
                      onClick={() => setSelectedLawyer(lawyer.id)}
                      className={`w-full text-left p-4 rounded-xl border-2 transition-all ${
                        selectedLawyer === lawyer.id
                          ? 'border-blue-600 bg-blue-50'
                          : 'border-gray-200 hover:border-blue-300'
                      }`}
                    >
                      <div className="font-semibold text-gray-900">
                        {lawyer.firstName} {lawyer.lastName}
                      </div>
                      <div className="text-sm text-gray-600">{lawyer.email}</div>
                      {lawyer.specialization && (
                        <div className="text-sm text-blue-600 mt-1">
                          {lawyer.specialization}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Date & Time Selection */}
            <div className="bg-white rounded-2xl shadow-xl border border-gray-200 p-6">
              <h2 className="text-xl font-bold text-gray-900 mb-4">Schedule</h2>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    <Calendar className="w-4 h-4 inline mr-2" />
                    Date
                  </label>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    min={new Date().toISOString().split('T')[0]}
                    className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    <Clock className="w-4 h-4 inline mr-2" />
                    Time
                  </label>
                  <input
                    type="time"
                    value={selectedTime}
                    onChange={(e) => setSelectedTime(e.target.value)}
                    className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Additional Notes (Optional)
                  </label>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Any specific concerns or questions..."
                    className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                    rows={4}
                  />
                </div>

                <button
                  onClick={handleBookConsultation}
                  disabled={!selectedLawyer || !selectedDate || !selectedTime || isBooking}
                  className="w-full px-6 py-4 bg-green-600 text-white rounded-xl hover:bg-green-700 transition-colors font-medium text-lg disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isBooking ? 'Booking...' : 'Confirm Booking'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default BookConsultationPage;
