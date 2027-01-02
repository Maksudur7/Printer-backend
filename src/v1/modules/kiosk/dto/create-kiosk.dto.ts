import { IsNotEmpty, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

export class CreateKioskDto {
    @IsString()
    @IsNotEmpty()
    name: string;

    @IsString()
    @IsNotEmpty()
    deviceId: string;

    @IsString()
    @IsOptional()
    location?: string;

    // The shopkeeper's mobile number, for admins to call.
    @IsString()
    @IsOptional()
    contactPhone?: string;

    // Platform commission percent for this shop (free when left out).
    @IsNumber()
    @Min(0)
    @Max(100)
    @IsOptional()
    commissionRate?: number;

    // Agent software version reported at provisioning (optional).
    @IsString()
    @IsOptional()
    softwareVersion?: string;
}
