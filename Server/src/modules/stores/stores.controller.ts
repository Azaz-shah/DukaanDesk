import { Body, Controller, Get, Ip, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { StoresService } from './stores.service';
import {
  CreateStoreDto,
  StoreQueryDto,
  UpdateStoreDto,
  UpdateStoreSettingsDto,
} from './dto/store.dto';

@ApiBearerAuth()
@ApiTags('Stores')
@Controller('stores')
export class StoresController {
  constructor(private readonly stores: StoresService) {}

  @Get()
  @ApiOperation({ summary: 'List permitted stores' })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: StoreQueryDto) {
    return this.stores.list(user, query);
  }

  @Post()
  @Roles('owner')
  @ApiOperation({ summary: 'Create a store (checks the plan limit)' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateStoreDto, @Ip() ip: string) {
    return this.stores.create(user, dto, ip);
  }

  @Get(':id/settings')
  @ApiOperation({ summary: 'Receipt and sale settings of a store' })
  getSettings(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.stores.getSettings(user, id);
  }

  @Put(':id/settings')
  @Roles('owner', 'manager')
  @ApiOperation({ summary: 'Save receipt and sale settings' })
  replaceSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateStoreSettingsDto,
    @Ip() ip: string,
  ) {
    return this.stores.replaceSettings(user, id, dto, ip);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Store details' })
  detail(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.stores.detail(user, id);
  }

  @Patch(':id')
  @Roles('owner')
  @ApiOperation({ summary: 'Edit or deactivate a store' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateStoreDto,
    @Ip() ip: string,
  ) {
    return this.stores.update(user, id, dto, ip);
  }
}
