import { Body, Controller, Get, Ip, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { UsersService } from './users.service';
import {
  CreateUserDto,
  UpdateCredentialsDto,
  UpdateUserDto,
  UserQueryDto,
} from './dto/user.dto';

@ApiBearerAuth()
@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @Roles('owner', 'manager')
  @ApiOperation({ summary: 'List staff in scope' })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: UserQueryDto) {
    return this.users.list(user, query);
  }

  @Post()
  @Roles('owner')
  @ApiOperation({ summary: 'Create staff (checks the plan limit)' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateUserDto, @Ip() ip: string) {
    return this.users.create(user, dto, ip);
  }

  @Get(':id')
  @Roles('owner', 'manager')
  @ApiOperation({ summary: 'Staff details' })
  detail(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.users.detail(user, id);
  }

  @Patch(':id')
  @Roles('owner')
  @ApiOperation({ summary: 'Edit, assign stores or deactivate staff' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @Ip() ip: string,
  ) {
    return this.users.update(user, id, dto, ip);
  }

  @Put(':id/credentials')
  @Roles('owner')
  @ApiOperation({ summary: 'Reset a staff password or PIN' })
  updateCredentials(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateCredentialsDto,
    @Ip() ip: string,
  ) {
    return this.users.updateCredentials(user, id, dto, ip);
  }
}
