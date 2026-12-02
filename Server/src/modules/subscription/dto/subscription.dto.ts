import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Trim } from '../../../common/dto/transforms';

export class SubmitPaymentDto {
  @ApiProperty({ description: 'Plan the business is paying for' })
  @IsUUID('4')
  plan_id: string;

  @ApiProperty({ example: 490000, description: 'Amount in the smallest currency unit' })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  amount_minor: number;

  @ApiProperty({ enum: ['bank', 'cash'], example: 'bank' })
  @IsIn(['bank', 'cash'], { message: 'must be bank or cash' })
  method: 'bank' | 'cash';

  @ApiProperty({
    example: 'TRX-20261202-001',
    description: 'Bank transaction id or receipt number; must be unique per method',
  })
  @Trim()
  @IsString()
  @Length(2, 120)
  reference: string;

  @ApiProperty({ example: '2026-12-02T09:30:00Z' })
  @IsISO8601({ strict: false })
  paid_at: string;

  @ApiPropertyOptional({ example: 'Paid from the business account' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
