# 🚀 LawAssist Kenya - Production Deployment Guide

## 📋 **Pre-Deployment Checklist**

### **Backend Requirements**
- [ ] PostgreSQL database configured
- [ ] AWS S3 bucket created
- [ ] OpenAI API key obtained
- [ ] Recall.AI account setup (for meetings)
- [ ] ElevenLabs API key (for voice)
- [ ] Domain name registered
- [ ] SSL certificate ready

### **Frontend Requirements**
- [ ] Build tested locally
- [ ] Environment variables configured
- [ ] API endpoints verified
- [ ] WebSocket connection tested

---

## 🖥️ **Backend Deployment (DigitalOcean)**

### **Option 1: Using Existing GitHub Actions**

Your repository already has deployment configured!

#### **Step 1: Configure GitHub Secrets**

Go to GitHub Repository → Settings → Secrets and add:

```
DO_HOST=your.digitalocean.ip
DO_USER=your_username
DO_SSH_KEY=your_private_ssh_key
DATABASE_URL=postgresql://user:pass@host:5432/db
PUBLIC_JWT_SECRET=your_secure_secret_here
OPENAI_API_KEY=sk-...
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
AWS_REGION=us-east-1
AWS_S3_BUCKET=your-bucket-name
RECALL_AI_API_KEY=...
ELEVENLABS_API_KEY=...
```

#### **Step 2: Update app.module.ts**

Add PublicPortalModule to imports:

```typescript
// src/app.module.ts
import { PublicPortalModule } from './public-portal/public-portal.module';

@Module({
  imports: [
    // ... existing imports
    PublicPortalModule, // ADD THIS
  ],
})
export class AppModule {}
```

#### **Step 3: Commit and Push**

```bash
git add .
git commit -m "Add public portal and frontend"
git push origin main
```

GitHub Actions will automatically:
1. Install dependencies
2. Build the application
3. Run Prisma migrations
4. Deploy to DigitalOcean
5. Restart PM2

#### **Step 4: Verify Deployment**

```bash
# SSH into server
ssh user@your.digitalocean.ip

# Check PM2 status
pm2 status

# Check logs
pm2 logs judicial-cms

# Test API
curl https://your-domain.com/api/v1/health
```

### **Option 2: Manual Deployment**

#### **Step 1: Prepare Server**

```bash
# SSH into server
ssh user@your.digitalocean.ip

# Update system
sudo apt update && sudo apt upgrade -y

# Install Node.js 18
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt install -y nodejs

# Install PM2
sudo npm install -g pm2

# Install PostgreSQL
sudo apt install postgresql postgresql-contrib

# Install Nginx
sudo apt install nginx
```

#### **Step 2: Clone Repository**

```bash
cd /var/www
sudo git clone https://github.com/your-username/judicial-case-management-system.git
cd judicial-case-management-system
sudo chown -R $USER:$USER .
```

#### **Step 3: Install Dependencies**

```bash
# Install backend dependencies
yarn install

# Generate Prisma client
npx prisma generate

# Build application
yarn build
```

#### **Step 4: Configure Environment**

```bash
# Create .env file
nano .env
```

Add:
```env
NODE_ENV=production
PORT=3001
DATABASE_URL=postgresql://user:pass@localhost:5432/judicial_db
JWT_SECRET=your_jwt_secret
PUBLIC_JWT_SECRET=your_public_jwt_secret
OPENAI_API_KEY=sk-...
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
AWS_REGION=us-east-1
AWS_S3_BUCKET=your-bucket
RECALL_AI_API_KEY=...
ELEVENLABS_API_KEY=...
PUBLIC_FRONTEND_URL=https://your-domain.com
```

#### **Step 5: Run Migrations**

```bash
npx prisma migrate deploy
```

#### **Step 6: Start with PM2**

```bash
pm2 start ecosystem.config.js
pm2 save
pm2 startup
```

#### **Step 7: Configure Nginx**

```bash
sudo nano /etc/nginx/sites-available/lawassist
```

Add:
```nginx
server {
    listen 80;
    server_name api.your-domain.com;

    location / {
        proxy_pass http://localhost:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }

    # WebSocket support
    location /socket.io/ {
        proxy_pass http://localhost:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
    }
}
```

Enable site:
```bash
sudo ln -s /etc/nginx/sites-available/lawassist /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

#### **Step 8: Setup SSL with Let's Encrypt**

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d api.your-domain.com
```

