import { Injectable, UnauthorizedException, Inject } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-local';
import { AuthService } from '../auth.service';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';
import { AuthenticatedUser } from './jwt.strategy';

@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly authService: AuthService,
    @Inject(WINSTON_MODULE_PROVIDER) private readonly logger: Logger,
  ) {
    super({
      usernameField: 'email',
      passwordField: 'password',
      passReqToCallback: true,
    });
  }

  async validate(
    request: any,
    email: string,
    password: string,
  ): Promise<AuthenticatedUser> {
    const ipAddress = request.ip;
    const userAgent = request.get('User-Agent');

    this.logger.info('Login attempt', {
      email,
      ipAddress,
      userAgent,
    });

    try {
      const user = await this.authService.validateUser(email, password, {
        ipAddress,
        userAgent,
      });

      if (!user) {
        this.logger.warn('Failed login attempt', {
          email,
          ipAddress,
          userAgent,
          reason: 'Invalid credentials',
        });
        throw new UnauthorizedException('Invalid email or password');
      }

      this.logger.info('Successful login', {
        userId: user.id,
        email: user.email,
        role: user.role,
        ipAddress,
        userAgent,
      });

      return user;
    } catch (error) {
      this.logger.error('Login validation error', {
        email,
        ipAddress,
        userAgent,
        error: error.message,
      });
      throw error;
    }
  }
}
