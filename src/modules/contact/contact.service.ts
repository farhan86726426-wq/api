import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ContactMessage } from './entities/contact-message.entity';
import { CreateContactMessageDto } from './dto/contact-message.dto';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class ContactService {
  constructor(
    @InjectRepository(ContactMessage) private readonly messages: Repository<ContactMessage>,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  async create(dto: CreateContactMessageDto): Promise<{ id: string; createdAt: Date }> {
    const saved = await this.messages.save(this.messages.create({
      name: dto.name.trim(),
      contactInfo: dto.contactInfo.trim(),
      message: dto.message.trim(),
    }));

    const preview = dto.message.trim().slice(0, 110);
    void this.notificationsService?.createAdminNotification({
      title: `নতুন যোগাযোগের বার্তা: ${dto.name.trim()}`,
      content: `${dto.name.trim()} (${dto.contactInfo.trim()}) একটি বার্তা পাঠিয়েছেন: "${preview}${dto.message.trim().length > 110 ? '...' : ''}"`,
      category: 'CONTACT',
      priority: 'NORMAL',
      recipientIdentifier: dto.contactInfo.trim(),
      actionUrl: `/dashboard/messages/${saved.id}`,
      metadata: { messageId: saved.id },
    });

    return { id: saved.id, createdAt: saved.createdAt };
  }
}
