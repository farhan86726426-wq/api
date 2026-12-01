import { Injectable } from '@nestjs/common';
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
import { DonationStatus, ExpenseStatus, ApplicationCategory } from '../../common/constants';

@Injectable()
export class ReportsService {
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
  ) {}

  async getExecutiveDashboard() {
    const [totalDonationsResult] = await this.donationRepo
      .createQueryBuilder('d')
      .select('SUM(d.amount)', 'total')
      .where('d.status = :status', { status: DonationStatus.COMPLETED })
      .getRawMany();

    const [totalExpensesResult] = await this.expenseRepo
      .createQueryBuilder('e')
      .select('SUM(e.amount)', 'total')
      .where('e.status = :status', { status: ExpenseStatus.APPROVED })
      .getRawMany();

    const totalDonations = parseFloat(totalDonationsResult?.total || '0');
    const totalExpenses = parseFloat(totalExpensesResult?.total || '0');
    const netBalance = totalDonations - totalExpenses;

    const totalApplications = await this.appRepo.count();
    const approvedApplications = await this.appRepo.count({ where: { status: 'APPROVED' as any } });

    const totalVolunteers = await this.volunteerRepo.count({ where: { isApproved: true } });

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
  }

  async getPublicSummary() {
    const [totalDonationsResult] = await this.donationRepo
      .createQueryBuilder('d')
      .select('SUM(d.amount)', 'total')
      .where('d.status = :status', { status: DonationStatus.COMPLETED })
      .getRawMany();

    const [donorCountResult] = await this.donationRepo
      .createQueryBuilder('d')
      .select('COUNT(DISTINCT d.donorPhone)', 'total')
      .where('d.donorPhone IS NOT NULL')
      .getRawMany();

    const totalDonations = parseFloat(totalDonationsResult?.total || '0');
    const totalDonors = parseInt(donorCountResult?.total || '0', 10);
    const totalApplications = await this.appRepo.count();
    const approvedApplications = await this.appRepo.count({ where: { status: 'APPROVED' as any } });
    const totalVolunteers = await this.volunteerRepo.count({ where: { isApproved: true } });

    // Total registered users from users table
    const totalRegisteredUsers = await this.userRepo.count();

    // Dynamic field metrics from database
    const totalActivitiesDb = await this.activityRepo.count({ where: { isPublished: true } });
    const [beneficiariesResult] = await this.activityRepo
      .createQueryBuilder('a')
      .select('SUM(a.beneficiariesCount)', 'total')
      .where('a.isPublished = true')
      .getRawMany();
    const totalActivityBeneficiaries = parseInt(beneficiariesResult?.total || '0', 10);
    const totalBeneficiariesDb = totalActivityBeneficiaries + approvedApplications;

    const medicalAppsCount = await this.appRepo.count({
      where: {
        category: ApplicationCategory.MEDICAL,
        status: 'APPROVED' as any,
      },
    });
    const publishedActivities = await this.activityRepo.find({
      where: { isPublished: true },
      select: ['id', 'title', 'beneficiariesCount'],
    });
    const medicalActivitiesBeneficiaries = publishedActivities
      .filter((a) => /চিকিৎসা|মেডিকেল|স্বাস্থ্য|medical|health|camp|eye/i.test(a.title || ''))
      .reduce((sum, a) => sum + (a.beneficiariesCount || 0), 0);
    const medicalAssistanceDb = medicalAppsCount + medicalActivitiesBeneficiaries;

    // Super Admin customizable Impact Stats settings
    const impactSettingsRows = await this.settingRepo.find({ where: { group: 'impact' } });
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
  }
}
