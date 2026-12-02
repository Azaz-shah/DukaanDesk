import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Trim } from '../../../common/dto/transforms';
import { IsIanaTimezone } from '../../../common/decorators/is-timezone.decorator';

const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class RegisterDto {
  @ApiProperty({ example: 'Ali Mart' })
  @Trim()
  @IsString()
  @Length(2, 120)
  business_name: string;

  @ApiProperty({ example: 'grocery' })
  @Trim()
  @IsString()
  @Length(2, 60)
  business_type: string;

  @ApiProperty({ example: 'Ali' })
  @Trim()
  @IsString()
  @Length(2, 120)
  owner_name: string;

  @ApiProperty({ example: 'owner@alimart.com' })
  @Trim()
  @Transform(({ value }) => (typeof value === 'string' ? value.toLowerCase() : value))
  @IsEmail()
  email: string;

  @ApiProperty({ example: '+923001234567' })
  @Trim()
  @IsString()
  @Length(5, 30)
  phone: string;

  @ApiProperty({ example: 'Str0ngPass!', minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;

  @ApiProperty({ example: 'PK', description: 'ISO 3166-1 alpha-2 country code' })
  @Transform(upper)
  @IsString()
  @Length(2, 2)
  country: string;

  @ApiProperty({ example: 'PKR', description: 'ISO 4217 currency code' })
  @Transform(upper)
  @IsString()
  @Length(3, 3)
  currency: string;

  @ApiProperty({ example: 'Asia/Karachi' })
  @Trim()
  @IsIanaTimezone()
  timezone: string;

  @ApiProperty({ example: 'Main Branch' })
  @Trim()
  @IsString()
  @Length(2, 120)
  store_name: string;

  @ApiProperty({ example: 'MAIN' })
  @Transform(upper)
  @IsString()
  @Length(2, 20)
  @Matches(/^[A-Z0-9_-]+$/, {
    message: 'must contain only letters, numbers, dashes or underscores',
  })
  store_code: string;

  @ApiPropertyOptional({ example: '123 Main Street' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(255)
  address?: string;

  @ApiPropertyOptional({ example: 'Lahore' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(120)
  city?: string;
}
