import { Injectable, NotFoundException, BadRequestException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Committee } from './entities/committee.entity';
import { Designation } from './entities/designation.entity';
import { Member } from './entities/member.entity';
import { CommitteeMembership } from './entities/committee-membership.entity';
import { RedisService } from '../redis/redis.service';
import {
  CreateCommitteeDto,
  CreateDesignationDto,
  CreateMemberDto,
  AssignMembershipDto,
} from './dto/committee.dto';

@Injectable()
export class CommitteesService {
  constructor(
    @InjectRepository(Committee)
    private readonly committeeRepo: Repository<Committee>,
    @InjectRepository(Designation)
    private readonly designationRepo: Repository<Designation>,
    @InjectRepository(Member)
    private readonly memberRepo: Repository<Member>,
    @InjectRepository(CommitteeMembership)
    private readonly membershipRepo: Repository<CommitteeMembership>,
    private readonly dataSource: DataSource,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  private invalidateCache() {
    void this.redisService?.delByPrefix('cache:committees:');
  }

  // 1. Committees
  async getCommittees(status = 'PUBLISHED') {
    const compute = () =>
      this.committeeRepo.find({
        where: status === 'ALL' ? {} : { status },
        order: { displayOrder: 'ASC', createdAt: 'DESC' },
        relations: ['memberships', 'memberships.member', 'memberships.designation'],
      });
    if (this.redisService && status === 'PUBLISHED') {
      return this.redisService.getOrSetJson('cache:committees:published', 30, compute);
    }
    return compute();
  }

  async getCommitteeById(id: string) {
    const committee = await this.committeeRepo.findOne({
      where: { id },
      relations: ['memberships', 'memberships.member', 'memberships.designation'],
    });
    if (!committee) throw new NotFoundException('Committee not found');
    return committee;
  }

  async createCommittee(dto: CreateCommitteeDto) {
    const committee = this.committeeRepo.create(dto);
    const saved = await this.committeeRepo.save(committee);
    this.invalidateCache();
    return saved;
  }

  async updateCommittee(id: string, dto: Partial<CreateCommitteeDto>) {
    const committee = await this.getCommitteeById(id);
    Object.assign(committee, dto);
    const saved = await this.committeeRepo.save(committee);
    this.invalidateCache();
    return saved;
  }

  async deleteCommittee(id: string) {
    await this.committeeRepo.delete(id);
    this.invalidateCache();
    return { success: true };
  }

  // 2. Designations
  async getDesignations() {
    const compute = () =>
      this.designationRepo.find({
        order: { priority: 'ASC', createdAt: 'ASC' },
      });
    if (this.redisService) {
      return this.redisService.getOrSetJson('cache:committees:designations', 30, compute);
    }
    return compute();
  }

  async createDesignation(dto: CreateDesignationDto) {
    const baseSlug = (dto.slug || dto.titleEn || dto.titleBn)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || `desig-${Date.now().toString().slice(-4)}`;

    let slug = baseSlug;
    let counter = 1;
    while (await this.designationRepo.findOne({ where: { slug } })) {
      slug = `${baseSlug}-${counter++}`;
    }

    const entity = this.designationRepo.create({
      ...dto,
      slug,
      priority: dto.priority !== undefined ? Number(dto.priority) : 100,
      isActive: dto.isActive !== undefined ? dto.isActive : true,
    });
    const saved = await this.designationRepo.save(entity);
    this.invalidateCache();
    return saved;
  }

  async updateDesignation(id: string, dto: Partial<CreateDesignationDto>) {
    const item = await this.designationRepo.findOne({ where: { id } });
    if (!item) throw new NotFoundException('Designation not found');

    if (dto.titleBn !== undefined) item.titleBn = dto.titleBn;
    if (dto.titleEn !== undefined) item.titleEn = dto.titleEn;
    if (dto.description !== undefined) item.description = dto.description || null;
    if (dto.priority !== undefined) item.priority = Number(dto.priority);
    if (dto.isActive !== undefined) item.isActive = dto.isActive;

    if (dto.slug && dto.slug !== item.slug) {
      const existing = await this.designationRepo.findOne({ where: { slug: dto.slug } });
      if (existing && existing.id !== id) {
        throw new BadRequestException(`Slug '${dto.slug}' already exists.`);
      }
      item.slug = dto.slug;
    }

    const saved = await this.designationRepo.save(item);
    this.invalidateCache();
    return saved;
  }

  async deleteDesignation(id: string) {
    const item = await this.designationRepo.findOne({ where: { id } });
    if (!item) throw new NotFoundException('Designation not found');

    // Remove any memberships assigned to this designation
    await this.membershipRepo.delete({ designationId: id });
    await this.designationRepo.remove(item);
    this.invalidateCache();
    return { success: true };
  }

  private async resolveOrCreateDesignation(
    manager: any,
    designationId?: string | null,
    customDesignation?: string | null,
  ): Promise<string | null> {
    const trimmedCustom = customDesignation?.trim();
    if (trimmedCustom) {
      const existing = await manager
        .createQueryBuilder(Designation, 'd')
        .where('LOWER(d.titleBn) = :t OR LOWER(d.titleEn) = :t', { t: trimmedCustom.toLowerCase() })
        .getOne();
      if (existing) return existing.id;

      const maxRes = await manager
        .createQueryBuilder(Designation, 'd')
        .select('MAX(d.priority)', 'max')
        .getRawOne();
      const nextPriority = (Number(maxRes?.max) || 0) + 1;
      const slugBase = trimmedCustom
        .toLowerCase()
        .replace(/[^a-z0-9\u0980-\u09FF]+/g, '-')
        .replace(/^-|-$/g, '') || 'designation';
      const created = manager.create(Designation, {
        titleBn: trimmedCustom,
        titleEn: trimmedCustom,
        slug: `${slugBase}-${Date.now().toString().slice(-4)}`,
        priority: nextPriority,
        isActive: true,
      });
      const saved = await manager.save(created);
      return saved.id;
    }
    return designationId && designationId.trim() !== '' ? designationId.trim() : null;
  }

  // 3. Concurrency-Safe Member ID Generation & Member Creation
  async createMember(dto: CreateMemberDto) {
    return this.dataSource.transaction(async (manager) => {
      // Ensure sequence exists if not already
      await manager.query("CREATE SEQUENCE IF NOT EXISTS rjf_member_id_seq START WITH 1 INCREMENT BY 1;");
      const seqRes = await manager.query("SELECT nextval('rjf_member_id_seq') as seq;");
      const num = seqRes[0]?.seq || Date.now().toString().slice(-6);
      const memberId = `RJF-${String(num).padStart(6, '0')}`;

      const committeeId = dto.committeeId && dto.committeeId.trim() !== '' ? dto.committeeId : null;
      const resolvedDesignationId = await this.resolveOrCreateDesignation(
        manager,
        dto.designationId,
        dto.customDesignation,
      );

      const { committeeId: _, designationId: __, ...memberData } = dto;
      const member = manager.create(Member, {
        ...memberData,
        memberId,
        status: dto.status || 'ACTIVE',
      });
      const savedMember = await manager.save(member);

      // If initial committee & designation specified, verify and create membership
      if (committeeId && resolvedDesignationId) {
        const comm = await manager.findOne(Committee, { where: { id: committeeId } });
        const desig = await manager.findOne(Designation, { where: { id: resolvedDesignationId } });
        if (comm && desig) {
          const membership = manager.create(CommitteeMembership, {
            memberId: savedMember.id,
            committeeId,
            designationId: resolvedDesignationId,
            status: 'ACTIVE',
          });
          await manager.save(membership);
        }
      }

      return savedMember;
    }).then((savedMember) => {
      this.invalidateCache();
      return savedMember;
    });
  }

  async getMembers(search?: string, limit = 100, page = 1) {
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const safePage = Math.max(Number(page) || 1, 1);

    const qb = this.memberRepo
      .createQueryBuilder('m')
      .leftJoinAndSelect('m.memberships', 'mem')
      .leftJoinAndSelect('mem.committee', 'c')
      .leftJoinAndSelect('mem.designation', 'd');

    if (search && search.trim()) {
      qb.where(
        '(LOWER(m.nameBn) LIKE :s OR LOWER(m.nameEn) LIKE :s OR LOWER(m.memberId) LIKE :s OR m.phoneNumber LIKE :s)',
        { s: `%${search.trim().toLowerCase()}%` },
      );
    }
    qb.orderBy('m.createdAt', 'DESC')
      .skip((safePage - 1) * safeLimit)
      .take(safeLimit);

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page: safePage, limit: safeLimit };
  }

