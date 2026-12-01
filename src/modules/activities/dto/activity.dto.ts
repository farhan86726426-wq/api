import { IsString, IsNotEmpty, IsOptional, IsInt, Min, IsBoolean, IsDateString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateActivityDto {
  @ApiProperty({ example: 'Free Medical Consultation Day' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({ example: 'Provided free consultation and essential medicines to over 350 rural patients.' })
  @IsString()
  @IsNotEmpty()
  summary: string;

  @ApiProperty({ example: 'Detailed report of the day, doctors involved, and treatments provided...' })
  @IsString()
  @IsNotEmpty()
  content: string;

  @ApiPropertyOptional({ example: 'medical' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({ example: 'চিকিৎসা সহায়তা' })
  @IsOptional()
  @IsString()
  tagBn?: string;

  @ApiPropertyOptional({ example: '৮৫০+ রোগী চিকিৎসাপ্রাপ্ত' })
  @IsOptional()
  @IsString()
  statText?: string;

  @ApiPropertyOptional({ example: 'https://storage.romonijon.org/activities/cover.jpg' })
  @IsOptional()
  @IsString()
  coverImageUrl?: string;

  @ApiProperty({ example: '2026-11-20' })
  @IsDateString()
  activityDate: string;

  @ApiProperty({ example: 'Roumari Model College Grounds' })
  @IsString()
  @IsNotEmpty()
  location: string;

  @ApiPropertyOptional({ example: 350 })
  @IsOptional()
  @IsInt()
  @Min(0)
  beneficiariesCount?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;
}

export class UpdateActivityDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  summary?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  content?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tagBn?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  statText?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  coverImageUrl?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  activityDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  location?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  beneficiariesCount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;
}
