import { Module } from '@nestjs/common';
import { DevicesController, LicenseController } from './devices.controller';
import { DevicesService } from './devices.service';
import { LicenseService } from './license.service';

@Module({
  controllers: [DevicesController, LicenseController],
  providers: [DevicesService, LicenseService],
})
export class DevicesModule {}
