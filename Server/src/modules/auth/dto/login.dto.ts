import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Trim } from '../../../common/dto/transforms';

export class LoginDto {
  @ApiProperty({
    example: 'owner@alimart.com',
    description: 'Email address (owner or staff email) or staff username',
  })
  @Trim()
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  username: string;

  @ApiProperty({ example: 'Str0ngPass!' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password: string;

  @ApiPropertyOptional({
    example: 'c1f0a0f6-0f1b-4a4a-9e2b-3f6a1d2c4b5a',
    description: 'Activated device the session belongs to',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  device_id?: string;
}
