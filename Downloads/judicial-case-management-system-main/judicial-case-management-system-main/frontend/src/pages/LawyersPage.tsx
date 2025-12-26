import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import api from '../lib/api';
import { Star, MapPin, Clock, DollarSign, ArrowLeft, Check } from 'lucide-react';

interface Lawyer {
  id: string;
  advocateId: string;
  advocate: {
    id: string;
    firstName: string;
    lastName: string;
    title: string;
    profileImage?: string;
  };
  specializations: string[];
  hourlyRate: number;
  rating: number;
  totalReviews: number;
  bio?: string;
  yearsOfExperience?: number;
  responseTime?: string;
}

const LawyersPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const consultationId = location.state?.consultationId;

  const [lawyers, setLawyers] = useState<Lawyer[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedLawyer, setSelectedLawyer] = useState<Lawyer | null>(null);
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [bookingNotes, setBookingNotes] = useState('');
  const [booking, setBooking] = useState(false);

  useEffect(() => {
    fetchLawyers();
  }, []);

  const fetchLawyers = async () => {
    try {
      const response = await api.get('/public/lawyers');
      setLawyers(response.data);
    } catch (error) {
      console.error('Failed to fetch lawyers:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleBookLawyer = (lawyer: Lawyer) => {
    setSelectedLawyer(lawyer);
    setShowBookingModal(true);
  };

  const handleConfirmBooking = async () => {
    if (!selectedLawyer) return;

    setBooking(true);
    try {
      await api.post(`/public/lawyers/${selectedLawyer.id}/book`, {
        consultationId,
        bookingType: 'DOCUMENT_REVIEW',
        notes: bookingNotes,
      });

      alert('Booking successful! The lawyer will be notified.');
      setShowBookingModal(false);
      
      if (consultationId) {
        navigate(`/consultation/${consultationId}`);
      }
    } catch (error) {
      console.error('Failed to book lawyer:', error);
      alert('Booking failed. Please try again.');
    } finally {
      setBooking(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center space-x-4">
            <button
              onClick={() => navigate(consultationId ? `/consultation/${consultationId}` : '/dashboard')}
              className="text-gray-600 hover:text-gray-900"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Available Lawyers</h1>
              <p className="text-sm text-gray-600">Connect with qualified legal professionals</p>
            </div>
          </div>
        </div>
      </header>

      {/* Lawyers List */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {lawyers.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-gray-600">No lawyers available at the moment</p>
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {lawyers.map((lawyer) => (
              <div
                key={lawyer.id}
                className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 hover:shadow-md transition-shadow"
              >
                {/* Lawyer Header */}
                <div className="flex items-start space-x-4 mb-4">
                  <div className="w-16 h-16 bg-primary-100 rounded-full flex items-center justify-center text-primary-600 font-bold text-xl">
                    {lawyer.advocate.firstName[0]}{lawyer.advocate.lastName[0]}
                  </div>
                  <div className="flex-1">
                    <h3 className="font-semibold text-gray-900">
                      {lawyer.advocate.title} {lawyer.advocate.firstName} {lawyer.advocate.lastName}
                    </h3>
                    <div className="flex items-center mt-1">
                      <Star className="w-4 h-4 text-yellow-400 fill-current" />
                      <span className="text-sm font-medium text-gray-900 ml-1">
                        {lawyer.rating.toFixed(1)}
                      </span>
                      <span className="text-sm text-gray-600 ml-1">
                        ({lawyer.totalReviews} reviews)
                      </span>
                    </div>
                  </div>
                </div>

                {/* Specializations */}
                <div className="mb-4">
                  <div className="flex flex-wrap gap-2">
                    {lawyer.specializations.slice(0, 3).map((spec, index) => (
                      <span
                        key={index}
                        className="px-2 py-1 bg-primary-50 text-primary-700 text-xs rounded-full"
                      >
                        {spec.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Details */}
                <div className="space-y-2 mb-4 text-sm text-gray-600">
                  {lawyer.yearsOfExperience && (
                    <div className="flex items-center">
                      <Check className="w-4 h-4 mr-2" />
                      <span>{lawyer.yearsOfExperience} years experience</span>
                    </div>
                  )}
                  <div className="flex items-center">
                    <DollarSign className="w-4 h-4 mr-2" />
                    <span>KSh {lawyer.hourlyRate.toLocaleString()}/hr</span>
                  </div>
                  {lawyer.responseTime && (
                    <div className="flex items-center">
                      <Clock className="w-4 h-4 mr-2" />
                      <span>Responds in {lawyer.responseTime}</span>
                    </div>
                  )}
                </div>

                {/* Bio */}
                {lawyer.bio && (
                  <p className="text-sm text-gray-600 mb-4 line-clamp-2">{lawyer.bio}</p>
                )}

                {/* Action Button */}
                <button
                  onClick={() => handleBookLawyer(lawyer)}
                  className="w-full bg-primary-600 text-white py-2 px-4 rounded-lg hover:bg-primary-700 font-medium"
                >
                  Book Consultation
                </button>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Booking Modal */}
      {showBookingModal && selectedLawyer && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
            <h2 className="text-xl font-bold text-gray-900 mb-4">Book Consultation</h2>
            
            <div className="mb-4">
              <p className="text-sm text-gray-600 mb-2">
                You're booking with:
              </p>
              <p className="font-semibold text-gray-900">
                {selectedLawyer.advocate.title} {selectedLawyer.advocate.firstName}{' '}
                {selectedLawyer.advocate.lastName}
              </p>
              <p className="text-sm text-gray-600">
                Rate: KSh {selectedLawyer.hourlyRate.toLocaleString()}/hr
              </p>
            </div>

            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Additional Notes (Optional)
              </label>
              <textarea
                value={bookingNotes}
                onChange={(e) => setBookingNotes(e.target.value)}
                placeholder="Any specific requirements or questions..."
                rows={4}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
            </div>

            <div className="flex space-x-3">
              <button
                onClick={() => setShowBookingModal(false)}
                disabled={booking}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmBooking}
                disabled={booking}
                className="flex-1 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50"
              >
                {booking ? 'Booking...' : 'Confirm Booking'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LawyersPage;
