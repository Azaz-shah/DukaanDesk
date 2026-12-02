import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class PaginationDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'must be an integer' })
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'must be an integer' })
  @Min(1)
  @Max(100)
  limit: number = 20;
}

export interface PaginationSlice {
  page: number;
  limit: number;
  skip: number;
  take: number;
}

export function toPaginationSlice(dto: PaginationDto): PaginationSlice {
  const page = dto.page ?? 1;
  const limit = Math.min(dto.limit ?? 20, 100);
  return { page, limit, skip: (page - 1) * limit, take: limit };
}
