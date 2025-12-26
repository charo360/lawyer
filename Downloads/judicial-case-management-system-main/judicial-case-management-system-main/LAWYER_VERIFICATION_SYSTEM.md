# 👨‍⚖️ Lawyer Registration & Verification System

## Current System Overview

Your platform already has a lawyer verification system built into the database. Here's how it works and how to enhance it:

---

## 🔐 Current Database Structure

### **User Model (Lawyers are Users with role=ADVOCATE)**

```prisma
model User {
  id       String     @id @default(cuid())
  email    String     @unique
  role     UserRole   // ADVOCATE for lawyers
  status   UserStatus @default(PENDING_VERIFICATION)
  
  // Professional details
  employeeId  String?  @unique  // Can be bar number
  designation String?           // e.g., "Advocate of the High Court"
  
  // Verification tracking
  invitedBy            String?   // Admin who invited
  invitedAt            DateTime?
  invitationToken      String?   @unique
  invitationAcceptedAt DateTime?
  
  // Linked to lawyer profile
  lawyerAvailability LawyerAvailability?
}

enum UserStatus {
  PENDING_VERIFICATION  // Waiting for admin approval
  ACTIVE               // Verified and approved
  SUSPENDED            // Temporarily blocked
  DEACTIVATED          // Permanently blocked
}
```

### **LawyerAvailability Model (Lawyer Profile)**

```prisma
model LawyerAvailability {
  id              String   @id @default(cuid())
  advocateId      String   @unique
  
  // Verification info
  barNumber       String?  // Law Society of Kenya bar number
  yearsExperience Int?
  
  // Profile
  bio             String?
  specialties     LegalIssueType[]
  languages       String[]
  
  // Pricing
  documentReviewFee    Decimal?
  videoConsultationFee Decimal?
  hourlyRate          Decimal?
  
  // Statistics (trust indicators)
  totalReviews           Int
  completedConsultations Int
  averageRating          Decimal?
  
  // Availability
  acceptingClients Boolean @default(false)
  maxActiveClients Int     @default(10)
}
```

---

## 📝 Lawyer Registration Flow

### **Option 1: Invitation-Only (Recommended for Launch)**

```
1. Admin logs into system
2. Admin invites lawyer via email
3. Lawyer receives invitation link
4. Lawyer fills registration form
5. Admin reviews and approves
6. Lawyer account activated
```

**Benefits:**
- Quality control from day 1
- Only verified lawyers
- No spam registrations
- Build trusted network

### **Option 2: Self-Registration with Verification**

```
1. Lawyer visits /lawyer-register
2. Fills detailed registration form
3. Uploads verification documents
4. Admin reviews application
5. Admin approves/rejects
6. Lawyer notified of decision
```

**Benefits:**
- Scalable
- Lawyers can apply anytime
- Automated verification possible

---

## ✅ Verification Checklist

### **Required Information**

```typescript
interface LawyerRegistration {
  // Personal Info
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  
  // Professional Info
  barNumber: string;              // LSK bar number
  barAdmissionDate: Date;         // When admitted to bar
  lawSchool: string;              // University attended
  graduationYear: number;
  
  // Practice Details
  firmName?: string;              // If in a firm
  practiceAreas: LegalIssueType[]; // Specializations
  yearsExperience: number;
  
  // Verification Documents
  barCertificate: File;           // LSK certificate
  nationalId: File;               // ID verification
  practicingCertificate: File;    // Current year certificate
  professionalIndemnity?: File;   // Insurance (optional)
  
  // References
  references: {
    name: string;
    email: string;
    phone: string;
    relationship: string;
  }[];
}
```

---

## 🔍 Verification Process

### **Step 1: Document Verification**

**What to Check:**
- ✅ Bar number is valid (check LSK website)
- ✅ Practicing certificate is current year
- ✅ National ID matches name
- ✅ Professional indemnity insurance (if required)
- ✅ No disciplinary actions on record

