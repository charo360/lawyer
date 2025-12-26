# 🔐 Login System - How It Works

## Current System: Unified Login

Your platform uses **one login system** for everyone (regular users, lawyers, and admins). The system automatically shows different features based on the user's **role**.

---

## 🎯 How It Works

### **Single Login Page** (`/login`)

**Everyone uses the same login:**
```
Email: user@example.com
Password: ********
```

**After login, the system checks the user's role:**

```typescript
if (user.role === 'PUBLIC_USER') {
  // Regular person
  → Show: Dashboard, Start Consultation, Browse Lawyers
}

if (user.role === 'ADVOCATE') {
  // Lawyer
  → Show: Lawyer Dashboard, Pending Consultations, Client Management
}

if (user.role === 'ADMIN') {
  // Admin
  → Show: Admin Dashboard, Pending Lawyers, System Management
}
```

---

## 👥 User Types & Registration

### **1. Regular Users (Public)**

**Registration:** `/register`
- Creates account with `role = PUBLIC_USER`
- Can start consultations
- Can book lawyers
- Can chat with AI

**Database:**
```prisma
User {
  role: PUBLIC_USER
  // No lawyerAvailability
}
```

### **2. Lawyers (Advocates)**

**Registration:** `/lawyer-register`
- Creates account with `role = ADVOCATE`
- Status starts as `PENDING_VERIFICATION`
- Admin must approve before they can work
- Has lawyer profile with pricing, specialties, etc.

**Database:**
```prisma
User {
  role: ADVOCATE
  status: PENDING_VERIFICATION → ACTIVE (after approval)
  lawyerAvailability: {
    barNumber, specialties, pricing, etc.
  }
}
```

### **3. Admins**

**Created manually** in database
```sql
UPDATE users SET role = 'ADMIN' WHERE email = 'admin@lawassist.ke';
```

---

## 🔄 Current Login Flow

```
User visits /login
  ↓
Enters email + password
  ↓
Backend checks credentials
  ↓
Returns JWT token + user data
  ↓
Frontend stores token
  ↓
Redirects to /dashboard
  ↓
Dashboard shows different content based on role:
  - PUBLIC_USER → User consultations
  - ADVOCATE → Lawyer consultations (incoming requests)
  - ADMIN → System management
```

---

## 🎨 What Each User Sees

### **Regular User Dashboard**
```
┌─────────────────────────────────┐
│  My Consultations               │
│  ┌───────────────────────────┐  │
│  │ + Start New Consultation  │  │
│  └───────────────────────────┘  │
│                                 │
│  Recent Consultations:          │
│  • Landlord dispute (Active)    │
│  • Contract review (Completed)  │
│                                 │
│  [Browse Lawyers]               │
└─────────────────────────────────┘
```

### **Lawyer Dashboard** (After Approval)
```
┌─────────────────────────────────┐
│  Pending Consultations          │
│  ┌───────────────────────────┐  │
│  │ New Request from John Doe │  │
│  │ Landlord/Tenant Issue     │  │
│  │ [Accept] [Decline]        │  │
│  └───────────────────────────┘  │
│                                 │
│  Active Clients: 5              │
│  Completed: 23                  │
│  Rating: 4.8/5.0               │
│                                 │
│  [My Profile] [Availability]    │
└─────────────────────────────────┘
```

### **Admin Dashboard**
```
┌─────────────────────────────────┐
│  System Overview                │
│  • Pending Lawyers: 3           │
│  • Active Users: 150            │
│  • Active Consultations: 45     │
│                                 │
│  [Approve Lawyers]              │
│  [Manage Users]                 │
│  [System Settings]              │
└─────────────────────────────────┘
```

---

## 🤔 Should You Have Separate Logins?

### **Option 1: Keep Unified Login (Recommended)**

**Pros:**
✅ Simpler for users (one login for everything)
✅ Lawyers can also be clients (get legal help too)
✅ Easier to maintain
✅ Industry standard (most platforms use this)

**Cons:**
❌ Might be slightly confusing at first

### **Option 2: Separate Login Pages**

**Pros:**
✅ Clearer separation
✅ Can customize each login page
✅ Different branding for lawyers vs public

**Cons:**
❌ More complex to maintain
❌ Lawyers can't easily switch between roles
❌ Users might get confused which login to use

---

## 💡 Recommended Approach (What You Have Now)

**Keep the unified login, but make it clear:**

