import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';
import { AppException, ErrorDetail } from '../errors/app.exception';

const STATUS_CODES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'VALIDATION_ERROR',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'BUSINESS_RULE_FAILED',
  [HttpStatus.TOO_MANY_REQUESTS]: 'RATE_LIMITED',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_ERROR',
};

interface ErrorBody {
  code: string;
  message: string;
  details?: ErrorDetail[];
}

/**
 * Converts every uncaught error into the documented error envelope and adds
 * logging for unexpected failures.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: ErrorBody = {
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong. Please try again.',
    };

    if (exception instanceof AppException) {
      status = exception.getStatus();
      body = {
        code: exception.code,
        message: exception.message,
        details: exception.details,
      };
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const payload = exception.getResponse();
      body = this.fromHttpException(status, payload, exception.message);
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      status = HttpStatus.CONFLICT;
      body = this.fromPrismaError(exception);
    } else {
      this.logger.error(
        `Unhandled error on ${request.method} ${request.originalUrl}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    if (status === HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `500 on ${request.method} ${request.originalUrl}: ${JSON.stringify(body)}`,
      );
    }

    response.status(status).json({ error: body });
  }

  private fromHttpException(
    status: number,
    payload: string | object,
    fallbackMessage: string,
  ): ErrorBody {
    const defaultCode = STATUS_CODES[status] ?? 'ERROR';

    if (typeof payload === 'string') {
      return { code: defaultCode, message: payload };
    }

    const record = payload as {
      code?: string;
      message?: string | string[];
      details?: ErrorDetail[];
      error?: string;
    };

    if (Array.isArray(record.message)) {
      return {
        code: 'VALIDATION_ERROR',
        message: 'Invalid data',
        details: record.message.map((issue) => ({ issue })),
      };
    }

    let message = record.message ?? fallbackMessage;
    if (status === HttpStatus.TOO_MANY_REQUESTS) {
      message = 'Too many requests. Please try again later.';
    }

    return {
      code: record.code ?? defaultCode,
      message,
      details: record.details,
    };
  }

  private fromPrismaError(error: Prisma.PrismaClientKnownRequestError): ErrorBody {
    switch (error.code) {
      case 'P2002': {
        const target = error.meta?.target;
        return {
          code: 'CONFLICT',
          message: 'A record with these values already exists',
          details: Array.isArray(target)
            ? target.map((field) => ({ field: String(field), issue: 'already exists' }))
            : undefined,
        };
      }
      case 'P2025':
        return { code: 'NOT_FOUND', message: 'Record not found' };
      case 'P2003':
        return {
          code: 'CONFLICT',
          message: 'The record is still referenced by other data',
        };
      case 'P2034':
        return {
          code: 'CONFLICT',
          message: 'The request conflicted with another update. Please retry.',
        };
      default:
        return {
          code: 'CONFLICT',
          message: 'The request could not be completed because of a data conflict',
        };
    }
  }
}
