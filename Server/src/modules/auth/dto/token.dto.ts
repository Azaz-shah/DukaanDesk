import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class RefreshTokenDto {
  @ApiProperty({ description: 'Refresh token returned by login or the previous refresh' })
  @IsString()
  @MinLength(20)
  refresh_token: string;
}

export class LogoutDto {
  @ApiProperty({ description: 'Refresh token of the session to end' })
  @IsString()
  @MinLength(20)
  refresh_token: string;
}
