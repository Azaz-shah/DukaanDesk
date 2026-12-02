import { HttpException, HttpStatus } from '@nestjs/common';

export interface ErrorDetail {
  field?: string;
  issue: string;
}

/**
 * Application error carrying the machine readable code used by the API error
 * envelope: { error: { code, message, details } }.
 */
export class AppException extends HttpException {
  constructor(
    status: HttpStatus | number,
    readonly code: string,
    message: string,
    readonly details?: ErrorDetail[],
  ) {
    super({ code, message, details }, status);
  }
}
