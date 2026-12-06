import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import {
  AuditService,
  stripSensitiveFields,
} from '../laboratory/audit/audit.service';
import { User, Role } from '@prisma/client';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import * as bcrypt from 'bcrypt';

// Fields to select when returning user data (excludes passwordHash)
const userSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  clinicId: true,
  departmentId: true,
  positionId: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
};

@Injectable()
export class UsersService {
  constructor(
    private prisma: PrismaService,
    private auditService: AuditService,
  ) {}

  private validateRoleEscalation(
    requestingUserRole: Role,
    targetRole: Role,
  ): void {
    if (
      targetRole === Role.SUPER_ADMIN &&
      requestingUserRole !== Role.SUPER_ADMIN
    ) {
      throw new ForbiddenException(
        'Only SUPER_ADMIN can assign SUPER_ADMIN role',
      );
    }
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email, deletedAt: null } });
  }

  async create(
    dto: CreateUserDto,
    requestingUser: { id: string; role: Role },
    ipAddress?: string,
  ) {
    this.validateRoleEscalation(requestingUser.role, dto.role);

    if (dto.role === Role.KLINIK_PARTNER && !dto.clinicId) {
      throw new ConflictException(
        'clinicId wajib diisi untuk role KLINIK_PARTNER',
      );
    }

    // Check for active (non-deleted) user with same email.
    // DB partial unique index enforces this at schema level too (users_email_active_unique).
    const existing = await this.prisma.user.findFirst({
      where: { email: dto.email, deletedAt: null },
    });
    if (existing) {
      throw new ConflictException('Email already in use');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    const createdUser = await this.prisma.user.create({
      data: {
        email: dto.email,
        name: dto.name,
        passwordHash,
        role: dto.role,
        clinicId: dto.clinicId,
      },
      select: userSelect,
    });

    await this.auditService.log(
      requestingUser.id,
      'CREATE',
      'User',
      createdUser.id,
      null,
      stripSensitiveFields(createdUser),
      ipAddress,
    );

    return createdUser;
  }

  async findAll(
    page: number = 1,
    limit: number = 10,
    search?: string,
    role?: string,
  ) {
    const skip = (page - 1) * limit;

    const where: any = { deletedAt: null };

    if (search) {
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (role) {
      where.role = role;
    }

    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: userSelect,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      data,
      meta: { total, page, limit },
    };
  }

  async findById(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id, deletedAt: null },
      select: userSelect,
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async update(
    id: string,
    dto: UpdateUserDto,
    requestingUser: { id: string; role: Role },
    ipAddress?: string,
  ) {
    const oldUser = await this.findById(id);

    // Validate role escalation only when role is being changed
    if (dto.role) {
      this.validateRoleEscalation(requestingUser.role, dto.role);
    }

    // Check email uniqueness if email is being updated
    if (dto.email) {
      const existing = await this.prisma.user.findFirst({
        where: { email: dto.email, id: { not: id }, deletedAt: null },
      });
      if (existing) {
        throw new ConflictException('Email already in use');
      }
    }

    const finalRole = dto.role || oldUser.role;
    const finalClinicId =
      dto.clinicId !== undefined ? dto.clinicId : oldUser.clinicId;

    if (finalRole === Role.KLINIK_PARTNER && !finalClinicId) {
      throw new ConflictException(
        'clinicId wajib diisi untuk role KLINIK_PARTNER',
      );
    }

    const data: any = {};
    if (dto.email) data.email = dto.email;
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.role) data.role = dto.role;
    if (dto.password) {
      data.passwordHash = await bcrypt.hash(dto.password, 12);
    }
    if (dto.clinicId !== undefined) data.clinicId = dto.clinicId;
    if (dto.departmentId !== undefined) data.departmentId = dto.departmentId;
    if (dto.positionId !== undefined) data.positionId = dto.positionId;

    const updatedUser = await this.prisma.user.update({
      where: { id },
      data,
      select: userSelect,
    });

    await this.auditService.log(
      requestingUser.id,
      'UPDATE',
      'User',
      id,
      stripSensitiveFields(oldUser),
      stripSensitiveFields(updatedUser),
      ipAddress,
    );

    return updatedUser;
  }

  async softDelete(id: string, requestingUserId: string, ipAddress?: string) {
    // 1. Self-delete check
    if (id === requestingUserId) {
      throw new ForbiddenException('Cannot delete own account');
    }

    const targetUser = await this.findById(id);

    // 2. Last SUPER_ADMIN check
    if (targetUser.role === Role.SUPER_ADMIN) {
      const activeSuperAdminCount = await this.prisma.user.count({
        where: { role: Role.SUPER_ADMIN, deletedAt: null, id: { not: id } },
      });
      if (activeSuperAdminCount === 0) {
        throw new ConflictException('Cannot delete last super admin');
      }
    }

    // 3. Proceed with soft-delete
    const deletedUser = await this.prisma.user.update({
      where: { id },
      data: { deletedAt: new Date() },
      select: userSelect,
    });

    await this.auditService.log(
      requestingUserId,
      'DELETE',
      'User',
      id,
      stripSensitiveFields(targetUser),
      null,
      ipAddress,
    );

    return deletedUser;
  }

  async getRolesMatrix() {
    const [permissions, rolePermissions] = await Promise.all([
      this.prisma.permission.findMany({
        where: { isActive: true },
        orderBy: [{ resource: 'asc' }, { code: 'asc' }],
      }),
      this.prisma.rolePermission.findMany(),
    ]);

    const roles = Object.values(Role);
    const matrix: Record<string, Record<string, boolean>> = {};

    for (const r of roles) {
      matrix[r] = {};
      for (const p of permissions) {
        matrix[r][p.id] = r === Role.SUPER_ADMIN;
      }
    }

    for (const rp of rolePermissions) {
      if (matrix[rp.role]) {
        matrix[rp.role][rp.permissionId] = rp.isGranted;
      }
    }

    return {
      roles,
      permissions,
      matrix,
    };
  }

  async updateRolePermission(
    dto: { role: Role; permissionId: string; isGranted: boolean },
    requestingUserId: string,
    ipAddress?: string,
  ) {
    if (dto.role === Role.SUPER_ADMIN) {
      throw new ForbiddenException(
        'SUPER_ADMIN selalu memiliki seluruh hak akses dan tidak dapat diubah.',
      );
    }

    const updated = await this.prisma.rolePermission.upsert({
      where: {
        role_permissionId: {
          role: dto.role,
          permissionId: dto.permissionId,
        },
      },
      update: { isGranted: dto.isGranted },
      create: {
        role: dto.role,
        permissionId: dto.permissionId,
        isGranted: dto.isGranted,
      },
    });

    await this.auditService.log(
      requestingUserId,
      'ROLE_PERMISSION_UPDATE',
      'RolePermission',
      updated.id,
      null,
      { role: dto.role, permissionId: dto.permissionId, isGranted: dto.isGranted },
      ipAddress,
    );

    return updated;
  }
}
