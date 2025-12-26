import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { TokenBlacklistService } from '../services/token-blacklist.service';
import { UserRole } from '@prisma/client';

export interface JwtPayload {
  sub: string; // User ID
  email: string;
  role: string;
  status: string;
  iat?: number;
  exp?: number;
  jti?: string; // JWT ID for blacklisting
  type: 'access' | 'refresh';
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  role: UserRole;
  status: string;
  employeeId?: string | null;
  department?: string | null;
  twoFactorEnabled: boolean;
  lastLoginAt?: Date;
  preferences?: any;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly configService: ConfigService,
    private readonly prismaService: PrismaService,
    private readonly tokenBlacklistService: TokenBlacklistService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey:
        configService.get<string>('JWT_SECRET') || 'fallback-secret-key',
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    // Only allow access tokens for regular authentication
    if (payload.type !== 'access') {
      throw new UnauthorizedException('Invalid token type');
    }

    // Check if token is blacklisted
    if (payload.jti) {
      const isBlacklisted = await this.tokenBlacklistService.isTokenBlacklisted(
        payload.jti,
      );
      if (isBlacklisted) {
        throw new UnauthorizedException(
          'Token has been revoked. Please log in again.',
        );
      }
    }

    // Find user in database
    const user = await this.prismaService.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        fullName: true,
        role: true,
        status: true,
        employeeId: true,
        department: true,
        twoFactorEnabled: true,
        lastLoginAt: true,
        preferences: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    // Check if user account is active
    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException(
        `Account is ${user.status.toLowerCase()}`,
      );
    }

    // Check if email in token matches current user email (in case it was changed)
    if (user.email !== payload.email) {
      throw new UnauthorizedException('Token email mismatch');
    }

    return {
      ...user,
      lastLoginAt: user.lastLoginAt || undefined,
    };
  }
}
