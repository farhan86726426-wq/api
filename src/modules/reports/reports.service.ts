import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Donation } from '../donations/entities/donation.entity';
import { Expense } from '../expenses/entities/expense.entity';
import { HelpApplication } from '../applications/entities/help-application.entity';
import { DonorProfile } from '../donors/entities/donor-profile.entity';
import { BloodRequest } from '../blood-requests/entities/blood-request.entity';
import { VolunteerProfile } from '../volunteers/entities/volunteer-profile.entity';
import { Activity } from '../activities/entities/activity.entity';
import { User } from '../users/entities/user.entity';
import { WebsiteSetting } from '../content/entities/website-setting.entity';
import { RedisService } from '../redis/redis.service';
import { DonationStatus, ExpenseStatus, ApplicationCategory } from '../../common/constants';

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    @InjectRepository(Donation)
    private readonly donationRepo: Repository<Donation>,
    @InjectRepository(Expense)
    private readonly expenseRepo: Repository<Expense>,
    @InjectRepository(HelpApplication)
    private readonly appRepo: Repository<HelpApplication>,
    @InjectRepository(DonorProfile)
    private readonly donorRepo: Repository<DonorProfile>,
    @InjectRepository(BloodRequest)
    private readonly bloodRequestRepo: Repository<BloodRequest>,
    @InjectRepository(VolunteerProfile)
    private readonly volunteerRepo: Repository<VolunteerProfile>,
    @InjectRepository(Activity)
    private readonly activityRepo: Repository<Activity>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(WebsiteSetting)
    private readonly settingRepo: Repository<WebsiteSetting>,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  async getExecutiveDashboard() {
    const compute = async () => {
      const [
        totalDonationsRaw,
        totalExpensesRaw,
        totalApplications,
        approvedApplications,
        totalVolunteers,
      ] = await Promise.all([
        this.donationRepo
          .createQueryBuilder('d')
          .select('SUM(d.amount)', 'total')
          .where('d.status = :status', { status: DonationStatus.COMPLETED })
          .getRawMany(),
        this.expenseRepo
          .createQueryBuilder('e')
          .select('SUM(e.amount)', 'total')
          .where('e.status = :status', { status: ExpenseStatus.APPROVED })
          .getRawMany(),
        this.appRepo.count(),
        this.appRepo.count({ where: { status: 'APPROVED' as any } }),
        this.volunteerRepo.count({ where: { isApproved: true } }),
      ]);

      const totalDonations = parseFloat(totalDonationsRaw?.[0]?.total || '0');
      const totalExpenses = parseFloat(totalExpensesRaw?.[0]?.total || '0');
      const netBalance = totalDonations - totalExpenses;

      return {
        financials: {
          totalDonationsReceived: totalDonations,
          totalExpensesDisbursed: totalExpenses,
          netOperationalBalance: netBalance,
          currency: 'BDT',
        },
        assistance: {
          totalApplicationsSubmitted: totalApplications,
          applicationsApproved: approvedApplications,
        },
        volunteers: {
          activeApprovedVolunteers: totalVolunteers,
        },
        timestamp: new Date().toISOString(),
      };
    };

    if (this.redisService) {
      return this.redisService.getOrSetJson('cache:reports:executive', 15, compute);
    }
    return compute();
  }

  private async safeQuery<T>(label: string, queryFn: () => Promise<T>, fallback: T): Promise<T> {
    try {
      return await queryFn();
    } catch (err: any) {
      this.logger.warn(`Failed to query ${label} for public summary: ${err?.message || err}`);
      return fallback;
    }
  }

  async getPublicSummary() {
    const compute = async () => {
      const [
        totalDonationsRaw,
        donorCountRaw,
        totalApplications,
        approvedApplications,
        medicalAppsCount,
        totalVolunteers,
        totalRegisteredUsers,
        publishedActivities,
        impactSettingsRows,
      ] = await Promise.all([
        this.safeQuery(
          'donations_sum',
          () =>
            this.donationRepo
              .createQueryBuilder('d')
              .select('SUM(d.amount)', 'total')
              .where('d.status = :status', { status: DonationStatus.COMPLETED })
              .getRawMany(),
          [],
        ),
        this.safeQuery(
          'donors_count',
          () =>
            this.donationRepo
              .createQueryBuilder('d')
              .select('COUNT(DISTINCT d.donorPhone)', 'total')
              .where('d.donorPhone IS NOT NULL')
              .getRawMany(),
          [],
        ),
        this.safeQuery('applications_total', () => this.appRepo.count(), 0),
        this.safeQuery(
          'applications_approved',
          () => this.appRepo.count({ where: { status: 'APPROVED' as any } }),
          0,
        ),
        this.safeQuery(
          'applications_medical',
          () =>
            this.appRepo.count({
              where: {
                category: ApplicationCategory.MEDICAL,
                status: 'APPROVED' as any,
              },
            }),
          0,
        ),
        this.safeQuery(
          'volunteers_approved',
          () => this.volunteerRepo.count({ where: { isApproved: true } }),
          0,
        ),
        this.safeQuery('users_count', () => this.userRepo.count(), 0),
        this.safeQuery(
          'activities_published',
          () =>
            this.activityRepo.find({
              where: { isPublished: true },
              select: ['id', 'title', 'beneficiariesCount'],
            }),
          [],
        ),
        this.safeQuery(
          'impact_settings',
          () => this.settingRepo.find({ where: { group: 'impact' } }),
          [],
        ),
      ]);

      const totalDonations = parseFloat(totalDonationsRaw?.[0]?.total || '0');
      const totalDonors = parseInt(donorCountRaw?.[0]?.total || '0', 10);

      const totalActivitiesDb = publishedActivities.length;
      const totalActivityBeneficiaries = publishedActivities.reduce(
        (sum, a) => sum + (a.beneficiariesCount || 0),
        0,
      );
      const totalBeneficiariesDb = totalActivityBeneficiaries + approvedApplications;

      const medicalActivitiesBeneficiaries = publishedActivities
        .filter((a) => /চিকিৎসা|মেডিকেল|স্বাস্থ্য|medical|health|camp|eye/i.test(a.title || ''))
        .reduce((sum, a) => sum + (a.beneficiariesCount || 0), 0);
      const medicalAssistanceDb = medicalAppsCount + medicalActivitiesBeneficiaries;

      const impactMap: Record<string, string> = {};
      for (const row of impactSettingsRows) {
        impactMap[row.key] = row.value;
      }

      const resolveMetric = (modeKey: string, valKey: string, dbFallback: number): number => {
        if (impactMap[modeKey] === 'custom' && impactMap[valKey] !== undefined && impactMap[valKey] !== '') {
          const parsed = Number(impactMap[valKey]);
          if (!Number.isNaN(parsed) && parsed >= 0) {
            return parsed;
          }
        }
        return dbFallback;
      };

      const totalBeneficiaries = resolveMetric('impact_beneficiaries_mode', 'impact_beneficiaries_value', totalBeneficiariesDb);
      const totalActivities = resolveMetric('impact_activities_mode', 'impact_activities_value', totalActivitiesDb);
      const medicalAssistanceCount = resolveMetric('impact_medical_mode', 'impact_medical_value', medicalAssistanceDb);
      const totalRegisteredUsersResolved = resolveMetric('impact_users_mode', 'impact_users_value', totalRegisteredUsers);

      return {
        totalDonationsReceived: totalDonations,
        totalDonorsCount: totalDonors,
        totalApplications: totalApplications,
        applicationsApproved: approvedApplications,
        activeVolunteers: totalVolunteers,
        totalRegisteredUsers: totalRegisteredUsersResolved,
        totalActivities: totalActivities,
        totalBeneficiaries: totalBeneficiaries,
        medicalAssistanceCount: medicalAssistanceCount,
        rawDbCounts: {
          beneficiaries: totalBeneficiariesDb,
          activities: totalActivitiesDb,
          medical: medicalAssistanceDb,
          users: totalRegisteredUsers,
        },
        impactLabels: {
          sectionTitleBn: impactMap['impact_section_title_bn'] || 'আমাদের মাঠপর্যায়ের বাস্তব প্রভাব',
          sectionTitleEn: impactMap['impact_section_title_en'] || 'Our Real On-Ground Impact',
          beneficiariesBn: impactMap['impact_beneficiaries_label_bn'] || 'সহায়তাপ্রাপ্ত মানুষ',
          beneficiariesEn: impactMap['impact_beneficiaries_label_en'] || 'Beneficiaries Served',
          activitiesBn: impactMap['impact_activities_label_bn'] || 'সফল কার্যক্রম',
          activitiesEn: impactMap['impact_activities_label_en'] || 'Successful Initiatives',
          medicalBn: impactMap['impact_medical_label_bn'] || 'জরুরি চিকিৎসাপ্রাপ্ত',
          medicalEn: impactMap['impact_medical_label_en'] || 'Medical Aid Beneficiaries',
          usersBn: impactMap['impact_users_label_bn'] || 'নিবন্ধিত ইউজার',
          usersEn: impactMap['impact_users_label_en'] || 'Registered Users',
        },
        currency: 'BDT',
        timestamp: new Date().toISOString(),
      };
    };

    if (this.redisService) {
      return this.redisService.getOrSetJson('cache:reports:public-summary', 15, compute);
    }
    return compute();
  }
}
