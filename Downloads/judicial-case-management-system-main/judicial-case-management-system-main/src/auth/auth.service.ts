import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
  Inject,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { SupabaseDatabaseService } from '../database/supabase-database.service';
import { EmailService } from '../common/services/email.service';
import { EmailQueueService } from '../common/services/email-queue.service';
import { AuditLogService } from '../common/filters/audit-log.service';
import { TokenBlacklistService } from './services/token-blacklist.service';
import { PasswordResetService } from './services/password-reset.service';
import { OtpService } from './services/otp.service';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { AuthenticatedUser, JwtPayload } from './strategies/jwt.strategy';
import { UserRole, UserStatus } from '../common/enums';

export interface LoginMetadata {
  ipAddress?: string;
  userAgent?: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  accessTokenJti: string;
  refreshTokenJti: string;
}

export interface InviteUserData {
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  department?: string;
  designation?: string;
  employeeId?: string;
}

export interface AcceptInvitationData {
  token: string;
  password: string;
  mobile?: string;
}

export interface ResetPasswordData {
  token: string;
  newPassword: string;
}

export interface RegisterUserData {
  email: string;
  firstName: string;
  lastName: string;
  password: string;
}

@Injectable()
export class AuthService {
  private readonly SALT_ROUNDS = 12;
  private readonly ACCESS_TOKEN_EXPIRES_IN = '120m';
  private readonly REFRESH_TOKEN_EXPIRES_IN = '7d';
  private readonly OTP_SESSION_TOKEN_EXPIRES_IN = '5m';
  private readonly OTP_EXPIRES_IN_MINUTES = 5;

  constructor(
    private readonly db: SupabaseDatabaseService,
    private readonly jwtService: JwtService,
    private readonly emailService: EmailService,
    private readonly emailQueueService: EmailQueueService,
    private readonly auditLogService: AuditLogService,
    private readonly tokenBlacklistService: TokenBlacklistService,
    private readonly passwordResetService: PasswordResetService,
    private readonly otpService: OtpService,
    @Inject(WINSTON_MODULE_PROVIDER) private readonly logger: Logger,
  ) {}

