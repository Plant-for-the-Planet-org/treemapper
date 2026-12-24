import { Injectable, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

// Raster image types only. Note: image/svg+xml is deliberately excluded -- SVGs
// can carry inline script and would execute if rendered on the dashboard. These
// match what the mobile/web clients actually send (jpeg, png, gif, webp).
export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/heic',
  'image/heif',
];

const SAFE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif'];

export interface PresignedUrlResponse {
  uploadUrl: string;
  fileUrl: string;
  fileName: string;
  expiresIn: number;
}

export interface GeneratePresignedUrlDto {
  fileName: string;
  fileType: string;
  folder?: string; // Optional folder path
}

@Injectable()
export class R2Service {
  private s3Client: S3Client;
  private bucketName: string;
  private publicUrl: string;
  private mode: string;

  constructor(private configService: ConfigService) {
    // Initialize S3 client with R2 configuration
    const endpoint = this.configService.get<string>('R2_ENDPOINT');
    const accessKeyId = this.configService.get<string>('R2_ACCESS_KEY_ID');
    const secretAccessKey = this.configService.get<string>('R2_SECRET_ACCESS_KEY');
    const bucketName = this.configService.get<string>('R2_BUCKET_NAME');
    const publicUrl = this.configService.get<string>('R2_PUBLIC_URL');

    const mode = this.configService.get<string>('MODE');
    if (!endpoint || !accessKeyId || !secretAccessKey || !bucketName || !publicUrl || !mode) {
      throw new Error('Missing required R2 configuration environment variables');
    }

    this.mode = mode;

    this.s3Client = new S3Client({
      region: 'auto', // Cloudflare R2 uses 'auto' region
      endpoint,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
      // Force path-style URLs for R2 compatibility
      forcePathStyle: true,
    });

    this.bucketName = bucketName;
    this.publicUrl = publicUrl;
  }

  async generatePresignedUrl(
    dto: GeneratePresignedUrlDto,
  ): Promise<PresignedUrlResponse> {
    // Authoritative server-side validation: reject anything that is not a
    // whitelisted raster image, so the signed URL cannot be used to upload
    // HTML/JS/SVG (or an arbitrary content type) that later renders on the
    // dashboard. Covers every caller of this method.
    if (!dto.fileType || !ALLOWED_IMAGE_MIME_TYPES.includes(dto.fileType.toLowerCase())) {
      throw new BadRequestException('Unsupported file type');
    }

    try {
      // Generate unique filename to prevent conflicts
      const timestamp = Date.now();
      const randomString = Math.random().toString(36).substring(2, 8);
      const rawExtension = (dto.fileName.split('.').pop() || '').toLowerCase();
      const fileExtension = SAFE_EXTENSIONS.includes(rawExtension) ? rawExtension : 'jpg';
      const uniqueFileName = `${timestamp}-${randomString}.${fileExtension}`;
      
      const key = dto.folder
        ? `${this.mode}/${dto.folder}/${uniqueFileName}`
        : `${this.mode}/${uniqueFileName}`;

      // Create the PutObject command
      const command = new PutObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        ContentType: dto.fileType,
        // Optional: Add metadata
        Metadata: {
          'original-name': dto.fileName,
          'upload-timestamp': timestamp.toString(),
        },
      });

      // Ten minutes to start the upload (it was 30, while the comment said 5).
      const expiresIn = 600;
      // The type is part of the signature: storage refuses an upload that sends
      // another Content-Type than the one asked for. The SDK leaves it out
      // unless told, so keep it in this list. Clients must send exactly the
      // `fileType` they asked for ('image/jpg' stays 'image/jpg').
      const uploadUrl = await getSignedUrl(this.s3Client, command, {
        expiresIn,
        signableHeaders: new Set(['content-type']),
      });

      const fileUrl = `${this.publicUrl}/${key}`;
      return {
        uploadUrl,
        fileUrl,
        fileName: uniqueFileName,
        expiresIn,
      };
    } catch (error) {
      throw new Error(`Failed to generate presigned URL: ${error.message}`);
    }
  }

  // Optional: Generate presigned URL for getting/downloading files
  async generatePresignedGetUrl(key: string, expiresIn = 3600): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });

    return await getSignedUrl(this.s3Client, command, { expiresIn });
  }

  // Optional: Validate file type
  private validateFileType(fileType: string, allowedTypes: string[]): boolean {
    return allowedTypes.some(type => fileType.startsWith(type));
  }
}