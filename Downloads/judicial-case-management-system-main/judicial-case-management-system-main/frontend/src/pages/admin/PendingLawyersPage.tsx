import React, { useState, useEffect } from 'react';
import { CheckCircle, XCircle, Eye, Clock, AlertCircle, Download, Mail } from 'lucide-react';
import api from '../../lib/api';

interface PendingLawyer {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  mobile: string;
  status: string;
  createdAt: string;
  lawyerAvailability?: {
    barNumber: string;
    yearsExperience: number;
    specialties: string[];
    lawSchool: string;
    graduationYear: number;
    firmName?: string;
    bio?: string;
    hourlyRate?: number;
    documentReviewFee?: number;
    videoConsultationFee?: number;
  };
  documents?: Array<{
    id: string;
    filename: string;
    fileUrl: string;
    category: string;
  }>;
}

const PendingLawyersPage: React.FC = () => {
  const [lawyers, setLawyers] = useState<PendingLawyer[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedLawyer, setSelectedLawyer] = useState<PendingLawyer | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [showRejectModal, setShowRejectModal] = useState(false);

  useEffect(() => {
    fetchPendingLawyers();
  }, []);

  const fetchPendingLawyers = async () => {
    try {
      const response = await api.get('/admin/lawyers/pending');
      setLawyers(response.data);
    } catch (error) {
      console.error('Error fetching pending lawyers:', error);
    } finally {
      setLoading(false);
    }
  };

  const viewLawyer = async (lawyerId: string) => {
    try {
      const response = await api.get(`/admin/lawyers/${lawyerId}/application`);
      setSelectedLawyer(response.data);
      setShowModal(true);
    } catch (error) {
      console.error('Error fetching lawyer details:', error);
    }
  };

  const approveLawyer = async () => {
    if (!selectedLawyer) return;
    
    setActionLoading(true);
    try {
      await api.post(`/admin/lawyers/${selectedLawyer.id}/approve`);
      alert('Lawyer approved successfully!');
      setShowModal(false);
      fetchPendingLawyers();
    } catch (error: any) {
      alert(error.response?.data?.message || 'Failed to approve lawyer');
    } finally {
      setActionLoading(false);
    }
  };

  const rejectLawyer = async () => {
    if (!selectedLawyer || !rejectionReason.trim()) {
      alert('Please provide a reason for rejection');
      return;
    }
    
    setActionLoading(true);
    try {
      await api.post(`/admin/lawyers/${selectedLawyer.id}/reject`, {
        reason: rejectionReason
      });
      alert('Lawyer application rejected');
      setShowModal(false);
      setShowRejectModal(false);
      setRejectionReason('');
      fetchPendingLawyers();
    } catch (error: any) {
      alert(error.response?.data?.message || 'Failed to reject lawyer');
    } finally {
      setActionLoading(false);
    }
  };

  const requestMoreInfo = async () => {
    if (!selectedLawyer) return;
    
    const message = prompt('What additional information do you need?');
    if (!message) return;
    
    setActionLoading(true);
    try {
      await api.post(`/admin/lawyers/${selectedLawyer.id}/request-info`, {
        message,
        documentsNeeded: []
      });
      alert('Information request sent to lawyer');
      setShowModal(false);
    } catch (error: any) {
      alert(error.response?.data?.message || 'Failed to send request');
    } finally {
      setActionLoading(false);
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <div className="max-w-7xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Pending Lawyer Applications</h1>
          <p className="text-gray-600">Review and approve lawyer registration applications</p>
        </div>

        {lawyers.length === 0 ? (
          <div className="bg-white rounded-lg shadow-sm p-12 text-center">
            <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-gray-900 mb-2">All caught up!</h3>
            <p className="text-gray-600">No pending lawyer applications at the moment.</p>
          </div>
        ) : (
          <div className="bg-white rounded-lg shadow-sm overflow-hidden">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Lawyer
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Bar Number
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Experience
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Applied Date
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {lawyers.map((lawyer) => (
                  <tr key={lawyer.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div>
                        <div className="text-sm font-medium text-gray-900">{lawyer.fullName}</div>
                        <div className="text-sm text-gray-500">{lawyer.email}</div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900">{lawyer.lawyerAvailability?.barNumber || 'N/A'}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900">
                        {lawyer.lawyerAvailability?.yearsExperience || 0} years
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900">{formatDate(lawyer.createdAt)}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="px-3 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-yellow-100 text-yellow-800">
                        <Clock className="w-3 h-3 mr-1" />
                        Pending
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <button
                        onClick={() => viewLawyer(lawyer.id)}
                        className="text-blue-600 hover:text-blue-900 flex items-center gap-1 ml-auto"
                      >
                        <Eye className="w-4 h-4" />
                        Review
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {showModal && selectedLawyer && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
              <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex justify-between items-center">
                <h2 className="text-2xl font-bold text-gray-900">Review Application</h2>
                <button
                  onClick={() => setShowModal(false)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <XCircle className="w-6 h-6" />
                </button>
              </div>

              <div className="p-6 space-y-6">
                <section className="bg-gray-50 rounded-lg p-6">
                  <h3 className="text-lg font-semibold text-gray-900 mb-4">Personal Information</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-sm text-gray-600">Full Name</p>
                      <p className="font-medium text-gray-900">{selectedLawyer.fullName}</p>
                    </div>
                    <div>
                      <p className="text-sm text-gray-600">Email</p>
                      <p className="font-medium text-gray-900">{selectedLawyer.email}</p>
                    </div>
                    <div>
                      <p className="text-sm text-gray-600">Phone</p>
                      <p className="font-medium text-gray-900">{selectedLawyer.mobile}</p>
                    </div>
                    <div>
                      <p className="text-sm text-gray-600">Application Date</p>
                      <p className="font-medium text-gray-900">{formatDate(selectedLawyer.createdAt)}</p>
                    </div>
                  </div>
                </section>

                <section className="bg-gray-50 rounded-lg p-6">
                  <h3 className="text-lg font-semibold text-gray-900 mb-4">Professional Details</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-sm text-gray-600">LSK Bar Number</p>
                      <p className="font-medium text-gray-900">{selectedLawyer.lawyerAvailability?.barNumber}</p>
                    </div>
                    <div>
                      <p className="text-sm text-gray-600">Years of Experience</p>
                      <p className="font-medium text-gray-900">{selectedLawyer.lawyerAvailability?.yearsExperience} years</p>
                    </div>
                    <div>
                      <p className="text-sm text-gray-600">Law School</p>
                      <p className="font-medium text-gray-900">{selectedLawyer.lawyerAvailability?.lawSchool}</p>
                    </div>
                    <div>
                      <p className="text-sm text-gray-600">Graduation Year</p>
                      <p className="font-medium text-gray-900">{selectedLawyer.lawyerAvailability?.graduationYear}</p>
                    </div>
                    {selectedLawyer.lawyerAvailability?.firmName && (
                      <div className="col-span-2">
                        <p className="text-sm text-gray-600">Law Firm</p>
                        <p className="font-medium text-gray-900">{selectedLawyer.lawyerAvailability.firmName}</p>
                      </div>
                    )}
                    <div className="col-span-2">
                      <p className="text-sm text-gray-600 mb-2">Practice Areas</p>
                      <div className="flex flex-wrap gap-2">
                        {selectedLawyer.lawyerAvailability?.specialties.map((specialty) => (
                          <span
                            key={specialty}
                            className="px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-xs font-medium"
                          >
                            {specialty.replace(/_/g, ' ')}
                          </span>
                        ))}
                      </div>
                    </div>
                    {selectedLawyer.lawyerAvailability?.bio && (
                      <div className="col-span-2">
                        <p className="text-sm text-gray-600 mb-2">Professional Bio</p>
                        <p className="text-gray-900">{selectedLawyer.lawyerAvailability.bio}</p>
                      </div>
                    )}
                  </div>
                </section>

                <section className="bg-gray-50 rounded-lg p-6">
                  <h3 className="text-lg font-semibold text-gray-900 mb-4">Pricing</h3>
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <p className="text-sm text-gray-600">Hourly Rate</p>
                      <p className="font-medium text-gray-900">
                        KES {selectedLawyer.lawyerAvailability?.hourlyRate?.toLocaleString() || 'Not set'}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-gray-600">Document Review</p>
                      <p className="font-medium text-gray-900">
                        KES {selectedLawyer.lawyerAvailability?.documentReviewFee?.toLocaleString() || 'Not set'}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-gray-600">Video Consultation</p>
                      <p className="font-medium text-gray-900">
                        KES {selectedLawyer.lawyerAvailability?.videoConsultationFee?.toLocaleString() || 'Not set'}
                      </p>
                    </div>
                  </div>
                </section>

                <section className="bg-gray-50 rounded-lg p-6">
                  <h3 className="text-lg font-semibold text-gray-900 mb-4">Verification Documents</h3>
                  {selectedLawyer.documents && selectedLawyer.documents.length > 0 ? (
                    <div className="space-y-3">
                      {selectedLawyer.documents.map((doc) => (
                        <div key={doc.id} className="flex items-center justify-between p-3 bg-white rounded-lg border border-gray-200">
                          <div className="flex items-center gap-3">
                            <Download className="w-5 h-5 text-gray-400" />
                            <div>
                              <p className="font-medium text-gray-900">{doc.filename}</p>
                              <p className="text-xs text-gray-500">{doc.category}</p>
                            </div>
                          </div>
                          <a
                            href={doc.fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
                          >
                            View
                          </a>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-8 text-gray-500">
                      <AlertCircle className="w-12 h-12 mx-auto mb-2 text-gray-400" />
                      <p>No documents uploaded</p>
                    </div>
                  )}
                </section>

                <section className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <h3 className="text-sm font-semibold text-blue-900 mb-2">Verification Checklist</h3>
                  <ul className="space-y-2 text-sm text-blue-800">
                    <li>✓ Verify bar number on LSK website: <a href="https://www.lsk.or.ke/" target="_blank" rel="noopener noreferrer" className="underline">lsk.or.ke</a></li>
                    <li>✓ Check practicing certificate is current year</li>
                    <li>✓ Verify National ID matches name</li>
                    <li>✓ Confirm no disciplinary actions</li>
                    <li>✓ Review professional background</li>
                  </ul>
                </section>
              </div>

              <div className="sticky bottom-0 bg-white border-t border-gray-200 px-6 py-4 flex gap-3 justify-end">
                <button
                  onClick={requestMoreInfo}
                  disabled={actionLoading}
                  className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors flex items-center gap-2"
                >
                  <Mail className="w-4 h-4" />
                  Request More Info
                </button>
                <button
                  onClick={() => setShowRejectModal(true)}
                  disabled={actionLoading}
                  className="px-6 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors flex items-center gap-2"
                >
                  <XCircle className="w-4 h-4" />
                  Reject
                </button>
                <button
                  onClick={approveLawyer}
                  disabled={actionLoading}
                  className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors flex items-center gap-2"
                >
                  <CheckCircle className="w-4 h-4" />
                  {actionLoading ? 'Approving...' : 'Approve'}
                </button>
              </div>
            </div>
          </div>
        )}

        {showRejectModal && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl max-w-md w-full p-6">
              <h3 className="text-xl font-bold text-gray-900 mb-4">Reject Application</h3>
              <p className="text-gray-600 mb-4">Please provide a reason for rejecting this application:</p>
              <textarea
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                rows={4}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent mb-4"
                placeholder="e.g., Bar number could not be verified, documents are unclear, etc."
              />
              <div className="flex gap-3 justify-end">
                <button
                  onClick={() => {
                    setShowRejectModal(false);
                    setRejectionReason('');
                  }}
                  className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={rejectLawyer}
                  disabled={actionLoading || !rejectionReason.trim()}
                  className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50"
                >
                  {actionLoading ? 'Rejecting...' : 'Confirm Rejection'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default PendingLawyersPage;
