import { Body, Controller, Get, Ip, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { SubscriptionService } from './subscription.service';
import { SubmitPaymentDto } from './dto/subscription.dto';

@ApiBearerAuth()
@ApiTags('Subscription')
@Controller('subscription')
export class SubscriptionController {
  constructor(private readonly subscription: SubscriptionService) {}

  @Get()
  @Roles('owner')
  @ApiOperation({ summary: 'Plan, expiry and current usage' })
  overview(@CurrentUser() user: AuthenticatedUser) {
    return this.subscription.overview(user);
  }

  @Get('plans')
  @Roles('owner')
  @ApiOperation({ summary: 'Available subscription plans' })
  plans() {
    return this.subscription.plans();
  }

  @Get('payments')
  @Roles('owner')
  @ApiOperation({ summary: 'Own subscription payment history' })
  payments(@CurrentUser() user: AuthenticatedUser, @Query() query: PaginationDto) {
    return this.subscription.payments(user, query);
  }

  @Post('payments')
  @Roles('owner')
  @ApiOperation({ summary: 'Submit a manual payment for verification' })
  submitPayment(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SubmitPaymentDto,
    @Ip() ip: string,
  ) {
    return this.subscription.submitPayment(user, dto, ip);
  }
}
