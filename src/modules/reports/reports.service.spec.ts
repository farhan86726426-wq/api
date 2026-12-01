import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ReportsService } from './reports.service';
import { Donation } from '../donations/entities/donation.entity';
import { Expense } from '../expenses/entities/expense.entity';
import { HelpApplication } from '../applications/entities/help-application.entity';
import { DonorProfile } from '../donors/entities/donor-profile.entity';
import { BloodRequest } from '../blood-requests/entities/blood-request.entity';
import { VolunteerProfile } from '../volunteers/entities/volunteer-profile.entity';
import { Activity } from '../activities/entities/activity.entity';
import { User } from '../users/entities/user.entity';
import { WebsiteSetting } from '../content/entities/website-setting.entity';

describe('ReportsService.getPublicSummary', () => {
  let service: ReportsService;
  let settingRepo: { find: jest.Mock };
  let donationRepo: { createQueryBuilder: jest.Mock };
  let appRepo: { count: jest.Mock };
  let volunteerRepo: { count: jest.Mock };
  let userRepo: { count: jest.Mock };
  let activityRepo: { find: jest.Mock };

  beforeEach(async () => {
    const qbMock = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([{ total: '5000' }]),
    };

    donationRepo = { createQueryBuilder: jest.fn(() => qbMock) };
    appRepo = { count: jest.fn().mockResolvedValue(4) };
    volunteerRepo = { count: jest.fn().mockResolvedValue(12) };
    userRepo = { count: jest.fn().mockResolvedValue(30) };
    activityRepo = {
      find: jest.fn().mockResolvedValue([
        { id: '1', title: 'শীতবস্ত্র বিতরণ', beneficiariesCount: 150 },
        { id: '2', title: 'ফ্রি মেডিকেল ক্যাম্প', beneficiariesCount: 80 },
      ]),
    };
    settingRepo = { find: jest.fn().mockResolvedValue([]) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReportsService,
        { provide: getRepositoryToken(Donation), useValue: donationRepo },
        { provide: getRepositoryToken(Expense), useValue: { createQueryBuilder: jest.fn() } },
        { provide: getRepositoryToken(HelpApplication), useValue: appRepo },
        { provide: getRepositoryToken(DonorProfile), useValue: { count: jest.fn() } },
        { provide: getRepositoryToken(BloodRequest), useValue: { count: jest.fn() } },
        { provide: getRepositoryToken(VolunteerProfile), useValue: volunteerRepo },
        { provide: getRepositoryToken(Activity), useValue: activityRepo },
        { provide: getRepositoryToken(User), useValue: userRepo },
        { provide: getRepositoryToken(WebsiteSetting), useValue: settingRepo },
      ],
    }).compile();

    service = module.get<ReportsService>(ReportsService);
  });

  it('computes summary from DB metrics and applies custom impact settings', async () => {
    settingRepo.find.mockResolvedValue([
      { key: 'impact_beneficiaries_mode', value: 'custom', group: 'impact' },
      { key: 'impact_beneficiaries_value', value: '1250', group: 'impact' },
    ]);

    const result = await service.getPublicSummary();

    expect(result.totalDonationsReceived).toBe(5000);
    expect(result.totalActivities).toBe(2);
    expect(result.totalBeneficiaries).toBe(1250);
    expect(result.rawDbCounts.beneficiaries).toBe(234);
    expect(result.medicalAssistanceCount).toBe(84);
  });

  it('falls back safely when website_settings relation is unavailable', async () => {
    settingRepo.find.mockRejectedValue(new Error('relation "website_settings" does not exist'));

    const result = await service.getPublicSummary();

    expect(result.totalActivities).toBe(2);
    expect(result.totalBeneficiaries).toBe(234);
    expect(result.activeVolunteers).toBe(12);
    expect(result.totalRegisteredUsers).toBe(30);
  });
});
