import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Inject,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { EmailService } from '../common/services/email.service';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { UserRole, UserStatus, Prisma } from '@prisma/client';

export interface CreateUserData {
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  department?: string;
  designation?: string;
  employeeId?: string;
  mobile?: string;
}

export interface UpdateUserData {
  firstName?: string;
  lastName?: string;
  department?: string;
  designation?: string;
  employeeId?: string;
  mobile?: string;
  status?: UserStatus;
  role?: UserRole;
}

export interface UserSearchFilters {
  role?: UserRole;
  status?: UserStatus;
  department?: string;
  search?: string; // Search by name or email
}

export interface PaginationOptions {
  page?: number;
  limit?: number;
}

@Injectable()
export class UsersService {
  private readonly SALT_ROUNDS = 12;

  constructor(
    private readonly prismaService: PrismaService,
    private readonly emailService: EmailService,
    @Inject(WINSTON_MODULE_PROVIDER) private readonly logger: Logger,
  ) {}

  async createUser(userData: CreateUserData, createdById: string) {
    try {
      // Check if user already exists
      const existingUser = await this.prismaService.user.findUnique({
        where: { email: userData.email },
      });

      if (existingUser) {
        throw new ConflictException('User with this email already exists');
      }

      // Check if employeeId is already taken (if provided)
      if (userData.employeeId) {
        const existingEmployee = await this.prismaService.user.findUnique({
          where: { employeeId: userData.employeeId },
        });

        if (existingEmployee) {
          throw new ConflictException('Employee ID is already taken');
        }
      }

      // Check if mobile is already taken (if provided)
      if (userData.mobile) {
        const existingMobile = await this.prismaService.user.findUnique({
          where: { mobile: userData.mobile },
        });

        if (existingMobile) {
          throw new ConflictException('Mobile number is already registered');
        }
      }

      // Generate invitation token
      const invitationToken = crypto.randomBytes(32).toString('hex');

      // Get inviter details
      const inviter = await this.prismaService.user.findUnique({
        where: { id: createdById },
        select: { fullName: true, email: true },
      });

      if (!inviter) {
        throw new NotFoundException('Creator user not found');
      }

      // Create user with pending verification status and invitation token
      const newUser = await this.prismaService.user.create({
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
          mobile: userData.mobile,
          password: '', // Will be set when user accepts invitation
          invitedBy: createdById,
          invitedAt: new Date(),
          invitationToken,
          createdBy: createdById,
        },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          fullName: true,
          role: true,
          status: true,
          department: true,
          designation: true,
          employeeId: true,
          mobile: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      // Send invitation email
      const emailResult = await this.emailService.sendInvitationEmail(
        userData.email,
        userData.firstName,
        inviter.fullName,
        invitationToken,
        userData.role,
      );

      if (!emailResult.success) {
        // Rollback user creation if email fails
        await this.prismaService.user.delete({ where: { id: newUser.id } });
        throw new BadRequestException(
          `Failed to send invitation email: ${emailResult.error}`,
        );
      }

      this.logger.info('User created and invitation sent successfully', {
        userId: newUser.id,
        email: userData.email,
        role: userData.role,
        createdBy: createdById,
        messageId: emailResult.messageId,
      });

      return newUser;
    } catch (error) {
      this.logger.error('User creation error', {
        email: userData.email,
        error: error.message,
        createdBy: createdById,
      });
      throw error;
    }
  }

  async findAll(
    filters: UserSearchFilters = {},
    pagination: PaginationOptions = {},
  ) {
    const { page = 1, limit = 20 } = pagination;
    const skip = (page - 1) * limit;

    // Build where conditions
    const where: Prisma.UserWhereInput = {};

    if (filters.role) {
      where.role = filters.role;
    }

    if (filters.status) {
      where.status = filters.status;
    }

    if (filters.department) {
      where.department = {
        contains: filters.department,
      };
    }

    if (filters.search) {
      where.OR = [
        {
          firstName: {
            contains: filters.search,
          },
        },
        {
          lastName: {
            contains: filters.search,
          },
        },
        {
          fullName: {
            contains: filters.search,
          },
        },
        {
          email: {
            contains: filters.search,
          },
        },
        {
          employeeId: {
            contains: filters.search,
          },
        },
      ];
    }

    try {
      const [users, total] = await Promise.all([
        this.prismaService.user.findMany({
          where,
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            fullName: true,
            role: true,
            status: true,
            department: true,
            designation: true,
            employeeId: true,
            mobile: true,
            lastLoginAt: true,
            createdAt: true,
            updatedAt: true,
          },
          orderBy: [
            { status: 'asc' }, // Active users first
            { createdAt: 'desc' },
          ],
          skip,
          take: limit,
        }),
        this.prismaService.user.count({ where }),
      ]);

      return {
        users,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    } catch (error) {
      this.logger.error('Error fetching users', {
        filters,
        pagination,
        error: error.message,
      });
      throw error;
    }
  }

  async findOne(id: string) {
    try {
      const user = await this.prismaService.user.findUnique({
        where: { id },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          fullName: true,
          title: true,
          role: true,
          status: true,
          department: true,
          designation: true,
          employeeId: true,
          mobile: true,
          twoFactorEnabled: true,
          lastLoginAt: true,
          lastLoginIp: true,
          profileImage: true,
          preferences: true,
          notificationSettings: true,
          invitedBy: true,
          invitedAt: true,
          invitationAcceptedAt: true,
          createdAt: true,
          updatedAt: true,
          createdBy: true,
          updatedBy: true,
        },
      });

      if (!user) {
        throw new NotFoundException('User not found');
      }

      return user;
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      this.logger.error('Error fetching user', {
        userId: id,
        error: error.message,
      });
      throw error;
    }
  }