  async validateUser(
    email: string,
    password: string,
    metadata?: LoginMetadata,
  ): Promise<AuthenticatedUser | null> {
    try {
      // Find user by email
      const user = await this.db.user.findUnique({
        where: { email },
      });

      if (!user) {
        await this.recordFailedLoginAttempt(email, 'User not found', metadata);
        return null;
      }

      // Check if account is locked
      if (user.accountLockedUntil && user.accountLockedUntil > new Date()) {
        await this.recordFailedLoginAttempt(email, 'Account locked', metadata);
        throw new UnauthorizedException('Account is temporarily locked');
      }

      // Verify password
      const isPasswordValid = await bcrypt.compare(password, user.password);
      if (!isPasswordValid) {
        await this.handleFailedLogin(
          user.id,
          email,
          'Invalid password',
          metadata,
        );
        return null;
      }

      // Check account status
      if (user.status !== UserStatus.ACTIVE) {
        await this.recordFailedLoginAttempt(
          email,
          `Account ${user.status}`,
          metadata,
        );
        throw new UnauthorizedException(
          `Account is ${user.status.toLowerCase()}`,
        );
      }

      // Reset failed login attempts on successful validation
      await this.db.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          accountLockedUntil: null,
          lastLoginAt: new Date(),
          lastLoginIp: metadata?.ipAddress,
        },
      });

      // Record successful login
      await this.recordSuccessfulLoginAttempt(user.id, email, metadata);

      // Log audit event
      this.auditLogService.logSecurityEvent(
        'USER_LOGIN_SUCCESS',
        {
          userId: user.id,
          email: user.email,
        },
        metadata,
      );

      return {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        fullName: user.fullName,
        role: user.role,
        status: user.status,
        employeeId: user.employeeId,
        department: user.department,
        twoFactorEnabled: user.twoFactorEnabled,
        lastLoginAt: user.lastLoginAt || undefined,
        preferences: user.preferences as any,
      };
    } catch (error) {
      this.logger.error('User validation error', {
        email,
        error: error.message,
        metadata,
      });
      throw error;
    }
  }

  async login(
    user: AuthenticatedUser,
    metadata?: LoginMetadata,
  ): Promise<TokenPair> {
    // Generate unique JTIs for both tokens
    const accessTokenJti = crypto.randomUUID();
    const refreshTokenJti = crypto.randomUUID();

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
      jti: accessTokenJti,
      type: 'access',
    };

    const refreshPayload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
      jti: refreshTokenJti,
      type: 'refresh',
    };

    const accessToken = this.jwtService.sign(payload, {
      expiresIn: this.ACCESS_TOKEN_EXPIRES_IN,
    });

    const refreshToken = this.jwtService.sign(refreshPayload, {
      expiresIn: this.REFRESH_TOKEN_EXPIRES_IN,
    });

    // Log successful login
    this.auditLogService.logUserAction(
      user.id,
      'LOGIN',
      'authentication',
      undefined,
      { role: user.role },
      metadata,
    );

    return {
      accessToken,
      refreshToken,
      expiresIn: 15 * 60, // 15 minutes in seconds
      accessTokenJti,
      refreshTokenJti,
    };
  }

  async refreshToken(refreshToken: string): Promise<TokenPair> {
    try {
      const payload = this.jwtService.verify(refreshToken);

      if (payload.type !== 'refresh') {
        throw new UnauthorizedException('Invalid token type');
      }

      // Check if refresh token is blacklisted
      if (payload.jti) {
        const isBlacklisted =
          await this.tokenBlacklistService.isTokenBlacklisted(payload.jti);
        if (isBlacklisted) {
          throw new UnauthorizedException('Refresh token has been revoked');
        }
      }

      // Verify user still exists and is active
      const user = await this.db.user.findUnique({
        where: { id: payload.sub },
      });

      if (!user || user.status !== UserStatus.ACTIVE) {
        throw new UnauthorizedException('User not found or inactive');
      }

      // Blacklist the old refresh token
      if (payload.jti && payload.exp) {
        await this.tokenBlacklistService.blacklistToken(
          payload.jti,
          user.id,
          new Date(payload.exp * 1000), // Convert from seconds to milliseconds
          'refresh',
          'token_refresh',
        );
      }

      // Generate new JTIs
      const accessTokenJti = crypto.randomUUID();
      const refreshTokenJti = crypto.randomUUID();

      const newPayload: JwtPayload = {
        sub: user.id,
        email: user.email,
        role: user.role,
        status: user.status,
        jti: accessTokenJti,
        type: 'access',
      };

      const newRefreshPayload: JwtPayload = {
        sub: user.id,
        email: user.email,
        role: user.role,
        status: user.status,
        jti: refreshTokenJti,
        type: 'refresh',
      };

      const accessToken = this.jwtService.sign(newPayload, {
        expiresIn: this.ACCESS_TOKEN_EXPIRES_IN,
      });

      const newRefreshToken = this.jwtService.sign(newRefreshPayload, {
        expiresIn: this.REFRESH_TOKEN_EXPIRES_IN,
      });

      this.auditLogService.logUserAction(
        user.id,
        'TOKEN_REFRESH',
        'authentication',
      );

      return {
        accessToken,
        refreshToken: newRefreshToken,
        expiresIn: 15 * 60,
        accessTokenJti,
        refreshTokenJti,
      };
    } catch (error) {
      this.logger.error('Token refresh error', { error: error.message });
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  async inviteUser(
    inviterUserId: string,
    userData: InviteUserData,
  ): Promise<void> {
    try {
      // Check if user already exists
      const existingUser = await this.db.user.findUnique({
        where: { email: userData.email },
      });

      if (existingUser) {
        throw new ConflictException('User with this email already exists');
      }

      // Generate invitation token
      const invitationToken = crypto.randomBytes(32).toString('hex');

      // Get inviter details
      const inviter = await this.db.user.findUnique({
        where: { id: inviterUserId },
      });

      if (!inviter) {
        throw new NotFoundException('Inviter not found');
      }

      // Create user with pending status
      const newUser = await this.db.user.create({
        data: {
          email: userData.email,
          firstName: userData.firstName,
          lastName: userData.lastName,
          fullName: `${userData.firstName} ${userData.lastName}`,
          role: userData.role,
          status: UserStatus.PENDING_VERIFICATION,
          department: userData.department,
          designation: userData.designation,
          employeeId: userData.employeeId,
          invitedBy: inviterUserId,
          invitedAt: new Date(),
          invitationToken,
          password: '', // Will be set when invitation is accepted
        },
      });

      // Queue invitation email for async processing
      try {
        await this.emailQueueService.queueInvitationEmail(
          userData.email,
          userData.firstName,
          userData.lastName,
          userData.role,
          invitationToken,
          inviter.fullName,
        );
      } catch (emailError) {
        // Rollback user creation if email queueing fails
        await this.db.user.delete({ where: { id: newUser.id } });
        this.logger.error('Failed to queue invitation email', {
          userId: newUser.id,
          email: userData.email,
          error: emailError.message,
        });
        throw new BadRequestException('Failed to send invitation email');
      }

      // Log audit event
      this.auditLogService.logUserAction(
        inviterUserId,
        'USER_INVITE',
        'user_management',
        newUser.id,
        {
          invitedEmail: userData.email,
          invitedRole: userData.role,
        },
      );

      this.logger.info('User invitation sent', {
        inviterId: inviterUserId,
        invitedEmail: userData.email,
        invitedRole: userData.role,
      });

      // Return void - let the interceptor handle the response formatting
      return;
    } catch (error) {
      this.logger.error('User invitation error', {
        inviterUserId,
        email: userData.email,
        error: error.message,
      });
      throw error;
    }
  }

  async acceptInvitation(acceptData: AcceptInvitationData): Promise<void> {
    try {
      // Find user by invitation token
      const user = await this.db.user.findUnique({
        where: { invitationToken: acceptData.token },
      });

      if (!user) {
        throw new BadRequestException('Invalid or expired invitation token');
      }

      if (user.status !== UserStatus.PENDING_VERIFICATION) {
        throw new BadRequestException('Invitation has already been accepted');
      }

      // Check if mobile number is already taken (if provided)
      if (acceptData.mobile) {
        const existingMobileUser = await this.db.user.findUnique({
          where: { mobile: acceptData.mobile },
        });

        if (existingMobileUser && existingMobileUser.id !== user.id) {
          throw new ConflictException(
            'Mobile number is already registered to another user',
          );
        }
      }

      // Hash password
      const hashedPassword = await bcrypt.hash(
        acceptData.password,
        this.SALT_ROUNDS,
      );

      // Update user
      await this.db.user.update({
        where: { id: user.id },
        data: {
          password: hashedPassword,
          mobile: acceptData.mobile || null,
          status: UserStatus.ACTIVE,
          invitationToken: null,
          invitationAcceptedAt: new Date(),
          passwordChangedAt: new Date(),
        },
      });

      // Log audit event
      this.auditLogService.logSecurityEvent('INVITATION_ACCEPTED', {
        userId: user.id,
        email: user.email,
      });

      this.logger.info('Invitation accepted', {
        userId: user.id,
        email: user.email,
      });

      // Return void - let the interceptor handle the response formatting
      return;
    } catch (error) {
      this.logger.error('Accept invitation error', {
        token: acceptData.token,
        error: error.message,
      });
      throw error;
    }
  }

  async register(
    registerData: RegisterUserData,
    metadata?: LoginMetadata,
  ): Promise<TokenPair & { user: AuthenticatedUser }> {
    try {
      // Check if user already exists
      const existingUser = await this.db.user.findUnique({
        where: { email: registerData.email },
      });

      if (existingUser) {
        throw new ConflictException('User with this email already exists');
      }

      // Hash password
      const hashedPassword = await bcrypt.hash(
        registerData.password,
        this.SALT_ROUNDS,
      );

      // Create user with ACTIVE status and JUDGE role
      const newUser = await this.db.user.create({
        data: {
          id: crypto.randomUUID(),
          email: registerData.email,
          firstName: registerData.firstName,
          lastName: registerData.lastName,
          fullName: `${registerData.firstName} ${registerData.lastName}`,
          password: hashedPassword,
          role: UserRole.JUDGE,
          status: UserStatus.ACTIVE,
          passwordChangedAt: new Date(),
          updatedAt: new Date(),
        },
      });

      // Log audit event
      this.auditLogService.logSecurityEvent(
        'USER_REGISTERED',
        {
          userId: newUser.id,
          email: newUser.email,
          role: newUser.role,
        },
        metadata,
      );

      this.logger.info('New user registered', {
        userId: newUser.id,
        email: newUser.email,
        role: newUser.role,
      });

      // Create authenticated user object
      const authenticatedUser: AuthenticatedUser = {
        id: newUser.id,
        email: newUser.email,
        firstName: newUser.firstName,
        lastName: newUser.lastName,
        fullName: newUser.fullName,
        role: newUser.role,
        status: newUser.status,
        employeeId: newUser.employeeId,
        department: newUser.department,
        twoFactorEnabled: newUser.twoFactorEnabled,
        lastLoginAt: newUser.lastLoginAt || undefined,
        preferences: newUser.preferences as any,
      };

      // Generate JWT tokens
      const tokens = await this.login(authenticatedUser, metadata);

      return {
        ...tokens,
        user: authenticatedUser,
      };
    } catch (error) {
      this.logger.error('User registration error', {
        email: registerData.email,
        error: error.message,
      });
      throw error;
    }
  }

  async requestPasswordReset(
    email: string,
    metadata?: LoginMetadata,
  ): Promise<void> {
    try {
      const user = await this.db.user.findUnique({
        where: { email },
      });

      if (!user) {
        // Don't reveal if user exists for security - return void
        return;
      }

      // Check for too many reset attempts
      const recentAttempts =
        await this.passwordResetService.getResetAttemptsForUser(
          user.id,
          24, // 24 hours
        );

      if (recentAttempts >= 5) {
        this.logger.warn('Too many password reset attempts', {
          userId: user.id,
          email: user.email,
          attempts: recentAttempts,
          ipAddress: metadata?.ipAddress,
        });
        throw new BadRequestException(
          'Too many password reset attempts. Please try again later.',
        );
      }

      // Generate reset token using the new service
      const resetToken =
        await this.passwordResetService.createPasswordResetToken({
          userId: user.id,
          ipAddress: metadata?.ipAddress,
          userAgent: metadata?.userAgent,
        });

      // Queue reset email for async processing
      await this.emailQueueService.queuePasswordResetEmail(
        user.email,
        user.firstName,
        resetToken,
      );

      // Log the request event (email processing happens asynchronously)
      this.auditLogService.logSecurityEvent('PASSWORD_RESET_REQUESTED', {
        userId: user.id,
        email: user.email,
      });

      // Return void - let the interceptor handle the response formatting
      return;
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      this.logger.error('Password reset request error', {
        email,
        error: error.message,
      });
      throw error;
    }
  }

  async resetPassword(
    resetData: ResetPasswordData,
    metadata?: LoginMetadata,
  ): Promise<void> {
    try {
      // Validate and consume the reset token
      const userId =
        await this.passwordResetService.validateAndConsumeResetToken({
          token: resetData.token,
          ipAddress: metadata?.ipAddress,
          userAgent: metadata?.userAgent,
        });

      // Hash the new password
      const hashedPassword = await bcrypt.hash(
        resetData.newPassword,
        this.SALT_ROUNDS,
      );

      // Update user password and reset failed login attempts
      await this.db.user.update({
        where: { id: userId },
        data: {
          password: hashedPassword,
          passwordChangedAt: new Date(),
          failedLoginAttempts: 0,
          accountLockedUntil: null,
        },
      });

      // Blacklist all existing tokens for this user (force re-login)
      await this.tokenBlacklistService.blacklistAllUserTokens(
        userId,
        'password_reset',
      );

      // Log security event
      this.auditLogService.logSecurityEvent('PASSWORD_RESET_COMPLETED', {
        userId,
        ipAddress: metadata?.ipAddress,
      });

      this.logger.info('Password reset completed successfully', {
        userId,
        ipAddress: metadata?.ipAddress,
      });

      // Return void - let the interceptor handle the response formatting
      return;
    } catch (error) {
      this.logger.error('Password reset error', {
        token: resetData.token.substring(0, 8) + '...',
        error: error.message,
        ipAddress: metadata?.ipAddress,
      });
      throw error;
    }
  }

  async logout(
    user: AuthenticatedUser,
    accessToken: string,
    metadata?: LoginMetadata,
  ): Promise<void> {
    try {
      // Decode the token to get JTI and expiration
      const payload = this.jwtService.decode(accessToken);

      if (payload && payload.jti && payload.exp) {
        // Blacklist the access token
        await this.tokenBlacklistService.blacklistToken(
          payload.jti,
          user.id,
          new Date(payload.exp * 1000), // Convert from seconds to milliseconds
          'access',
          'logout',
        );
      }

      // Log the logout event
      this.auditLogService.logUserAction(
        user.id,
        'LOGOUT',
        'authentication',
        undefined,
        { role: user.role },
        metadata,
      );

      this.logger.info('User logged out successfully', {
        userId: user.id,
        email: user.email,
        ipAddress: metadata?.ipAddress,
      });

      // Return void - let the interceptor handle the response formatting
      return;
    } catch (error) {
      this.logger.error('Logout error', {
        userId: user.id,
        error: error.message,
        ipAddress: metadata?.ipAddress,
      });
      throw error;
    }
  }

  private async handleFailedLogin(
    userId: string,
    email: string,
    reason: string,
    metadata?: LoginMetadata,
  ): Promise<void> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
    });

    const newFailedAttempts = (user?.failedLoginAttempts || 0) + 1;
    const shouldLockAccount = newFailedAttempts >= 5;

    await this.db.user.update({
      where: { id: userId },
      data: {
        failedLoginAttempts: newFailedAttempts,
        accountLockedUntil: shouldLockAccount
          ? new Date(Date.now() + 30 * 60 * 1000) // 30 minutes
          : null,
      },
    });

    await this.recordFailedLoginAttempt(email, reason, metadata);

    if (shouldLockAccount) {
      this.auditLogService.logSecurityEvent(
        'ACCOUNT_LOCKED',
        {
          userId,
          email,
          reason: 'Too many failed login attempts',
        },
        metadata,
      );
    }
  }

  private async recordFailedLoginAttempt(
    email: string,
    reason: string,
    metadata?: LoginMetadata,
  ): Promise<void> {
    try {
      await this.db.loginAttempt.create({
        data: {
          id: crypto.randomUUID(),
          email,
          successful: false,
          failureReason: reason,
          ipAddress: metadata?.ipAddress || 'unknown',
          userAgent: metadata?.userAgent,
        },
      });
    } catch (error) {
      this.logger.warn('Failed to record failed login attempt', {
        email,
        reason,
        error: error?.message,
      });
    }
  }

  private async recordSuccessfulLoginAttempt(
    userId: string,
    email: string,
    metadata?: LoginMetadata,
  ): Promise<void> {
    try {
      await this.db.loginAttempt.create({
        data: {
          id: crypto.randomUUID(),
          email,
          successful: true,
          ipAddress: metadata?.ipAddress || 'unknown',
          userAgent: metadata?.userAgent,
          userId,
        },
      });
    } catch (error) {
      this.logger.warn('Failed to record successful login attempt', {
        userId,
        email,
        error: error?.message,
      });
    }
  }

  /**
   * Validate user credentials and initiate OTP flow (NEW 2FA Method)
   * This replaces direct login - now all logins require OTP verification
   */
  async validateCredentialsAndSendOtp(
    email: string,
    password: string,
    metadata?: LoginMetadata,
  ): Promise<{ sessionToken: string; expiresIn: number }> {
    try {
      // Find user by email
      const user = await this.db.user.findUnique({
        where: { email },
      });

      if (!user) {
        await this.recordFailedLoginAttempt(email, 'User not found', metadata);
        throw new UnauthorizedException('Invalid credentials');
      }

      // Check if account is locked
      if (user.accountLockedUntil && user.accountLockedUntil > new Date()) {
        await this.recordFailedLoginAttempt(email, 'Account locked', metadata);
        throw new UnauthorizedException(
          'Account is temporarily locked due to multiple failed login attempts',
        );
      }

      // Verify password
      const isPasswordValid = await bcrypt.compare(password, user.password);
      if (!isPasswordValid) {
        await this.handleFailedLogin(
          user.id,
          email,
          'Invalid password',
          metadata,
        );
        throw new UnauthorizedException('Invalid credentials');
      }

      // Check account status
      if (user.status !== UserStatus.ACTIVE) {
        await this.recordFailedLoginAttempt(
          email,
          `Account ${user.status}`,
          metadata,
        );
        throw new UnauthorizedException(
          `Account is ${user.status.toLowerCase()}. Please contact support.`,
        );
      }

      // Credentials are valid - generate OTP
      const otpCode = await this.otpService.createOtp({
        userId: user.id,
        ipAddress: metadata?.ipAddress,
        userAgent: metadata?.userAgent,
      });

      // Send OTP via email
      await this.emailService.sendOtpEmail(
        user.email,
        user.fullName || `${user.firstName} ${user.lastName}`,
        otpCode,
        this.OTP_EXPIRES_IN_MINUTES,
        metadata?.ipAddress,
      );

      // Generate temporary session token for OTP verification
      const sessionToken = this.generateOtpSessionToken(user.id, user.email);

      this.logger.info('OTP sent for user login', {
        userId: user.id,
        email: user.email,
        ipAddress: metadata?.ipAddress,
      });

      // Log audit event
      this.auditLogService.logSecurityEvent(
        'OTP_SENT',
        {
          userId: user.id,
          email: user.email,
          reason: 'Login attempt',
        },
        metadata,
      );

      return {
        sessionToken,
        expiresIn: 5 * 60, // 5 minutes in seconds
      };
    } catch (error) {
      this.logger.error('Credentials validation error', {
        email,
        error: error.message,
        metadata,
      });
      throw error;
    }
  }

  /**
   * Verify OTP and complete login
   */
  async verifyOtpAndLogin(
    sessionToken: string,
    otpCode: string,
    metadata?: LoginMetadata,
  ): Promise<TokenPair & { user: AuthenticatedUser }> {
    try {
      // Verify session token
      let sessionPayload;
      try {
        sessionPayload = this.jwtService.verify(sessionToken);
      } catch (error) {
        if (error.name === 'TokenExpiredError') {
          throw new UnauthorizedException(
            'Your OTP session has expired. Please log in again to receive a new code.',
          );
        }
        throw new UnauthorizedException('Invalid session token');
      }

      if (sessionPayload.type !== 'otp_session') {
        throw new UnauthorizedException('Invalid session token');
      }

      const userId = sessionPayload.sub;
      const userEmail = sessionPayload.email;

      // Verify OTP
      const isOtpValid = await this.otpService.verifyOtp({
        userId,
        code: otpCode,
        ipAddress: metadata?.ipAddress,
        userAgent: metadata?.userAgent,
      });

      if (!isOtpValid) {
        throw new UnauthorizedException('Invalid or expired OTP code');
      }

      // Fetch user details
      const user = await this.db.user.findUnique({
        where: { id: userId },
      });

      if (!user) {
        throw new UnauthorizedException('User not found');
      }

      // Check account status again (in case it changed during OTP flow)
      if (user.status !== UserStatus.ACTIVE) {
        throw new UnauthorizedException(
          `Account is ${user.status.toLowerCase()}`,
        );
      }

      // Update user login details and reset failed attempts
      await this.db.user.update({
        where: { id: userId },
        data: {
          failedLoginAttempts: 0,
          accountLockedUntil: null,
          lastLoginAt: new Date(),
          lastLoginIp: metadata?.ipAddress,
        },
      });

      // Record successful login
      await this.recordSuccessfulLoginAttempt(userId, userEmail, metadata);

      // Log audit event
      this.auditLogService.logSecurityEvent(
        'USER_LOGIN_SUCCESS',
        {
          userId: user.id,
          email: user.email,
          twoFactorVerified: true,
        },
        metadata,
      );

      // Prepare authenticated user object
      const authenticatedUser: AuthenticatedUser = {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        fullName: user.fullName,
        role: user.role,
        status: user.status,
        employeeId: user.employeeId,
        department: user.department,
        twoFactorEnabled: user.twoFactorEnabled,
        lastLoginAt: user.lastLoginAt || undefined,
        preferences: user.preferences as any,
      };

      // Generate actual access and refresh tokens
      const tokens = await this.login(authenticatedUser, metadata);

      return {
        ...tokens,
        user: authenticatedUser,
      };
    } catch (error) {
      this.logger.error('OTP verification error', {
        error: error.message,
        metadata,
      });
      throw error;
    }
  }

  /**
   * Resend OTP code
   */
  async resendOtp(
    sessionToken: string,
    metadata?: LoginMetadata,
  ): Promise<{ message: string; expiresIn: number }> {
    try {
      // Verify session token
      let sessionPayload;
      try {
        sessionPayload = this.jwtService.verify(sessionToken);
      } catch (error) {
        if (error.name === 'TokenExpiredError') {
          throw new UnauthorizedException(
            'Your OTP session has expired. Please log in again to receive a new code.',
          );
        }
        throw new UnauthorizedException('Invalid session token');
      }

      if (sessionPayload.type !== 'otp_session') {
        throw new UnauthorizedException('Invalid session token');
      }

      const userId = sessionPayload.sub;
      const userEmail = sessionPayload.email;

      // Check rate limiting
      const canResend = await this.otpService.canResendOtp({ userId });

      if (!canResend) {
        throw new BadRequestException(
          'Too many OTP requests. Please wait 15 minutes before requesting a new code.',
        );
      }

      // Fetch user details for email
      const user = await this.db.user.findUnique({
        where: { id: userId },
      });

      if (!user) {
        throw new UnauthorizedException('User not found');
      }

      // Generate new OTP
      const otpCode = await this.otpService.createOtp({
        userId: user.id,
        ipAddress: metadata?.ipAddress,
        userAgent: metadata?.userAgent,
      });

      // Send OTP via email
      await this.emailService.sendOtpEmail(
        user.email,
        user.fullName || `${user.firstName} ${user.lastName}`,
        otpCode,
        this.OTP_EXPIRES_IN_MINUTES,
        metadata?.ipAddress,
      );

      this.logger.info('OTP resent for user', {
        userId: user.id,
        email: user.email,
        ipAddress: metadata?.ipAddress,
      });

      // Log audit event
      this.auditLogService.logSecurityEvent(
        'OTP_RESENT',
        {
          userId: user.id,
          email: user.email,
        },
        metadata,
      );

      return {
        message: 'A new OTP code has been sent to your email',
        expiresIn: 5 * 60, // 5 minutes in seconds
      };
    } catch (error) {
      this.logger.error('OTP resend error', {
        error: error.message,
        metadata,
      });
      throw error;
    }
  }

  /**
   * Generate temporary session token for OTP verification
   */
  private generateOtpSessionToken(userId: string, email: string): string {
    const jti = crypto.randomUUID();

    const payload = {
      sub: userId,
      email,
      type: 'otp_session',
      jti,
    };

    return this.jwtService.sign(payload, {
      expiresIn: this.OTP_SESSION_TOKEN_EXPIRES_IN,
    });
  }
}
