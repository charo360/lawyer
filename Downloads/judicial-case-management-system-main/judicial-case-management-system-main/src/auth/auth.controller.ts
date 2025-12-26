import {
  Controller,
  Post,
  Body,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
  Get,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { Public } from './decorators/public.decorator';
import { Roles } from './decorators/roles.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import { AuthenticatedUser } from './strategies/jwt.strategy';
import {
  LoginDto,
  RegisterDto,
  RefreshTokenDto,
  InviteUserDto,
  AcceptInvitationDto,
  RequestPasswordResetDto,
  ResetPasswordDto,
  AuthResponseDto,
  VerifyOtpDto,
  ResendOtpDto,
  OtpLoginResponseDto,
} from './dto/auth.dto';
import { UserRole } from '@prisma/client';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() loginDto: LoginDto,
    @Request() req: any,
  ): Promise<AuthResponseDto> {
    const metadata = {
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
    };

    // Direct login without OTP for development
    const user = await this.authService.validateUser(
      loginDto.email,
      loginDto.password,
      metadata,
    );

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const tokens = await this.authService.login(user, metadata);

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: tokens.expiresIn,
      user: {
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
        lastLoginAt: user.lastLoginAt,
      },
    };
  }

  @Public()
  @Post('verify-otp')
  @HttpCode(HttpStatus.OK)
  async verifyOtp(
    @Body() verifyOtpDto: VerifyOtpDto,
    @Request() req: any,
  ): Promise<AuthResponseDto> {
    const metadata = {
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
    };

    const result = await this.authService.verifyOtpAndLogin(
      verifyOtpDto.sessionToken,
      verifyOtpDto.otpCode,
      metadata,
    );

    return {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresIn: result.expiresIn,
      user: {
        id: result.user.id,
        email: result.user.email,
        firstName: result.user.firstName,
        lastName: result.user.lastName,
        fullName: result.user.fullName,
        role: result.user.role,
        status: result.user.status,
        employeeId: result.user.employeeId,
        department: result.user.department,
        twoFactorEnabled: result.user.twoFactorEnabled,
        lastLoginAt: result.user.lastLoginAt,
      },
    };
  }

  @Public()
  @Post('resend-otp')
  @HttpCode(HttpStatus.OK)
  async resendOtp(
    @Body() resendOtpDto: ResendOtpDto,
    @Request() req: any,
  ): Promise<{ success: boolean; message: string; expiresIn: number }> {
    const metadata = {
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
    };

    const result = await this.authService.resendOtp(
      resendOtpDto.sessionToken,
      metadata,
    );

    return {
      success: true,
      message: result.message,
      expiresIn: result.expiresIn,
    };
  }

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  async register(
    @Body() registerDto: RegisterDto,
    @Request() req: any,
  ): Promise<AuthResponseDto> {
    const metadata = {
      ipAddress: req.ip || req.connection?.remoteAddress,
      userAgent: req.get('User-Agent'),
    };

    const result = await this.authService.register(registerDto, metadata);

    return {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresIn: result.expiresIn,
      user: {
        id: result.user.id,
        email: result.user.email,
        firstName: result.user.firstName,
        lastName: result.user.lastName,
        fullName: result.user.fullName,
        role: result.user.role,
        status: result.user.status,
        employeeId: result.user.employeeId,
        department: result.user.department,
        twoFactorEnabled: result.user.twoFactorEnabled,
        lastLoginAt: result.user.lastLoginAt,
      },
    };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refreshToken(@Body() refreshTokenDto: RefreshTokenDto) {
    return this.authService.refreshToken(refreshTokenDto.refreshToken);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Post('invite')
  async inviteUser(
    @Body() inviteUserDto: InviteUserDto,
    @CurrentUser('id') inviterUserId: string,
  ): Promise<void> {
    return this.authService.inviteUser(inviterUserId, inviteUserDto);
  }

  @Public()
  @Post('accept-invitation')
  async acceptInvitation(
    @Body() acceptInvitationDto: AcceptInvitationDto,
  ): Promise<void> {
    return this.authService.acceptInvitation(acceptInvitationDto);
  }

  @Public()
  @Post('request-password-reset')
  async requestPasswordReset(
    @Body() requestPasswordResetDto: RequestPasswordResetDto,
    @Request() req: any,
  ): Promise<void> {
    const metadata = {
      ipAddress: req.ip || req.connection?.remoteAddress,
      userAgent: req.get('User-Agent'),
    };
    return this.authService.requestPasswordReset(
      requestPasswordResetDto.email,
      metadata,
    );
  }

  @Public()
  @Post('reset-password')
  async resetPassword(
    @Body() resetPasswordDto: ResetPasswordDto,
    @Request() req: any,
  ): Promise<void> {
    const metadata = {
      ipAddress: req.ip || req.connection?.remoteAddress,
      userAgent: req.get('User-Agent'),
    };
    return this.authService.resetPassword(resetPasswordDto, metadata);
  }

  @UseGuards(JwtAuthGuard)
  @Get('profile')
  async getProfile(@CurrentUser() user: AuthenticatedUser) {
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
      lastLoginAt: user.lastLoginAt,
      preferences: user.preferences,
    };
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Request() req: any,
  ): Promise<void> {
    const metadata = {
      ipAddress: req.ip || req.connection?.remoteAddress,
      userAgent: req.get('User-Agent'),
    };

    // Extract the token from the Authorization header
    const authHeader = req.get('Authorization');
    const accessToken = authHeader?.replace('Bearer ', '');

    if (!accessToken) {
      throw new UnauthorizedException('No access token provided');
    }

    return this.authService.logout(user, accessToken, metadata);
  }
}
