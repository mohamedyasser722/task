import { PartialType } from '@nestjs/swagger';
import { CreateUserDto } from './create-user.dto';

/**
 * PUT is implemented as a partial update rather than a strict full replacement:
 * omitted fields keep their current value instead of being cleared. The brief
 * specifies PUT, and this is the behaviour callers expect from it in practice.
 */
export class UpdateUserDto extends PartialType(CreateUserDto) {}
