import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
} from '@nestjs/common';
import { validate, ValidationError } from 'class-validator';
import { plainToClass } from 'class-transformer';

@Injectable()
export class CustomValidationPipe implements PipeTransform<any> {
  async transform(value: any, { metatype }: ArgumentMetadata) {
    // Skip validation for native types and undefined metatype
    if (!metatype || !this.toValidate(metatype)) {
      return value;
    }

    // Handle undefined or null values
    if (value === undefined || value === null) {
      value = {};
    }

    // Ensure value is an object for class transformation
    if (typeof value !== 'object') {
      value = {};
    }

    // Transform plain object to class instance
    const object = plainToClass(metatype, value);

    // Validate the object
    const errors = await validate(object);

    if (errors.length > 0) {
      const formattedErrors = this.formatValidationErrors(errors);
      throw new BadRequestException({
        message: formattedErrors,
        error: 'Validation Failed',
        statusCode: 400,
      });
    }

    return object;
  }

  private toValidate(metatype: any): boolean {
    const types: any[] = [String, Boolean, Number, Array, Object];
    return !types.includes(metatype);
  }

  private formatValidationErrors(errors: ValidationError[]): string[] {
    const messages: string[] = [];

    errors.forEach((error) => {
      if (error.constraints) {
        Object.values(error.constraints).forEach((constraint) => {
          // Format: "property constraint message"
          messages.push(`${error.property} ${constraint}`);
        });
      }

      // Handle nested validation errors
      if (error.children && error.children.length > 0) {
        const nestedMessages = this.formatValidationErrors(error.children);
        nestedMessages.forEach((nestedMessage) => {
          messages.push(`${error.property}.${nestedMessage}`);
        });
      }
    });

    return messages;
  }
}
