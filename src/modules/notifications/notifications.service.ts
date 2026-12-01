import { Injectable, Logger, NotFoundException, OnModuleInit, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { DataSource, Repository } from 'typeorm';
import { Notification } from './entities/notification.entity';
import { SmsAdapter, EmailAdapter } from './adapters/notification.adapters';
import { NotificationChannel, NotificationStatus } from '../../common/constants';
import { PaginationQueryDto, createPaginationResult } from '../../common/dto/pagination.dto';

export interface CreateAdminNotificationInput {
  title: string;
  content: string;
  category: 'AUTH' | 'DONATION' | 'APPLICATION' | 'VOLUNTEER' | 'CONTACT' | 'BLOOD' | 'SYSTEM';
  priority?: 'NORMAL' | 'URGENT';
  recipientIdentifier?: string;
  actionUrl?: string;
  metadata?: Record<string, any>;
}

@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(Notification)
    private readonly notifRepo: Repository<Notification>,
    private readonly smsAdapter: SmsAdapter,
    private readonly emailAdapter: EmailAdapter,
    private readonly dataSource: DataSource,
    @Optional()
    @InjectQueue('notifications')
    private readonly notificationQueue?: Queue,
  ) {}

  async onModuleInit() {
    try {
      await this.dataSource.query(`
        ALTER TABLE "notifications"
        ADD COLUMN IF NOT EXISTS "title" VARCHAR(255),
        ADD COLUMN IF NOT EXISTS "category" VARCHAR(50) NOT NULL DEFAULT 'SYSTEM',
        ADD COLUMN IF NOT EXISTS "priority" VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
        ADD COLUMN IF NOT EXISTS "is_read" BOOLEAN NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "read_at" TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS "action_url" VARCHAR(300),
        ADD COLUMN IF NOT EXISTS "metadata" JSONB;
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS "idx_notifications_is_read_created"
        ON "notifications" ("is_read", "created_at" DESC);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS "idx_notifications_category"
        ON "notifications" ("category");
      `);
    } catch (err: any) {
      this.logger.warn(`Could not ensure notifications schema columns: ${err.message}`);
    }
  }

  async createAdminNotification(input: CreateAdminNotificationInput): Promise<Notification | null> {
    try {
      const notif = this.notifRepo.create({
        recipientIdentifier: input.recipientIdentifier || 'SUPER_ADMIN',
        channel: NotificationChannel.IN_APP,
        subject: input.title.slice(0, 200),
        title: input.title.slice(0, 255),
        content: input.content,
        category: input.category || 'SYSTEM',
        priority: input.priority || 'NORMAL',
        isRead: false,
        readAt: null,
        actionUrl: input.actionUrl || null,
        metadata: input.metadata || null,
        status: NotificationStatus.SENT,
        sentAt: new Date(),
      });
      return await this.notifRepo.save(notif);
    } catch (err: any) {
      this.logger.warn(`Failed creating admin notification [${input.category}]: ${err.message}`);
      return null;
    }
  }

  async queueSmsNotification(phone: string, message: string): Promise<void> {
    if (this.notificationQueue) {
      await this.notificationQueue.add(
        'send-sms',
        { to: phone, message },
        { attempts: 3, backoff: { type: 'exponential', delay: 2000 } },
      );
      this.logger.log(`Enqueued background SMS job for recipient: ${phone}`);
    } else {
      await this.sendSmsNotification(phone, message);
    }
  }

  async queueEmailNotification(email: string, subject: string, html: string): Promise<void> {
    if (this.notificationQueue) {
      await this.notificationQueue.add(
        'send-email',
        { to: email, subject, html },
        { attempts: 3, backoff: { type: 'exponential', delay: 2000 } },
      );
      this.logger.log(`Enqueued background Email job for recipient: ${email}`);
    } else {
      await this.sendEmailNotification(email, subject, html);
    }
  }

  async sendSmsNotification(phone: string, message: string): Promise<Notification> {
    const notif = this.notifRepo.create({
      recipientIdentifier: phone,
      channel: NotificationChannel.SMS,
      title: 'SMS Notification',
      content: message,
      category: 'SYSTEM',
      priority: 'NORMAL',
      isRead: false,
      status: NotificationStatus.PENDING,
    });
    const saved = await this.notifRepo.save(notif);

    try {
      await this.smsAdapter.sendSms({ to: phone, message });
      saved.status = NotificationStatus.SENT;
      saved.sentAt = new Date();
    } catch (err: any) {
      saved.status = NotificationStatus.FAILED;
      saved.errorMessage = err.message;
      this.logger.error(`Failed sending SMS to ${phone}: ${err.message}`);
    }

    return this.notifRepo.save(saved);
  }

  async sendEmailNotification(email: string, subject: string, html: string): Promise<Notification> {
    const notif = this.notifRepo.create({
      recipientIdentifier: email,
      channel: NotificationChannel.EMAIL,
      subject,
      title: subject,
      content: html,
      category: 'SYSTEM',
      priority: 'NORMAL',
      isRead: false,
      status: NotificationStatus.PENDING,
    });
    const saved = await this.notifRepo.save(notif);

    try {
      await this.emailAdapter.sendEmail({ to: email, subject, html });
      saved.status = NotificationStatus.SENT;
      saved.sentAt = new Date();
    } catch (err: any) {
      saved.status = NotificationStatus.FAILED;
      saved.errorMessage = err.message;
      this.logger.error(`Failed sending email to ${email}: ${err.message}`);
    }

    return this.notifRepo.save(saved);
  }

  async findAll(
    query: PaginationQueryDto & { filter?: string; category?: string },
  ) {
    const qb = this.notifRepo
      .createQueryBuilder('n')
      .orderBy('n.createdAt', 'DESC')
      .skip(query.skip)
      .take(query.limit);

    if (query.filter === 'unread') {
      qb.andWhere('n.isRead = :isRead', { isRead: false });
    } else if (query.filter === 'read') {
      qb.andWhere('n.isRead = :isRead', { isRead: true });
    } else if (query.filter === 'urgent') {
      qb.andWhere('n.priority = :priority', { priority: 'URGENT' });
    }

    if (query.category && query.category !== 'ALL') {
      qb.andWhere('n.category = :category', { category: query.category.toUpperCase() });
    }

    const [[items, total], unreadCount] = await Promise.all([
      qb.getManyAndCount(),
      this.notifRepo.count({ where: { isRead: false } }),
    ]);
    const paginated = createPaginationResult(items, total, query.page, query.limit);

    return {
      ...paginated,
      unreadCount,
    };
  }

  async getUnreadCount(): Promise<{ unreadCount: number }> {
    const unreadCount = await this.notifRepo.count({ where: { isRead: false } });
    return { unreadCount };
  }

  async markAsRead(id: string): Promise<Notification> {
    const notif = await this.notifRepo.findOne({ where: { id } });
    if (!notif) {
      throw new NotFoundException(`Notification with ID ${id} not found.`);
    }
    notif.isRead = true;
    notif.readAt = new Date();
    return this.notifRepo.save(notif);
  }

  async markAsUnread(id: string): Promise<Notification> {
    const notif = await this.notifRepo.findOne({ where: { id } });
    if (!notif) {
      throw new NotFoundException(`Notification with ID ${id} not found.`);
    }
    notif.isRead = false;
    notif.readAt = null;
    return this.notifRepo.save(notif);
  }

  async markAllAsRead(): Promise<{ updatedCount: number }> {
    const res = await this.notifRepo
      .createQueryBuilder()
      .update(Notification)
      .set({ isRead: true, readAt: new Date() })
      .where('is_read = false')
      .execute();

    return { updatedCount: res.affected || 0 };
  }

  async remove(id: string): Promise<{ deleted: boolean }> {
    const notif = await this.notifRepo.findOne({ where: { id } });
    if (!notif) {
      throw new NotFoundException(`Notification with ID ${id} not found.`);
    }
    await this.notifRepo.remove(notif);
    return { deleted: true };
  }
}
