import { BadRequestException } from '@nestjs/common';
import { ValidationError } from 'class-validator';
import { ErrorDetail } from '../errors/app.exception';

function flatten(errors: ValidationError[], parent = ''): ErrorDetail[] {
  return errors.flatMap((error) => {
    const field = parent ? `${parent}.${error.property}` : error.property;
    const own = Object.values(error.constraints ?? {}).map((issue) => ({ field, issue }));
    const children = error.children?.length ? flatten(error.children, field) : [];
    return [...own, ...children];
  });
}

/**
 * Turns class-validator failures into the documented
 * { error: { code, message, details: [{ field, issue }] } } shape.
 */
export function validationExceptionFactory(errors: ValidationError[]): BadRequestException {
  return new BadRequestException({
    code: 'VALIDATION_ERROR',
    message: 'Invalid data',
    details: flatten(errors),
  });
}