**Kenya Law Society Verification:**
```typescript
// Manual verification for now
// Future: Integrate with LSK API if available

async function verifyLSKBarNumber(barNumber: string) {
  // 1. Visit: https://www.lsk.or.ke/
  // 2. Search member directory
  // 3. Verify:
  //    - Name matches
  //    - Bar number is active
  //    - No disciplinary issues
  //    - Practicing certificate is current
  
  return {
    isValid: boolean,
    memberName: string,
    admissionDate: Date,
    status: 'ACTIVE' | 'SUSPENDED' | 'STRUCK_OFF',
    disciplinaryActions: string[]
  };
}
```

### **Step 2: Background Check**

**What to Verify:**
- ✅ No criminal record
- ✅ No malpractice claims
- ✅ Good standing with LSK
- ✅ References check out
- ✅ Law school verification

### **Step 3: Interview (Optional)**

**For high-value lawyers:**
- Video call with admin
- Discuss experience
- Verify expertise
- Explain platform

---

## 🛠️ Implementation: Admin Verification Interface

### **Create Admin Dashboard for Lawyer Approval**

```typescript
// Backend: src/admin/admin-lawyer-verification.controller.ts

@Controller('admin/lawyers')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminLawyerVerificationController {
  
  // Get all pending lawyer applications
  @Get('pending')
  async getPendingLawyers() {
    return await this.prisma.user.findMany({
      where: {
        role: UserRole.ADVOCATE,
        status: UserStatus.PENDING_VERIFICATION
      },
      include: {
        lawyerAvailability: true
      }
    });
  }
  
  // Get lawyer application details
  @Get(':id/application')
  async getLawyerApplication(@Param('id') id: string) {
    const lawyer = await this.prisma.user.findUnique({
      where: { id },
      include: {
        lawyerAvailability: true,
        documents: {
          where: {
            category: 'VERIFICATION_DOCUMENTS'
          }
        }
      }
    });
    
    return {
      lawyer,
      verificationDocuments: lawyer.documents,
      lskVerification: await this.verifyLSK(lawyer.employeeId)
    };
  }
  
  // Approve lawyer
  @Post(':id/approve')
  async approveLawyer(
    @Param('id') id: string,
    @Body() data: { notes?: string }
  ) {
    // Update user status
    await this.prisma.user.update({
      where: { id },
      data: {
        status: UserStatus.ACTIVE,
        updatedAt: new Date()
      }
    });
    
    // Enable lawyer availability
    await this.prisma.lawyerAvailability.update({
      where: { advocateId: id },
      data: {
        acceptingClients: true
      }
    });
    
    // Send approval email
    await this.emailService.sendLawyerApprovalEmail(id);
    
    // Log action
    await this.auditLog.log({
      action: 'LAWYER_APPROVED',
      userId: id,
      notes: data.notes
    });
    
    return { success: true };
  }
  
  // Reject lawyer
  @Post(':id/reject')
  async rejectLawyer(
    @Param('id') id: string,
    @Body() data: { reason: string }
  ) {
    await this.prisma.user.update({
      where: { id },
      data: {
        status: UserStatus.DEACTIVATED
      }
    });
    
    // Send rejection email with reason
    await this.emailService.sendLawyerRejectionEmail(id, data.reason);
    
    return { success: true };
  }
  
  // Request more information
  @Post(':id/request-info')
  async requestMoreInfo(
    @Param('id') id: string,
    @Body() data: { message: string; documentsNeeded: string[] }
  ) {
    await this.emailService.sendInfoRequestEmail(id, data);
    return { success: true };
  }
}
```

---

## 📱 Frontend: Lawyer Registration Form

```typescript
// frontend/src/pages/LawyerRegisterPage.tsx

const LawyerRegisterPage = () => {
  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState({
    // Personal
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    
    // Professional
    barNumber: '',
    barAdmissionDate: '',
    lawSchool: '',
    yearsExperience: 0,
    
    // Practice
    specialties: [],
    bio: '',
    hourlyRate: '',
    
    // Documents
    barCertificate: null,
    nationalId: null,
    practicingCertificate: null
  });
  
  const handleSubmit = async () => {
    const formDataToSend = new FormData();
    
    // Add all fields
    Object.keys(formData).forEach(key => {
      if (formData[key] instanceof File) {
        formDataToSend.append(key, formData[key]);
      } else {
        formDataToSend.append(key, JSON.stringify(formData[key]));
      }
    });
    
    await api.post('/lawyers/register', formDataToSend);
    
    // Show success message
    alert('Application submitted! We will review and contact you within 2-3 business days.');
  };
  
  return (
    <div className="max-w-4xl mx-auto p-8">
      <h1>Become a LawAssist Kenya Lawyer</h1>
      
      {step === 1 && <PersonalInfoStep />}
      {step === 2 && <ProfessionalInfoStep />}
      {step === 3 && <DocumentUploadStep />}
      {step === 4 && <ReviewStep />}
    </div>
  );
};
```

