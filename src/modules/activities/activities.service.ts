import { Injectable, NotFoundException, OnModuleInit, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Activity } from './entities/activity.entity';
import { CreateActivityDto, UpdateActivityDto } from './dto/activity.dto';
import { PaginationQueryDto, createPaginationResult, PaginatedResult } from '../../common/dto/pagination.dto';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class ActivitiesService implements OnModuleInit {
  private readonly logger = new Logger(ActivitiesService.name);

  constructor(
    @InjectRepository(Activity)
    private readonly activityRepo: Repository<Activity>,
    @Optional() private readonly dataSource?: DataSource,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  private invalidateCache() {
    void this.redisService?.delByPrefix('cache:activities:');
    void this.redisService?.del('cache:reports:public-summary');
    void this.redisService?.del('cache:reports:executive');
  }

  async onModuleInit() {
    if (!this.dataSource) return;
    try {
      await this.dataSource.query(`
        ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "category" VARCHAR(60) NOT NULL DEFAULT 'emergency';
        ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "tag_bn" VARCHAR(120);
        ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "stat_text" VARCHAR(150);
        ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "is_featured" BOOLEAN NOT NULL DEFAULT false;
      `);

      const totalCount = await this.activityRepo.count();
      if (totalCount === 0) {
        await this.activityRepo.save([
          this.activityRepo.create({
            title: 'শীতবস্ত্র ও কম্বল বিতরণ ২০২৪',
            summary: 'কনকনে শীতে ব্রহ্মপুত্রের প্রত্যন্ত চরাঞ্চলের অসহায় পরিবারের মুখে উষ্ণতার হাসি।',
            content:
              'রৌমারী জনকল্যাণ ফাউন্ডেশনের উদ্যোগে তীব্র শীতে যাদুরচর, দাঁতভাঙ্গা ও ব্রহ্মপুত্র নদের দুর্গম চরাঞ্চলের শীতার্ত, বৃদ্ধ ও শিশুদের মাঝে সরাসরি বাড়ি বাড়ি গিয়ে উষ্ণ কম্বল ও শীতবস্ত্র বিতরণ করা হয়েছে। প্রতিটি পরিবারকে স্বেচ্ছাসেবকদের মাধ্যমে যাচাই করে শতভাগ স্বচ্ছতার সাথে সহায়তা পৌঁছে দেওয়া হয়।',
            category: 'winter',
            tagBn: 'শীতবস্ত্র ত্রাণ',
            statText: '৫,০০০+ কম্বল বিতরণ',
            location: 'যাদুরচর ও দাঁতভাঙ্গা চর',
            activityDate: '2024-12-20',
            beneficiariesCount: 5000,
            coverImageUrl:
              'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=1000&q=85',
            isPublished: true,
            isFeatured: true,
          }),
          this.activityRepo.create({
            title: 'জরুরি খাদ্য ও পুষ্টি সহায়তা বিতরণ',
            summary: 'চরাঞ্চলের বন্যাপীড়িত ও দিনমজুর পরিবারের মাঝে চাল, ডাল, তেলসহ নিত্যপ্রয়োজনীয় খাদ্য বিতরণ।',
            content:
              'বন্যা ও প্রাকৃতিক দুর্যোগে কর্মহীন হয়ে পড়া চর শৌলমারী ও কর্তিমারী এলাকার অসহায় দিনমজুর পরিবারের মাঝে চাল, ডাল, ভোজ্যতেল, পেঁয়াজ ও শিশুখাদ্যসহ পূর্ণাঙ্গ রেশন প্যাকেজ পৌঁছে দেওয়া হয়েছে।',
            category: 'food',
            tagBn: 'খাদ্য সহায়তা',
            statText: '৩,২০০+ পরিবার উপকৃত',
            location: 'চর শৌলমারী ও কর্তিমারী',
            activityDate: '2025-07-15',
            beneficiariesCount: 3200,
            coverImageUrl:
              'https://images.unsplash.com/photo-1593113598332-cd288d649433?auto=format&fit=crop&w=1000&q=85',
            isPublished: true,
            isFeatured: true,
          }),
          this.activityRepo.create({
            title: 'বিনামূল্যে চিকিৎসা ও বিশেষজ্ঞ ক্যাম্প',
            summary: 'অভিজ্ঞ চিকিৎসকদের মাধ্যমে সুবিধাবঞ্চিত চরাঞ্চলবাসীর বিনামূল্যে স্বাস্থ্য পরীক্ষা ও ওষুধ।',
            content:
              'বিশেষজ্ঞ চিকিৎসক টিমের অংশগ্রহণে দিনব্যাপী বিনামূল্যে স্বাস্থ্যসেবা, চক্ষু পরীক্ষা, ডায়াবেটিস ও রক্তচাপ নির্ণয় এবং রোগীদের মাঝে প্রয়োজনীয় জীবনরক্ষাকারী ওষুধ বিতরণ করা হয়েছে।',
            category: 'medical',
            tagBn: 'চিকিৎসা সহায়তা',
            statText: '৮৫০+ রোগী চিকিৎসাপ্রাপ্ত',
            location: 'চর শৌলমারী ইউনিয়ন',
            activityDate: '2025-09-10',
            beneficiariesCount: 850,
            coverImageUrl:
              'https://images.unsplash.com/photo-1584515979956-d9f6e5d09982?auto=format&fit=crop&w=1000&q=85',
            isPublished: true,
            isFeatured: true,
          }),
          this.activityRepo.create({
            title: 'দরিদ্র শিক্ষার্থীদের শিক্ষা ও মেধা বৃত্তি',
            summary: 'ঝরে পড়া রোধে চরাঞ্চলের দরিদ্র শিক্ষার্থীদের স্কুল ব্যাগ, বইপত্র ও মাসিক উপবৃত্তি প্রদান।',
            content:
              'অর্থের অভাবে যেন কোনো মেধাবী শিক্ষার্থীর পড়াশোনা বন্ধ না হয় সে লক্ষ্যে বন্দবেড় ও যাদুরচর অঞ্চলের প্রাথমিক ও মাধ্যমিক শিক্ষার্থীদের মাঝে স্কুল ব্যাগ, খাতা-কলম, বই ও মাসিক শিক্ষাবৃত্তি প্রদান করা হয়েছে।',
            category: 'education',
            tagBn: 'শিক্ষা উইং',
            statText: '৩৫০+ শিক্ষার্থী উপবৃত্তি',
            location: 'বন্দবেড় ও যাদুরচর চর',
            activityDate: '2026-01-25',
            beneficiariesCount: 350,
            coverImageUrl:
              'https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=1000&q=85',
            isPublished: true,
            isFeatured: true,
          }),
        ]);
      }
    } catch (error) {
      this.logger.warn(`Activities init check skipped/deferred: ${(error as Error).message}`);
    }
  }

  async create(dto: CreateActivityDto): Promise<Activity> {
    const activity = this.activityRepo.create({
      title: dto.title,
      summary: dto.summary,
      content: dto.content,
      category: dto.category || 'emergency',
      tagBn: dto.tagBn || null,
      statText: dto.statText || null,
      coverImageUrl: dto.coverImageUrl || null,
      activityDate: dto.activityDate,
      location: dto.location,
      beneficiariesCount: dto.beneficiariesCount || 0,
      isPublished: dto.isPublished !== false,
      isFeatured: Boolean(dto.isFeatured),
    });
    const saved = await this.activityRepo.save(activity);
    this.invalidateCache();
    return saved;
  }

  async findHighlights(): Promise<Activity[]> {
    const compute = async () => {
      const featured = await this.activityRepo.find({
        where: { isPublished: true, isFeatured: true },
        order: { activityDate: 'DESC', createdAt: 'DESC' },
        take: 4,
      });

      if (featured.length >= 4) {
        return featured;
      }

      const allPublished = await this.activityRepo.find({
        where: { isPublished: true },
        order: { activityDate: 'DESC', createdAt: 'DESC' },
        take: 8,
      });

      const seen = new Set(featured.map((item) => item.id));
      const merged = [...featured];
      for (const item of allPublished) {
        if (merged.length >= 4) break;
        if (!seen.has(item.id)) {
          merged.push(item);
          seen.add(item.id);
        }
      }
      return merged;
    };

    if (this.redisService) {
      return this.redisService.getOrSetJson('cache:activities:highlights', 20, compute);
    }
    return compute();
  }

  async findAllPublic(query: PaginationQueryDto): Promise<PaginatedResult<Activity>> {
    const key = `cache:activities:public:${query.page || 1}:${query.limit || 20}`;
    const compute = async () => {
      const [items, total] = await this.activityRepo.findAndCount({
        where: { isPublished: true },
        order: { isFeatured: 'DESC', activityDate: 'DESC', createdAt: 'DESC' },
        skip: query.skip,
        take: query.limit,
      });
      return createPaginationResult(items, total, query.page, query.limit);
    };

    if (this.redisService) {
      return this.redisService.getOrSetJson(key, 20, compute);
    }
    return compute();
  }

  async findAllAdmin(): Promise<Activity[]> {
    return this.activityRepo.find({
      order: { isFeatured: 'DESC', activityDate: 'DESC', createdAt: 'DESC' },
    });
  }

  async findById(id: string): Promise<Activity> {
    const compute = async () => {
      const activity = await this.activityRepo.findOne({ where: { id } });
      if (!activity) {
        throw new NotFoundException(`Activity with ID ${id} not found.`);
      }
      return activity;
    };

    if (this.redisService) {
      return this.redisService.getOrSetJson(`cache:activities:detail:${id}`, 20, compute);
    }
    return compute();
  }

  async update(id: string, dto: UpdateActivityDto): Promise<Activity> {
    const activity = await this.activityRepo.findOne({ where: { id } });
    if (!activity) {
      throw new NotFoundException(`Activity with ID ${id} not found.`);
    }

    Object.assign(activity, {
      ...(dto.title !== undefined ? { title: dto.title } : {}),
      ...(dto.summary !== undefined ? { summary: dto.summary } : {}),
      ...(dto.content !== undefined ? { content: dto.content } : {}),
      ...(dto.category !== undefined ? { category: dto.category } : {}),
      ...(dto.tagBn !== undefined ? { tagBn: dto.tagBn || null } : {}),
      ...(dto.statText !== undefined ? { statText: dto.statText || null } : {}),
      ...(dto.coverImageUrl !== undefined ? { coverImageUrl: dto.coverImageUrl || null } : {}),
      ...(dto.activityDate !== undefined ? { activityDate: dto.activityDate } : {}),
      ...(dto.location !== undefined ? { location: dto.location } : {}),
      ...(dto.beneficiariesCount !== undefined ? { beneficiariesCount: dto.beneficiariesCount } : {}),
      ...(dto.isPublished !== undefined ? { isPublished: dto.isPublished } : {}),
      ...(dto.isFeatured !== undefined ? { isFeatured: dto.isFeatured } : {}),
    });

    const saved = await this.activityRepo.save(activity);
    this.invalidateCache();
    return saved;
  }

  async remove(id: string): Promise<{ success: boolean }> {
    const activity = await this.activityRepo.findOne({ where: { id } });
    if (!activity) {
      throw new NotFoundException(`Activity with ID ${id} not found.`);
    }
    await this.activityRepo.remove(activity);
    this.invalidateCache();
    return { success: true };
  }
}
