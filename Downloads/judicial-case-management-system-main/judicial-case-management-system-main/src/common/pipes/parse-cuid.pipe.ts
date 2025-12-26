import { PipeTransform, Injectable, BadRequestException } from '@nestjs/common';

@Injectable()
export class ParseCuidPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    // CUID format: c + timestamp (8 chars) + counter (4 chars) + fingerprint (4 chars) + random (8 chars)
    // Total length: 25 characters, starts with 'c'
    const cuidRegex = /^c[a-z0-9]{24}$/;

    if (!cuidRegex.test(value)) {
      throw new BadRequestException(
        'Validation failed (valid CUID is expected)',
      );
    }

    return value;
  }
}
