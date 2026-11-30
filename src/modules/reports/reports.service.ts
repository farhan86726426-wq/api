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
    const totalActivities = await this.activityRepo.count({ where: { isPublished: true } });
    const [beneficiariesResult] = await this.activityRepo
      .createQueryBuilder('a')
      .select('SUM(a.beneficiariesCount)', 'total')
      .where('a.isPublished = true')
      .getRawMany();
    const totalActivityBeneficiaries = parseInt(beneficiariesResult?.total || '0', 10);
    const totalBeneficiaries = totalActivityBeneficiaries + approvedApplications;

    const medicalAssistanceCount = await this.appRepo.count({
      where: {
        category: ApplicationCategory.MEDICAL,
        status: 'APPROVED' as any,
      },
    });

    return {
      totalDonationsReceived: totalDonations,
      totalDonorsCount: totalDonors,
      totalApplications: totalApplications,
      applicationsApproved: approvedApplications,
      activeVolunteers: totalVolunteers,
      totalRegisteredUsers: totalRegisteredUsers,
      totalActivities: totalActivities,
      totalBeneficiaries: totalBeneficiaries,
      medicalAssistanceCount: medicalAssistanceCount,
      currency: 'BDT',
      timestamp: new Date().toISOString(),
    };
  }
}
