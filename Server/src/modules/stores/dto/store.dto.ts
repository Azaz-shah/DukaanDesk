import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { ToBoolean, Trim } from '../../../common/dto/transforms';

const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class CreateStoreDto {
  @ApiProperty({ example: 'Main Branch' })
  @Trim()
  @IsString()
  @Length(2, 120)
  name: string;

  @ApiProperty({ example: 'MAIN' })
  @Transform(upper)
  @IsString()
  @Length(2, 20)
  @Matches(/^[A-Z0-9_-]+$/, {
    message: 'must contain only letters, numbers, dashes or underscores',
  })
  code: string;

  @ApiPropertyOptional({ example: '+923001234567' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(30)
  phone?: string;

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

export class UpdateStoreDto {
  @ApiPropertyOptional({ example: 'Main Branch' })
  @IsOptional()
  @Trim()
  @IsString()
  @Length(2, 120)
  name?: string;

  @ApiPropertyOptional({ example: '+923001234567' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Trim()
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  @ApiPropertyOptional({ example: '123 Main Street' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Trim()
  @IsString()
  @MaxLength(255)
  address?: string | null;

  @ApiPropertyOptional({ example: 'Lahore' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Trim()
  @IsString()
  @MaxLength(120)
  city?: string | null;

  @ApiPropertyOptional({ example: false, description: 'false deactivates the store' })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class StoreQueryDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Search name, code, phone or city' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(120)
  q?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  is_active?: boolean;
}

export class UpdateStoreSettingsDto {
  @ApiPropertyOptional({ example: 'Ali Mart\nMain Branch' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  receipt_header?: string | null;

  @ApiPropertyOptional({ example: 'Thank you for shopping with us' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  receipt_footer?: string | null;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/logo.png' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUrl({ require_protocol: true, require_tld: false })
  logo_url?: string | null;

  @ApiProperty({ example: 80, enum: [58, 80] })
  @IsInt({ message: 'must be 58 or 80' })
  @IsIn([58, 80], { message: 'must be 58 or 80' })
  paper_width: number;

  @ApiProperty({ example: false, description: 'Prices include tax' })
  @IsBoolean()
  tax_inclusive: boolean;

  @ApiProperty({ example: false })
  @IsBoolean()
  allow_negative_stock: boolean;

  @ApiProperty({ example: 10, minimum: 0, maximum: 100 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  max_cashier_discount_pct: number;
}