  async getMemberById(id: string) {
    const qb = this.memberRepo
      .createQueryBuilder('m')
      .leftJoinAndSelect('m.memberships', 'mem')
      .leftJoinAndSelect('mem.committee', 'c')
      .leftJoinAndSelect('mem.designation', 'd')
      .where('m.id = :id OR UPPER(m.memberId) = :memberId', {
        id,
        memberId: id.trim().toUpperCase(),
      });

    const member = await qb.getOne();
    if (!member) {
      throw new NotFoundException(`সদস্য রেকর্ড পাওয়া যায়নি।`);
    }
    return member;
  }

  async updateMember(id: string, dto: Partial<CreateMemberDto>) {
    const member = await this.memberRepo.findOne({ where: { id } });
    if (!member) throw new NotFoundException('Member not found');

    const { committeeId, designationId, ...memberData } = dto;
    Object.assign(member, memberData);
    const saved = await this.memberRepo.save(member);

    const resolvedDesignationId = await this.resolveOrCreateDesignation(
      this.dataSource.manager,
      designationId,
      dto.customDesignation,
    );

    if (committeeId && resolvedDesignationId) {
      await this.assignMembership({
        memberId: saved.id,
        committeeId,
        designationId: resolvedDesignationId,
        status: 'ACTIVE',
      });
    }

    this.invalidateCache();
    return this.getMemberById(saved.id);
  }