---

## 🌐 **Frontend Deployment**

### **Option 1: Vercel (Recommended)**

#### **Step 1: Install Vercel CLI**

```bash
npm install -g vercel
```

#### **Step 2: Deploy**

```bash
cd frontend
vercel
```

Follow prompts:
- Project name: lawassist-kenya
- Framework: Create React App
- Build command: `npm run build`
- Output directory: `build`

#### **Step 3: Configure Environment Variables**

In Vercel Dashboard:
- Go to Project Settings → Environment Variables
- Add:
  ```
  REACT_APP_API_URL=https://api.your-domain.com/api/v1
  REACT_APP_WS_URL=https://api.your-domain.com
  ```

#### **Step 4: Redeploy**

```bash
vercel --prod
```

### **Option 2: Netlify**

#### **Step 1: Build**

```bash
cd frontend
npm run build
```

#### **Step 2: Deploy**

```bash
# Install Netlify CLI
npm install -g netlify-cli

# Deploy
netlify deploy --prod --dir=build
```

Or drag `build/` folder to Netlify dashboard.

#### **Step 3: Configure**

In Netlify Dashboard:
- Site settings → Environment variables
- Add:
  ```
  REACT_APP_API_URL=https://api.your-domain.com/api/v1
  REACT_APP_WS_URL=https://api.your-domain.com
  ```

### **Option 3: DigitalOcean (Same Server)**

#### **Step 1: Build Frontend**

```bash
cd frontend
npm install
npm run build
```

#### **Step 2: Copy to Server**

```bash
scp -r build/* user@your.digitalocean.ip:/var/www/lawassist-frontend/
```

#### **Step 3: Configure Nginx**

```bash
sudo nano /etc/nginx/sites-available/lawassist-frontend
```

Add:
```nginx
server {
    listen 80;
    server_name your-domain.com www.your-domain.com;
    root /var/www/lawassist-frontend;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    # Cache static assets
    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
}
```

Enable and restart:
```bash
sudo ln -s /etc/nginx/sites-available/lawassist-frontend /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

#### **Step 4: Setup SSL**

```bash
sudo certbot --nginx -d your-domain.com -d www.your-domain.com
```

---

## 🗄️ **Database Setup**

### **PostgreSQL Configuration**

#### **Step 1: Create Database**

```bash
sudo -u postgres psql

CREATE DATABASE judicial_db;
CREATE USER judicial_user WITH ENCRYPTED PASSWORD 'secure_password';
GRANT ALL PRIVILEGES ON DATABASE judicial_db TO judicial_user;
\q
```

#### **Step 2: Run Migrations**

```bash
cd /var/www/judicial-case-management-system
npx prisma migrate deploy
```

#### **Step 3: Setup Backups**

```bash
# Create backup script
sudo nano /usr/local/bin/backup-db.sh
```

Add:
```bash
#!/bin/bash
BACKUP_DIR="/var/backups/postgresql"
DATE=$(date +%Y%m%d_%H%M%S)
mkdir -p $BACKUP_DIR
pg_dump -U judicial_user judicial_db > $BACKUP_DIR/backup_$DATE.sql
# Keep only last 7 days
find $BACKUP_DIR -name "backup_*.sql" -mtime +7 -delete
```

Make executable and schedule:
```bash
sudo chmod +x /usr/local/bin/backup-db.sh
sudo crontab -e
# Add: 0 2 * * * /usr/local/bin/backup-db.sh
```

---

## 🔒 **Security Hardening**

### **Backend Security**

#### **1. Firewall**

```bash
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

#### **2. Fail2Ban**

```bash
sudo apt install fail2ban
sudo systemctl enable fail2ban
sudo systemctl start fail2ban
```

#### **3. Rate Limiting**

Already configured in NestJS with `@nestjs/throttler`

#### **4. CORS**

Update `main.ts`:
```typescript
app.enableCors({
  origin: ['https://your-domain.com', 'https://www.your-domain.com'],
  credentials: true,
});
```

### **Frontend Security**

#### **1. Content Security Policy**

Add to `public/index.html`:
```html
<meta http-equiv="Content-Security-Policy" 
      content="default-src 'self'; 
               script-src 'self' 'unsafe-inline'; 
               style-src 'self' 'unsafe-inline'; 
               connect-src 'self' https://api.your-domain.com;">
```

#### **2. Environment Variables**

