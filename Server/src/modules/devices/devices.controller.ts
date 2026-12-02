import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Ip,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentDevice } from '../../common/decorators/current-device.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { DeviceAuthGuard } from '../../common/guards/device-auth.guard';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { AuthenticatedDevice } from '../../common/types/authenticated-device';
import { DevicesService } from './devices.service';
import {
  ActivateDeviceDto,
  DeviceQueryDto,
  HeartbeatDto,
  LicenseRefreshDto,
  UpdateDeviceDto,
} from './dto/device.dto';

@ApiBearerAuth()
@ApiTags('Devices')
@Controller('devices')
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Post('activate')
  @Roles('owner')
  @ApiOperation({
    summary: 'Register a computer and return its credential and license',
  })
  activate(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ActivateDeviceDto,
    @Ip() ip: string,
  ) {
    return this.devices.activate(user, dto, ip);
  }

  @Get()
  @Roles('owner')
  @ApiOperation({ summary: 'List devices of the business' })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: DeviceQueryDto) {
    return this.devices.list(user, query);
  }

  @Public()
  @UseGuards(DeviceAuthGuard)
  @Post('heartbeat')
  @HttpCode(200)
  @ApiHeader({
    name: 'X-Device-Credential',
    required: false,
    description: 'Activation credential. Authorization: Bearer <credential> is also accepted.',
  })
  @ApiOperation({ summary: 'Update the last seen time of a device (device credential)' })
  heartbeat(@CurrentDevice() device: AuthenticatedDevice, @Body() dto: HeartbeatDto) {
    return this.devices.heartbeat(device, dto);
  }

  @Patch(':id')
  @Roles('owner')
  @ApiOperation({ summary: 'Rename or block a device' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateDeviceDto,
    @Ip() ip: string,
  ) {
    return this.devices.update(user, id, dto, ip);
  }

  @Delete(':id')
  @Roles('owner')
  @ApiOperation({ summary: 'Remove a device and keep its history' })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Ip() ip: string,
  ) {
    return this.devices.remove(user, id, ip);
  }
}

@ApiTags('License')
@Controller('license')
export class LicenseController {
  constructor(private readonly devices: DevicesService) {}

  @Public()
  @UseGuards(DeviceAuthGuard)
  @Post('refresh')
  @HttpCode(200)
  @ApiHeader({
    name: 'X-Device-Credential',
    required: false,
    description: 'Activation credential. Authorization: Bearer <credential> is also accepted.',
  })
  @ApiOperation({
    summary: 'Issue a new signed license, or a restricted status (device credential)',
  })
  refresh(@CurrentDevice() device: AuthenticatedDevice, @Body() dto: LicenseRefreshDto) {
    return this.devices.refreshLicense(device, dto);
  }
}