  async update(id: string, updateData: UpdateUserData, updatedById: string) {
    try {
      // Verify user exists
      const existingUser = await this.prismaService.user.findUnique({
        where: { id },
      });

      if (!existingUser) {
        throw new NotFoundException('User not found');
      }

      // Check for conflicts only if values are being changed
      if (
        updateData.employeeId &&
        updateData.employeeId !== existingUser.employeeId
      ) {
        const existingEmployee = await this.prismaService.user.findUnique({
          where: { employeeId: updateData.employeeId },
        });

        if (existingEmployee && existingEmployee.id !== id) {
          throw new ConflictException('Employee ID is already taken');
        }
      }

      if (updateData.mobile && updateData.mobile !== existingUser.mobile) {
        const existingMobile = await this.prismaService.user.findUnique({
          where: { mobile: updateData.mobile },
        });

        if (existingMobile && existingMobile.id !== id) {
          throw new ConflictException('Mobile number is already registered');
        }
      }

      // Build update data
      const dataToUpdate: Prisma.UserUpdateInput = {
        ...updateData,
        updatedBy: updatedById,
      };

      // Update fullName if first or last name changed
      if (updateData.firstName || updateData.lastName) {
        const firstName = updateData.firstName || existingUser.firstName;
        const lastName = updateData.lastName || existingUser.lastName;
        dataToUpdate.fullName = `${firstName} ${lastName}`;
      }

      const updatedUser = await this.prismaService.user.update({
        where: { id },
        data: dataToUpdate,
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          fullName: true,
          role: true,
          status: true,
          department: true,
          designation: true,
          employeeId: true,
          mobile: true,
          lastLoginAt: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      this.logger.info('User updated successfully', {
        userId: id,
        updatedFields: Object.keys(updateData),
        updatedBy: updatedById,
      });

      return updatedUser;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof ConflictException
      ) {
        throw error;
      }
      this.logger.error('User update error', {
        userId: id,
        error: error.message,
        updatedBy: updatedById,
      });
      throw error;
    }
  }

  async updateStatus(id: string, status: UserStatus, updatedById: string) {
    try {
      const user = await this.prismaService.user.findUnique({
        where: { id },
        select: { id: true, status: true, email: true },
      });

      if (!user) {
        throw new NotFoundException('User not found');
      }

      if (user.status === status) {
        throw new BadRequestException(
          `User is already ${status.toLowerCase()}`,
        );
      }

      const updatedUser = await this.prismaService.user.update({
        where: { id },
        data: {
          status,
          updatedBy: updatedById,
        },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          fullName: true,
          role: true,
          status: true,
          department: true,
          designation: true,
          employeeId: true,
          mobile: true,
          lastLoginAt: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      this.logger.info('User status updated', {
        userId: id,
        oldStatus: user.status,
        newStatus: status,
        updatedBy: updatedById,
      });

      return updatedUser;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      this.logger.error('User status update error', {
        userId: id,
        status,
        error: error.message,
        updatedBy: updatedById,
      });
      throw error;
    }
  }

  async changePassword(id: string, newPassword: string, updatedById: string) {
    try {
      const user = await this.prismaService.user.findUnique({
        where: { id },
        select: { id: true, email: true },
      });

      if (!user) {
        throw new NotFoundException('User not found');
      }

      const hashedPassword = await bcrypt.hash(newPassword, this.SALT_ROUNDS);

      await this.prismaService.user.update({
        where: { id },
        data: {
          password: hashedPassword,
          passwordChangedAt: new Date(),
          updatedBy: updatedById,
        },
      });

      this.logger.info('User password changed by admin', {
        userId: id,
        email: user.email,
        updatedBy: updatedById,
      });

      return { message: 'Password updated successfully' };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      this.logger.error('Password change error', {
        userId: id,
        error: error.message,
        updatedBy: updatedById,
      });
      throw error;
    }
  }

  async changeOwnPassword(
    id: string,
    currentPassword: string,
    newPassword: string,
  ) {
    try {
      const user = await this.prismaService.user.findUnique({
        where: { id },
        select: { id: true, email: true, password: true },
      });

      if (!user) {
        throw new NotFoundException('User not found');
      }

      // Verify current password
      const isCurrentPasswordValid = await bcrypt.compare(
        currentPassword,
        user.password,
      );
      if (!isCurrentPasswordValid) {
        throw new BadRequestException('Current password is incorrect');
      }

      // Check if new password is different from current password
      const isSamePassword = await bcrypt.compare(newPassword, user.password);
      if (isSamePassword) {
        throw new BadRequestException(
          'New password must be different from current password',
        );
      }

      const hashedNewPassword = await bcrypt.hash(
        newPassword,
        this.SALT_ROUNDS,
      );

      await this.prismaService.user.update({
        where: { id },
        data: {
          password: hashedNewPassword,
          passwordChangedAt: new Date(),
          updatedBy: id, // User is updating their own password
        },
      });

      this.logger.info('User changed own password', {
        userId: id,
        email: user.email,
      });

      return { message: 'Password updated successfully' };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      this.logger.error('Own password change error', {
        userId: id,
        error: error.message,
      });
      throw error;
    }
  }

  async getUserStats() {
    try {
      const [
        totalUsers,
        activeUsers,
        pendingUsers,
        inactiveUsers,
        suspendedUsers,
        roleStats,
      ] = await Promise.all([
        this.prismaService.user.count(),
        this.prismaService.user.count({ where: { status: UserStatus.ACTIVE } }),
        this.prismaService.user.count({
          where: { status: UserStatus.PENDING_VERIFICATION },
        }),
        this.prismaService.user.count({
          where: { status: UserStatus.INACTIVE },
        }),
        this.prismaService.user.count({
          where: { status: UserStatus.SUSPENDED },
        }),
        this.prismaService.user.groupBy({
          by: ['role'],
          _count: {
            role: true,
          },
        }),
      ]);

      const roleDistribution = roleStats.reduce(
        (acc, stat) => {
          acc[stat.role] = stat._count.role;
          return acc;
        },
        {} as Record<UserRole, number>,
      );

      return {
        totalUsers,
        statusDistribution: {
          active: activeUsers,
          pending: pendingUsers,
          inactive: inactiveUsers,
          suspended: suspendedUsers,
        },
        roleDistribution,
      };
    } catch (error) {
      this.logger.error('Error fetching user stats', {
        error: error.message,
      });
      throw error;
    }
  }

  async resendInvitation(userId: string, resendById: string) {
    try {
      // Find user and verify they're in pending status
      const user = await this.prismaService.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          firstName: true,
          role: true,
          status: true,
          invitationToken: true,
        },
      });

      if (!user) {
        throw new NotFoundException('User not found');
      }

      if (user.status !== UserStatus.PENDING_VERIFICATION) {
        throw new BadRequestException(
          'User invitation has already been accepted',
        );
      }

      if (!user.invitationToken) {
        throw new BadRequestException(
          'No active invitation found for this user',
        );
      }

      // Get resender details
      const resender = await this.prismaService.user.findUnique({
        where: { id: resendById },
        select: { fullName: true, email: true },
      });

      if (!resender) {
        throw new NotFoundException('Resender user not found');
      }

      // Send invitation email
      const emailResult = await this.emailService.sendInvitationEmail(
        user.email,
        user.firstName,
        resender.fullName,
        user.invitationToken,
        user.role,
      );

      if (!emailResult.success) {
        throw new BadRequestException(
          `Failed to resend invitation email: ${emailResult.error}`,
        );
      }

      this.logger.info('Invitation resent successfully', {
        userId: user.id,
        email: user.email,
        resendBy: resendById,
        messageId: emailResult.messageId,
      });

      return { message: `Invitation resent successfully to ${user.email}` };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      this.logger.error('Resend invitation error', {
        userId,
        error: error.message,
        resendBy: resendById,
      });
      throw error;
    }
  }
}
