import {
  Controller,
  Get,
  Patch,
  Delete,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { NotificationsService } from './notifications.service';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RoleName } from '../../common/constants';

@ApiTags('Notifications')
@Controller('admin/notifications')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
@ApiBearerAuth()
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List admin & system notifications with read/unread status and unreadCount' })
  @ApiQuery({ name: 'filter', required: false, enum: ['all', 'unread', 'read', 'urgent'] })
  @ApiQuery({ name: 'category', required: false })
  async findAll(
    @Query() query: PaginationQueryDto,
    @Query('filter') filter?: string,
    @Query('category') category?: string,
  ) {
    return this.notificationsService.findAll(Object.assign(query, { filter, category }));
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Get unread notification count' })
  async getUnreadCount() {
    return this.notificationsService.getUnreadCount();
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Mark all unread notifications as read in database' })
  async markAllAsRead() {
    return this.notificationsService.markAllAsRead();
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark a notification as read in database' })
  async markAsRead(@Param('id', ParseUUIDPipe) id: string) {
    return this.notificationsService.markAsRead(id);
  }

  @Patch(':id/unread')
  @ApiOperation({ summary: 'Mark a notification as unread in database' })
  async markAsUnread(@Param('id', ParseUUIDPipe) id: string) {
    return this.notificationsService.markAsUnread(id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a notification from database' })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.notificationsService.remove(id);
  }
}