Never commit `.env` files. Use platform-specific environment variables.

---

## 📊 **Monitoring & Logging**

### **Backend Monitoring**

#### **1. PM2 Monitoring**

```bash
pm2 install pm2-logrotate
pm2 set pm2-logrotate:max_size 10M
pm2 set pm2-logrotate:retain 7
```

#### **2. Setup Sentry (Error Tracking)**

```bash
yarn add @sentry/node
```

Add to `main.ts`:
```typescript
import * as Sentry from '@sentry/node';

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV,
});
```

#### **3. Health Checks**

Already configured at `/health` endpoint.

Setup monitoring with UptimeRobot or Pingdom.

### **Frontend Monitoring**

#### **1. Google Analytics**

Add to `public/index.html`:
```html
<!-- Google Analytics -->
<script async src="https://www.googletagmanager.com/gtag/js?id=GA_MEASUREMENT_ID"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', 'GA_MEASUREMENT_ID');
</script>
```

---

## 🧪 **Testing Deployment**

### **Backend Tests**

```bash
# Health check
curl https://api.your-domain.com/api/v1/health

# Register user
curl -X POST https://api.your-domain.com/api/v1/public/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"Test123!","firstName":"Test","lastName":"User"}'

# Login
curl -X POST https://api.your-domain.com/api/v1/public/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"Test123!"}'
```

### **Frontend Tests**

1. Open `https://your-domain.com`
2. Register new account
3. Create consultation
4. Send message and verify AI response
5. Browse lawyers
6. Book consultation

### **WebSocket Test**

```javascript
// Browser console
const socket = io('https://api.your-domain.com/public/consultations');
socket.on('connect', () => console.log('Connected!'));
```

---

## 🔄 **CI/CD Pipeline**

Your `.github/workflows/deploy.yml` is already configured!

### **Workflow**

1. Push to `main` branch
2. GitHub Actions triggers
3. Runs tests (if configured)
4. Builds application
5. Runs Prisma migrations
6. Deploys to server
7. Restarts PM2
8. Sends notification

---

## 📈 **Scaling**

### **When to Scale**

- More than 1000 concurrent users
- Response time > 500ms
- CPU usage > 80%
- Memory usage > 80%

### **Scaling Options**

#### **1. Vertical Scaling**
Upgrade DigitalOcean droplet size

#### **2. Horizontal Scaling**
- Add load balancer
- Multiple backend instances
- Redis for session storage
- Separate database server

#### **3. Database Scaling**
- Read replicas
- Connection pooling
- Query optimization
- Caching layer (Redis)

---

## 🎯 **Post-Deployment**

### **Day 1**
- [ ] Monitor error logs
- [ ] Check response times
- [ ] Verify all features working
- [ ] Test from different devices

### **Week 1**
- [ ] Analyze user behavior
- [ ] Identify bottlenecks
- [ ] Fix critical bugs
- [ ] Gather user feedback

### **Month 1**
- [ ] Review analytics
- [ ] Optimize performance
- [ ] Plan feature updates
- [ ] Scale if needed

---

## 🆘 **Troubleshooting**

### **Backend Issues**

**Issue**: Application won't start
```bash
pm2 logs judicial-cms
# Check for errors
```

**Issue**: Database connection failed
```bash
# Test connection
psql -U judicial_user -d judicial_db -h localhost
```

**Issue**: High memory usage
```bash
pm2 restart judicial-cms
# Consider upgrading server
```

### **Frontend Issues**

**Issue**: API calls failing
- Check CORS configuration
- Verify API URL in environment variables
- Check SSL certificate

**Issue**: WebSocket not connecting
- Verify WebSocket URL
- Check Nginx WebSocket configuration
- Ensure port 3001 is accessible

---

## ✅ **Deployment Checklist**

### **Pre-Launch**
- [ ] All tests passing
- [ ] Environment variables configured
- [ ] Database migrated
- [ ] SSL certificates installed
- [ ] Monitoring setup
- [ ] Backups configured
- [ ] Error tracking enabled

### **Launch**
- [ ] Deploy backend
- [ ] Deploy frontend
- [ ] Test all features
- [ ] Monitor logs
- [ ] Verify performance

### **Post-Launch**
- [ ] Monitor errors
- [ ] Track user metrics
- [ ] Gather feedback
- [ ] Plan iterations

---

**🚀 You're ready to deploy! Good luck with your launch!**
