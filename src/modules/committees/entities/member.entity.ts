import { Entity, Column, Index, OneToMany } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';
import { CommitteeMembership } from './committee-membership.entity';

@Entity('members')
export class Member extends BaseEntity {
  @Index({ unique: true })
  @Column({ name: 'member_id', length: 50 })
  memberId: string; // e.g. RJF-000001

  @Column({ name: 'name_bn', length: 200 })
  nameBn: string;

  @Column({ name: 'name_en', length: 200 })
  nameEn: string;

  @Column({ name: 'photo_url', type: 'varchar', length: 500, nullable: true })
  photoUrl: string | null;

  @Column({ name: 'banner_image_url', type: 'varchar', length: 500, nullable: true })
  bannerImageUrl: string | null;

  @Column({ name: 'father_name', type: 'varchar', length: 150, nullable: true })
  fatherName: string | null;

  @Column({ name: 'mother_name', type: 'varchar', length: 150, nullable: true })
  motherName: string | null;

  @Column({ name: 'date_of_birth', type: 'date', nullable: true })
  dateOfBirth: Date | null;

  @Column({ name: 'phone_number', length: 50 })
  phoneNumber: string;

  @Column({ type: 'varchar', length: 150, nullable: true })
  email: string | null;

  @Column({ name: 'blood_group', type: 'varchar', length: 10, nullable: true })
  bloodGroup: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  village: string | null;

  @Column({ name: 'union_name', type: 'varchar', length: 150, nullable: true })
  unionName: string | null;

  @Column({ length: 100, default: 'রৌমারী' })
  upazila: string;

  @Column({ length: 100, default: 'কুড়িগ্রাম' })
  district: string;

  @Column({ type: 'text', nullable: true })
  bio: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  occupation: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  education: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  organization: string | null;

  @Column({ name: 'joined_year', type: 'varchar', length: 20, nullable: true })
  joinedYear: string | null;

  @Column({ name: 'past_committees', type: 'text', nullable: true })
  pastCommittees: string | null;

  @Column({ type: 'text', nullable: true })
  contributions: string | null;

  @Column({ type: 'text', nullable: true })
  skills: string | null;

  @Column({ name: 'facebook_url', type: 'varchar', length: 300, nullable: true })
  facebookUrl: string | null;

  @Column({ name: 'emergency_contact', type: 'varchar', length: 50, nullable: true })
  emergencyContact: string | null;

  @Column({ name: 'custom_designation', type: 'varchar', length: 150, nullable: true })
  customDesignation: string | null;

  @Column({ name: 'is_verified', default: true })
  isVerified: boolean;

  @Column({ default: 'ACTIVE' })
  status: string;

  @OneToMany(() => CommitteeMembership, (m) => m.member)
  memberships: CommitteeMembership[];
}
