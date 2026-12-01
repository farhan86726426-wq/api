import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { HelpApplication } from './entities/help-application.entity';
import { ApplicationDocument } from './entities/application-document.entity';
import { ApplicationStatusHistory } from './entities/application-status-history.entity';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CreateApplicationDto,
  UpdateApplicationStatusDto,
  TrackApplicationDto,
  AddDocumentDto,
} from './dto/application.dto';
import { PaginationQueryDto, createPaginationResult, PaginatedResult } from '../../common/dto/pagination.dto';
import { ApplicationStatus } from '../../common/constants';

@Injectable()
export class ApplicationsService {
  constructor(
    @InjectRepository(HelpApplication)
    private readonly appRepo: Repository<HelpApplication>,
    @InjectRepository(ApplicationDocument)
    private readonly docRepo: Repository<ApplicationDocument>,
    @InjectRepository(ApplicationStatusHistory)
    private readonly historyRepo: Repository<ApplicationStatusHistory>,
    private readonly dataSource: DataSource,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  private async generateReferenceCode(): Promise<string> {
    const year = new Date().getFullYear();
    const count = await this.appRepo.count();
    let seq = count + 1;

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = `RKF-${year}-${seq.toString().padStart(6, '0')}`;
      const existing = await this.appRepo.findOne({ where: { referenceCode: code } });
      if (!existing) {
        return code;
      }
      seq += Math.floor(Math.random() * 9) + 1;
    }

    return `RKF-${year}-${Math.floor(100000 + Math.random() * 900000)}`;
  }

