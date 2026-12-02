import { registerDecorator, ValidationOptions } from 'class-validator';

/** Validates an IANA timezone such as "Asia/Karachi". */
export function IsIanaTimezone(options?: ValidationOptions): PropertyDecorator {
  return (object: object, propertyName: string | symbol): void => {
    registerDecorator({
      name: 'isIanaTimezone',
      target: object.constructor,
      propertyName: propertyName as string,
      options,
      validator: {
        validate(value: unknown): boolean {
          if (typeof value !== 'string' || value.trim() === '') {
            return false;
          }
          try {
            new Intl.DateTimeFormat('en-US', { timeZone: value });
            return true;
          } catch {
            return false;
          }
        },
        defaultMessage(): string {
          return 'must be a valid IANA timezone (for example Asia/Karachi)';
        },
      },
    });
  };
}
