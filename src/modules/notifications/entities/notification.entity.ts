import { Entity, Column, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';
import { NotificationChannel, NotificationStatus } from '../../../common/constants';

@Entity('notifications')
export class Notification extends BaseEntity {
  @Column({ name: 'recipient_identifier', length: 150 })
  recipientIdentifier: string; // Phone, Email, or 'SUPER_ADMIN'

  @Column({
    type: 'enum',
    enum: NotificationChannel,
  })
  channel: NotificationChannel;

  @Column({ type: 'varchar', length: 200, nullable: true })
  subject: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  title: string | null;

  @Column({ type: 'text' })
  content: string;

  @Index()
  @Column({ type: 'varchar', length: 50, default: 'SYSTEM' })
  category: string; // AUTH, DONATION, APPLICATION, VOLUNTEER, CONTACT, BLOOD, SYSTEM

  @Column({ type: 'varchar', length: 20, default: 'NORMAL' })
  priority: string; // NORMAL, URGENT

  @Index()
  @Column({ name: 'is_read', type: 'boolean', default: false })
  isRead: boolean;

  @Column({ name: 'read_at', type: 'timestamptz', nullable: true })
  readAt: Date | null;

  @Column({ name: 'action_url', type: 'varchar', length: 300, nullable: true })
  actionUrl: string | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, any> | null;

  @Index()
  @Column({
    type: 'enum',
    enum: NotificationStatus,
    default: NotificationStatus.PENDING,
  })
  status: NotificationStatus;

  @Column({ name: 'sent_at', type: 'timestamptz', nullable: true })
  sentAt: Date | null;

  @Column({ name: 'error_message', type: 'text', nullable: true })
  errorMessage: string | null;
}
