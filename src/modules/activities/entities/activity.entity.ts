import { Entity, Column } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

@Entity('activities')
export class Activity extends BaseEntity {
  @Column({ length: 200 })
  title: string;

  @Column({ type: 'text' })
  summary: string;

  @Column({ type: 'text' })
  content: string;

  @Column({ length: 60, default: 'emergency' })
  category: string;

  @Column({ name: 'tag_bn', type: 'varchar', length: 120, nullable: true })
  tagBn: string | null;

  @Column({ name: 'stat_text', type: 'varchar', length: 150, nullable: true })
  statText: string | null;

  @Column({ name: 'cover_image_url', type: 'varchar', length: 500, nullable: true })
  coverImageUrl: string | null;

  @Column({ name: 'activity_date', type: 'date' })
  activityDate: string;

  @Column({ length: 150 })
  location: string;

  @Column({ name: 'beneficiaries_count', type: 'int', default: 0 })
  beneficiariesCount: number;

  @Column({ name: 'is_published', default: true })
  isPublished: boolean;

  @Column({ name: 'is_featured', default: false })
  isFeatured: boolean;
}
