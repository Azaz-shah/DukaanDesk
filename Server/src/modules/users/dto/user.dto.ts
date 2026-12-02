import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { Trim } from '../../../common/dto/transforms';

const lower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class CreateUserDto {
  @ApiProperty({ example: 'Bilal' })
  @Trim()
  @IsString()
  @Length(2, 120)
  name: string;

  @ApiProperty({ example: 'bilal' })
  @Trim()
  @IsString()
  @Length(3, 40)
  @Matches(/^[A-Za-z0-9._-]+$/, {
    message: 'must contain only letters, numbers, dots, dashes or underscores',
  })
  username: string;

  @ApiProperty({ example: 'Str0ngPass!', minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;

  @ApiProperty({ enum: ['manager', 'cashier'], example: 'cashier' })
  @IsEnum(UserRole)
  role: UserRole;

  @ApiProperty({ example: ['3f1b0e35-...'], description: 'Stores the user can work in' })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  store_ids: string[];

  @ApiPropertyOptional({ example: 'bilal@alimart.com' })
  @IsOptional()
  @Trim()
  @Transform(lower)
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '+923001234567' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional({ example: '1234', description: '4 to 6 digit terminal PIN' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4,6}$/, { message: 'must be 4 to 6 digits' })
  pin?: string;
}

export class UpdateUserDto {
  @ApiPropertyOptional({ example: 'Bilal' })
  @IsOptional()
  @Trim()
  @IsString()
  @Length(2, 120)
  name?: string;

  @ApiPropertyOptional({ example: 'bilal@alimart.com' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Trim()
  @Transform(lower)
  @IsEmail()
  email?: string | null;

  @ApiPropertyOptional({ example: '+923001234567' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Trim()
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  @ApiPropertyOptional({ enum: UserRole, example: 'manager' })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional({ example: ['3f1b0e35-...'] })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  store_ids?: string[];

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class UpdateCredentialsDto {
  @ApiPropertyOptional({ example: 'N3wStr0ngPass!', minLength: 8 })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password?: string;

  @ApiPropertyOptional({ example: '5678', description: '4 to 6 digit terminal PIN' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4,6}$/, { message: 'must be 4 to 6 digits' })
  pin?: string;
}

export class UserQueryDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Search name, username, email or phone' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(120)
  q?: string;

  @ApiPropertyOptional({ enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional({ description: 'Only staff assigned to this store' })
  @IsOptional()
  @IsUUID('4')
  store_id?: string;
}