---

## 🎯 Enhanced Database Schema

### **Add Verification Tracking**

```prisma
// Add to schema.prisma

model LawyerVerification {
  id              String   @id @default(cuid())
  advocateId      String   @unique
  advocate        User     @relation(fields: [advocateId], references: [id])
  
  // LSK Verification
  lskBarNumber    String
  lskVerified     Boolean  @default(false)
  lskVerifiedAt   DateTime?
  lskVerifiedBy   String?  // Admin who verified
  lskStatus       String?  // ACTIVE, SUSPENDED, etc.
  
  // Document Verification
  barCertificateUrl       String?
  nationalIdUrl           String?
  practicingCertUrl       String?
  insuranceCertUrl        String?
  
  documentsVerified       Boolean  @default(false)
  documentsVerifiedAt     DateTime?
  documentsVerifiedBy     String?
  
  // Background Check
  backgroundCheckStatus   String?  // PENDING, PASSED, FAILED
  backgroundCheckDate     DateTime?
  backgroundCheckNotes    String?  @db.Text
  
  // References
  referencesChecked       Boolean  @default(false)
  referencesCheckedAt     DateTime?
  referenceNotes          String?  @db.Text
  
  // Overall Status
  verificationStatus      VerificationStatus @default(PENDING)
  approvedBy              String?
  approvedAt              DateTime?
  rejectionReason         String?  @db.Text
  
  // Audit
  createdAt               DateTime @default(now())
  updatedAt               DateTime @updatedAt
  
  @@map("lawyer_verifications")
}

enum VerificationStatus {
  PENDING           // Just submitted
  DOCUMENTS_REVIEW  // Checking documents
  LSK_VERIFICATION  // Verifying with LSK
  BACKGROUND_CHECK  // Running background check
  REFERENCES_CHECK  // Checking references
  FINAL_REVIEW      // Admin final review
  APPROVED          // Verified and approved
  REJECTED          // Application rejected
  SUSPENDED         // Temporarily suspended
}

// Add to User model
model User {
  // ... existing fields
  lawyerVerification LawyerVerification?
}
```

---

## 🔔 Automated Verification Steps

### **Step 1: Email Verification**

```typescript
async function sendVerificationEmail(lawyerId: string) {
  const token = generateVerificationToken();
  
  await sendEmail({
    to: lawyer.email,
    subject: 'Verify your email for LawAssist Kenya',
    template: 'lawyer-email-verification',
    data: {
      verificationLink: `${APP_URL}/verify-email?token=${token}`
    }
  });
}
```

### **Step 2: Phone Verification**

```typescript
async function sendPhoneVerificationOTP(lawyerId: string) {
  const otp = generateOTP();
  
  await sendSMS({
    to: lawyer.phone,
    message: `Your LawAssist Kenya verification code is: ${otp}`
  });
}
```

### **Step 3: Document OCR Verification**

```typescript
async function verifyDocumentsWithOCR(documents: File[]) {
  // Use OCR to extract text from documents
  const barCertText = await ocrService.extractText(documents.barCert);
  
  // Verify bar number matches
  const extractedBarNumber = extractBarNumber(barCertText);
  
  if (extractedBarNumber !== formData.barNumber) {
    throw new Error('Bar number mismatch');
  }
  
  return { verified: true };
}
```

---

## 📊 Admin Dashboard UI

### **Pending Lawyers List**