  async deleteMember(id: string) {
    const member = await this.memberRepo.findOne({ where: { id } });
    if (!member) throw new NotFoundException('Member not found');

    await this.membershipRepo.delete({ memberId: id });
    await this.memberRepo.remove(member);
    this.invalidateCache();
    return { success: true };
  }

  // 4. Public Verification by RJF Member ID
  async verifyMemberById(memberId: string) {
    const normalized = memberId.trim().toUpperCase();
    const member = await this.memberRepo
      .createQueryBuilder('m')
      .leftJoinAndSelect('m.memberships', 'mem')
      .leftJoinAndSelect('mem.committee', 'c')
      .leftJoinAndSelect('mem.designation', 'd')
      .where('UPPER(m.memberId) = :id', { id: normalized })
      .getOne();

    if (!member) {
      throw new NotFoundException(`RJF আইডি '${normalized}' দিয়ে কোনো অনুমোদিত সদস্য রেকর্ড পাওয়া যায়নি।`);
    }

    // Sanitize response for public display
    return {
      memberId: member.memberId,
      nameBn: member.nameBn,
      nameEn: member.nameEn,
      photoUrl: member.photoUrl,
      bannerImageUrl: member.bannerImageUrl,
      phoneNumber: member.phoneNumber,
      email: member.email,
      village: member.village,
      unionName: member.unionName,
      upazila: member.upazila,
      district: member.district,
      occupation: member.occupation,
      education: member.education,
      organization: member.organization,
      joinedYear: member.joinedYear,
      pastCommittees: member.pastCommittees,
      contributions: member.contributions,
      skills: member.skills,
      facebookUrl: member.facebookUrl,
      customDesignation: member.customDesignation,
      isVerified: member.isVerified !== false,
      bio: member.bio,
      status: member.status,
      committees: member.memberships.map((mem) => ({
        committeeName: mem.committee?.name,
        committeeYear: mem.committee?.year,
        committeeType: mem.committee?.type,
        designationBn: mem.designation?.titleBn,
        designationEn: mem.designation?.titleEn,
        status: mem.status,
      })),
    };
  }

  // 5. Membership assignment
  async assignMembership(dto: AssignMembershipDto) {
    const existing = await this.membershipRepo.findOne({
      where: { memberId: dto.memberId, committeeId: dto.committeeId },
    });
    if (existing) {
      existing.designationId = dto.designationId;
      if (dto.status) existing.status = dto.status;
      const saved = await this.membershipRepo.save(existing);
      this.invalidateCache();
      return saved;
    }
    const membership = this.membershipRepo.create(dto);
    const saved = await this.membershipRepo.save(membership);
    this.invalidateCache();
    return saved;
  }

  async removeMembership(membershipId: string) {
    await this.membershipRepo.delete(membershipId);
    this.invalidateCache();
    return { success: true };
  }
}