### **Landing Page** (`/`)
```
┌─────────────────────────────────┐
│  Hi, I'm LawAssist Kenya        │
│                                 │
│  [Get Started] ← For public     │
│                                 │
│  Already have an account?       │
│  [Log in] ← Everyone uses this  │
│                                 │
│  Are you a lawyer?              │
│  [Join as a Lawyer] ← Register  │
└─────────────────────────────────┘
```

### **After Login**
- System automatically shows the right dashboard
- No confusion because role is clear

---

## 🔧 How to Implement Separate Logins (If You Want)

If you prefer separate login pages, here's how:

### **Option A: Separate Login URLs**

```
/login          → Regular users
/lawyer-login   → Lawyers only
/admin-login    → Admins only
```

**Implementation:**
```typescript
// LawyerLoginPage.tsx
const LawyerLoginPage = () => {
  const handleLogin = async (email, password) => {
    const user = await login(email, password);
    
    // Check if user is actually a lawyer
    if (user.role !== 'ADVOCATE') {
      throw new Error('This login is for lawyers only. Please use the regular login.');
    }
    
    navigate('/lawyer-dashboard');
  };
};
```

### **Option B: Login with Role Selector**

```
┌─────────────────────────────────┐
│  Login to LawAssist Kenya       │
│                                 │
│  I am a:                        │
│  ○ Client                       │
│  ● Lawyer                       │
│  ○ Admin                        │
│                                 │
│  Email: ___________________     │
│  Password: ________________     │
│                                 │
│  [Log In]                       │
└─────────────────────────────────┘
```

**Implementation:**
```typescript
const [loginAs, setLoginAs] = useState('client');

const handleLogin = async () => {
  const user = await login(email, password);
  
  // Verify role matches selection
  if (loginAs === 'lawyer' && user.role !== 'ADVOCATE') {
    throw new Error('Your account is not registered as a lawyer.');
  }
  
  // Redirect based on actual role
  if (user.role === 'ADVOCATE') {
    navigate('/lawyer-dashboard');
  } else {
    navigate('/dashboard');
  }
};
```

---

## 🎯 Current Implementation

**Your system currently has:**

1. **One login page** (`/login`) - Everyone uses this
2. **Two registration pages:**
   - `/register` - Regular users
   - `/lawyer-register` - Lawyers
3. **Role-based routing** - Different dashboards based on role

**This is the recommended approach!** It's:
- Simple
- Secure
- Industry standard
- Easy to maintain

---

## 📊 User Journey Comparison

### **Regular User:**
```
Visit site → Get Started → Register → Login → Dashboard → Start Consultation
```

### **Lawyer:**
```
Visit site → Join as Lawyer → Register (with verification) → Wait for approval → Login → Lawyer Dashboard → Accept clients
```

### **Both use same login page, different registration!**

---

## 🔐 Security Considerations

**Current system is secure because:**

✅ **Role is stored in database** - Can't be faked
✅ **JWT token includes role** - Backend verifies on every request
✅ **Route guards check role** - Can't access lawyer features without ADVOCATE role
✅ **Admin approval required** - Lawyers can't work until verified

**Example protection:**
```typescript
// Backend
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADVOCATE)
async getLawyerConsultations() {
  // Only lawyers can access this
}
```

---

## 💡 My Recommendation

**Keep the unified login system you have now!**

**Why:**
1. It's simpler for users
2. It's more flexible (lawyers can also be clients)
3. It's easier to maintain
4. It's what most successful platforms use (Uber, Airbnb, Upwork, etc.)

**Just make the landing page clear:**
- "Get Started" button for regular users
- "Join as a Lawyer" button for lawyers
- "Log in" for everyone who already has an account

---

## 🎨 Suggested Landing Page Update

```typescript
// Update LandingPage.tsx to make it clearer

<div className="landing-page">
  <h1>Hi, I'm LawAssist Kenya</h1>
  
  {/* For regular users */}
  <button onClick={() => navigate('/register')}>
    Get Legal Help Now
  </button>
  
  {/* For lawyers */}
  <div className="lawyer-section">
    <p>Are you a lawyer?</p>
    <button onClick={() => navigate('/lawyer-register')}>
      Join Our Network
    </button>
  </div>
  
  {/* For existing users */}
  <div className="login-section">
    <p>Already have an account?</p>
    <button onClick={() => navigate('/login')}>
      Log In
    </button>
  </div>
</div>
```

---

## ✅ Summary

**Current System:**
- ✅ One login for everyone
- ✅ Two registration paths (user vs lawyer)
- ✅ Role-based dashboards
- ✅ Secure and simple

**This is perfect!** No changes needed unless you have a specific reason to separate logins.

The key is making the **landing page clear** about who should register where, but keeping the **login unified** for simplicity.