```typescript
// frontend/src/pages/admin/PendingLawyersPage.tsx

const PendingLawyersPage = () => {
  const [lawyers, setLawyers] = useState([]);
  
  useEffect(() => {
    fetchPendingLawyers();
  }, []);
  
  return (
    <div className="p-8">
      <h1>Pending Lawyer Applications</h1>
      
      <table className="w-full">
        <thead>
          <tr>
            <th>Name</th>
            <th>Bar Number</th>
            <th>Applied Date</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {lawyers.map(lawyer => (
            <tr key={lawyer.id}>
              <td>{lawyer.fullName}</td>
              <td>{lawyer.lawyerAvailability.barNumber}</td>
              <td>{formatDate(lawyer.createdAt)}</td>
              <td>
                <StatusBadge status={lawyer.status} />
              </td>
              <td>
                <button onClick={() => reviewLawyer(lawyer.id)}>
                  Review
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
```

### **Lawyer Review Modal**

```typescript
const LawyerReviewModal = ({ lawyerId }) => {
  const [lawyer, setLawyer] = useState(null);
  const [documents, setDocuments] = useState([]);
  
  return (
    <div className="modal">
      <h2>Review Lawyer Application</h2>
      
      {/* Personal Info */}
      <section>
        <h3>Personal Information</h3>
        <p>Name: {lawyer.fullName}</p>
        <p>Email: {lawyer.email}</p>
        <p>Phone: {lawyer.mobile}</p>
      </section>
      
      {/* Professional Info */}
      <section>
        <h3>Professional Details</h3>
        <p>Bar Number: {lawyer.lawyerAvailability.barNumber}</p>
        <p>Years Experience: {lawyer.lawyerAvailability.yearsExperience}</p>
        <p>Specialties: {lawyer.lawyerAvailability.specialties.join(', ')}</p>
      </section>
      
      {/* Documents */}
      <section>
        <h3>Verification Documents</h3>
        {documents.map(doc => (
          <div key={doc.id}>
            <a href={doc.fileUrl} target="_blank">
              View {doc.filename}
            </a>
          </div>
        ))}
      </section>
      
      {/* LSK Verification */}
      <section>
        <h3>LSK Verification</h3>
        <button onClick={verifyWithLSK}>
          Verify Bar Number
        </button>
        {lskResult && (
          <div>
            <p>Status: {lskResult.status}</p>
            <p>Member Since: {lskResult.admissionDate}</p>
          </div>
        )}
      </section>
      
      {/* Actions */}
      <div className="actions">
        <button onClick={approveLawyer} className="btn-success">
          Approve
        </button>
        <button onClick={requestMoreInfo} className="btn-warning">
          Request More Info
        </button>
        <button onClick={rejectLawyer} className="btn-danger">
          Reject
        </button>
      </div>
    </div>
  );
};
```

---

## 🚦 Verification Workflow

### **Automated Checks (Instant)**

```
1. Email format validation ✓
2. Phone number format ✓
3. Bar number format (LSK format) ✓
4. Document file types ✓
5. Duplicate email/bar number check ✓
```

### **Manual Review (1-2 days)**

```
1. Admin reviews application
2. Verifies documents are legitimate
3. Checks LSK website for bar number
4. Reviews professional background
5. Approves or requests more info
```

### **Background Check (2-3 days)**

```
1. Verify law school attendance
2. Check for disciplinary actions
3. Contact references (optional)
4. Final approval decision
```

---

## 📧 Email Notifications

### **Application Received**

```
Subject: Application Received - LawAssist Kenya

Dear [Lawyer Name],

Thank you for applying to join LawAssist Kenya as a verified lawyer.

We have received your application and will review it within 2-3 business days.

Application ID: [ID]
Submitted: [Date]

What happens next:
1. Document verification (1-2 days)
2. LSK bar number verification
3. Background check
4. Final approval

You will receive an email once your application is approved.

Best regards,
LawAssist Kenya Team
```

### **Application Approved**

```
Subject: Welcome to LawAssist Kenya! 🎉

Dear [Lawyer Name],

Congratulations! Your application has been approved.

You are now a verified lawyer on LawAssist Kenya.

Next steps:
1. Complete your profile: [Link]
2. Set your availability
3. Set your consultation fees
4. Start accepting clients!

Login here: [Link]

Welcome to the team!

Best regards,
LawAssist Kenya Team
```

