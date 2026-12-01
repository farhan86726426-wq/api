import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ActivitiesService } from './activities.service';
import { CreateActivityDto, UpdateActivityDto } from './dto/activity.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { PERMISSION_KEYS } from '../../common/constants';

@ApiTags('Activities')
@Controller('activities')
export class ActivitiesController {
  constructor(private readonly activitiesService: ActivitiesService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'List published foundation activities (Public)' })
  async findAllPublic(@Query() query: PaginationQueryDto) {
    return this.activitiesService.findAllPublic(query);
  }

  @Public()
  @Get('highlights')
  @ApiOperation({ summary: 'Get featured homepage highlights for Rowmari Humanitarian Initiatives (Public)' })
  async findHighlights() {
    return this.activitiesService.findHighlights();
  }

  @Get('admin/all')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions(PERMISSION_KEYS.CONTENT_MANAGE)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List all activities including drafts (Staff only)' })
  async findAllAdmin() {
    return this.activitiesService.findAllAdmin();
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Get details of an activity (Public)' })
  async findById(@Param('id', ParseUUIDPipe) id: string) {
    return this.activitiesService.findById(id);
  }

  @Post()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions(PERMISSION_KEYS.CONTENT_MANAGE)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Record a new foundation activity (Staff only)' })
  async create(@Body() dto: CreateActivityDto) {
    return this.activitiesService.create(dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions(PERMISSION_KEYS.CONTENT_MANAGE)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update a foundation activity (Staff only)' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateActivityDto,
  ) {
    return this.activitiesService.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions(PERMISSION_KEYS.CONTENT_MANAGE)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete a foundation activity (Staff only)' })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.activitiesService.remove(id);
  }
}
