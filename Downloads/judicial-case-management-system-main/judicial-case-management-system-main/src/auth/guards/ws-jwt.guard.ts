import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { JwtStrategy, JwtPayload } from '../strategies/jwt.strategy';

@Injectable()
export class WsJwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly jwtStrategy: JwtStrategy,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const client: any = context.switchToWs().getClient();

    const authHeader: string | undefined =
      client?.handshake?.headers?.authorization;
    const tokenFromHeader =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length)
        : undefined;

    const tokenFromQuery = client?.handshake?.query?.token as
      | string
      | undefined;
    const tokenFromAuth = client?.handshake?.auth?.token as string | undefined;

    const token = tokenFromHeader || tokenFromAuth || tokenFromQuery;
    if (!token) {
      throw new UnauthorizedException('Missing Authorization token');
    }

    let payload: any;
    try {
      payload = this.jwtService.verify(token, {
        secret:
          this.configService.get<string>('JWT_SECRET') || 'fallback-secret-key',
      });
    } catch {
      throw new UnauthorizedException('Invalid token');
    }

    if (!payload || (payload as JwtPayload).type !== 'access') {
      throw new UnauthorizedException('Invalid token type');
    }

    // Reuse JwtStrategy validation (checks blacklist, status, etc.)
    const user = await this.jwtStrategy.validate(payload as JwtPayload);
    client.data = client.data || {};
    client.data.user = user;
    return true;
  }
}