### **Application Rejected**

```
Subject: LawAssist Kenya Application Update

Dear [Lawyer Name],

Thank you for your interest in joining LawAssist Kenya.

Unfortunately, we are unable to approve your application at this time.

Reason: [Specific reason]

If you believe this is an error or would like to reapply, please contact us at support@lawassist.ke

Best regards,
LawAssist Kenya Team
```

---

## 🔒 Security Measures

### **Prevent Fraud**

```typescript
// 1. Check for duplicate bar numbers
async function checkDuplicateBarNumber(barNumber: string) {
  const existing = await prisma.user.findFirst({
    where: {
      lawyerAvailability: {
        barNumber: barNumber
      }
    }
  });
  
  if (existing) {
    throw new Error('This bar number is already registered');
  }
}

// 2. Verify documents are not fake
async function verifyDocumentAuthenticity(file: File) {
  // Check file metadata
  // Check for image manipulation
  // Verify watermarks/seals
  // OCR verification
}

// 3. Rate limiting
@Throttle({ default: { limit: 3, ttl: 86400000 } }) // 3 per day
@Post('register')
async registerLawyer() {
  // Registration logic
}
```

---

## 📊 Lawyer Trust Score

### **Calculate Trust Score**

```typescript
function calculateLawyerTrustScore(lawyer: User) {
  let score = 0;
  
  // Bar verification (40 points)
  if (lawyer.lawyerVerification?.lskVerified) score += 40;
  
  // Documents verified (20 points)
  if (lawyer.lawyerVerification?.documentsVerified) score += 20;
  
  // Years of experience (10 points max)
  score += Math.min(lawyer.lawyerAvailability.yearsExperience, 10);
  
  // Completed consultations (15 points max)
  score += Math.min(lawyer.lawyerAvailability.completedConsultations / 2, 15);
  
  // Average rating (15 points max)
  if (lawyer.lawyerAvailability.averageRating) {
    score += (lawyer.lawyerAvailability.averageRating / 5) * 15;
  }
  
  return Math.round(score); // 0-100
}
```

### **Display Trust Indicators**

```typescript
// Show on lawyer profile
<div className="trust-indicators">
  <Badge>✓ LSK Verified</Badge>
  <Badge>✓ Documents Verified</Badge>
  <Badge>✓ {yearsExperience} Years Experience</Badge>
  <Badge>⭐ {averageRating}/5.0 ({totalReviews} reviews)</Badge>
  <Badge>Trust Score: {trustScore}/100</Badge>
</div>
```

---

## ✅ Implementation Checklist

### **Phase 1: Basic Verification (Week 1)**
- [ ] Create lawyer registration form
- [ ] Add document upload functionality
- [ ] Create admin review interface
- [ ] Implement approve/reject workflow
- [ ] Set up email notifications

### **Phase 2: Enhanced Verification (Week 2)**
- [ ] Add LawyerVerification model to database
- [ ] Implement LSK verification check
- [ ] Add document OCR verification
- [ ] Create verification status tracking
- [ ] Build admin dashboard

### **Phase 3: Trust & Safety (Week 3)**
- [ ] Implement trust score calculation
- [ ] Add lawyer reviews and ratings
- [ ] Set up background check process
- [ ] Add fraud detection
- [ ] Create lawyer suspension system

### **Phase 4: Automation (Week 4)**
- [ ] Automate email/phone verification
- [ ] Integrate LSK API (if available)
- [ ] Automate document verification
- [ ] Set up periodic re-verification
- [ ] Add analytics dashboard

---

## 🎯 Summary

**Your system needs:**

1. **Lawyer Registration Form** - Collect all required info
2. **Admin Review Dashboard** - Approve/reject applications
3. **LSK Verification** - Check bar numbers
4. **Document Verification** - Verify certificates
5. **Trust Score System** - Build user confidence
6. **Email Notifications** - Keep lawyers informed

**All the database structure is already there!** You just need to build the UI and verification workflow.

Would you like me to create the lawyer registration form and admin dashboard now?
