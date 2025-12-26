import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ParseCuidPipe } from '../common/pipes/parse-cuid.pipe';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { UserRole } from '@prisma/client';
import {
  CreateUserDto,
  UpdateUserDto,
  UpdateUserStatusDto,
  ChangePasswordDto,
  ChangeOwnPasswordDto,
  UserSearchQueryDto,
  UserResponseDto,
  UserDetailResponseDto,
  UserStatsResponseDto,
  UsersListResponseDto,
} from './dto/user.dto';

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  @Throttle({ default: { limit: 10, ttl: 60000 } }) // 10 user creations per minute
  @HttpCode(HttpStatus.CREATED)
  async createUser(
    @Body() createUserDto: CreateUserDto,
    @CurrentUser('id') currentUserId: string,
  ): Promise<UserResponseDto> {
    return this.usersService.createUser(createUserDto, currentUserId);
  }

  @Get()
  @Roles(UserRole.ADMIN)
  async findAll(
    @Query() query: UserSearchQueryDto,
  ): Promise<UsersListResponseDto> {
    const { page, limit, ...filters } = query;
    return this.usersService.findAll(filters, { page, limit });
  }

  @Get('stats')
  @Roles(UserRole.ADMIN)
  async getUserStats(): Promise<UserStatsResponseDto> {
    return this.usersService.getUserStats();
  }

  @Get('profile')
  async getProfile(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<UserDetailResponseDto> {
    return this.usersService.findOne(user.id);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN)
  async findOne(
    @Param('id', ParseCuidPipe) id: string,
  ): Promise<UserDetailResponseDto> {
    return this.usersService.findOne(id);
  }

  @Put(':id')
  @Roles(UserRole.ADMIN)
  async update(
    @Param('id', ParseCuidPipe) id: string,
    @Body() updateUserDto: UpdateUserDto,
    @CurrentUser('id') currentUserId: string,
  ): Promise<UserResponseDto> {
    return this.usersService.update(id, updateUserDto, currentUserId);
  }

  @Put('profile')
  async updateProfile(
    @Body() updateUserDto: UpdateUserDto,
    @CurrentUser('id') currentUserId: string,
  ): Promise<UserResponseDto> {
    // Users can only update limited fields on their own profile
    const allowedFields = {
      firstName: updateUserDto.firstName,
      lastName: updateUserDto.lastName,
      mobile: updateUserDto.mobile,
    };

    // Remove undefined fields
    Object.keys(allowedFields).forEach((key) => {
      if (allowedFields[key] === undefined) {
        delete allowedFields[key];
      }
    });

    return this.usersService.update(
      currentUserId,
      allowedFields,
      currentUserId,
    );
  }

  @Patch(':id/status')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  async updateUserStatus(
    @Param('id', ParseCuidPipe) id: string,
    @Body() updateStatusDto: UpdateUserStatusDto,
    @CurrentUser('id') currentUserId: string,
  ): Promise<UserResponseDto> {
    return this.usersService.updateStatus(
      id,
      updateStatusDto.status,
      currentUserId,
    );
  }

  @Patch(':id/password')
  @Roles(UserRole.ADMIN)
  @Throttle({ default: { limit: 5, ttl: 60000 } }) // 5 attempts per minute
  @HttpCode(HttpStatus.OK)
  async changeUserPassword(
    @Param('id', ParseCuidPipe) id: string,
    @Body() changePasswordDto: ChangePasswordDto,
    @CurrentUser('id') currentUserId: string,
  ): Promise<{ message: string }> {
    return this.usersService.changePassword(
      id,
      changePasswordDto.newPassword,
      currentUserId,
    );
  }

  @Patch('profile/password')
  @Throttle({ default: { limit: 3, ttl: 60000 } }) // 3 attempts per minute for own password
  @HttpCode(HttpStatus.OK)
  async changeOwnPassword(
    @Body() changeOwnPasswordDto: ChangeOwnPasswordDto,
    @CurrentUser('id') currentUserId: string,
  ): Promise<{ message: string }> {
    return this.usersService.changeOwnPassword(
      currentUserId,
      changeOwnPasswordDto.currentPassword,
      changeOwnPasswordDto.newPassword,
    );
  }

  @Post(':id/resend-invitation')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  async resendInvitation(
    @Param('id', ParseCuidPipe) id: string,
    @CurrentUser('id') currentUserId: string,
  ): Promise<{ message: string }> {
    return this.usersService.resendInvitation(id, currentUserId);
  }
}