  async create(dto: CreateApplicationDto, applicantUserId?: string): Promise<HelpApplication> {
    const applicantName = dto.applicant?.fullName || (dto as any).fullName;
    const applicantPhone = dto.applicant?.phone || (dto as any).phone;
    if (!applicantName || !applicantPhone) {
      throw new BadRequestException('Applicant name and phone number are required.');
    }

    const applicantEmail = dto.applicant?.email || (dto as any).email || null;
    const district = dto.applicant?.district || (dto as any).district || 'Kurigram';
    const upazila = dto.applicant?.upazila || (dto as any).upazila || (dto as any).unionName || 'Rowmari';
    const address = dto.applicant?.address || (dto as any).address || (dto as any).village || null;
    const privacyAccepted = dto.consent?.privacyAccepted ?? (dto as any).agreeConsent ?? true;
    const contactAllowed = dto.consent?.contactAllowed ?? (dto as any).agreeConsent ?? true;

    let lastError: any = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const referenceCode = await this.generateReferenceCode();

        const application = this.appRepo.create({
          referenceCode,
          applicantUserId: applicantUserId || null,
          applicantName,
          applicantPhone,
          applicantEmail,
          district,
          upazila,
          address,
          category: dto.category,
          requestedAmount: dto.requestedAmount || null,
          description: dto.description,
          privacyAccepted,
          contactAllowed,
          status: ApplicationStatus.PENDING,
        });

        const savedApp = await this.appRepo.save(application);

        // Initial status history entry
        const initialHistory = this.historyRepo.create({
          applicationId: savedApp.id,
          fromStatus: null,
          toStatus: ApplicationStatus.PENDING,
          remarks: 'Application submitted successfully.',
        });
        await this.historyRepo.save(initialHistory);

        const targetRoute = dto.category === 'EDUCATION' ? '/dashboard/education' : '/dashboard/medical';
        void this.notificationsService?.createAdminNotification({
          title: `নতুন সহায়তার আবেদন (${savedApp.referenceCode})`,
          content: `${applicantName} (${applicantPhone}) — ক্যাটাগরি: ${dto.category}। এলাকা: ${upazila}, ${district}।`,
          category: 'APPLICATION',
          priority: 'URGENT',
          recipientIdentifier: applicantPhone,
          actionUrl: targetRoute,
          metadata: { applicationId: savedApp.id, referenceCode: savedApp.referenceCode, category: dto.category },
        });

        return savedApp;
      } catch (err: any) {
        lastError = err;
        if (err?.code === '23505' || err?.message?.includes('duplicate key')) {
          continue;
        }
        throw err;
      }
    }

    throw lastError || new BadRequestException('Could not create assistance application. Please try again.');
  }

  async track(dto: TrackApplicationDto): Promise<any> {
    const app = await this.appRepo.findOne({
      where: {
        referenceCode: dto.referenceCode,
        applicantPhone: dto.phone,
      },
      relations: ['statusHistory'],
    });

    if (!app) {
      throw new NotFoundException('No application found with provided reference code and phone number.');
    }

    return {
      referenceCode: app.referenceCode,
      category: app.category,
      status: app.status,
      applicantName: app.applicantName,
      requestedAmount: app.requestedAmount,
      approvedAmount: app.approvedAmount,
      district: app.district,
      upazila: app.upazila,
      submittedAt: app.createdAt,
      updatedAt: app.updatedAt,
      timeline: app.statusHistory.map((h) => ({
        status: h.toStatus,
        remarks: h.remarks,
        date: h.createdAt,
      })),
    };
  }

  async findAll(
    query: PaginationQueryDto,
    filters?: { status?: ApplicationStatus; category?: string; search?: string },
  ): Promise<PaginatedResult<HelpApplication>> {
    const qb = this.appRepo.createQueryBuilder('app')
      .leftJoinAndSelect('app.assignedTo', 'assignedTo')
      .orderBy('app.createdAt', 'DESC')
      .skip(query.skip)
      .take(query.limit);

    if (filters?.status) {
      qb.andWhere('app.status = :status', { status: filters.status });
    }

    if (filters?.category) {
      qb.andWhere('app.category = :category', { category: filters.category });
    }

    if (filters?.search) {
      qb.andWhere(
        '(app.referenceCode ILIKE :search OR app.applicantName ILIKE :search OR app.applicantPhone ILIKE :search)',
        { search: `%${filters.search}%` },
      );
    }

    const [items, total] = await qb.getManyAndCount();
    return createPaginationResult(items, total, query.page, query.limit);
  }

  async findForUser(
    query: PaginationQueryDto,
    userId: string,
    phone?: string,
  ): Promise<PaginatedResult<HelpApplication>> {
    const qb = this.appRepo.createQueryBuilder('app')
      .leftJoinAndSelect('app.documents', 'documents')
      .leftJoinAndSelect('app.statusHistory', 'statusHistory')
      .orderBy('app.createdAt', 'DESC')
      .skip(query.skip)
      .take(query.limit);

    if (phone) {
      qb.where('(app.applicantUserId = :userId OR app.applicantPhone = :phone)', {
        userId,
        phone,
      });
    } else {
      qb.where('app.applicantUserId = :userId', { userId });
    }

    const [items, total] = await qb.getManyAndCount();
    return createPaginationResult(items, total, query.page, query.limit);
  }

  async findById(id: string): Promise<HelpApplication> {
    const app = await this.appRepo.findOne({
      where: { id },
      relations: ['documents', 'statusHistory', 'statusHistory.changedByUser', 'assignedTo'],
    });
    if (!app) {
      throw new NotFoundException(`Application with ID ${id} not found.`);
    }
    return app;
  }

  async updateStatus(
    id: string,
    dto: UpdateApplicationStatusDto,
    staffUserId: string,
  ): Promise<HelpApplication> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const app = await queryRunner.manager.findOne(HelpApplication, { where: { id } });
      if (!app) {
        throw new NotFoundException(`Application with ID ${id} not found.`);
      }

      const previousStatus = app.status;
      app.status = dto.status;
      if (dto.approvedAmount !== undefined) {
        app.approvedAmount = dto.approvedAmount;
      }

      await queryRunner.manager.save(app);

      // Append status history
      const history = queryRunner.manager.create(ApplicationStatusHistory, {
        applicationId: app.id,
        fromStatus: previousStatus,
        toStatus: dto.status,
        remarks: dto.remarks || `Status transitioned from ${previousStatus} to ${dto.status}`,
        changedByUserId: staffUserId,
      });
      await queryRunner.manager.save(history);

      await queryRunner.commitTransaction();
      return this.findById(id);
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async assignStaff(id: string, staffUserId: string): Promise<HelpApplication> {
    const app = await this.findById(id);
    app.assignedToId = staffUserId;
    return this.appRepo.save(app);
  }

  async addDocument(applicationId: string, dto: AddDocumentDto): Promise<ApplicationDocument> {
    const app = await this.findById(applicationId);
    const doc = this.docRepo.create({
      applicationId: app.id,
      documentType: dto.documentType,
      fileName: dto.fileName,
      fileUrl: dto.fileUrl,
      fileSizeBytes: dto.fileSizeBytes || 0,
      mimeType: dto.mimeType || 'application/octet-stream',
    });
    return this.docRepo.save(doc);
  }
}
